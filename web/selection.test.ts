import { describe, expect, it } from 'vitest';
import type { Note, Task } from './model';
import { linkedNotes, nextPick, shownTasks } from './selection';

const order = ['a', 'b', 'c', 'd'];
const plain = { toggle: false, range: false };
const ctrl = { toggle: true, range: false };
const shift = { toggle: false, range: true };

describe('nextPick', () => {
  it('takes the range from the anchor, in either direction', () => {
    const picked = nextPick(undefined, 'c', order, plain);
    expect(nextPick(picked, 'a', order, shift)).toEqual({ keys: ['a', 'b', 'c'], anchor: 'c' });
  });

  it('adds and removes one with Ctrl', () => {
    const two = nextPick({ keys: ['a'], anchor: 'a' }, 'c', order, ctrl);
    expect(two.keys).toEqual(['a', 'c']);
    expect(nextPick(two, 'a', order, ctrl).keys).toEqual(['c']);
  });

  it('selects only the clicked one when the anchor is not shown', () => {
    expect(nextPick({ keys: ['x'], anchor: 'x' }, 'b', order, shift)).toEqual({ keys: ['b'], anchor: 'b' });
  });
});

describe('shownTasks', () => {
  const task = (id: string, boardId: string, start: number | null, date: string | null = '2027-03-01') =>
    ({ id, title: id, boardId, date, start, end: start === null ? null : start + 60, done: false, repeat: null }) as Task;

  it('takes another board only when its task is stacked with an own one', () => {
    const tasks = [
      task('own', 'work', 600), task('undated', 'work', null, null), task('stacked', 'study', 630),
      task('far', 'study', 900), task('farUndated', 'study', null, null), task('nextDay', 'work', 600, '2027-03-02'),
    ];
    const ids = (boardId: string) => shownTasks(tasks, boardId, '2027-03-01').map((item) => item.id);
    expect(ids('work')).toEqual(['own', 'undated', 'stacked']);
    expect(ids('home')).toEqual(['own', 'undated', 'stacked', 'far', 'farUndated']);
  });

  it('adds the open tasks to do before a later event, from today on', () => {
    const tie = { taskId: 'e', occurrence: null, when: 'before' as const };
    const tasks = [
      { ...task('prep', 'work', null, '2027-03-04'), tie },
      { ...task('after', 'work', 600, '2027-03-04'), tie: { ...tie, when: 'after' as const } },
      { ...task('lost', 'work', null, '2027-03-04'), tie: { ...tie, gone: 'Sync' } },
    ];
    expect(shownTasks(tasks, 'work', '2027-03-02', '2027-03-01').map((item) => item.id)).toEqual(['prep']);
    expect(shownTasks(tasks, 'work', '2027-02-28', '2027-03-01')).toEqual([]);
  });

  it('adds the overdue tasks of the board on today only', () => {
    const tasks = [
      task('late', 'work', 600, '2027-02-27'), { ...task('done', 'work', 600, '2027-02-27'), done: true },
      task('elsewhere', 'study', null, '2027-02-27'),
    ];
    expect(shownTasks(tasks, 'work', '2027-03-01', '2027-03-01').map((item) => item.id)).toEqual(['late']);
    expect(shownTasks(tasks, 'work', '2027-03-01', '2027-03-02')).toEqual([]);
  });
});

describe('linkedNotes', () => {
  const note = (id: string, body = '') => ({ id, body, title: id, boardId: 'home' }) as Note;

  it('finds the owner of a checkbox line and a note with the task inserted', () => {
    const notes = [
      note('owner'),
      note('inserted', 'x\r\n```assist\r\n{"type":"task","id":"t1"}\r\n```\r\n'),
      note('other', '```assist\n{"type":"task","id":"t2"}\n```'),
      note('mention', 'assist t1'),
    ];
    const linked = linkedNotes(notes, [{ id: 't1', noteId: 'owner' } as Task]);
    expect([...linked]).toEqual(['owner', 'inserted']);
  });
});
