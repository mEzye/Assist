import { describe, expect, it } from 'vitest';
import { findOverlaps, newOverlaps, overlapStacks } from './overlaps';

const task = (id: string, start: number, end: number | null, extra = {}) => ({
  id, boardId: id, title: id, date: '2026-03-02' as string | null, start, end, done: false, ...extra,
});
const names = (found: ReturnType<typeof findOverlaps>) => found.map((item) => item.other.id);

describe('overlaps', () => {
  it('counts shared minutes between boards only, not touching edges, done tasks or points in time', () => {
    const saved = task('new', 600, 660, { boardId: 'home' });
    const others = [
      task('before', 540, 600),
      task('after', 660, 720),
      task('done', 600, 660, { done: true }),
      task('point', 630, null),
      task('nextDay', 600, 660, { date: '2026-03-03' }),
      task('sameBoard', 600, 660, { boardId: 'home' }),
      task('elsewhere', 659, 700),
    ];
    expect(names(findOverlaps(saved, [saved, ...others], '2026-03-02'))).toEqual(['elsewhere']);
  });

  it('stacks what overlaps across boards, a chain included, and nothing of one board alone', () => {
    const day = [
      task('late', 690, 750), task('mid', 630, 700), task('first', 600, 660),
      task('gym', 800, 860, { boardId: 'a' }), task('run', 830, 890, { boardId: 'a' }),
    ];
    expect(overlapStacks(day).map((stack) => stack.map((item) => item.id))).toEqual([['first', 'mid', 'late']]);
  });

  it('checks a repeating task on the shown day first, then names the first later date within 8 weeks', () => {
    const weekly = task('class', 600, 660, { repeat: { unit: 'week', every: 1, days: null, until: null } });
    const once = (id: string, date: string) => task(id, 630, 690, { date });
    const others = [once('soon', '2026-03-16'), once('shown', '2026-03-09'), once('tooLate', '2026-05-11')];
    expect(findOverlaps(weekly, others, '2026-03-09').map((item) => [item.other.id, item.date]))
      .toEqual([['shown', '2026-03-09'], ['soon', '2026-03-16']]);
  });

  it('reports only what the change made new', () => {
    const gym = task('gym', 600, 660);
    const physics = task('physics', 720, 780);
    const before = task('moved', 630, 690);
    const after = task('moved', 640, 750);
    expect(names(newOverlaps(after, before, [gym, physics], '2026-03-02'))).toEqual(['physics']);
  });
});
