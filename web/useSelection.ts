// The state of a selection: which board and day it was made on, and the click elsewhere that clears it.
import { useEffect, useState } from 'react';
import { nextPick } from './selection';
import type { PickMode, Picked } from './selection';

/** Belongs to the board, and for tasks the day, it was made on: elsewhere it does not show. */
export type Selection = Picked & {
  kind: 'tasks' | 'notes';
  boardId: string;
  day?: string;
  /** Made on a timeline inside the open note. */
  inNote?: boolean;
};

export function useSelection(boardId: string) {
  const [selection, setSelection] = useState<Selection>();

  // A click on anything that is not a control of its own clears the selection.
  // Caught on the way down, while the clicked element is still on the page.
  useEffect(() => {
    function clickOutside(event: MouseEvent) {
      if (event.ctrlKey || event.metaKey || event.shiftKey) return;
      if (event.target instanceof Element && !event.target.closest(
        'button, select, input, a, .timeline-view, .overlay, [role="dialog"], .toast, .selection-bar',
      )) setSelection(undefined);
    }
    document.addEventListener('click', clickOutside, true);
    return () => document.removeEventListener('click', clickOutside, true);
  }, []);

  /** The selection, when it was made on the board on the screen. */
  const here = selection?.boardId === boardId ? selection : undefined;

  /**
   * Selects on a click: `order` lists the keys as shown, `shown` the selected ones of this kind that are on the screen.
   * Tasks and notes are never selected together.
   */
  function pick(
    kind: Selection['kind'], key: string, order: string[], mode: PickMode, shown: string[],
    place: Pick<Selection, 'day' | 'inNote'> = {},
  ) {
    const same = here?.kind === kind && here.day === place.day && Boolean(here.inNote) === Boolean(place.inNote);
    setSelection({
      kind, boardId, ...place,
      ...nextPick(same ? { keys: shown, anchor: here.anchor } : undefined, key, order, mode),
    });
  }

  return { selection, setSelection, here, pick, clear: () => setSelection(undefined) };
}
