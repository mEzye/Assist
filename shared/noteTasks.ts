// Checkbox lines are tasks: `- [ ] Title @2026-12-26 14:00-15:30 ^t-ab12cd`. The `@` date is optional.
// No DOM or Node imports.
import { clockText, isDate } from './dates.js';
import { addDays } from './recurrence.js';

export type LineValue = { date: string | null; start: number | null; end: number | null };
export type NoteLine = {
  title: string;
  done: boolean;
  /** Position of the `x` or space inside `[ ]`. */
  mark: number;
  /** Where the title starts. */
  content: number;
  /** The `@…` part. Null when the line has no valid date; an invalid one is plain title text. */
  token: { from: number; to: number; absolute: boolean } | null;
  /** Null when the checkbox has no usable title: not a task yet. */
  value: LineValue | null;
  /** `^t-…` with the whitespace before it. */
  id: { value: string; from: number; to: number } | null;
};

const checkbox = /^([ \t]*(?:>[ \t]*)*(?:[-+*]|\d{1,9}[.)])[ \t]+\[)([ xX])(\][ \t]+)(.*)$/;
const blockId = /[ \t]+\^(t-[a-z0-9]+)(?=[ \t]|$)/;
const dates = /(?<=^|[ \t])@(?:(\d{4}-\d{2}-\d{2}|today|tomorrow|сьогодні|завтра)(?:[ \t]+(\d{1,2}:\d{2})(?:[-–](\d{1,2}:\d{2}))?(?=$|[ \t.,;!?)]))?|(\d{1,2}:\d{2})(?:[-–](\d{1,2}:\d{2}))?)(?![\p{L}\p{N}_@:–-])/giu;

function minutes(text: string | undefined) {
  if (!text) return null;
  const [hour, minute] = text.split(':').map(Number);
  return hour < 24 && minute < 60 ? hour * 60 + minute : NaN;
}

export function dateToken({ date, start, end }: LineValue) {
  if (date === null) return '';
  if (start === null) return '@' + date;
  return `@${date} ${clockText(start)}${end !== null && end > start ? '-' + clockText(end) : ''}`;
}

const squeeze = (text: string) => text.replace(/[ \t]{2,}/g, ' ').trim();

