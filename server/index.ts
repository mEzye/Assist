import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  init,
  db,
  id,
  list,
  get,
  put,
  remove,
  ensureUser,
  createUser,
  userById,
  userBySubject,
  saveUser,
  comparePut,
  compareRemove,
  closeStore,
} from './store.js';
import {
  appOrigin,
  authUrl,
  exchange,
  googleCallbackPath,
} from './google.js';
import { silencePast, startWorker } from './worker.js';
import { startBackups } from './backup.js';
import { pushKeys } from './pushKeys.js';
import { boardsOf } from './boards.js';
import { dropBoardWidgets, registerWidgets, templatesOf, widgetsOf } from './widgets.js';
import { mediaRoutes } from './media.js';
import { registerWeather } from './weather.js';
import { defaultLead, reminderLeads } from '../shared/reminders.js';
import { HOME_BOARD } from '../shared/homeBoard.js';
import { lockUser } from './locks.js';
import { subscribe, unsubscribe } from './push.js';
import { hash } from './hash.js';
import { credentials, hashPassword, limitPasswordRequest, verifyPassword } from './passwords.js';
import { minimumPasswordLength } from '../shared/passwordPolicy.js';
import type { GoogleAuthResult } from '../shared/googleAuth.js';
import { fail, isLang, langOf } from './messages.js';
import { isDate } from '../shared/dates.js';
import { applyTie, settleTies } from './ties.js';
import { dropBoardLinks, dropNoteTasks, prepareNote, syncTask, unlinkTask } from './noteTasks.js';
import { isOccurrence, patchOccurrence, settleSeries, validRepeat, withChange } from './repeat.js';

