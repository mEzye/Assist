import { currentLang, translate } from './i18n';
export type Board = {
  id: string;
  title: string;
  color: string;
  layout?: Record<string, unknown>;
};
import type { OccurrenceChange, Repeat } from '../shared/recurrence';
import type { Tie } from '../shared/ties';
import type { PlacedWidget, WidgetTemplate } from '../shared/widgets';
export type { Repeat };
export type Task = {
  id: string;
  boardId: string;
  title: string;
  date: string | null;
  start: number | null;
  end: number | null;
  done: boolean;
  remind: boolean;
  /** Minutes before the start to remind; missing means at the start. */
  remindBefore?: number;
  googleId?: string | null;
  repeat?: Repeat | null;
  /** Keyed by the date the repeat rule gives for the occurrence. */
  changes?: Record<string, OccurrenceChange>;
  /** Set on the client for an expanded occurrence: its key in `changes`. */
  occurrence?: string;
  /** The event this task is to be done before or after. */
  tie?: Tie | null;
  /** The note whose checkbox line owns this task. Set by the server. */
  noteId?: string | null;
  /** The `^t-…` id of that line. */
  blockId?: string | null;
  /** The note of the event, one for a whole series. It may have been deleted. */
  eventNoteId?: string | null;
};
export type Note = {
  id: string;
  boardId: string;
  title: string;
  body: string;
  revision?: number;
};
export type Workspace = {
  boards: Board[];
  tasks: Task[];
  notes: Note[];
  widgets?: PlacedWidget[];
  /** Custom ones only; the standard ones are in `shared/widgets.ts`. */
  templates?: WidgetTemplate[];
};
export type Session = {
  user: { name: string; email: string } | null;
  googleEnabled: boolean;
  pushKey?: string;
};
export type TaskDraft = Omit<Task, 'id' | 'googleId' | 'changes' | 'occurrence' | 'noteId' | 'blockId' | 'eventNoteId'>;

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function api<T>(
  path: string,
  method = 'GET',
  data?: unknown,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch('/api' + path, {
      method,
      headers: {
        'X-Assist-Lang': currentLang(),
        ...(data === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      body: data === undefined ? undefined : JSON.stringify(data),
    });
  } catch {
    throw new Error(translate('api.offline'));
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const message = typeof result?.error === 'string' && result.statusCode === undefined
      ? result.error
      : response.status >= 500 ? translate('api.serverError') : translate('api.failed');
    throw new ApiError(response.status, message);
  }
  return result as T;
}

export function dateKey(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}
/** Minutes of the day that have passed. */
export const dayMinutes = (date = new Date()) => date.getHours() * 60 + date.getMinutes();
export const localDate = (key: string) => new Date(key + 'T12:00:00');
export const moveDay = (key: string, delta: number) => {
  const date = localDate(key);
  date.setDate(date.getDate() + delta);
  return dateKey(date);
};
export { clockText } from '../shared/dates';

export function timeValue(value: string) {
  const [hour, minute] = value.split(':').map(Number);
  return hour * 60 + minute;
}

export const TIMELINE_SCALE = 1.65;
export const LAST_MINUTE = 1439;

export function taskWidth(task: Task) {
  if (task.start === null || task.end === null || task.end === task.start)
    return 139;
  return Math.max(36, (task.end - task.start) * TIMELINE_SCALE - 3);
}

/** A task takes one lane; a stack of overlapping tasks takes `rows` lanes as one block. */
export function lanesFor(tasks: Task[], stacks: { cards: Task[]; rows: number }[] = []) {
  const occupiedUntil: number[] = [];
  const startOf = (cards: Task[]) => Math.min(...cards.map((task) => task.start!));
  const endOf = (cards: Task[]) => Math.max(...cards.map((task) => task.end ?? task.start!));
  return [
    ...tasks.filter((task) => task.start !== null).map((task) => ({ cards: [task], rows: 1 })),
    ...stacks,
  ]
    .sort(
      (a, b) =>
        startOf(a.cards) - startOf(b.cards) ||
        endOf(b.cards) - endOf(a.cards) ||
        a.cards[0].id.localeCompare(b.cards[0].id),
    )
    .map(({ cards, rows }) => {
      const start = startOf(cards);
      const taken = (lane: number) =>
        occupiedUntil.slice(lane, lane + rows).some((until) => until > start);
      let lane = 0;
      while (taken(lane)) lane += 1;
      const until = Math.max(...cards.map((task) => task.start! + (taskWidth(task) + 3) / TIMELINE_SCALE));
      for (let row = lane; row < lane + rows; row += 1) occupiedUntil[row] = until;
      return { cards, rows, lane };
    });
}
