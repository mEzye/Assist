// Saving and deleting a task, including one occurrence or all of a repeating one.
import { api } from './model';
import type { Repeat, Task, TaskDraft } from './model';
import { isDate } from '../shared/dates';
import { addDays, daysBetween, givenByRule, isoWeekday } from '../shared/recurrence';

export type Scope = 'one' | 'all';

/** A monthly start keeps the day of `next`, in the first month of the series that has such a day. */
function monthlyStart(first: string, every: number, key: string, next: string) {
  const months = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;
  for (let at = months(first) + months(next) - months(key); at < months(next); at += every) {
    const date = `${Math.floor(at / 12)}-${String(at % 12 + 1).padStart(2, '0')}-${next.slice(8)}`;
    if (isDate(date)) return date;
  }
  return next;
}

/** The start and rule of the series after its occurrence `key` moved by `shift` days. */
function moveSeries(series: Task, repeat: Repeat, key: string, shift: number) {
  const next = addDays(key, shift);
  if (repeat.unit === 'month') return { date: monthlyStart(series.date!, repeat.every, key, next), repeat };
  const from = isoWeekday(key);
  const to = isoWeekday(next);
  let { days } = repeat;
  const before = series.repeat?.unit === 'week' ? series.repeat.days ?? [isoWeekday(series.date!)] : [];
  // The weekday moves with the date, unless other days were picked in the form.
  if (days?.includes(from) && [...days].sort().join() === [...before].sort().join())
    days = [...new Set(days.map((day) => (day === from ? to : day)))].sort();
  // With several weekdays the others stay, so the start must not pass them.
  const stays = days && days.length > 1 && from !== to;
  const date = stays ? (next < series.date! ? next : series.date!) : addDays(series.date!, shift);
  return { date, repeat: { ...repeat, days } };
}

/**
 * `series` is the stored task, `shown` what the form was opened with (an occurrence when
 * `shown.occurrence` is set). Both are null for a new task. Without `scope` only `done` changed.
 */
export async function saveTask(series: Task | null, shown: Task | null, draft: TaskDraft, scope?: Scope) {
  if (!series || !shown) return api<Task>('/tasks', 'POST', draft);
  const path = '/tasks/' + series.id;
  const key = shown.occurrence;
  if (!series.repeat || !key) return api<Task>(path, 'PATCH', draft);
  const { title, date, start, end, done } = draft;
  if (!scope) return api<Task>(path, 'PATCH', { occurrence: key, done });
  if (scope === 'one') return api<Task>(path, 'PATCH', { occurrence: key, title, date, start, end, done });
  // It stops repeating: what is left is the task as shown in the form.
  if (!draft.repeat) return api<Task>(path, 'PATCH', draft);

  // Only what was edited goes to the series, so this occurrence's own values do not spread to the others.
  const edited = {
    ...(title === shown.title ? {} : { title }),
    ...(start === shown.start && end === shown.end ? {} : { start, end }),
  };
  const shift = date && shown.date ? daysBetween(shown.date, date) : 0;
  const saved = await api<Task>(path, 'PATCH', {
    ...edited,
    // An occurrence without a time has no reminder to choose.
    ...(start === null && shown.start === null ? {} : { remind: draft.remind, remindBefore: draft.remindBefore }),
    ...(draft.boardId === series.boardId ? {} : { boardId: draft.boardId }),
    ...(shift && series.date ? moveSeries(series, draft.repeat, key, shift) : { repeat: draft.repeat }),
  });
  const next = shift ? addDays(key, shift) : key;
  if (!givenByRule(saved, next)) return saved;
  const own = saved.changes?.[next];
  if (done === Boolean(own?.done) && !(own && Object.keys(edited).length)) return saved;
  return api<Task>(path, 'PATCH', { occurrence: next, ...edited, done });
}

export function deleteTask(shown: Task, scope?: Scope) {
  return api('/tasks/' + shown.id + (scope === 'one' ? '?occurrence=' + shown.occurrence : ''), 'DELETE');
}
