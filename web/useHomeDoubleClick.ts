// A double click on the board name, or on an empty place beside the boards at the top, goes Home.
import { useRef } from 'react';
import type { MouseEvent, RefObject } from 'react';

export function useHomeDoubleClick({ surface, listOpen, setListOpen, goHome }: {
  surface: RefObject<HTMLDivElement | null>;
  /** The board switcher. */
  listOpen: boolean;
  setListOpen: (open: boolean) => void;
  goHome: () => void;
}) {
  // A click on the board name waits here, in case it is the first of a double click.
  const nameClick = useRef<number>(undefined);

  function home() {
    window.clearTimeout(nameClick.current);
    goHome();
  }
  /** Is the pointer on the top strip, but not on its buttons at the right or on a widget scrolled under it? */
  function onTopStrip(event: MouseEvent) {
    const target = event.target as Element;
    const strip = surface.current?.querySelector('.workspace-controls')?.getBoundingClientRect();
    const actions = surface.current?.querySelector('.workspace-actions')?.getBoundingClientRect();
    return Boolean(strip && actions && event.clientY <= strip.bottom &&
      (event.clientX < actions.left || event.clientX > actions.right) &&
      !target.closest('[data-widget], .tile-divider, .empty-widget-grid button'));
  }
  const onButton = (event: MouseEvent) => Boolean((event.target as Element).closest('button'));

  return {
    clickName(event: MouseEvent) {
      window.clearTimeout(nameClick.current);
      // The second click of a double click.
      if (event.detail > 1) return;
      if (listOpen) return setListOpen(false);
      if (event.detail === 0) return setListOpen(true);
      nameClick.current = window.setTimeout(() => setListOpen(true), 250);
    },
    // A double click must not select text.
    stripHandlers: {
      onMouseDown: (event: MouseEvent) => event.detail > 1 && onTopStrip(event) && event.preventDefault(),
      onDoubleClick: (event: MouseEvent) => onTopStrip(event) && home(),
    },
    switcherHandlers: {
      onMouseDown: (event: MouseEvent) => event.detail > 1 && !onButton(event) && event.preventDefault(),
      onDoubleClick: (event: MouseEvent) => !onButton(event) && home(),
    },
  };
}
