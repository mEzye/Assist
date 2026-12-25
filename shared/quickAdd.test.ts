import { describe, expect, it } from 'vitest';
import { parseQuickAdd } from './quickAdd';

// A Friday.
const today = '2026-12-25';
const boards = [
  { id: 'uni', title: 'Uni' },
  { id: 'lab', title: 'Lab work' },
  { id: 'fri', title: 'Friday' },
];
const parse = (text: string) => parseQuickAdd(text, today, boards);
const task = (title: string, date: string | null = null, start: number | null = null, end: number | null = null,
  boardId: string | null = null) => ({ title, date, start, end, boardId });

describe('parseQuickAdd', () => {
  it('reads the date, time range and board and keeps the rest as the title', () => {
    expect(parse('Lab report tomorrow 14:00-15:30 #lab work')).toEqual(task('Lab report', '2026-12-26', 840, 930, 'lab'));
    expect(parse('Здати звіт завтра о 9:05 #Uni')).toEqual(task('Здати звіт', '2026-12-26', 545, null, 'uni'));
    expect(parse('Gym @14:00 – 15:00')).toEqual(task('Gym', today, 840, 900));
    expect(parse('Read a book')).toEqual(task('Read a book'));
  });

  it('takes weekdays as the next such day, in both languages and apostrophes', () => {
    expect(parse('Call on Friday').date).toBe('2027-01-01');
    expect(parse('Call monday')).toEqual(task('Call', '2026-12-28'));
    expect(parse('Пара у п’ятницю')).toEqual(task('Пара', '2027-01-01'));
  });

  it('puts a day and month without a year in the future', () => {
    expect(parse('Exam 26.12').date).toBe('2026-12-26');
    expect(parse('Exam 14.01.').date).toBe('2027-01-14');
    expect(parse('Exam 2026-12-01').date).toBe('2026-12-01');
  });

  it('leaves what is not a valid value in the title', () => {
    expect(parse("Review today's notes 25:00 31.02 15:00-14:00 #nope"))
      .toEqual(task("Review today's notes 25:00 31.02 15:00-14:00 #nope"));
    expect(parse('Chapter 3.5, ratio 1:2 2026-13-01')).toEqual(task('Chapter 3.5, ratio 1:2 2026-13-01'));
  });

  it('does not read a board name as a day', () => {
    expect(parse('Plan #friday')).toEqual(task('Plan', null, null, null, 'fri'));
  });

  it('ties a task to the named event and takes its place, unless the text has its own date', () => {
    const sync = { id: 's', title: 'Team sync', date: '2026-12-29', start: 960, end: 1020, done: false };
    const tied = (input: string) => parseQuickAdd(input, today, [], { tasks: [sync], minutes: 0 });
    expect(tied('Charts @до Team sync')).toMatchObject({
      title: 'Charts', date: '2026-12-29', start: null, tie: { taskId: 's', occurrence: null, when: 'before' },
    });
    expect(tied('Minutes @after team sync tomorrow')).toMatchObject({
      title: 'Minutes', date: '2026-12-26', start: null, tie: { when: 'after', own: true },
    });
  });
});
