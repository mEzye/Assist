import { afterEach, describe, expect, it, vi } from 'vitest';
import { dueReminders, marks, reminderBody, silencePast } from './worker';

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

describe('a reminder ahead of time', () => {
  afterEach(() => vi.useRealTimers());
  const lead = (extra = {}) => task({ date: today, start: 615, remindBefore: 15, ...extra });

  it('is due inside the lead time, not before it', () => {
    expect(days(lead(), 599)).toEqual([]);
    expect(days(lead(), 600)).toEqual([today]);
    expect(reminderBody('en', lead(), today, 600)).toBe('10:15 Pills');
    expect(reminderBody('en', lead(), today, 615)).toBe('Pills');
    expect(reminderBody('uk', lead(), today, 600, [{ title: 'A' }, { title: 'B' }])).toBe('10:15 Pills\nНе зроблено: A, B');
  });

  it('of one day reaches across midnight, once per occurrence', () => {
    const stored = task({ repeat: daily, date: '2026-12-26', remindBefore: 1440 });
    expect(days(stored, 539)).toEqual([]);
    expect(days(stored, 540)).toEqual(['2026-12-26']);
    expect(days(send(stored), 700)).toEqual([]);
    expect(reminderBody('uk', { ...stored, date: '2026-12-26' }, today, 540)).toBe('завтра 09:00 Pills');
  });

  it('is still sent after an edit inside its lead time, and silenced once the start has passed', () => {
    vi.useFakeTimers({ now: new Date('2026-12-25T10:05:00Z') });
    expect(days(silencePast(null, lead()), 605)).toEqual([today]);
    expect(days(silencePast(null, lead({ start: 600 })), 605)).toEqual([]);
  });
});
