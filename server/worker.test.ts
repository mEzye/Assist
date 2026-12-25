import { describe, expect, it } from 'vitest';
import { dueReminders, marks } from './worker';

const daily = { unit: 'day', every: 1, days: null, until: null };
const task = (extra = {}) => ({
  id: 'a', title: 'Pills', date: '2026-12-24', start: 540, end: null, done: false, remind: true, ...extra,
});
const today = '2026-12-25';
const days = (stored: any, minutes = 600) => dueReminders(stored, today, minutes).map(({ item }) => item.date);
/** The task after everything due was sent to one subscription. */
const send = (stored: any, day = today) => dueReminders(stored, day, 600)
  .reduce((record, { due }) => ({ ...record, ...marks(record, due, true, ['s'], day) }), stored);

describe('reminders', () => {
  it('sends each occurrence once, never for a future, finished or skipped one', () => {
    const stored = task({ repeat: daily });
    expect(days(stored)).toEqual(['2026-12-24', today]);
    expect(days(stored, 539)).toEqual(['2026-12-24']);
    expect(days(task({ repeat: daily, changes: { '2026-12-24': { done: true }, [today]: { skip: true } } }))).toEqual([]);
    const sent = send(stored);
    expect(days(sent)).toEqual([]);
    expect(dueReminders(sent, '2026-12-26', 600).map(({ item }) => item.date)).toEqual(['2026-12-26']);
  });

  it('does not repeat a sent reminder when the task starts repeating', () => {
    const plain = send(task(), '2026-12-24');
    expect(days(plain)).toEqual([]);
    expect(days({ ...plain, repeat: daily })).toEqual([today]);
    // Not after the next one is sent either.
    expect(days(send({ ...plain, repeat: daily }))).toEqual([]);
  });
});
