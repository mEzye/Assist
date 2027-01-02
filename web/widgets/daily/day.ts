// What belongs to a day, out of the tasks and notes of all boards. Pure.
import { expandTasks } from '../../../shared/recurrence';
import type { Note, Task } from '../../model';

/** The tasks and events of `day`: all-day ones first, then by time. */
export const tasksOfDay = (tasks: Task[], day: string): Task[] =>
  expandTasks(tasks, day)
    .filter((task) => task.date === day)
    .sort((a, b) => (a.start ?? -1) - (b.start ?? -1) || (a.end ?? -1) - (b.end ?? -1) || a.title.localeCompare(b.title));

export type DayNote = { note: Note; events: Task[] };

/** The notes of the day's events and the notes with a task line of the day, each once, in the order of the day. */
export function notesOfDay(tasks: Task[], notes: Note[], day: string): DayNote[] {
  const byId = new Map(notes.map((note) => [note.id, note]));
  const found = new Map<string, DayNote>();
  for (const task of tasksOfDay(tasks, day))
    for (const id of new Set([task.eventNoteId, task.noteId])) {
      const note = id ? byId.get(id) : undefined;
      if (!note) continue;
      const entry = found.get(note.id);
      if (entry) entry.events.push(task);
      else found.set(note.id, { note, events: [task] });
    }
  return [...found.values()];
}
