// Selected tasks and notes: what a click selects, and the notes linked to a task. Pure.
import { HOME_BOARD } from '../shared/homeBoard';
import { overlapStacks } from '../shared/overlaps';
import { isOverdue } from '../shared/overdue';
import { dateKey } from './model';
import { expandTasks } from '../shared/recurrence';
import { readAssist } from './AssistBlock';
import type { Note, Task } from './model';

/** Two occurrences of one task can share a day, so the id alone is not a key. */
export const taskKey = (task: Task) => task.id + ':' + (task.occurrence ?? '');

export type Picked = { keys: string[]; /** Where a Shift range starts. */ anchor: string };
export type PickMode = { toggle: boolean; range: boolean };

export const pickMode = (event: { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }): PickMode =>
  ({ toggle: event.ctrlKey || event.metaKey, range: event.shiftKey });

/**
 * The selection after a click on `key`. `order` lists the keys as they are shown; `picked` holds only shown ones.
 * Ctrl adds or removes one, Shift takes the range from the anchor, both together add the range.
 */
export function nextPick(picked: Picked | undefined, key: string, order: string[], { toggle, range }: PickMode): Picked {
  const from = picked ? order.indexOf(picked.anchor) : -1;
  const to = order.indexOf(key);
  if (range && picked && from >= 0 && to >= 0) {
    const span = order.slice(Math.min(from, to), Math.max(from, to) + 1);
    return { keys: toggle ? [...new Set([...picked.keys, ...span])] : span, anchor: picked.anchor };
  }
  if (!toggle || !picked) return { keys: [key], anchor: key };
  const keys = picked.keys.includes(key) ? picked.keys.filter((item) => item !== key) : [...picked.keys, key];
  return { keys, anchor: key };
}

/** Open, to be done before an event and dated after `day`: listed under "Before events". */
export const isAheadBefore = ({ tie, done, date }: Task, day: string) =>
  !done && tie?.when === 'before' && tie.gone === undefined && date !== null && date > day;

/**
 * What a timeline of `boardId` shows on `day`: its own tasks, those without a date, other boards' tasks
 * stacked with its own, on today its overdue ones, and from today on those to do before a later event.
 */
export function shownTasks(tasks: Task[], boardId: string, day: string, today = dateKey()) {
  const all = expandTasks(tasks, day);
  const own = (task: Task) => boardId === HOME_BOARD || task.boardId === boardId;
  const stacked = new Set(overlapStacks(all.filter((task) => task.date === day)).filter((stack) => stack.some(own)).flat());
  return all.filter((task) =>
    (own(task) || stacked.has(task)) && (task.date === day || (task.date === null && !task.done)) ||
    day === today && own(task) && isOverdue(task, today) ||
    day >= today && own(task) && isAheadBefore(task, day));
}

const assistFence = /^[ \t]*(`{3,}|~{3,})[ \t]*assist\b[^\n]*\n([\s\S]*?)^[ \t]*\1[ \t]*$/gm;

/** Ids of the notes that own one of `tasks` as a checkbox line, are clipped to it or show it as an inserted task. */
export function linkedNotes(notes: Note[], tasks: Task[]) {
  const ids = new Set(tasks.map((task) => task.id));
  const owners = new Set(tasks.flatMap((task) => [task.noteId, task.eventNoteId]));
  return new Set(notes.filter((note) => owners.has(note.id) ||
    note.body.includes('assist') && [...note.body.replace(/\r\n?/g, '\n').matchAll(assistFence)].some(([, , source]) => {
      const block = readAssist(source);
      return block?.type === 'task' && ids.has(block.id);
    })).map((note) => note.id));
}
