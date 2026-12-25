// Keeps checkbox lines and their tasks in step. Callers hold the per-user lock.
import { randomBytes } from 'node:crypto';
import { id as newRecordId, get, list, put, remove, userById } from './store.js';
import { clockOf, silencePast } from './worker.js';
import { defaultLead } from '../shared/reminders.js';
import { parseNoteLines, removeLine, settleIds, splitLines, stampLine, writeLine } from '../shared/noteTasks.js';

const newBlockId = () => 't-' + randomBytes(4).toString('hex');

const zoneOf = async (uid: string): Promise<string | undefined> => (await userById(uid))?.timeZone;

// A line that is cut and pasted is saved without it in between. Its task waits here, by user and block id,
// so that it comes back as it was. Lost on a restart: then the line becomes a new task.
const cut = new Map<string, { task: any; at: number }>();
const KEEP = 60 * 60_000;

function rememberCut(uid: string, task: any) {
  for (const [key, { at }] of cut)
    if (at < Date.now() - KEEP || cut.size >= 5000) cut.delete(key);
  cut.set(uid + ':' + task.blockId, { task, at: Date.now() });
}

/** The task of a line that came back to `note`, or a new one. */
function takeCut(uid: string, note: any, line: any) {
  const key = uid + ':' + line.blockId;
  const old = cut.get(key)?.task;
  if (!old) return { id: newRecordId(), boardId: note.boardId, noteId: note.id, ...line };
  cut.delete(key);
  const { remind, timed, remindBefore, ...text } = line;
  const task = { ...old, ...text, noteId: note.id, ...(old.noteId === note.id ? {} : { boardId: note.boardId }) };
  firstStart(old, task);
  return task;
}

/** Turns the reminder on when a task first gets a start time. `timed` remembers that it had one. */
function firstStart(old: any, next: any) {
  if (next.start === null || old.timed) return;
  if (old.start === null) {
    next.remind = true;
    next.remindBefore ??= defaultLead(next.start, next.end);
  }
  next.timed = true;
}

/** Works out the new body and task writes for a saved note. Pure apart from new ids. */
export function planSync(body: string, previous: string, tasks: any[], today: string, makeId = newBlockId) {
  body = settleIds(body, today);
  const parts = splitLines(body);
  // Empty checkboxes are here too: a task whose line is being retyped must keep it.
  const lines = parseNoteLines(body, today);
  const oldIndex = new Map(parseNoteLines(previous, today).flatMap((line) => line.id ? [[line.id.value, line.index]] : []));
  const claimed = new Map<(typeof lines)[number], any>();
  const free = new Set(tasks);
  const claim = (line: (typeof lines)[number], task: any) => {
    claimed.set(line, task);
    free.delete(task);
  };
  const sameTime = (line: (typeof lines)[number], task: any) =>
    Boolean(line.value) && line.value!.date === task.date && line.value!.start === task.start && line.value!.end === task.end;
  const distance = (line: (typeof lines)[number], task: any) =>
    Math.abs(line.index - (oldIndex.get(task.blockId) ?? line.index));

  // By id. Of two copies, the one that still matches the task is the original.
  for (const task of tasks) {
    const rank = (line: (typeof lines)[number]) =>
      (line.value ? 0 : 4) + (line.title === task.title ? 0 : 2) + (sameTime(line, task) ? 0 : 1);
    const [best] = lines.filter((line) => line.id?.value === task.blockId && !claimed.has(line))
      .sort((a, b) => rank(a) - rank(b) || a.index - b.index);
    if (best) claim(best, task);
  }
  // A line that lost its id: same title first, then same position.
  for (const task of [...free]) {
    const [best] = lines.filter((line) => line.value && !line.id && !claimed.has(line) && line.title === task.title)
      .sort((a, b) => Number(sameTime(b, task)) - Number(sameTime(a, task)) || distance(a, task) - distance(b, task));
    if (best) claim(best, task);
  }
  for (const task of [...free]) {
    const at = oldIndex.get(task.blockId);
    const line = lines.find((item) => item.value && !item.id && !claimed.has(item) && item.index === at);
    if (line) claim(line, task);
  }

  const used = new Set([...claimed.values()].map((task) => task.blockId as string));
  const update: any[] = [];
  const create: any[] = [];
  for (const line of lines) {
    const task = claimed.get(line);
    if (task) {
      // An emptied line keeps the task as it was until it has text again.
      const next = line.value
        ? { ...task, ...line.value, title: line.title, done: line.done }
        : { ...task, done: line.done };
      firstStart(task, next);
      if (JSON.stringify(next) !== JSON.stringify(task)) update.push(next);
      parts[line.index] = stampLine(parts[line.index], line, task.blockId);
    } else if (line.value) {
      let blockId = line.id?.value;
      if (!blockId || used.has(blockId)) blockId = makeId();
      used.add(blockId);
      create.push({
        title: line.title, ...line.value, done: line.done, remind: line.value.start !== null, blockId,
        ...(line.value.start === null ? {} : { timed: true, remindBefore: defaultLead(line.value.start, line.value.end) }),
      });
      parts[line.index] = stampLine(parts[line.index], line, blockId);
    }
  }
  return { body: parts.join(''), create, update, remove: [...free] };
}

