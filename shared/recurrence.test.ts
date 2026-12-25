import { describe, expect, it } from 'vitest';
import { expandTasks, nextOccurrence, occurrencesOn, type Repeat, type Repeatable } from './recurrence';

const task = (date: string, repeat: Partial<Repeat>, extra: Partial<Repeatable> = {}): Repeatable => ({
  title: 'Class', date, start: 600, end: 690, done: false,
  repeat: { unit: 'week', every: 1, days: null, until: null, ...repeat }, ...extra,
});
const given = (item: Repeatable, dates: string[]) => dates.filter((date) => occurrencesOn(item, date).length);

describe('recurrence', () => {
  it('counts every other week from the ISO week of the start, beginning at the first matching day', () => {
    // 2026-12-30 is a Wednesday; the Monday of that week is before the start.
    const item = task('2026-12-30', { every: 2, days: [1, 3] });
    expect(given(item, [
      '2026-12-28', '2026-12-30', '2027-01-04', '2027-01-06', '2027-01-11', '2027-01-13', '2027-01-18',
    ])).toEqual(['2026-12-30', '2027-01-11', '2027-01-13']);
  });

  it('skips months without the day and stops after until', () => {
    const item = task('2027-01-31', { unit: 'month', until: '2027-05-31' });
    expect(given(item, [
      '2027-01-31', '2027-02-28', '2027-03-03', '2027-03-31', '2027-04-30', '2027-05-31', '2027-07-31',
    ])).toEqual(['2027-01-31', '2027-03-31', '2027-05-31']);
  });

  it('moves, skips and finishes single occurrences', () => {
    const item = task('2027-03-01', { unit: 'day' }, {
      changes: {
        '2027-03-02': { date: '2027-03-03', start: 800, end: 860 },
        '2027-03-04': { skip: true },
        '2027-03-05': { done: true },
      },
    });
    expect(occurrencesOn(item, '2027-03-02')).toEqual([]);
    expect(occurrencesOn(item, '2027-03-03').map((found) => [found.occurrence, found.start]))
      .toEqual([['2027-03-03', 600], ['2027-03-02', 800]]);
    expect(occurrencesOn(item, '2027-03-04')).toEqual([]);
    expect(expandTasks([item], '2027-03-05')[0].done).toBe(true);
    expect(nextOccurrence(item, '2027-03-04')?.date).toBe('2027-03-05');
  });
});
