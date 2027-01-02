// The global keyboard shortcuts of the signed-in app.
import { useEffect, useRef } from 'react';
import { moveDay } from './model';
import type { Board } from './model';

export function useShortcuts({ active, date, setDate, boards, openPalette, newIdea, newTask, newNote, goToNow, switchBoard,
  picked, deletePicked, clearPicked, openPicked }: {
  /** False while something else owns the keys. */
  active: boolean;
  date: string;
  setDate: (date: string) => void;
  boards: Board[];
  openPalette: (help?: boolean) => void;
  newIdea: () => void;
  newTask: () => void;
  newNote: () => void;
  goToNow: () => void;
  switchBoard: (id: string) => void;
  /** How many tasks or notes are selected. */
  picked: number;
  deletePicked: () => void;
  clearPicked: () => void;
  /** Set when exactly one task is selected. */
  openPicked?: () => void;
}) {
  // Keys are read by position (`event.code`), so they work on the Ukrainian layout too.
  const shortcuts = useRef<(event: KeyboardEvent) => void>(() => {});
  shortcuts.current = (event) => {
    if (!active || event.defaultPrevented || event.isComposing) return;
    if (document.querySelector('[role="dialog"], [role="menu"]')) return;
    const target = event.target instanceof Element ? event.target : document.body;
    // Also a dialog that this key has just closed.
    if (target.closest('[role="dialog"]')) return;
    const typing = target.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), .cm-editor');
    const { code } = event;
    const modified = event.ctrlKey || event.metaKey || event.altKey;
    let run: (() => void) | undefined;
    // Ctrl+K also works while typing, for example in a note.
    if (code === 'KeyK' && (event.ctrlKey || event.metaKey) && !event.altKey && !event.shiftKey) run = () => openPalette();
    else if (modified || typing) return;
    else if (code === 'Slash') run = () => openPalette(event.shiftKey);
    else if (event.shiftKey) return;
    else if (code === 'ArrowLeft' || code === 'ArrowRight') {
      // The time scale and the tile dividers use the arrows themselves.
      if (!target.closest('.timeline-view, [role="separator"]'))
        run = () => setDate(moveDay(date, code === 'ArrowLeft' ? -1 : 1));
    } else if (event.repeat) return;
    else if (code === 'KeyI') run = newIdea;
    else if (code === 'KeyN') run = newTask;
    else if (code === 'KeyM') run = newNote;
    else if (code === 'KeyT') run = goToNow;
    else if (code === 'Delete' || code === 'Backspace') run = picked ? deletePicked : undefined;
    else if (code === 'Escape') run = picked ? clearPicked : undefined;
    else if (code === 'Enter' || code === 'NumpadEnter') {
      // A focused button or link keeps its Enter.
      if (!target.closest('button, a, summary')) run = openPicked;
    }
    else if (/^Digit[1-9]$/.test(code)) {
      const found = boards[Number(code.slice(5)) - 1];
      if (found) run = () => switchBoard(found.id);
    }
    if (!run) return;
    event.preventDefault();
    run();
  };
  useEffect(() => {
    const listen = (event: KeyboardEvent) => shortcuts.current(event);
    window.addEventListener('keydown', listen);
    return () => window.removeEventListener('keydown', listen);
  }, []);
}
