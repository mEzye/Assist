// Saving and deleting a task, including one occurrence or all of a repeating one.
import { api } from './model';
import type { Task, TaskDraft } from './model';
import { addDays, daysBetween, givenByRule } from '../shared/recurrence';

export type Scope = 'one' | 'all';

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
    ...(shift && series.date ? { date: addDays(series.date, shift) } : {}),
    remind: draft.remind,
    ...(draft.boardId === series.boardId ? {} : { boardId: draft.boardId }),
    repeat: draft.repeat,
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
