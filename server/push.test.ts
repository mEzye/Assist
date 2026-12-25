import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { dueReminders as Due } from './worker';

// Point the store at a throwaway PGlite directory before it is imported; the real .data is never touched.
const dataDir = mkdtempSync(join(tmpdir(), 'assist-push-test-'));
let store: typeof import('./store');
let push: typeof import('./push');
let dueReminders: typeof Due;

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  delete process.env.APP_SECRET;
  process.env.ASSIST_DATA_DIR = dataDir;
  store = await import('./store');
  push = await import('./push');
  ({ dueReminders } = await import('./worker'));
  await store.init();
}, 30_000);

afterAll(async () => {
  await store.closeStore();
  rmSync(dataDir, { recursive: true, force: true });
});

const browser = (name: string) => ({ endpoint: `https://fcm.googleapis.com/${name}` });
const endpoints = async (user: string) =>
  (await store.list(user, 'subscriptions')).map((entry) => entry.subscription.endpoint).sort();

it('removes only the named subscription of that user, and repeating it is harmless', async () => {
  await push.subscribe('a', browser('phone'));
  await push.subscribe('a', browser('laptop'));
  await push.subscribe('b', browser('phone'));
  await push.unsubscribe('a', browser('phone').endpoint);
  await push.unsubscribe('a', browser('phone').endpoint);
  expect(await endpoints('a')).toEqual([browser('laptop').endpoint]);
  expect(await endpoints('b')).toEqual([browser('phone').endpoint]);
});

it('does not send what came due while notifications were off', async () => {
  const task = { id: 't', title: 'Old', date: '2020-01-01', start: 60, remind: true, done: false };
  await push.subscribe('c', browser('one'));
  await push.unsubscribe('c', browser('one').endpoint);
  await store.put('c', 'tasks', task);
  await push.subscribe('c', browser('one'));
  expect(dueReminders(await store.get('c', 'tasks', 't'), '2026-01-01', 0)).toEqual([]);
});
