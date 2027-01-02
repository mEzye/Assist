// Tasks tied to an event ("before Team sync"): where they stand follows from the event. Pure.
// An event is any task with a date that is not tied itself.
import { isDate } from './dates.js';
import { withoutMarks } from './plainText.js';
import { addDays, givenByRule, isoWeekday, nextOccurrence, occurrencesOn, resolveOccurrence } from './recurrence.js';
import type { Repeatable } from './recurrence.js';

export type Tie = {
  taskId: string;
  /** The key of the occurrence when the event repeats. */
  occurrence: string | null;
  when: 'before' | 'after';
  /** The date was set by hand: it no longer follows the event. */
  own?: true;
  /** The title of the deleted event. The date stays as it was. */
  gone?: string;
};
export type Place = { date: string; start: number | null; end: number | null };
type Item = Repeatable & { id: string; tie?: Tie | null };

/** Before: any time on the day of the event. After: when it ends, or the next day for an all-day one. */
export function placeBy(when: Tie['when'], event: Repeatable): Place | null {
  if (!event.date) return null;
  if (when === 'before') return { date: event.date, start: null, end: null };
  if (event.start === null) return { date: addDays(event.date, 1), start: null, end: null };
  return { date: event.date, start: event.end ?? event.start, end: null };
}

/** The occurrence a tie points at now. Null when there is none any more, undefined to leave the task as it is. */
function tiedOccurrence<T extends Item>(event: T, key: string | null, today: string): T | null | undefined {
  if (!event.date) return undefined;
  if (!event.repeat) return event;
  if (key === null) return nextOccurrence(event, event.date) ?? null;
  const given = givenByRule(event, key);
  if (given && !event.changes?.[key]?.skip) return resolveOccurrence(event, key);
  // What was tied to a past occurrence does not jump to a future one.
  if (key < today) return undefined;
  // Skipped: the next one. Moved with the whole series: the one of the same week, if it is still ahead.
  const monday = addDays(key, 1 - isoWeekday(key));
  return nextOccurrence(event, given ? addDays(key, 1) : monday > today ? monday : today) ?? null;
}

/** `task` after its event changed. The same object when nothing changes. */
export function followTie<T extends Item>(task: T, event: Item, today: string): T {
  const { tie } = task;
  if (!tie || tie.gone !== undefined || task.done || tie.taskId !== event.id) return task;
  const found = tiedOccurrence(event, tie.occurrence, today);
  if (found === undefined) return task;
  if (found === null) return releaseTie(task, event.title);
  const occurrence = found.occurrence ?? null;
  const place = tie.own ? null : placeBy(tie.when, found);
  const same = occurrence === tie.occurrence &&
    (!place || (place.date === task.date && place.start === task.start && place.end === task.end));
  return same ? task : { ...task, ...place, tie: { ...tie, occurrence } };
}

/** `task` after its event is gone. */
export const releaseTie = <T extends Item>(task: T, title: string): T =>
  task.tie && task.tie.gone === undefined ? { ...task, tie: { ...task.tie, gone: title } } : task;

/** What a task can be tied to: the nearest occurrence of every event that has not ended, by time. */
export function tieEvents<T extends Item>(tasks: T[], today: string, minutes: number): T[] {
  const ahead = (item: T) => !item.done && (item.date! > today ||
    (item.date === today && (item.start === null || (item.end ?? item.start) > minutes)));
  return tasks.flatMap((task) => {
    if (task.tie || !task.date) return [];
    if (!task.repeat) return ahead(task) ? [task] : [];
    let from = today;
    for (let tries = 0; tries < 30; tries++) {
      const item = nextOccurrence(task, from);
      if (!item) return [];
      if (ahead(item)) return [item];
      from = addDays(item.date!, 1);
    }
    return [];
  }).sort((a, b) => a.date!.localeCompare(b.date!) || (a.start ?? -1) - (b.start ?? -1) || a.title.localeCompare(b.title));
}

const word = /(?<=^|\s)@(before|after|до|після)[ \t]+/giu;

/** An event is called by its title as written and as shown, without Markdown marks. */
const names = (event: { title: string }) => [event.title.toLowerCase(), withoutMarks(event.title).toLowerCase()];

/** What a person types and the note fields write. The server replaces it with the date. */
export const tieText = (when: Tie['when'], event: Repeatable) => `@${when} ${event.title} ${event.date}`;

/**
 * `@before Team sync` or `@до Team sync 2026-12-29` in `text`: its place in the text, the tie and the
 * date that follows from it. Without a date it is the nearest event with that name. Null when no event
 * has the name, then the words stay in the title.
 */
export function findTie<T extends Item>(text: string, tasks: T[], today: string, minutes: number) {
  for (const match of [...text.matchAll(word)].reverse()) {
    const from = match.index + match[0].length;
    const rest = text.slice(from).toLowerCase();
    const when: Tie['when'] = /^(before|до)$/i.test(match[1]) ? 'before' : 'after';
    const dated = /^(.+?)[ \t]+(\d{4}-\d{2}-\d{2})(?![\p{L}\p{N}-])/u.exec(rest);
    let event = dated && isDate(dated[2])
      ? tasks.filter((task) => !task.tie).flatMap((task) => occurrencesOn(task, dated[2]))
        .find((item) => names(item).includes(dated[1]))
      : undefined;
    let to = event ? from + dated![0].length : from;
    if (!event) {
      // The longest name wins, the nearest event among equal ones.
      for (const item of tieEvents(tasks, today, minutes)) {
        const name = names(item).find((value) => rest.startsWith(value) && !/^[\p{L}\p{N}_]/u.test(rest.slice(value.length)));
        if (!name || name.length <= to - from) continue;
        event = item;
        to = from + name.length;
      }
    }
    const place = event && placeBy(when, event);
    if (event && place)
      return { from: match.index, to, place, tie: { taskId: event.id, occurrence: event.occurrence ?? null, when } as Tie };
  }
  return null;
}

/** Open tasks to do before `event`, which is one occurrence when it repeats. */
export const openBefore = <T extends Item>(tasks: T[], event: Item) =>
  tasks.filter(({ tie, done }) => !done && tie?.when === 'before' && tie.gone === undefined &&
    tie.taskId === event.id && tie.occurrence === (event.occurrence ?? null));
