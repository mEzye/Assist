import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Own throwaway database (separate from store.test.ts) so the old schema can be recreated.
const dataDir = mkdtempSync(join(tmpdir(), 'assist-migration-test-'));
let store: typeof import('./store');

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  delete process.env.APP_SECRET;
  process.env.ASSIST_DATA_DIR = dataDir;
  store = await import('./store');
  await store.init();
  // Recreate the legacy layout: records.id as the sole primary key, with one existing row.
  await store.db.query('DROP TABLE records');
  await store.db.query('CREATE TABLE records (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL)');
  await store.db.query('INSERT INTO records (id,user_id,kind,data) VALUES ($1,$2,$3,$4)', ['same', 'old-user', 'tasks', store.seal({ v: 1 })]);
}, 30_000);

afterAll(async () => {
  await store.closeStore();
  rmSync(dataDir, { recursive: true, force: true });
});

describe('migrateRecordsKey', () => {
  it('upgrades a legacy records table: data survives, ids become per-user, and re-running is harmless', async () => {
    await expect(store.put('new-user', 'tasks', { id: 'same', v: 2 })).rejects.toThrow(); // legacy key still global

    await store.migrateRecordsKey();
    await store.migrateRecordsKey();

    expect(await store.get('old-user', 'tasks', 'same')).toEqual({ id: 'same', v: 1 });
    await store.put('new-user', 'tasks', { id: 'same', v: 2 });
    expect(await store.get('new-user', 'tasks', 'same')).toEqual({ id: 'same', v: 2 });
    expect(await store.get('old-user', 'tasks', 'same')).toEqual({ id: 'same', v: 1 });
  });
});
