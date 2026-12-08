import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// Point the store at a throwaway PGlite directory before it is imported; the real .data is never touched.
const dataDir = mkdtempSync(join(tmpdir(), 'assist-store-test-'));
let store: typeof import('./store');

beforeAll(async () => {
  delete process.env.DATABASE_URL;
  delete process.env.APP_SECRET;
  process.env.ASSIST_DATA_DIR = dataDir;
  store = await import('./store');
  await store.init();
}, 30_000);

afterAll(async () => {
  await store.closeStore();
  rmSync(dataDir, { recursive: true, force: true });
});

describe('seal / open', () => {
  it('round-trips JSON values', () => {
    const value = { a: [1, 'два', null], nested: { ok: true } };
    expect(store.open(store.seal(value))).toEqual(value);
  });

  it('encrypts with a fresh IV each time', () => {
    expect(store.seal({ a: 1 })).not.toBe(store.seal({ a: 1 }));
  });

  it('rejects tampered or truncated ciphertext', () => {
    const sealed = store.seal({ secret: 'value' });
    const bytes = Buffer.from(sealed, 'base64url');
    bytes[bytes.length - 1] ^= 1;
    expect(() => store.open(bytes.toString('base64url'))).toThrow();
    expect(() => store.open(sealed.slice(0, 20))).toThrow();
  });
});

describe('records', () => {
  it('stores records encrypted at rest', async () => {
    await store.put('enc', 'notes', { id: 'n', body: 'plaintext-marker' });
    const row = await store.db.query('SELECT data FROM records WHERE user_id=$1', ['enc']);
    expect(row.rows[0].data).not.toContain('plaintext-marker');
  });

  it('put inserts then updates in place; get and list return the stored fields', async () => {
    await store.put('u1', 'tasks', { id: 't1', title: 'a' });
    await store.put('u1', 'tasks', { id: 't1', title: 'b' });
    expect(await store.get('u1', 'tasks', 't1')).toEqual({ id: 't1', title: 'b' });
    expect(await store.list('u1', 'tasks')).toEqual([{ id: 't1', title: 'b' }]);
    expect(await store.get('u1', 'tasks', 'missing')).toBeNull();
  });

  it('isolates records by user and kind', async () => {
    await store.put('iso-a', 'tasks', { id: 'x', title: 'mine' });
    await store.put('iso-b', 'tasks', { id: 'y', title: 'theirs' });
    await store.put('iso-a', 'notes', { id: 'z', title: 'note' });
    expect(await store.list('iso-a', 'tasks')).toEqual([{ id: 'x', title: 'mine' }]);
    expect(await store.get('iso-b', 'tasks', 'x')).toBeNull();
    expect(await store.get('iso-a', 'tasks', 'z')).toBeNull();

    await store.remove('iso-b', 'tasks', 'x'); // another user's id: no effect
    expect(await store.get('iso-a', 'tasks', 'x')).not.toBeNull();
    await store.remove('iso-a', 'tasks', 'x');
    expect(await store.get('iso-a', 'tasks', 'x')).toBeNull();
    expect(await store.get('iso-b', 'tasks', 'y')).not.toBeNull();
  });
});

describe('compare-and-swap', () => {
  const seed = async (uid: string) => {
    const old = { id: 't-' + uid, title: 'v1' };
    await store.put(uid, 'tasks', old);
    return old;
  };

  it('comparePut applies when the caller saw the current value', async () => {
    const old = await seed('cas1');
    expect(await store.comparePut('cas1', 'tasks', old.id, old, { ...old, title: 'v2' })).toBe(true);
    expect(await store.get('cas1', 'tasks', old.id)).toEqual({ ...old, title: 'v2' });
  });

  it('comparePut refuses a stale value and leaves the record unchanged', async () => {
    const old = await seed('cas2');
    const changed = { ...old, title: 'changed elsewhere' };
    await store.put('cas2', 'tasks', changed);
    expect(await store.comparePut('cas2', 'tasks', old.id, old, { ...old, title: 'v2' })).toBe(false);
    expect(await store.get('cas2', 'tasks', old.id)).toEqual(changed);
  });

  it('comparePut and compareRemove return false for a missing record', async () => {
    expect(await store.comparePut('cas3', 'tasks', 'nope', { id: 'nope' }, { id: 'nope', title: 'x' })).toBe(false);
    expect(await store.compareRemove('cas3', 'tasks', 'nope', { id: 'nope' })).toBe(false);
  });

  it('compareRemove deletes only when the value still matches', async () => {
    const old = await seed('cas4');
    const changed = { ...old, title: 'changed elsewhere' };
    await store.put('cas4', 'tasks', changed);
    expect(await store.compareRemove('cas4', 'tasks', old.id, old)).toBe(false);
    expect(await store.get('cas4', 'tasks', old.id)).toEqual(changed);
    expect(await store.compareRemove('cas4', 'tasks', old.id, changed)).toBe(true);
    expect(await store.get('cas4', 'tasks', old.id)).toBeNull();
  });

  it('cannot reach records of another user', async () => {
    const mine = await seed('cas5');
    expect(await store.compareRemove('cas6', 'tasks', mine.id, mine)).toBe(false);
    expect(await store.comparePut('cas6', 'tasks', mine.id, mine, { ...mine, title: 'hijack' })).toBe(false);
    expect(await store.get('cas5', 'tasks', mine.id)).toEqual(mine);
  });

  it('lets two users store a record with the same id', async () => {
    await store.put('dup-a', 'subscriptions', { id: 'same', v: 1 });
    await store.put('dup-b', 'subscriptions', { id: 'same', v: 2 });
    expect(await store.get('dup-a', 'subscriptions', 'same')).toEqual({ id: 'same', v: 1 });
    expect(await store.get('dup-b', 'subscriptions', 'same')).toEqual({ id: 'same', v: 2 });
  });
});

describe('ensureUser', () => {
  it('creates one user with a default board, even when called concurrently for the same subject', async () => {
    const [a, b] = await Promise.all([
      store.ensureUser('subject-1', { name: 'N' }),
      store.ensureUser('subject-1', { name: 'N' }),
    ]);
    expect(a!.id).toBe(b!.id);
    expect(await store.list(a!.id, 'boards')).toHaveLength(1);
    expect((await store.userById(a!.id))!).toMatchObject({ name: 'N' });
  });

  it('keeps different subjects as different users', async () => {
    const a = await store.ensureUser('subject-2', {});
    const b = await store.ensureUser('subject-3', {});
    expect(a!.id).not.toBe(b!.id);
  });
});