export function readLine(line: string, today: string): NoteLine | null {
  const match = checkbox.exec(line);
  if (!match) return null;
  const [, before, mark, after, rest] = match;
  const content = before.length + mark.length + after.length;
  const idMatch = blockId.exec(line.slice(content - 1));
  const id = idMatch
    ? { value: idMatch[1], from: content - 1 + idMatch.index, to: content - 1 + idMatch.index + idMatch[0].length }
    : null;

  // Inline code is not a date.
  const masked = rest.replace(/`[^`]*`/g, (code) => '_'.repeat(code.length));
  let token: NoteLine['token'] = null;
  let value: LineValue | null = { date: null, start: null, end: null };
  const found = [...masked.matchAll(dates)].pop();
  if (found) {
    const [text, day, dayStart, dayEnd, onlyStart, onlyEnd] = found;
    const word = day?.toLowerCase();
    const date = !word || word === 'today' || word === 'сьогодні' ? today
      : word === 'tomorrow' || word === 'завтра' ? addDays(today, 1) : word;
    const start = minutes(dayStart ?? onlyStart);
    const end = minutes(dayEnd ?? onlyEnd);
    const badTime = Number.isNaN(start) || Number.isNaN(end) || (end !== null && start !== null && end <= start);
    if (isDate(date) && !badTime) {
      value = { date, start, end };
      token = { from: content + found.index, to: content + found.index + text.length, absolute: /^\d{4}-/.test(day ?? '') };
    }
  }

  let title = line;
  const cuts = [token, id].filter((part) => part !== null).sort((a, b) => b.from - a.from);
  for (const cut of cuts) title = title.slice(0, cut.from) + title.slice(cut.to);
  title = squeeze(title.slice(content));
  // A bare `@` is a date about to be picked.
  if (!title || title === '@' || title.length > 500) value = token = null;
  return { title, done: mark !== ' ', mark: before.length, content, token, value, id };
}

/** Splits into `[line, ending, line, ending, …, line]`, so joining restores the text exactly. */
export const splitLines = (body: string) => body.split(/(\r\n|\n|\r)/);

/** Indexes into `splitLines` of the lines outside fenced code. */
function textLines(parts: string[]) {
  const indexes: number[] = [];
  let fence = '';
  for (let index = 0; index < parts.length; index += 2) {
    const marker = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(parts[index]);
    if (fence) {
      if (marker && marker[1][0] === fence[0] && marker[1].length >= fence.length && !marker[2].trim()) fence = '';
    } else if (marker) fence = marker[1];
    else indexes.push(index);
  }
  return indexes;
}

/** Checkbox lines outside fenced code. `index` points into `splitLines`. */
export function parseNoteLines(body: string, today: string) {
  const parts = splitLines(body);
  return textLines(parts).flatMap((index) => {
    const line = readLine(parts[index], today);
    return line ? [{ ...line, index }] : [];
  });
}

/**
 * Before the lines are read: an id with text typed after it goes back to the end of its line,
 * and a line that is no longer a checkbox loses its id.
 */
export function settleIds(body: string, today: string) {
  const parts = splitLines(body);
  for (const index of textLines(parts)) {
    const line = parts[index];
    const task = readLine(line, today);
    if (!task) parts[index] = line.replace(/[ \t]+\^t-[a-z0-9]+[ \t]*$/, '');
    else if (task.id && line.slice(task.id.to).trim())
      parts[index] = line.slice(0, task.id.from) + line.slice(task.id.to).trimEnd() + ` ^${task.id.value}`;
  }
  return parts.join('');
}

/** Makes a parsed line canonical in place: absolute date, and `id` at the end. */
export function stampLine(line: string, parsed: NoteLine, id: string) {
  let result = line;
  // A copied line gets its own id.
  const move = parsed.id && parsed.id.value !== id;
  const edits: { from: number; to: number; text: string }[] = [];
  if (parsed.token && !parsed.token.absolute)
    edits.push({ ...parsed.token, text: dateToken(parsed.value!) });
  if (move) edits.push({ ...parsed.id!, text: '' });
  for (const edit of edits.sort((a, b) => b.from - a.from))
    result = result.slice(0, edit.from) + edit.text + result.slice(edit.to);
  return !parsed.id || move ? `${result} ^${id}` : result;
}

export type LineTask = { title: string; date: string | null; start: number | null; end: number | null; done: boolean };

/** Rewrites a checkbox line from its task. Indentation and list marker stay. */
export function writeLine(line: string, task: LineTask, id: string, today: string) {
  const parsed = readLine(line, today);
  if (!parsed) return line;
  const title = squeeze(task.title.replace(/[\r\n]+/g, ' '));
  const mark = task.done ? (parsed.done ? line[parsed.mark] : 'x') : ' ';
  const head = line.slice(0, parsed.mark) + mark + line.slice(parsed.mark + 1, parsed.content);
  const token = dateToken(task);
  // An unchanged title keeps the date where the user put it.
  if (parsed.title === title) {
    let rest = line.slice(parsed.content);
    if (parsed.token) {
      const before = line.slice(parsed.content, parsed.token.from);
      const after = line.slice(parsed.token.to);
      rest = token ? before + token + after : before.replace(/[ \t]+$/, '') + after;
    } else if (token) {
      const cut = parsed.id ? parsed.id.from : line.length;
      rest = `${line.slice(parsed.content, cut).trimEnd()} ${token}${line.slice(cut)}`;
    }
    const next = head + rest;
    return stampLine(next, readLine(next, today)!, id);
  }
  return `${head}${title}${token && ' ' + token} ^${id}`;
}

/** Removes the line at `index` of `splitLines(body)`, with one line ending. */
export function removeLine(body: string, index: number) {
  const parts = splitLines(body);
  if (index + 1 < parts.length) parts.splice(index, 2);
  else parts.splice(Math.max(0, index - 1), 2);
  return parts.join('');
}

/**
 * The server rewrote `sent` into `saved` (same number of lines) while the user went on typing and
 * now has `current`. Carries the rewritten lines, or at least their new ids, over to `current`.
 */
export function carryRewrites(sent: string, saved: string, current: string) {
  const before = splitLines(sent);
  const after = splitLines(saved);
  if (before.length !== after.length) return current;
  const parts = splitLines(current);
  const taken = new Set<number>();
  for (let index = 0; index < before.length; index += 2) {
    const old = before[index];
    const next = after[index];
    if (old === next) continue;
    const nearest = (test: (line: string) => boolean) => {
      let best = -1;
      for (let at = 0; at < parts.length; at += 2)
        if (!taken.has(at) && test(parts[at]) && (best < 0 || Math.abs(at - index) < Math.abs(best - index))) best = at;
      return best;
    };
    let at = nearest((line) => line === old);
    if (at >= 0) parts[at] = next;
    else {
      const id = blockId.exec(next)?.[1];
      at = id && !current.includes('^' + id) ? nearest((line) => line.startsWith(old) && !blockId.test(line)) : -1;
      if (at >= 0) parts[at] += ' ^' + id;
    }
    if (at >= 0) taken.add(at);
  }
  return parts.join('');
}
