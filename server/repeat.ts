// Task routes for repeating tasks: rule validation and the occurrence API.
import { givenByRule, resolveOccurrence } from '../shared/recurrence.js';
import type { OccurrenceChange, Repeat } from '../shared/recurrence.js';
import { isDate } from '../shared/dates.js';

const isInt = (value: unknown, min: number, max: number) =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

/** `repeat` of a task record: absent, null, or a strict rule. A repeating task needs a date. */
export function validRepeat(task: any) {
  const rule = task.repeat;
  if (rule === undefined || rule === null) return true;
  if (typeof rule !== 'object' || Array.isArray(rule) || task.noteId || !isDate(task.date)) return false;
  if (Object.keys(rule).sort().join() !== 'days,every,unit,until') return false;
  if (!['day', 'week', 'month'].includes(rule.unit) || !isInt(rule.every, 1, 52)) return false;
  if (rule.until !== null && !isDate(rule.until)) return false;
  if (rule.days === null) return true;
  return rule.unit === 'week' && Array.isArray(rule.days) && rule.days.length > 0 &&
    rule.days.length <= 7 && new Set(rule.days).size === rule.days.length &&
    rule.days.every((day: unknown) => isInt(day, 1, 7));
}

const sameRule = (a?: Repeat | null, b?: Repeat | null) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Keeps `done` and `changes` consistent after the whole task was created or changed. */
export function settleSeries(old: any, record: any, timeZone = 'UTC') {
  if (!record.repeat) {
    if (old?.repeat) {
      delete record.changes;
      // The anchor may be long past: do not remind for it now. The locale gives `YYYY-MM-DD HH:MM:SS`.
      const [today, clock] = new Date().toLocaleString('sv-SE', { timeZone }).split(' ');
      const minutes = Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));
      if (record.date && (record.date < today || (record.date === today && record.start <= minutes)))
        record.notifiedFor = record.date + ':' + record.start;
      record.notifiedProgress = null;
    }
    return record;
  }
  // Done lives per occurrence. A finished task that starts repeating keeps its first one done.
  if (old && !old.repeat && old.done && givenByRule(record, record.date))
    record.changes = { [record.date]: { done: true } };
  record.done = false;
  if (record.changes && old?.repeat && (!sameRule(old.repeat, record.repeat) || old.date !== record.date))
    record.changes = Object.fromEntries(
      Object.entries(record.changes).filter(([key]) => givenByRule(record, key)),
    );
  return record;
}

const occurrenceFields = ['title', 'date', 'start', 'end', 'done'];

/** Whether `key` is an occurrence of the stored task. */
export const isOccurrence = (task: any, key: unknown): key is string =>
  Boolean(task.repeat) && isDate(key) && givenByRule(task, key);

/** The stored task with `change` as the whole change of occurrence `key`. */
export function withChange(task: any, key: string, change: OccurrenceChange) {
  const changes = { ...task.changes, [key]: change };
  if (!Object.keys(change).length) delete changes[key];
  return { ...task, changes };
}

/**
 * `PATCH` with `occurrence`: the new stored task and the resolved occurrence to validate, or null when
 * the request is not acceptable. Values equal to the series are dropped so that later edits of the
 * series still reach this occurrence.
 */
export function patchOccurrence(task: any, body: any) {
  const key = body.occurrence;
  if (!isOccurrence(task, key) || Object.hasOwn(body, 'repeat')) return null;
  const change: any = { ...task.changes?.[key] };
  for (const field of occurrenceFields)
    if (Object.hasOwn(body, field)) change[field] = body[field];
  delete change.skip;
  const occurrence: any = resolveOccurrence(withChange(task, key, change), key);
  if (!isDate(occurrence.date)) return null;
  if (change.date === key) delete change.date;
  if (change.title === task.title) delete change.title;
  if (change.done === false) delete change.done;
  // Start and end stay together, so a later change of the series cannot leave the end before the start.
  if (occurrence.start === task.start && occurrence.end === task.end) {
    delete change.start;
    delete change.end;
  } else {
    change.start = occurrence.start;
    change.end = occurrence.end;
  }
  return { record: withChange(task, key, change), occurrence };
}
