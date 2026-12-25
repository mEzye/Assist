// Keeps tasks tied to events in step with them. Callers hold the per-user lock.
import { get, list, put, userById } from './store.js';
import { clockOf, silencePast } from './worker.js';
import { syncTask } from './noteTasks.js';
import { isOccurrence } from './repeat.js';
import { resolveOccurrence } from '../shared/recurrence.js';
import { followTie, placeBy, releaseTie } from '../shared/ties.js';
import type { Tie } from '../shared/ties.js';

const samePlace = (a: any, b: any) => a.date === b.date && a.start === b.start && a.end === b.end;

/** The tie of `next` when its date was changed by hand from `old`: it stops following, or goes with the date. */
export function tieAfterMove(old: any, next: any) {
  if (!old.tie || samePlace(old, next)) return old.tie;
  return next.date === null || old.tie.gone !== undefined ? null : { ...old.tie, own: true };
}

/**
 * The task to store after a request that set `tie` (undefined when it did not), with the date that follows
 * from it. `old` is null for a new task. Null when the tie is not acceptable.
 */
export async function applyTie(uid: string, old: any, record: any, tie: any) {
  if (tie === undefined) return old?.tie ? { ...record, tie: tieAfterMove(old, record) } : record;
  if (tie === null) return { ...record, tie: null };
  if (typeof tie !== 'object' || typeof tie.taskId !== 'string' || !['before', 'after'].includes(tie.when)) return null;
  const kept = old?.tie;
  // A form saved without touching the link of a deleted event.
  if (kept?.gone !== undefined && kept.taskId === tie.taskId && kept.when === tie.when && kept.occurrence === (tie.occurrence ?? null))
    return { ...record, tie: tieAfterMove(old, record) };
  const event = tie.taskId === record.id ? undefined : await get(uid, 'tasks', tie.taskId);
  // Ties only point at tasks without one, so they never form a circle.
  if (!event?.date || (event.tie && kept?.taskId !== event.id)) return null;
  if (event.repeat && !isOccurrence(event, tie.occurrence)) return null;
  const occurrence: string | null = event.repeat ? tie.occurrence : null;
  const clean: Tie = { taskId: event.id, occurrence, when: tie.when, ...(tie.own === true ? { own: true } : {}) };
  const place = clean.own ? {} : placeBy(clean.when, occurrence ? resolveOccurrence(event, occurrence) : event);
  return { ...record, ...place, tie: clean };
}

/**
 * After a request wrote tasks: moves what is tied to a changed event and releases what lost its event.
 * `before` is the list from before the request. Says whether anything changed.
 */
export async function settleTies(uid: string, before: any[]) {
  const timeZone: string | undefined = (await userById(uid))?.timeZone;
  const { today } = clockOf(timeZone);
  let changed = false;
  // A tied task may have been an event itself when others were tied to it: a pass for each step.
  for (let pass = 0; pass < 5; pass++) {
    const tasks = await list(uid, 'tasks');
    let moved = false;
    for (const task of tasks.filter((item: any) => item.tie)) {
      const event = tasks.find((item: any) => item.id === task.tie.taskId);
      const was = before.find((item) => item.id === task.tie.taskId);
      let next = task;
      if (!event) next = releaseTie(task, was?.title ?? '');
      else {
        // A cut line that was pasted back brings its event back.
        if (task.tie.gone !== undefined && !was && pass === 0) {
          const { gone, ...tie } = task.tie;
          next = { ...task, tie };
        }
        next = followTie(next, event, today);
      }
      if (next === task) continue;
      if (!task.noteId && task.start === null && next.start !== null) next = { ...next, remind: true };
      next = silencePast(task, next, timeZone);
      await put(uid, 'tasks', next);
      await syncTask(uid, task, next, false);
      moved = changed = true;
    }
    if (!moved) break;
  }
  return changed;
}
