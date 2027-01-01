import { describe, expect, it } from 'vitest';
import { findTie, followTie, openBefore, tieEvents } from './ties';
import type { Tie } from './ties';

const today = '2026-12-25';
const weekly = { unit: 'week' as const, every: 1, days: [2], until: null };
const item = (id: string, extra = {}) => ({
  id, title: id, date: '2026-12-29' as string | null, start: 975 as number | null, end: 1050 as number | null, done: false, ...extra,
});
const tied = (tie: Partial<Tie> = {}, extra = {}) => ({
  ...item('charts', { start: null, end: null, ...extra }),
  tie: { taskId: 'sync', occurrence: null, when: 'before', ...tie } as Tie,
});

describe('followTie', () => {
  it('moves with the event', () => {
    const moved = item('sync', { date: '2026-12-31', start: 600, end: 660 });
    expect(followTie(tied(), moved, today)).toMatchObject({ date: '2026-12-31', start: null });
    expect(followTie(tied({ when: 'after' }), moved, today)).toMatchObject({ date: '2026-12-31', start: 660, end: null });
    expect(followTie(tied({ when: 'after' }), item('sync', { start: null, end: null }), today)).toMatchObject({ date: '2026-12-30', start: null });
  });

  it('leaves a date set by hand, a done task and an event without a date alone', () => {
    const moved = item('sync', { date: '2026-12-31' });
    for (const task of [tied({ own: true }), tied({}, { done: true }), tied({ gone: 'sync' })]) expect(followTie(task, moved, today)).toBe(task);
    const task = tied();
    expect(followTie(task, item('sync', { date: null, start: null, end: null }), today)).toBe(task);
  });

  it('follows one occurrence, passes a skipped one on and lets go after the last', () => {
    const series = item('sync', { repeat: weekly });
    const task = tied({ occurrence: '2026-12-29' });
    expect(followTie(task, series, today)).toBe(task);
    expect(followTie(task, { ...series, changes: { '2026-12-29': { date: '2026-12-30' } } }, today))
      .toMatchObject({ date: '2026-12-30', tie: { occurrence: '2026-12-29' } });
    expect(followTie(task, { ...series, changes: { '2026-12-29': { skip: true } } }, today))
      .toMatchObject({ date: '2027-01-05', tie: { occurrence: '2027-01-05' } });
    const ended = { ...series, repeat: { ...weekly, until: '2026-12-29' }, changes: { '2026-12-29': { skip: true as const } } };
    expect(followTie(task, ended, today)).toMatchObject({ date: '2026-12-29', tie: { gone: 'sync' } });
  });

  it('stays in its week when the whole series moves, and in the past when it is past', () => {
    const series = item('sync', { date: '2026-12-28', repeat: { ...weekly, days: [1] } });
    expect(followTie(tied({ occurrence: '2026-12-29' }), series, today)).toMatchObject({ date: '2026-12-28' });
    const past = tied({ occurrence: '2026-12-22' }, { date: '2026-12-22' });
    expect(followTie(past, series, today)).toBe(past);
  });
});

describe('findTie', () => {
  const tasks = [item('Team sync'), item('Team', { date: '2026-12-26' }), item('Dentist', { repeat: weekly })];
  const find = (text: string) => findTie(text, tasks, today, 600);

  it('reads the longest name, in both languages', () => {
    expect(find('Charts @до team sync, ок')).toMatchObject({ from: 7, to: 20, tie: { taskId: 'Team sync', when: 'before' }, place: { date: '2026-12-29', start: null } });
    expect(find('@after Team')).toMatchObject({ tie: { taskId: 'Team' }, place: { start: 1050 } });
    expect(find('@before Teams')).toBeNull();
  });

  it('takes the day it names', () => {
    expect(find('X @before Dentist 2027-01-05 ^t-a')).toMatchObject({ to: 28, tie: { occurrence: '2027-01-05' }, place: { date: '2027-01-05' } });
    expect(find('X @before Dentist')).toMatchObject({ tie: { occurrence: '2026-12-29' } });
  });
});

it('finds an event by its title as written and as shown', () => {
  const event = [item('Call **Ann**')];
  for (const text of ['@before call ann', '@before Call **Ann**', '@before Call Ann 2026-12-29'])
    expect(findTie(text, event, today, 600)).toMatchObject({ from: 0, to: text.length });
});

it('offers only what has not ended, and no tied task', () => {
  const now = [item('ended', { date: today, start: 500, end: 560 }), item('running', { date: today, start: 580, end: 660 }), tied(), item('next')];
  expect(tieEvents(now, today, 600).map(({ id }) => id)).toEqual(['running', 'next']);
});

it('lists what is not done before one occurrence', () => {
  const tasks = [tied({ occurrence: '2026-12-29' }), tied({ occurrence: '2027-01-05' }), tied({ occurrence: '2026-12-29' }, { done: true })];
  expect(openBefore(tasks, item('sync', { occurrence: '2026-12-29' }))).toEqual([tasks[0]]);
});
