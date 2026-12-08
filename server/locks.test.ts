import { describe, expect, it } from 'vitest';
import { lockUser } from './locks';

const flush = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };

describe('lockUser', () => {
  it('makes later callers for the same user wait until the lock is released, in order', async () => {
    const order: string[] = [];
    const first = await lockUser('serial');
    const second = lockUser('serial').then((release) => { order.push('second'); return release; });
    const third = lockUser('serial').then((release) => { order.push('third'); return release; });
    await flush();
    expect(order).toEqual([]);

    first();
    (await second)();
    (await third)();
    expect(order).toEqual(['second', 'third']);
  });

  it('does not block other users', async () => {
    const a = await lockUser('a');
    const b = await lockUser('b');
    a(); b();
  });

  it('can be re-acquired after everyone released', async () => {
    (await lockUser('again'))();
    (await lockUser('again'))();
  });
});
