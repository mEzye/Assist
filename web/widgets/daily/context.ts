// What the widgets of Daily need from the app: tasks, notes and boards of all boards, and the actions on them.
import { createContext, useContext } from 'react';
import type { Board, Note, Task } from '../../model';

export type Daily = {
  tasks: Task[];
  /** With what is typed and not saved yet. */
  notes: Note[];
  boards: Board[];
  toggleTask: (task: Task) => void;
  openTask: (task: Task) => void;
  /** Also a note of another board. */
  openNote: (note: Note) => void;
  saveSettings: (widgetId: string, settings: Record<string, unknown>) => Promise<boolean>;
};

export const DailyContext = createContext<Daily | null>(null);
export const useDaily = () => useContext(DailyContext)!;
