// Search of the command palette: titles of tasks, notes and boards and the text of notes, in memory.
import { withoutMarks } from '../shared/plainText';
import { nextOccurrence } from '../shared/recurrence';
import { dateKey } from './model';
import type { Board, Note, Task } from './model';
import { noteExcerpt, readingBody, withoutTaskIds } from './notePresentation';

export type Range = [from: number, to: number];
type Entry = { key: string; title: string; boardId: string; done: boolean } & (
  /** `task` is the stored one, `shown` its next occurrence when it repeats. */
  | { kind: 'task'; task: Task; shown: Task }
  | { kind: 'note'; note: Note; text: string; excerpt: string }
  | { kind: 'board'; board: Board }
);
export type Hit = Entry & { marks: Range[]; snippet?: { text: string; marks: Range[] } };

// Keeps the length, so positions found in the folded text fit the original.
const fold = (text: string) => text.toLowerCase().replace(/[’ʼ]/g, "'");

const assistBlock = /^[ \t]*(`{3,}|~{3,})[ \t]*assist\b[\s\S]*?(?:^[ \t]*\1[ \t]*$|(?![\s\S]))/gm;

/** A note's body as words to read: no widgets, task ids or Markdown marks. */
function plainText(note: Note) {
  return withoutTaskIds(readingBody(note).replace(/\r\n?/g, '\n'))
    .replace(assistBlock, ' ')
    .replace(/^[ \t]*(?:(?:[#>]+|[-+*]|\d+[.)])[ \t]+)*(?:\[[ xX]\][ \t]+)?/gm, '')
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*+|`+|~~|__/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function searchIndex(boards: Board[], tasks: Task[], notes: Note[]): Entry[] {
  const today = dateKey();
  return [
    ...boards.map((board): Entry => ({
      kind: 'board', key: 'board:' + board.id, title: board.title, boardId: board.id, done: false, board,
    })),
    ...tasks.map((task): Entry => {
      const shown = task.repeat ? nextOccurrence(task, today) ?? task : task;
      return {
        kind: 'task', key: 'task:' + task.id, title: withoutMarks(shown.title), boardId: task.boardId, done: shown.done, task, shown,
      };
    }),
    ...notes.map((note): Entry => ({
      kind: 'note', key: 'note:' + note.id, title: note.title, boardId: note.boardId, done: false,
      note, text: plainText(note), excerpt: noteExcerpt(note),
    })),
  ];
}

/** Where each word is first found, overlaps joined. */
function marksOf(text: string, words: string[]) {
  const folded = fold(text);
  const found = words
    .map((word): Range => [folded.indexOf(word), folded.indexOf(word) + word.length])
    .filter(([from]) => from >= 0)
    .sort((a, b) => a[0] - b[0]);
  const marks: Range[] = [];
  for (const [from, to] of found) {
    const last = marks[marks.length - 1];
    if (last && from <= last[1]) last[1] = Math.max(last[1], to);
    else marks.push([from, to]);
  }
  return marks;
}

function around(text: string, words: string[], phrase: string) {
  const folded = fold(text);
  let at = folded.indexOf(phrase);
  if (at < 0) at = Math.max(0, ...words.map((word) => folded.indexOf(word)).filter((index) => index >= 0).slice(0, 1));
  const from = at > 28 ? text.indexOf(' ', at - 28) + 1 || at : 0;
  const piece = (from ? '…' : '') + text.slice(Math.min(from, at), at + 90);
  return { text: piece, marks: marksOf(piece, words) };
}

/** Title matches above text matches, open above done, then the closer the title match the higher. */
export function search(index: Entry[], query: string, limit = 30): Hit[] {
  const phrase = fold(query.trim());
  const words = phrase.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const today = Date.parse(dateKey());
  const found: { hit: Hit; rank: number[] }[] = [];
  for (const entry of index) {
    const title = fold(entry.title);
    const inTitle = words.every((word) => title.includes(word));
    if (!inTitle) {
      if (entry.kind !== 'note') continue;
      const all = title + ' ' + fold(entry.text);
      if (!words.every((word) => all.includes(word))) continue;
    }
    const at = title.indexOf(phrase);
    const closeness = at === 0 ? 0 : at > 0 && !/[\p{L}\p{N}]/u.test(title[at - 1]) ? 1 : at > 0 ? 2 : 3;
    const date = entry.kind === 'task' ? entry.shown.date : null;
    found.push({
      hit: {
        ...entry,
        marks: marksOf(entry.title, words),
        ...(entry.kind === 'note' && {
          snippet: inTitle ? { text: entry.excerpt, marks: [] } : around(entry.text, words, phrase),
        }),
      },
      rank: [inTitle ? 0 : 1, entry.done ? 1 : 0, closeness, date ? Math.abs(Date.parse(date) - today) : Infinity],
    });
  }
  return found
    .sort((a, b) => {
      const differs = a.rank.findIndex((value, i) => value !== b.rank[i]);
      return differs < 0 ? a.hit.title.localeCompare(b.hit.title) : a.rank[differs] - b.rank[differs];
    })
    .slice(0, limit)
    .map((item) => item.hit);
}