const linkedTasks = async (uid: string, noteId: string) =>
  (await list(uid, 'tasks')).filter((task: any) => task.noteId === noteId);

/**
 * Call before storing `note`: returns the body to store and `apply`, which writes the tasks
 * once the note itself is saved. `previous` is the stored note, if there is one.
 */
export async function prepareNote(uid: string, note: any, previous?: any) {
  const timeZone = await zoneOf(uid);
  const tasks = previous ? await linkedTasks(uid, note.id) : [];
  const plan = planSync(note.body, previous?.body ?? '', tasks, clockOf(timeZone).today);
  const moved = previous && previous.boardId !== note.boardId;
  return {
    body: plan.body,
    async apply() {
      for (const task of plan.remove) {
        rememberCut(uid, task);
        await remove(uid, 'tasks', task.id);
      }
      for (const task of plan.update)
        await put(uid, 'tasks', silencePast(tasks.find((item) => item.id === task.id), task, timeZone));
      for (const line of plan.create)
        await put(uid, 'tasks', silencePast(null, takeCut(uid, note, line), timeZone));
      if (moved)
        for (const task of await linkedTasks(uid, note.id))
          await put(uid, 'tasks', { ...task, boardId: note.boardId });
    },
  };
}

async function editNote(uid: string, task: any, change: (body: string, index: number, today: string) => string) {
  const note = await get(uid, 'notes', task.noteId);
  if (!note) return;
  const { today } = clockOf(await zoneOf(uid));
  const found = parseNoteLines(note.body, today).find((line) => line.id?.value === task.blockId);
  if (!found) return;
  const body = change(note.body, found.index, today);
  if (body !== note.body) await put(uid, 'notes', { ...note, body, revision: (note.revision || 0) + 1 });
}

/**
 * A linked task was patched from `old`: rewrite its line. `choseRemind` is true when the
 * request set the reminder itself. Returns the task to answer with.
 */
export async function syncTask(uid: string, old: any, task: any, choseRemind: boolean) {
  if (!task.noteId) return task;
  let next = { ...task };
  if (choseRemind) {
    if (next.start !== null) next.timed = true;
  } else firstStart(old, next);
  if (next.remind !== task.remind || next.timed !== task.timed) {
    next = silencePast(old, next, await zoneOf(uid));
    await put(uid, 'tasks', next);
  }
  await editNote(uid, next, (body, index, today) => {
    const parts = splitLines(body);
    parts[index] = writeLine(parts[index], next, next.blockId, today);
    return parts.join('');
  });
  return next;
}

/** The task is going away: so is its line, or saving the note would create the task again. */
export async function unlinkTask(uid: string, task: any) {
  if (task.noteId) await editNote(uid, task, removeLine);
}

export async function dropNoteTasks(uid: string, noteId: string) {
  for (const task of await linkedTasks(uid, noteId)) await remove(uid, 'tasks', task.id);
}

/** Before a board and its records are removed: fix links that cross boards. */
export async function dropBoardLinks(uid: string, boardId: string) {
  const notes = await list(uid, 'notes');
  for (const note of notes.filter((item: any) => item.boardId === boardId)) await dropNoteTasks(uid, note.id);
  for (const task of await list(uid, 'tasks'))
    if (task.boardId === boardId) await unlinkTask(uid, task);
}
