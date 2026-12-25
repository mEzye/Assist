// Repeating tasks. Pure, used by the client and the server.
// Dates are `YYYY-MM-DD` strings and all arithmetic is in UTC, so daylight saving never shifts a day.

/** Repeats from `Task.date`. `days` are ISO weekdays (1 = Monday), used with `week`. `until` is inclusive. */
export type Repeat = {
  unit: 'day' | 'week' | 'month';
  every: number;
  days: number[] | null;
  until: string | null;
};
/** What differs in one occurrence of a repeating task. */
export type OccurrenceChange = {
  skip?: true;
  done?: boolean;
  title?: string;
  date?: string;
  start?: number | null;
  end?: number | null;
};
/** The task fields a repeat rule reads and resolves. */
export type Repeatable = {
  title: string;
  date: string | null;
  start: number | null;
  end: number | null;
  done: boolean;
  repeat?: Repeat | null;
  changes?: Record<string, OccurrenceChange>;
  occurrence?: string;
};

const DAY = 86_400_000;
const time = (date: string) => Date.parse(date + 'T00:00:00Z');

export const addDays = (date: string, days: number) =>
  new Date(time(date) + days * DAY).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) =>
  Math.round((time(to) - time(from)) / DAY);
/** 1 = Monday … 7 = Sunday. */
export const isoWeekday = (date: string) => new Date(time(date)).getUTCDay() || 7;
const monday = (date: string) => addDays(date, 1 - isoWeekday(date));

/** Whether the rule of `task` gives `date`, ignoring `changes`. */
export function givenByRule(task: Pick<Repeatable, 'date' | 'repeat'>, date: string) {
  const { repeat, date: first } = task;
  if (!repeat || !first || date < first || (repeat.until && date > repeat.until)) return false;
  if (repeat.unit === 'day') return daysBetween(first, date) % repeat.every === 0;
  if (repeat.unit === 'week')
    return (repeat.days ?? [isoWeekday(first)]).includes(isoWeekday(date)) &&
      (daysBetween(monday(first), monday(date)) / 7) % repeat.every === 0;
  const months = (Number(date.slice(0, 4)) - Number(first.slice(0, 4))) * 12 +
    Number(date.slice(5, 7)) - Number(first.slice(5, 7));
  // A month without the day (the 31st in April) is skipped.
  return date.slice(8) === first.slice(8) && months % repeat.every === 0;
}

/** The task as it is in the occurrence the rule gives for `key`. */
export function resolveOccurrence<T extends Repeatable>(task: T, key: string): T {
  const change = task.changes?.[key] ?? {};
  return {
    ...task,
    title: change.title ?? task.title,
    date: change.date ?? key,
    start: change.start !== undefined ? change.start : task.start,
    end: change.end !== undefined ? change.end : task.end,
    done: change.done ?? false,
    occurrence: key,
  };
}

/** What `task` puts on `date`: several items when a moved occurrence lands on a day that has one. */
export function occurrencesOn<T extends Repeatable>(task: T, date: string): T[] {
  if (!task.repeat) return task.date === date ? [task] : [];
  const keys = [date, ...Object.entries(task.changes ?? {})
    .filter(([key, change]) => change.date === date && key !== date)
    .map(([key]) => key)];
  return keys
    .filter((key) => {
      const change = task.changes?.[key];
      return !change?.skip && (change?.date ?? key) === date && givenByRule(task, key);
    })
    .map((key) => resolveOccurrence(task, key));
}

/** Plain tasks unchanged (whatever their date) plus the occurrences of repeating tasks on `date`. */
export function expandTasks<T extends Repeatable>(tasks: T[], date: string): T[] {
  return tasks.flatMap((task) => (task.repeat ? occurrencesOn(task, date) : [task]));
}

/** The first occurrence on or after `from`, looking a little past the longest interval. */
export function nextOccurrence<T extends Repeatable>(task: T, from: string): T | undefined {
  for (let offset = 0; offset < 1700; offset++) {
    const [found] = occurrencesOn(task, addDays(from, offset));
    if (found) return found;
  }
  return undefined;
}
