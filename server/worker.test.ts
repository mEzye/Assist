import { afterEach, describe, expect, it, vi } from 'vitest';
import { dueReminders, marks, silencePast } from './worker';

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

describe('an edit that puts a reminder in the past', () => {
  afterEach(() => vi.useRealTimers());
  const at = (time: string) => vi.useFakeTimers({ now: new Date(time) });
  const due = (stored: any, minutes = 720) => days(stored, minutes);

  it.each([
    ['a new task', null, task()],
    ['a new time of a series', send(task({ repeat: daily })), { ...send(task({ repeat: daily })), start: 600 }],
    ['a reminder turned on', task({ repeat: daily, remind: false }), task({ repeat: daily })],
    ['a series that ends', send(task({ repeat: daily })), { ...send(task({ repeat: daily })), repeat: null }],
  ])('does not send it: %s', (_name, old, edited) => {
    at('2026-12-25T12:00:00Z');
    expect(due(edited)).not.toEqual([]);
    const stored = silencePast(old, edited);
    expect(due(stored)).toEqual([]);
    if (stored.repeat) expect(dueReminders(stored, '2026-12-26', 720).map(({ item }) => item.date)).toEqual(['2026-12-26']);
  });

  it('keeps one that was waiting already or comes later in the time zone of the user', () => {
    at('2026-12-25T08:30:00Z');
    expect(due(silencePast(task(), task({ title: 'Vitamins' })))).toEqual(['2026-12-24']);
    // 10:00 has passed in Kyiv and not in UTC.
    const later = task({ date: today, start: 600 });
    expect(due(silencePast(null, later, 'Europe/Kyiv'))).toEqual([]);
    expect(due(silencePast(null, later, 'UTC'))).toEqual([today]);
  });
});
