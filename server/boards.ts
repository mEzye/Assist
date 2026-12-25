import { list, put } from './store.js';
import { HOME_BOARD } from '../shared/homeBoard.js';

/** The user's boards: Home first, the others in the order they appeared. Creates what is missing. */
export async function boardsOf(userId: string) {
  const boards: any[] = await list(userId, 'boards');
  if (!boards.some((board) => board.id === HOME_BOARD)) {
    const home = { id: HOME_BOARD, title: 'Home', color: '#64748b' };
    await put(userId, 'boards', home);
    boards.push(home);
  }
  // Boards from before `order` keep the order the database gives them now.
  const unordered = boards.filter((board) => board.id !== HOME_BOARD && board.order === undefined);
  for (const [order, board] of unordered.entries()) {
    board.order = order;
    await put(userId, 'boards', board);
  }
  const rank = (board: any) => board.id === HOME_BOARD ? -1 : board.order;
  return boards.sort((a, b) => rank(a) - rank(b) || a.id.localeCompare(b.id));
}
