import { translate } from './i18n';
import { clockText } from './model';
import type { Board, Task } from './model';

/** One task of an overlap in words. */
export function overlapItem(task: Task, boards: Board[]) {
  const board = boards.find((item) => item.id === task.boardId);
  return translate('overlap.item', {
    title: task.title,
    board: board ? ` (${board.title})` : '',
    // Word joiners keep a time range on one line.
    from: clockText(task.start!) + '\u2060',
    to: '\u2060' + clockText(task.end!),
  });
}