await init();
const app = Fastify({
  logger: { serializers: { req: (req) => ({ method: req.method, url: req.url?.split('?')[0] }) } },
  bodyLimit: 1024 * 1024,
});
await app.register(cookie);
app.addHook('onClose', closeStore);
const appUrl = appOrigin.origin;
const secure = process.env.NODE_ENV === 'production' || appOrigin.protocol === 'https:';
const loopbackNames = ['localhost', '127.0.0.1', '[::1]'];
const localAliases = new Set(
  appOrigin.protocol === 'http:' && loopbackNames.includes(appOrigin.hostname)
    ? loopbackNames.filter((name) => name !== appOrigin.hostname)
      .map((name) => name + (appOrigin.port ? ':' + appOrigin.port : ''))
    : [],
);
const googleEnabled = Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
const sessionSeconds = 30 * 86400;
const cookieOpts = {
  httpOnly: true,
  secure,
  sameSite: 'lax' as const,
  path: '/',
};
async function current(req: any) {
  const sid = req.cookies.assist_session;
  if (!sid) return null;
  const r = await db.query('SELECT * FROM sessions WHERE id=$1', [hash(sid)]);
  if (!r.rows[0] || Number(r.rows[0].expires) < Date.now()) return null;
  const user = await userById(r.rows[0].user_id);
  return user?.demoSeeded ? null : user;
}
async function requireUser(req: any, reply: any) {
  const user = await current(req);
  if (!user) {
    reply.code(401).send(fail(req, 'signInRequired'));
    return null;
  }
  return user;
}
async function login(req: any, reply: any, user: { id: string }) {
  const sid = randomBytes(32).toString('base64url');
  const now = Date.now();
  await db.query('DELETE FROM sessions WHERE expires < $1 OR id=$2', [
    now, req.cookies.assist_session ? hash(req.cookies.assist_session) : '',
  ]);
  await db.query(
    'INSERT INTO sessions (id,user_id,expires) VALUES ($1,$2,$3)',
    [hash(sid), user.id, now + sessionSeconds * 1000],
  );
  reply.setCookie('assist_session', sid, { ...cookieOpts, maxAge: sessionSeconds });
}
app.addHook('onRequest', async (req, reply) => {
  if (
    (req.method === 'GET' || req.method === 'HEAD') &&
    localAliases.has(req.headers.host?.toLowerCase() ?? '') &&
    req.url.startsWith('/')
  ) return reply.redirect(appUrl + req.url);

  if (['POST', 'PATCH', 'DELETE', 'PUT'].includes(req.method)) {
    const origin = req.headers.origin;
    if (origin && origin !== appUrl)
      return reply.code(403).send(fail(req, 'originRejected'));
  }
});
// Tasks and note lines are written together, so their routes share one lock per user.
app.addHook('preHandler', async (req: any) => {
  if (/^\/api\/obsidian\/notes(?:[/?]|$)/.test(req.url)) {
    const d = await deviceOf(req);
    if (d) {
      req.assistRelease = await lockUser(d.user_id);
      await rememberTasks(req, d.user_id);
    }
  } else if (/^\/api\/(workspace|(tasks|notes)(?:[/?]|$))/.test(req.url) ||
      (req.method === 'DELETE' && req.url.startsWith('/api/boards/'))) {
    const u = await current(req);
    if (u) {
      req.assistRelease = await lockUser(u.id);
      await rememberTasks(req, u.id);
    }
  } else if (/^\/api\/(widgets|templates)(?:[/?]|$)/.test(req.url)) {
    // No tasks change here, so only the lock. Media stays outside it.
    const u = await current(req);
    if (u) req.assistRelease = await lockUser(u.id);
  }
});
async function rememberTasks(req: any, userId: string) {
  if (req.method !== 'GET' && req.method !== 'HEAD') req.assistBefore = { userId, tasks: await list(userId, 'tasks') };
}
// Any of these routes can change an event: directly, by a note line or with its board.
app.addHook('preSerialization', async (req: any, reply, payload: any) => {
  if (!req.assistBefore || reply.statusCode >= 400) return payload;
  const { userId, tasks } = req.assistBefore;
  if (!(await settleTies(userId, tasks)) || !payload?.id) return payload;
  // The answer itself may have changed: a note can hold both the event and what is tied to it.
  return (await get(userId, /\/notes/.test(req.url) ? 'notes' : 'tasks', payload.id)) ?? payload;
});
app.addHook('onResponse', async (req: any) => {
  req.assistRelease?.();
});
function sessionInfo(u: { name: string; email: string } | null) {
  return {
    user: u ? { name: u.name, email: u.email } : null,
    googleEnabled,
    pushKey: pushKeys?.publicKey,
  };
}
app.get('/api/session', async (req, reply) => {
  reply.header('Cache-Control', 'no-store');
  return sessionInfo(await current(req));
});
for (const mode of ['register', 'login'] as const) {
  app.post(`/api/auth/${mode}`, { bodyLimit: 4096 }, async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    const input = credentials(req.body);
    if (!input)
      return reply.code(400).send(fail(req, 'badCredentials'));
    if (mode === 'register' && [...input.password].length < minimumPasswordLength)
      return reply.code(400).send(fail(req, 'passwordTooShort', { min: minimumPasswordLength }));
    const attempt = limitPasswordRequest(req.ip, input.subject);
    if ('retryAfter' in attempt)
      return reply.header('Retry-After', attempt.retryAfter).code(429).send(fail(req, 'tooManyAttempts'));

    try {
      const profile = req.body as Record<string, unknown>;
      const name = typeof profile.name === 'string' ? profile.name.trim().slice(0, 80) : '';
      const user = mode === 'register'
        ? await createUser(input.subject, {
          email: input.email,
          name: name || input.email.split('@')[0].slice(0, 80),
          passwordHash: await hashPassword(input.password),
          lang: langOf(req),
        })
        : await userBySubject(input.subject);
      if (mode === 'register' && !user)
        return reply.code(409).send(fail(req, 'accountExists'));
      if (mode === 'login' && !await verifyPassword(input.password, user?.passwordHash))
        return reply.code(401).send(fail(req, 'wrongCredentials'));
      attempt.succeed();
      await login(req, reply, user);
      return reply.code(mode === 'register' ? 201 : 200).send(sessionInfo(user));
    } finally {
      attempt.release();
    }
  });
}
const oauthCookie = { ...cookieOpts, path: googleCallbackPath, maxAge: 600 };
const oauthClear = { ...cookieOpts, path: googleCallbackPath };
const googleResult = (result: GoogleAuthResult) => '/?google-auth=' + result;

