// Records assets/demo.gif: starts Assist on a temporary database, fills it from content.ts,
// plays scenario.ts in a real browser and turns the captured frames into a GIF.
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer, type AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import ffmpegPath from 'ffmpeg-static';
import { account, boards, homeBoard, now, templates, weather, type DemoTiles } from './content';
import { HOME_BOARD } from '../shared/homeBoard';
import { scenario } from './scenario';
import { createStage, drawCursor } from './stage';

const size = { width: 1100, height: 700 };
const fps = 25;
const speed = 1.2; // playback speed of the whole GIF, 1 is real time
const lastFrameSeconds = 0.6;
const root = resolve(import.meta.dirname, '..');
const output = resolve(process.argv[2] ?? join(root, 'assets/demo.gif'));
const temp = mkdtempSync(join(tmpdir(), 'assist-demo-'));

async function freePort() {
  const probe = createServer().listen(0, '127.0.0.1');
  await new Promise((done) => probe.once('listening', done));
  const { port } = probe.address() as AddressInfo;
  await new Promise((done) => probe.close(done));
  return port;
}

async function startServer() {
  const port = await freePort();
  const origin = `http://localhost:${port}`;
  const env: NodeJS.ProcessEnv = {
    ...process.env, PORT: String(port), HOST: '127.0.0.1', APP_URL: origin, ASSIST_DATA_DIR: join(temp, 'data'), ASSIST_BACKUP_DIR: 'off',
  };
  // Never touch a real database or real integrations.
  for (const key of ['DATABASE_URL', 'NODE_ENV', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'VAPID_PRIVATE_KEY'])
    delete env[key];
  const server = spawn(process.execPath, ['--import', 'tsx', 'server/index.ts'], {
    cwd: root, env, stdio: ['ignore', 'ignore', 'inherit'],
  });
  for (let attempt = 0; attempt < 150; attempt++) {
    if (server.exitCode !== null) throw new Error('The Assist server exited');
    if (await fetch(`${origin}/api/session`).then((r) => r.ok, () => false)) return { server, origin };
    await new Promise((done) => setTimeout(done, 200));
  }
  server.kill();
  throw new Error('The Assist server did not start');
}

async function seed(origin: string) {
  let cookie = '';
  async function call(method: string, path: string, body?: unknown) {
    const response = await fetch(`${origin}/api${path}`, {
      method,
      // The server takes a change only from its own page.
      headers: { cookie, origin, ...(body ? { 'Content-Type': body instanceof Uint8Array ? 'image/webp' : 'application/json' } : {}) },
      body: body instanceof Uint8Array ? new Uint8Array(body) : body ? JSON.stringify(body) : undefined,
    });
    if (!response.ok) throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
    cookie ||= response.headers.get('set-cookie')?.split(';')[0] ?? '';
    return response.json();
  }
  await call('POST', '/auth/register', account);
  const { boards: created } = await call('GET', '/workspace');
  // Home stays: the server creates it and does not let it go.
  for (const board of created) if (board.id !== HOME_BOARD) await call('DELETE', `/boards/${board.id}`);
  const templateIds = new Map<string, string>();
  for (const template of templates) templateIds.set(template.name, (await call('POST', '/templates', template)).id);
  /** The app makes a small and a large copy of a picture; these are small enough to serve as both. */
  async function picture(name: string) {
    const file = readFileSync(join(import.meta.dirname, 'pictures', `${name}.webp`));
    const [small, large] = [await call('POST', '/media', file), await call('POST', '/media', file)];
    return { small: small.id, large: large.id, width: 480, height: 720 };
  }
  for (const { tasks, notes, widgets, tiles, ...board } of boards) {
    const { id: boardId } = await call('POST', '/boards', board);
    const clips: { taskId: string; note: string }[] = [];
    for (const { clippedNote, ...task } of tasks) {
      const { id } = await call('POST', '/tasks', { date: now.date, ...task, boardId });
      if (clippedNote) clips.push({ taskId: id, note: clippedNote });
    }
    const noteIds = new Map<string, string>();
    for (const note of notes) noteIds.set(note.title, (await call('POST', '/notes', { ...note, boardId })).id);
    for (const { taskId, note } of clips) {
      if (!noteIds.has(note)) throw new Error(`No note "${note}" to clip on the board "${board.title}"`);
      await call('PATCH', `/tasks/${taskId}`, { eventNoteId: noteIds.get(note) });
    }
    if (!widgets) continue;
    const widgetIds = new Map<string, string>();
    for (const { template, items = [], ...widget } of widgets) {
      const { id } = await call('POST', '/widgets', { ...widget, boardId, template: templateIds.get(template) ?? template });
      widgetIds.set(template, id);
      for (const [order, item] of items.entries()) {
        const data: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(item))
          data[key] = typeof value === 'object' ? await picture(value.picture) : value;
        await call('POST', `/widgets/${id}/items`, { data, order });
      }
    }
    const place = (node: DemoTiles): unknown => typeof node === 'string'
      ? widgetIds.get(node)
      : { ...node, first: place(node.first), second: place(node.second) };
    await call('PATCH', `/boards/${boardId}`, {
      layout: { removedWidgets: ['timeline', 'notes'], ...(tiles && { tiles: place(tiles) }) },
    });
  }
}

