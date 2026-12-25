import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'assist-ties-'));
let store: typeof import('./store');
let ties: typeof import('./ties');

beforeAll(async () => {
  vi.stubEnv('ASSIST_DATA_DIR', dir);
  store = await import('./store');
  ties = await import('./ties');
  await store.init();
}, 60_000);
afterAll(async () => {
  await store.closeStore();
  rmSync(dir, { recursive: true, force: true });
});

const task = (id: string, extra = {}) =>
  ({ id, title: id, date: null as string | null, start: null as number | null, end: null as number | null, done: false, remind: false, ...extra });
const before = (taskId: string, occurrence: string | null = null) => ({ taskId, occurrence, when: 'before' });

describe('applyTie', () => {
  it('takes the date from the event and refuses what cannot be an event', async () => {
    await store.put('a', 'tasks', task('sync', { date: '2099-03-02', start: 600, end: 660 }));
    await store.put('a', 'tasks', task('gym', { date: '2099-03-02', repeat: { unit: 'week', every: 1, days: null, until: null } }));
    await store.put('a', 'tasks', task('tied', { date: '2099-03-02', tie: before('sync') }));
    const apply = (tie: unknown) => ties.applyTie('a', null, task('new'), tie);
    expect(await apply({ taskId: 'sync', when: 'after' })).toMatchObject({ date: '2099-03-02', start: 660, end: null });
    expect(await apply(before('gym', '2099-03-09'))).toMatchObject({ date: '2099-03-09', tie: { occurrence: '2099-03-09' } });
    expect(await apply(before('gym', '2099-03-10'))).toBeNull();
    expect(await apply(before('tied'))).toBeNull();
    expect(await apply(before('new'))).toBeNull();
    expect(await apply(before('missing'))).toBeNull();
  });

  it('keeps an untouched link, and gives a task its own date once it is moved by hand', async () => {
    const old = task('slides', { date: '2099-03-02', tie: before('sync') });
    expect((await ties.applyTie('a', old, { ...old, title: 'Slides' }, undefined)).tie).toEqual(before('sync'));
    expect((await ties.applyTie('a', old, { ...old, date: '2099-03-01' }, undefined)).tie).toMatchObject({ own: true });
    expect((await ties.applyTie('a', old, { ...old, date: null }, undefined)).tie).toBeNull();
  });
});

describe('settleTies', () => {
  it('moves the open tasks of a moved event, leaves done ones, and lets all go when it is deleted', async () => {
    const event = task('trip', { date: '2099-04-01' });
    const tied = [task('pack', { date: event.date, tie: before('trip') }), task('visa', { date: event.date, done: true, tie: before('trip') })];
    for (const item of [event, ...tied]) await store.put('s', 'tasks', item);
    const settle = async (change: () => Promise<unknown>) => {
      const old = await store.list('s', 'tasks');
      await change();
      await ties.settleTies('s', old);
      return Promise.all(tied.map(({ id }) => store.get('s', 'tasks', id)));
    };
    expect(await settle(() => store.put('s', 'tasks', { ...event, date: '2099-04-08' })))
      .toMatchObject([{ date: '2099-04-08' }, { date: '2099-04-01' }]);
    expect(await settle(() => store.remove('s', 'tasks', 'trip')))
      .toMatchObject([{ date: '2099-04-08', tie: { gone: 'trip' } }, { date: '2099-04-01', tie: { gone: 'trip' } }]);
  });
});
