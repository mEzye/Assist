// Plain text to a task: `Lab report tomorrow 14:00-15:30 #Uni`. No DOM or Node imports.
// `Charts @before Team sync` ties the task to that event. What is not recognized stays in the title.
import { isDate } from './dates';
import { addDays, isoWeekday } from './recurrence';
import type { Repeatable } from './recurrence';
import { findTie } from './ties';
import type { Tie } from './ties';

export type QuickTask = {
  title: string;
  date: string | null;
  start: number | null;
  end: number | null;
  /** Set when the text names a board with `#`. */
  boardId: string | null;
  /** Set when the text names an event: `own` when it also has its own date or time. */
  tie?: Tie;
};

const weekdays = [
  ['monday', 'понеділок', 'пн'],
  ['tuesday', 'вівторок', 'вт'],
  ['wednesday', 'середа', 'середу', 'ср'],
  ['thursday', 'четвер', 'чт'],
  ['friday', "п'ятниця", "п'ятницю", 'пт'],
  ['saturday', 'субота', 'суботу', 'сб'],
  ['sunday', 'неділя', 'неділю', 'нд'],
];

// A token stands alone: whitespace or the start before it, whitespace, punctuation or the end after it.
const before = String.raw`(?<=^|\s)`;
const after = String.raw`(?=$|\s|[,;!?]|\.(?!\d))`;
const dayPattern = new RegExp(
  before + String.raw`(?:(?:on|у|в)\s+(?=\p{L}))?@?(today|tomorrow|сьогодні|завтра|` +
    weekdays.flat().join('|').replaceAll("'", "['’ʼ]") + String.raw`|\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{2}(?:\.\d{4})?)` + after,
  'giu',
);
const timePattern = new RegExp(
  before + String.raw`(?:(?:at|о|об)\s+)?@?(\d{1,2}):(\d{2})(?:\s?[-–—]\s?(\d{1,2}):(\d{2}))?` + after,
  'giu',
);

/** `26.12` without a year is the next such day, today included. */
function readDay(word: string, today: string): string | null {
  const text = word.toLowerCase().replace(/[’ʼ]/g, "'");
  if (text === 'today' || text === 'сьогодні') return today;
  if (text === 'tomorrow' || text === 'завтра') return addDays(today, 1);
  const weekday = weekdays.findIndex((names) => names.includes(text));
  // The next such day: naming today's weekday means a week from now.
  if (weekday >= 0) return addDays(today, (weekday + 1 - isoWeekday(today) + 7) % 7 || 7);
  if (text.includes('-')) return isDate(text) ? text : null;
  const [day, month, year] = text.split('.');
  const inYear = (value: number) => `${value}-${month}-${day.padStart(2, '0')}`;
  const thisYear = Number(today.slice(0, 4));
  const date = year ? inYear(Number(year)) : inYear(thisYear) < today ? inYear(thisYear + 1) : inYear(thisYear);
  return isDate(date) ? date : null;
}

function readTime(match: RegExpExecArray) {
  const [, hour, minute, endHour, endMinute] = match;
  const minutes = (h: string, m: string) => (Number(h) < 24 && Number(m) < 60 ? Number(h) * 60 + Number(m) : NaN);
  const start = minutes(hour, minute);
  const end = endHour === undefined ? null : minutes(endHour, endMinute);
  if (Number.isNaN(start) || (end !== null && !(end > start))) return null;
  return { start, end };
}

/** The last match that reads as a value. */
function lastValid<T>(text: string, pattern: RegExp, read: (match: RegExpExecArray) => T | null) {
  let found: { value: T; from: number; to: number } | null = null;
  for (const match of text.matchAll(pattern)) {
    const value = read(match);
    if (value !== null) found = { value, from: match.index, to: match.index + match[0].length };
  }
  return found;
}

/** `#` and a board's name, or the start of the only name it can mean. Names may have spaces. */
export function findBoard(text: string, boards: { id: string; title: string }[]) {
  const lower = text.toLowerCase();
  const byLength = [...boards].sort((a, b) => b.title.length - a.title.length);
  for (const match of [...lower.matchAll(/(?<=^|\s)#/g)].reverse()) {
    const from = match.index;
    const rest = lower.slice(from + 1);
    const whole = byLength.find((board) => {
      const name = board.title.toLowerCase();
      return rest.startsWith(name) && !/^[\p{L}\p{N}_]/u.test(rest.slice(name.length));
    });
    if (whole) return { value: whole.id, from, to: from + 1 + whole.title.length };
    const word = /^[^\s,;!?]+/.exec(rest)?.[0];
    const starting = word ? boards.filter((board) => board.title.toLowerCase().startsWith(word)) : [];
    if (starting.length === 1) return { value: starting[0].id, from, to: from + 1 + word!.length };
  }
  return null;
}

export function parseQuickAdd(
  input: string,
  today: string,
  boards: { id: string; title: string }[],
  /** What the task can be tied to, and the minutes of today that have passed. */
  events?: { tasks: (Repeatable & { id: string; tie?: Tie | null })[]; minutes: number },
): QuickTask {
  let text = input;
  const cut = (part: { from: number; to: number } | null) => {
    if (part) text = text.slice(0, part.from) + ' ' + text.slice(part.to);
  };
  // The board goes first, so a board called "Friday" is not read as a day.
  const board = findBoard(text, boards);
  cut(board);
  // Before the date and time: an event's name may hold either.
  const tied = events && findTie(text, events.tasks, today, events.minutes);
  cut(tied ?? null);
  const time = lastValid(text, timePattern, readTime);
  cut(time);
  const day = lastValid(text, dayPattern, (match) => readDay(match[1], today));
  cut(day);
  const quick = {
    title: text.replace(/\s{2,}/g, ' ').trim(),
    date: day?.value ?? (time ? today : null),
    start: time?.value.start ?? null,
    end: time?.value.end ?? null,
    boardId: board?.value ?? null,
  };
  if (!tied) return quick;
  if (!day && !time) return { ...quick, ...tied.place, tie: tied.tie };
  return { ...quick, date: day?.value ?? tied.place.date, tie: { ...tied.tie, own: true } };
}