app.get('/auth/google', async (req, reply) => {
  if (!googleEnabled)
    return reply.code(503).send(fail(req, 'googleDisabled'));
  const state = randomBytes(24).toString('base64url');
  reply.header('Cache-Control', 'no-store').setCookie('oauth_login_state', state, oauthCookie);
  return reply.redirect(authUrl(state));
});
app.get<{ Querystring: { code?: string; state?: string; error?: string } }>(googleCallbackPath, async (req, reply) => {
  reply.header('Cache-Control', 'no-store');
  const { code, state, error } = req.query;
  if (!state || state !== req.cookies.oauth_login_state) return reply.redirect(googleResult('expired'));
  reply.clearCookie('oauth_login_state', oauthClear);
  if (error === 'access_denied') return reply.redirect(googleResult('cancelled'));
  if (error || typeof code !== 'string' || !code) return reply.redirect(googleResult('failed'));

  try {
    const profile = await exchange(code);
    const user = await ensureUser(profile.subject, { name: profile.name, email: profile.email });
    await login(req, reply, user);
    return reply.redirect('/');
  } catch (e) {
    req.log.error(e);
    return reply.redirect(googleResult('failed'));
  }
});
app.post('/auth/logout', async (req: any, reply) => {
  if (req.cookies.assist_session)
    await db.query('DELETE FROM sessions WHERE id=$1', [
      hash(req.cookies.assist_session),
    ]);
  reply.clearCookie('assist_session', { path: '/' });
  return reply.redirect('/');
});
app.get('/api/workspace', async (req, reply) => {
  const u = await requireUser(req, reply);
  if (!u) return;
  return {
    boards: await boardsOf(u.id),
    tasks: await list(u.id, 'tasks'),
    notes: await list(u.id, 'notes'),
    widgets: await widgetsOf(u.id),
    templates: await templatesOf(u.id),
  };
});
const allowed: any = {
  boards: ['title', 'color', 'layout'],
  tasks: ['boardId', 'title', 'date', 'start', 'end', 'done', 'remind', 'remindBefore', 'repeat', 'eventNoteId'],
  notes: ['boardId', 'title', 'body'],
};
function clean(kind: string, b: any) {
  const result: any = {};
  for (const k of allowed[kind]) if (Object.hasOwn(b, k)) result[k] = b[k];
  return result;
}
function valid(kind: string, v: any) {
  if (typeof v.title !== 'string' || v.title.length > 500 || !v.title.trim())
    return false;
  if (
    kind === 'notes' &&
    (typeof v.body !== 'string' || v.body.length > 500000)
  )
    return false;
  if (
    kind === 'tasks' &&
    (!(v.date === null || isDate(v.date)) ||
      ![v.start, v.end].every(
        (x: any) => x === null || (Number.isInteger(x) && x >= 0 && x < 1440),
      ) ||
      typeof v.done !== 'boolean' ||
      typeof v.remind !== 'boolean' ||
      !(v.remindBefore === undefined || reminderLeads.includes(v.remindBefore)) ||
      !validRepeat(v) ||
      (v.tie && v.repeat) ||
      !(v.eventNoteId == null || (typeof v.eventNoteId === 'string' && v.eventNoteId.length <= 64)))
  )
    return false;
  return true;
}
for (const kind of ['boards', 'tasks', 'notes']) {
  app.post(`/api/${kind}`, async (req: any, reply) => {
    const u = await requireUser(req, reply);
    if (!u) return;
    const b = req.body || {};
    let record: any = {
      id: id(),
      ...(kind === 'tasks'
        ? { date: null, start: null, end: null, done: false, remind: false }
        : kind === 'notes'
          ? { body: '', revision: 1 }
          : {}),
      ...clean(kind, b),
    };
    if (kind === 'tasks') record = await applyTie(u.id, null, record, b.tie);
    if (!record || !valid(kind, record))
      return reply.code(400).send(fail(req, 'invalidData'));
    if (kind !== 'boards' && !(await get(u.id, 'boards', record.boardId)))
      return reply.code(404).send(fail(req, 'boardNotFound'));
    if (kind === 'tasks') record = silencePast(null, settleSeries(null, record), u.timeZone);
    if (kind === 'boards') record.order = Date.now();
    const sync = kind === 'notes' ? await prepareNote(u.id, record) : undefined;
    if (sync) record.body = sync.body;
    await put(u.id, kind, record);
    await sync?.apply();
    return record;
  });
  app.patch(`/api/${kind}/:id`, async (req: any, reply) => {
    const u = await requireUser(req, reply);
    if (!u) return;
    const old = await get(u.id, kind, req.params.id);
    if (!old) return reply.code(404).send(fail(req, 'recordNotFound'));
    if (kind === 'tasks' && req.body?.occurrence !== undefined) {
      const patched = patchOccurrence(old, req.body);
      if (!patched || !valid(kind, { ...patched.occurrence, repeat: null }))
        return reply.code(400).send(fail(req, 'invalidData'));
      const next = silencePast(old, patched.record, u.timeZone);
      await put(u.id, kind, next);
      return next;
    }
    let record = { ...old, ...clean(kind, req.body || {}) };
    if (kind === 'tasks') record = await applyTie(u.id, old, record, req.body?.tie);
    if (!record) return reply.code(400).send(fail(req, 'invalidData'));
    // A task dragged to its first time reminds by default. Note tasks have their own rule in `syncTask`.
    if (kind === 'tasks' && !old.noteId && old.start === null && record.start !== null && req.body?.remind === undefined) {
      record.remind = true;
      record.remindBefore ??= defaultLead(record.start, record.end);
    }
    if (!valid(kind, record))
      return reply.code(400).send(fail(req, 'invalidData'));
    if (kind !== 'boards' && !(await get(u.id, 'boards', record.boardId)))
      return reply.code(404).send(fail(req, 'boardNotFound'));
    if (kind === 'notes') {
      if (
        req.body?.revision !== undefined &&
        req.body.revision !== old.revision
      )
        return reply.code(409).send({ ...fail(req, 'changed'), note: old });
      record.revision = (old.revision || 0) + 1;
    }
    if (kind === 'notes') {
      const sync = await prepareNote(u.id, record, old);
      record.body = sync.body;
      if (!(await comparePut(u.id, kind, old.id, old, record)))
        return reply
          .code(409)
          .send({ ...fail(req, 'changed'), note: await get(u.id, kind, old.id) });
      await sync.apply();
    } else {
      if (kind === 'tasks') record = silencePast(old, settleSeries(old, record), u.timeZone);
      await put(u.id, kind, record);
    }
    return kind === 'tasks' ? syncTask(u.id, old, record, req.body?.remind !== undefined) : record;
  });
  app.delete(`/api/${kind}/:id`, async (req: any, reply) => {
    const u = await requireUser(req, reply);
    if (!u) return;
    const old = await get(u.id, kind, req.params.id);
    if (!old) return reply.code(404).send(fail(req, 'recordNotFound'));
    if (kind === 'boards' && old.id === HOME_BOARD)
      return reply.code(400).send(fail(req, 'invalidData'));
    if (kind === 'tasks' && req.query?.occurrence !== undefined) {
      if (!isOccurrence(old, req.query.occurrence))
        return reply.code(400).send(fail(req, 'invalidData'));
      const record = withChange(old, req.query.occurrence, { skip: true });
      await put(u.id, kind, record);
      return record;
    }
    if (kind === 'tasks') await unlinkTask(u.id, old);
    if (kind === 'notes') await dropNoteTasks(u.id, old.id);
    if (kind === 'boards') {
      await dropBoardLinks(u.id, old.id);
      await dropBoardWidgets(u.id, old.id);
      for (const k of ['tasks', 'notes'])
        for (const x of await list(u.id, k))
          if (x.boardId === old.id) await remove(u.id, k, x.id);
    }
    await remove(u.id, kind, old.id);
    return {};
  });
}
registerWidgets(app, requireUser);
registerWeather(app, requireUser);
await app.register(mediaRoutes(requireUser));
app.patch('/api/preferences', async (req: any, reply) => {
  const u = await requireUser(req, reply);
  if (!u) return;
  try {
    new Intl.DateTimeFormat('en', { timeZone: req.body?.timeZone });
  } catch {
    return reply.code(400).send(fail(req, 'invalidTimeZone'));
  }
  u.timeZone = req.body.timeZone;
  if (isLang(req.body.lang)) u.lang = req.body.lang;
  await saveUser(u.id, u);
  return {};
});
app.post('/api/push', async (req: any, reply) => {
  const u = await requireUser(req, reply);
  if (!u) return;
  const s = req.body;
  if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth)
    return reply.code(400).send(fail(req, 'invalidSubscription'));
  try {
    const endpoint = new URL(s.endpoint);
    if (
      endpoint.protocol !== 'https:' ||
      ![
        'fcm.googleapis.com',
        'updates.push.services.mozilla.com',
        'web.push.apple.com',
        'notify.windows.com',
      ].some(
        (host) =>
          endpoint.hostname === host || endpoint.hostname.endsWith('.' + host),
      )
    )
      throw new Error();
  } catch {
    return reply.code(400).send(fail(req, 'invalidPushEndpoint'));
  }
  await subscribe(u.id, s, u.timeZone);
  return {};
});
app.delete('/api/push', async (req: any, reply) => {
  const u = await requireUser(req, reply);
  if (!u) return;
  if (typeof req.body?.endpoint !== 'string')
    return reply.code(400).send(fail(req, 'invalidSubscription'));
  await unsubscribe(u.id, req.body.endpoint);
  return {};
});
app.post('/api/obsidian/pair', async (req: any, reply) => {
  const u = await requireUser(req, reply);
  if (!u) return;
  const b = await get(u.id, 'boards', req.body?.boardId);
  if (!b) return reply.code(404).send(fail(req, 'boardNotFound'));
  const code = randomBytes(6).toString('hex').toUpperCase();
  await db.query(
    'INSERT INTO pair_codes (code,user_id,board_id,expires) VALUES ($1,$2,$3,$4)',
    [hash(code), u.id, b.id, Date.now() + 600000],
  );
  return { code };
});
app.post('/api/obsidian/claim', async (req: any, reply) => {
  const code = String(req.body?.code || '').toUpperCase();
  const r = await db.query('DELETE FROM pair_codes WHERE code=$1 RETURNING *', [
    hash(code),
  ]);
  const p = r.rows[0];
  if (!p || Number(p.expires) < Date.now())
    return reply.code(400).send(fail(req, 'invalidPairCode'));
  const token = randomBytes(32).toString('base64url');
  await db.query(
    'INSERT INTO devices (token,user_id,board_id) VALUES ($1,$2,$3)',
    [hash(token), p.user_id, p.board_id],
  );
  return { token, boardId: p.board_id };
});
async function deviceOf(req: any) {
  const token = String(req.headers.authorization || '').replace(/^Bearer /, '');
  const r = await db.query('SELECT * FROM devices WHERE token=$1', [
    hash(token),
  ]);
  return r.rows[0];
}
async function device(req: any, reply: any) {
  const row = await deviceOf(req);
  if (!row) {
    reply.code(401).send(fail(req, 'deviceNotConfirmed'));
    return null;
  }
  return row;
}
app.get('/api/obsidian/notes', async (req, reply) => {
  const d = await device(req, reply);
  if (!d) return;
  return {
    notes: (await list(d.user_id, 'notes')).filter(
      (n: any) => n.boardId === d.board_id,
    ),
  };
});
app.post('/api/obsidian/notes', async (req: any, reply) => {
  const d = await device(req, reply);
  if (!d) return;
  const n = {
    id: id(),
    boardId: d.board_id,
    title: req.body?.title,
    body: req.body?.body,
    revision: 1,
  };
  if (!valid('notes', n))
    return reply.code(400).send(fail(req, 'invalidNote'));
  const sync = await prepareNote(d.user_id, n);
  n.body = sync.body;
  await put(d.user_id, 'notes', n);
  await sync.apply();
  return n;
});
app.patch('/api/obsidian/notes/:id', async (req: any, reply) => {
  const d = await device(req, reply);
  if (!d) return;
  const n = await get(d.user_id, 'notes', req.params.id);
  if (!n || n.boardId !== d.board_id)
    return reply.code(404).send(fail(req, 'recordNotFound'));
  if (n.revision !== req.body?.revision)
    return reply.code(409).send({ ...fail(req, 'changed'), note: n });
  const updated = {
    ...n,
    title: req.body.title,
    body: req.body.body,
    revision: n.revision + 1,
  };
  if (!valid('notes', updated))
    return reply.code(400).send(fail(req, 'invalidNote'));
  const sync = await prepareNote(d.user_id, updated, n);
  updated.body = sync.body;
  if (!(await comparePut(d.user_id, 'notes', n.id, n, updated)))
    return reply
      .code(409)
      .send({ ...fail(req, 'changed'), note: await get(d.user_id, 'notes', n.id) });
  await sync.apply();
  return updated;
});
app.delete('/api/obsidian/notes/:id', async (req: any, reply) => {
  const d = await device(req, reply);
  if (!d) return;
  const n = await get(d.user_id, 'notes', req.params.id);
  if (!n || n.boardId !== d.board_id)
    return reply.code(404).send(fail(req, 'recordNotFound'));
  if (Number(req.query?.revision) !== n.revision)
    return reply.code(409).send({ ...fail(req, 'changed'), note: n });
  if (!(await compareRemove(d.user_id, 'notes', n.id, n)))
    return reply
      .code(409)
      .send({ ...fail(req, 'changed'), note: await get(d.user_id, 'notes', n.id) });
  await dropNoteTasks(d.user_id, n.id);
  return {};
});
const dist = resolve('dist/client');
if (existsSync(dist)) {
  await app.register(fastifyStatic, { root: dist });
  app.setNotFoundHandler((req, reply) =>
    req.url.startsWith('/api/')
      ? reply.code(404).send(fail(req, 'recordNotFound'))
      : reply.sendFile('index.html'),
  );
}
startWorker();
startBackups();
await app.listen({
  host: process.env.HOST || (process.env.NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1'),
  port: Number(process.env.PORT || 3000),
});
// Shutdown: close the server, then checkpoint and close the database. A second signal forces the exit.
let shuttingDown = false;
function shutdown(signal: string) {
  if (shuttingDown) process.exit(1);
  shuttingDown = true;
  app.log.info(`${signal}: shutting down`);
  app
    .close()
    .catch((error) => {
      app.log.error(error);
      process.exitCode = 1;
    })
    .then(() => closeStore())
    .catch((error) => {
      app.log.error(error);
      process.exitCode = 1;
    })
    .finally(() => process.exit());
}
const signals = ['SIGINT', 'SIGTERM', 'SIGHUP', ...(process.platform === 'win32' ? ['SIGBREAK'] : [])];
for (const signal of signals) process.on(signal, () => shutdown(signal));
function crash(error: unknown) {
  app.log.error(error);
  void Promise.race([closeStore(), new Promise((done) => setTimeout(done, 3000).unref())]).finally(() => process.exit(1));
}
process.on('uncaughtException', crash);
process.on('unhandledRejection', crash);
