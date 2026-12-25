import { afterEach, describe, expect, it, vi } from 'vitest';
import { occurrencesOn } from '../shared/recurrence';
import { patchOccurrence, settleSeries } from './repeat';

const weekly = { unit: 'week', every: 1, days: null, until: null };
// 2026-12-25 is a Friday.
const series = (extra = {}) => ({
  title: 'Class', date: '2026-12-25', start: 600, end: 660, done: false, remind: true, repeat: weekly, ...extra,
});

describe('changing one occurrence', () => {
  it('moves only that one and lets later edits of the series reach what was not changed', () => {
    const { record } = patchOccurrence(series(), { occurrence: '2027-01-01', date: '2027-01-02', title: 'Class', start: 600, end: 660 })!;
    expect(occurrencesOn(record, '2027-01-01')).toEqual([]);
    const later = { ...record, title: 'Lab', start: 720, end: 780 };
    expect(occurrencesOn(later, '2027-01-02')).toMatchObject([{ title: 'Lab', start: 720, end: 780 }]);
    expect(occurrencesOn(later, '2027-01-08')).toMatchObject([{ title: 'Lab' }]);
  });

  it('keeps start and end together, so moving the series cannot put the end before the start', () => {
    const { record } = patchOccurrence(series(), { occurrence: '2027-01-01', end: 690 })!;
    expect(occurrencesOn({ ...record, start: 900, end: 960 }, '2027-01-01')).toMatchObject([{ start: 600, end: 690 }]);
  });

  it.each([
    ['a day the rule does not give', { occurrence: '2026-12-26', done: true }],
    ['a change of the rule itself', { occurrence: '2027-01-01', repeat: null }],
    ['a move to an impossible date', { occurrence: '2027-01-01', date: '2027-02-30' }],
  ])('refuses %s', (_name, body) => {
    expect(patchOccurrence(series(), body)).toBeNull();
  });
});

describe('settleSeries', () => {
  afterEach(() => vi.useRealTimers());

  it('keeps the first occurrence done when a finished task starts repeating', () => {
    const record = settleSeries(series({ repeat: null, done: true }), series({ done: true }));
    expect(occurrencesOn(record, '2026-12-25')).toMatchObject([{ done: true }]);
    expect(occurrencesOn(record, '2027-01-01')).toMatchObject([{ done: false }]);
  });

  it('forgets changes of days that a new rule no longer gives', () => {
    const old = series({ changes: { '2027-01-01': { title: 'A' }, '2027-01-08': { title: 'B' } } });
    const record = settleSeries(old, { ...old, repeat: { ...weekly, every: 2 } });
    expect(Object.keys(record.changes)).toEqual(['2027-01-08']);
  });

  it('on the end of a series drops only a reminder whose time has passed for the user', () => {
    vi.useFakeTimers({ now: new Date('2026-12-25T08:30:00Z') });
    const stop = (timeZone: string) => settleSeries(series(), series({ repeat: null }), timeZone).notifiedFor;
    // The task is at 10:00. It is 10:30 in Kyiv and 08:30 in UTC.
    expect(stop('Europe/Kyiv')).toBe('2026-12-25:600');
    expect(stop('UTC')).toBeUndefined();
  });
});
