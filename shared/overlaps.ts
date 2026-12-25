// Tasks of different boards that share minutes of one day. Pure.
import { addDays, expandTasks, occurrencesOn, type Repeatable } from './recurrence';

type Item = Repeatable & { id: string; boardId: string };
/** `task` and `other` are both as they are on `date`. */
export type Overlap<T> = { task: T; other: T; date: string };

const WEEKS = 8;

/** Only an open task with a start and a later end takes up time. */
const busy = (task: Item) =>
  !task.done && task.start !== null && task.end !== null && task.end > task.start;

/** The items of other boards in `dayItems` that share minutes with `task`. Touching edges do not count. */
export function overlapsOn<T extends Item>(task: T, dayItems: T[]): T[] {
  if (!busy(task)) return [];
  return dayItems.filter((other) =>
    other.boardId !== task.boardId && other.date === task.date && busy(other) &&
    other.start! < task.end! && task.start! < other.end!);
}

/** Groups of items linked by overlaps between boards, each by start time. A lone item is in none. */
export function overlapStacks<T extends Item>(dayItems: T[]): T[][] {
  const seen = new Set<T>();
  const stacks: T[][] = [];
  for (const item of dayItems) {
    if (seen.has(item)) continue;
    const group = [item];
    seen.add(item);
    for (const member of group)
      for (const other of overlapsOn(member, dayItems))
        if (!seen.has(other)) {
          seen.add(other);
          group.push(other);
        }
    if (group.length > 1) stacks.push(group.sort((a, b) => a.start! - b.start! || a.end! - b.end!));
  }
  return stacks;
}

/**
 * What the stored task `saved` overlaps: one entry per other task, on the first day it happens.
 * A repeating task is checked on `shownDay` first, then over the next weeks.
 */
export function findOverlaps<T extends Item>(saved: T, tasks: T[], shownDay: string): Overlap<T>[] {
  let days = saved.date ? [saved.date] : [];
  if (saved.repeat && saved.date) {
    const from = shownDay > saved.date ? shownDay : saved.date;
    days = [shownDay, ...Array.from({ length: WEEKS * 7 + 1 }, (_, offset) => addDays(from, offset))];
  }
  const others = tasks.filter((task) => task.id !== saved.id);
  const found = new Map<string, Overlap<T>>();
  for (const date of days) {
    const mine = occurrencesOn(saved, date);
    if (!mine.length) continue;
    const dayItems = expandTasks(others, date);
    for (const task of mine)
      for (const other of overlapsOn(task, dayItems))
        if (!found.has(other.id)) found.set(other.id, { task, other, date });
  }
  return [...found.values()];
}

/** The overlaps of `saved` that `previous`, the same task before the change, did not have. */
export function newOverlaps<T extends Item>(saved: T, previous: T | null, tasks: T[], shownDay: string) {
  const before = previous ? findOverlaps(previous, tasks, shownDay) : [];
  return findOverlaps(saved, tasks, shownDay).filter((now) =>
    !before.some((old) => old.other.id === now.other.id && old.date === now.date));
}
