import { flushSync } from 'react-dom';
import { readLine } from '../shared/noteTasks';
import { withoutMarks } from '../shared/plainText';
import type { Note } from './model';

export function animateNoteClose(update: () => void) {
  const root = document.documentElement;
  if (
    !document.startViewTransition ||
    root.matches('[data-theme-transition], [data-note-transition], [data-board-transition]') ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  ) {
    update();
    return;
  }

  root.dataset.noteTransition = 'close';
  const transition = document.startViewTransition(() => flushSync(update));
  function finish() {
    delete root.dataset.noteTransition;
  }
  void transition.ready.catch(() => {});
  void transition.finished.then(finish, finish);
}

export function readingBody(note: Note) {
  const firstHeading = note.body.match(/^#[ \t]+([^\r\n]+)(?:\r?\n|$)/);
  return firstHeading?.[1].trim() === note.title.trim()
    ? note.body.slice(firstHeading[0].length).trimStart()
    : note.body;
}

/** Task ids are link plumbing, not text to read. */
export const withoutTaskIds = (body: string) => body.replace(/[ \t]+\^t-[a-z0-9]+[ \t]*$/gm, '');

export function noteExcerpt(note: Note) {
  return withoutTaskIds(readingBody(note)).split(/\r?\n/)
    // A task line reads as its title. The day does not matter: the date is not shown.
    .map((line) => withoutMarks(readLine(line, '2000-01-01')?.title ?? line.replace(/^(?:[#>\s-]|\*(?!\*))+/, '')).trim())
    .find(Boolean)?.slice(0, 100) ?? '';
}