async function openBrowser() {
  // Headless browsers render on the CPU by default, which makes the blurred transitions stutter.
  const args = ['--enable-gpu', '--ignore-gpu-blocklist', '--lang=en-GB'];
  const executablePath = process.env.DEMO_BROWSER;
  if (executablePath) return chromium.launch({ executablePath, args });
  for (const channel of ['chrome', 'msedge', 'chromium'])
    try {
      return await chromium.launch({ channel, args });
    } catch {
      // Not installed: try the next one.
    }
  throw new Error('Chrome or Edge not found. Set DEMO_BROWSER to the path of a Chromium-based browser.');
}

async function openDemo(browser: Browser, origin: string) {
  // A service worker would answer requests past `route`.
  const context = await browser.newContext({ viewport: size, locale: 'en-GB', serviceWorkers: 'block' });
  await context.route('**/api/weather**', (route) => route.fulfill({ json: weather }));
  const page = await context.newPage();
  page.setDefaultTimeout(8000); // a step that does not work fails soon
  await page.clock.setFixedTime(new Date(`${now.date}T${now.time}:00`));
  await page.addInitScript(() => {
    if (!localStorage.getItem('assist-theme')) localStorage.setItem('assist-theme', 'dark');
  });
  await page.addInitScript(drawCursor);
  await page.goto(origin);
  await page.locator('.login-form').waitFor();
  return { context, page, stage: createStage(page) };
}

/** Plays the heavy transitions once, unrecorded: their first run in a browser stutters. */
async function warmUp(browser: Browser, origin: string) {
  const { context, page } = await openDemo(browser, origin);
  await page.locator('[name=email]').fill(account.email);
  await page.locator('[name=password]').fill(account.password);
  await page.locator('.login-form [type=submit]').click();
  await page.locator('.loader').waitFor({ state: 'detached' });
  for (const title of [boards[0].title, homeBoard]) {
    await page.locator('.board-trigger').click();
    await page.locator('.board-scroll > button', { hasText: title }).click();
    await page.waitForTimeout(1200);
  }
  for (let i = 0; i < 2; i++) {
    await page.locator('.theme-toggle').click();
    await page.waitForTimeout(900);
  }
  await context.close();
}

async function record(browser: Browser, origin: string) {
  const { context, page, stage } = await openDemo(browser, origin);
  await stage.start();
  await stage.pause(1200); // let the sign-in screen finish fading in

  const frames: { time: number; data: string }[] = [];
  const cdp = await context.newCDPSession(page);
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ time: metadata.timestamp!, data });
    void cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await cdp.send('Page.startScreencast', { format: 'png', maxWidth: size.width, maxHeight: size.height });
  await scenario(stage);
  const end = Date.now() / 1000;
  await cdp.send('Page.stopScreencast');
  return { frames, end };
}

function encode({ frames, end }: Awaited<ReturnType<typeof record>>) {
  // The browser sends a frame only when something changes, so every frame carries its own duration.
  const list = frames.map((frame, index) => {
    const name = `${index}.png`;
    writeFileSync(join(temp, name), frame.data, 'base64');
    const duration = (frames[index + 1]?.time ?? Math.max(end, frame.time) + lastFrameSeconds) - frame.time;
    return `file ${name}\nduration ${(Math.max(0, duration) / speed).toFixed(6)}`;
  });
  writeFileSync(join(temp, 'frames.txt'), [...list, `file ${frames.length - 1}.png`, ''].join('\n'));
  const filter = `fps=${fps},split[a][b];[a]palettegen=stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`;
  const result = spawnSync(ffmpegPath as unknown as string, [
    '-v', 'error', '-y', '-f', 'concat', '-i', join(temp, 'frames.txt'), '-filter_complex', filter, '-loop', '0', output,
  ], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error('ffmpeg failed');
  const seconds = (end - frames[0].time + lastFrameSeconds) / speed;
  console.log(`${output}: ${seconds.toFixed(1)} s, ${frames.length} captured frames, ${(statSync(output).size / 1e6).toFixed(1)} MB`);
}

let server: Awaited<ReturnType<typeof startServer>>['server'] | undefined;
let browser: Browser | undefined;
try {
  const started = await startServer();
  server = started.server;
  await seed(started.origin);
  browser = await openBrowser();
  await warmUp(browser, started.origin);
  encode(await record(browser, started.origin));
} finally {
  await browser?.close();
  if (server && server.exitCode === null) {
    const exited = new Promise((done) => server!.once('exit', done));
    server.kill();
    await exited;
  }
  rmSync(temp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
