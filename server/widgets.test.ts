import Fastify, { type FastifyInstance } from 'fastify';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'assist-widgets-'));
let store: typeof import('./store');
let widgets: typeof import('./widgets');
let app: FastifyInstance;

beforeAll(async () => {
  vi.stubEnv('ASSIST_DATA_DIR', dir);
  vi.stubEnv('ASSIST_MEDIA_DIR', join(dir, 'media'));
  store = await import('./store');
  widgets = await import('./widgets');
  const { mediaRoutes } = await import('./media');
  await store.init();
  // The session is replaced by a header; everything after it is the real code.
  const requireUser = async (req: any) => ({ id: req.headers['x-user'] as string });
  app = Fastify();
  widgets.registerWidgets(app, requireUser);
  await app.register(mediaRoutes(requireUser));
  for (const user of ['a', 'b']) await store.put(user, 'boards', { id: 'board', title: 'B' });
}, 60_000);
afterAll(async () => {
  await app.close();
  await store.closeStore();
  rmSync(dir, { recursive: true, force: true });
});

const png = Buffer.from('\x89PNG\r\n\x1a\nrest', 'latin1');
const call = (user: string, method: 'GET' | 'POST' | 'PATCH' | 'DELETE', url: string, payload?: object) =>
  app.inject({ method, url, payload, headers: { 'x-user': user } });
const upload = (user: string, payload: Buffer) =>
  app.inject({ method: 'POST', url: '/api/media', payload, headers: { 'x-user': user, 'content-type': 'image/png' } });
const files = (user: string) => readdirSync(join(dir, 'media', user));
const image = async (user: string) => {
  const small = (await upload(user, png)).json().id;
  const large = (await upload(user, png)).json().id;
  return { small, large, width: 10, height: 20 };
};
const pictures = async (user: string) =>
  (await call(user, 'POST', '/api/widgets', { boardId: 'board', template: 'pictures' })).json().id as string;

describe('widgets', () => {
  it('keeps the widget, items and files of one user from another', async () => {
    const widget = await pictures('a');
    const photo = await image('a');
    const item = (await call('a', 'POST', `/api/widgets/${widget}/items`, { data: { photo } })).json();
    expect((await call('b', 'GET', `/api/widgets/${widget}/items`)).statusCode).toBe(404);
    expect((await call('b', 'PATCH', `/api/widgets/${widget}`, { title: 'x' })).statusCode).toBe(404);
    expect((await call('b', 'DELETE', `/api/widgets/${widget}/items/${item.id}`)).statusCode).toBe(404);
    expect((await call('b', 'GET', `/api/media/${photo.small}`)).statusCode).toBe(404);
    const own = await pictures('b');
    expect((await call('b', 'POST', `/api/widgets/${own}/items`, { data: { photo } })).statusCode).toBe(400);
    expect(files('a')).toContain(photo.small);
  });

  it('keeps the other values on PATCH and deletes only the replaced files', async () => {
    const widget = await pictures('a');
    const url = `/api/widgets/${widget}/items`;
    const photo = await image('a');
    const item = (await call('a', 'POST', url, { data: { photo, caption: 'one' } })).json();
    const renamed = (await call('a', 'PATCH', `${url}/${item.id}`, { data: { caption: 'two' } })).json();
    expect(renamed).toEqual({ ...item, data: { photo, caption: 'two' } });
    expect(files('a')).toContain(photo.large);
    const cleared = (await call('a', 'PATCH', `${url}/${item.id}`, { data: { photo: null } })).json();
    expect(cleared.data).toEqual({ caption: 'two' });
    expect(files('a')).not.toContain(photo.large);
    expect((await call('a', 'PATCH', `${url}/${item.id}`, { data: { caption: null } })).statusCode).toBe(400);
  });

  it('removes items and files with a widget and with its board', async () => {
    await store.put('d', 'boards', { id: 'board', title: 'B' });
    const first = await pictures('d');
    const second = await pictures('d');
    for (const widget of [first, second])
      await call('d', 'POST', `/api/widgets/${widget}/items`, { data: { photo: await image('d') } });
    await call('d', 'DELETE', `/api/widgets/${first}`);
    expect(await store.list('d', 'items:' + first)).toEqual([]);
    expect(files('d')).toHaveLength(2);
    await widgets.dropBoardWidgets('d', 'board');
    expect(await store.list('d', 'widgets')).toEqual([]);
    expect(await store.list('d', 'items:' + second)).toEqual([]);
    expect(files('d')).toHaveLength(0);
  });

  it('gives the covers and text lengths of the entries, only to their user', async () => {
    await store.put('e', 'boards', { id: 'board', title: 'B' });
    const widget = await pictures('e');
    const ideas = (await call('e', 'POST', '/api/widgets', { boardId: 'board', template: 'ideas' })).json().id;
    await call('e', 'POST', `/api/widgets/${ideas}/items`, { order: 2, data: { text: 'abc' } });
    await call('e', 'POST', `/api/widgets/${ideas}/items`, { order: 1, data: { text: 'x'.repeat(300) } });
    const small: string[] = [];
    for (const order of [5, 4, 3, 2, 1]) {
      const photo = await image('e');
      small[order - 1] = photo.small;
      await call('e', 'POST', `/api/widgets/${widget}/items`, { order, data: { photo } });
    }
    expect((await call('e', 'GET', '/api/board-covers')).json()).toEqual({
      covers: { [widget]: small.slice(0, 4) },
      entries: { [widget]: [0, 0, 0, 0, 0], [ideas]: [120, 3] },
    });
    expect((await call('b', 'GET', '/api/board-covers')).json().covers[widget]).toBeUndefined();
  });

  it('refuses what is not a picture and ids that are paths', async () => {
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>');
    expect((await upload('a', svg)).statusCode).toBe(400);
    writeFileSync(join(dir, 'outside'), png);
    expect((await call('a', 'GET', '/api/media/..%2F..%2Foutside')).statusCode).toBe(404);
  });
});
