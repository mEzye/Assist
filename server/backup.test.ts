import { cpSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, expect, it, vi } from 'vitest';

const root = mkdtempSync(join(tmpdir(), 'assist-backup-'));
afterAll(() => rmSync(root, { recursive: true, force: true }));

async function openData(name: string) {
  vi.resetModules();
  vi.stubEnv('ASSIST_DATA_DIR', join(root, name));
  for (const key of ['DATABASE_URL', 'APP_SECRET', 'ASSIST_MEDIA_DIR', 'VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY']) vi.stubEnv(key, '');
  return { store: await import('./store'), backup: await import('./backup'), keys: (await import('./pushKeys')).pushKeys };
}

it('makes a copy a new data folder can be restored from', async () => {
  const folder = join(root, 'copies');
  const first = await openData('data');
  await first.store.init();
  await first.store.put('user', 'notes', { id: 'n', title: 'Гітара' });
  const pictures = join(root, 'data', 'media', 'user');
  mkdirSync(pictures, { recursive: true });
  writeFileSync(join(pictures, 'one'), 'picture');
  await first.backup.backUp(folder, '2026-12-30');
  await first.store.put('user', 'notes', { id: 'n', title: 'later' });
  await first.backup.backUp(folder, '2026-12-30');
  await first.backup.backUp(folder, '2026-12-31');
  await first.store.closeStore();
  expect(readdirSync(folder)).toEqual(['2026-12-30', '2026-12-31']);
  // The second day links the picture of the first one.
  expect(statSync(join(folder, '2026-12-31', 'media', 'user', 'one')).nlink).toBe(2);

  const copy = join(folder, '2026-12-30');
  cpSync(copy, join(root, 'restored'), { recursive: true });
  const second = await openData('restored');
  await second.backup.restoreRows(copy);
  expect(await second.store.list('user', 'notes')).toEqual([{ id: 'n', title: 'Гітара' }]);
  expect(second.keys).toEqual(first.keys);
  expect(readFileSync(join(root, 'restored', 'media', 'user', 'one'), 'utf8')).toBe('picture');
  await second.store.closeStore();
}, 150_000);
