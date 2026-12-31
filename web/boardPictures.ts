// Pictures of boards: still copies of their elements, kept drawn but unseen, so that a board can come onto the
// screen in the next frame. They are taken when nothing happens, and one that is out of date is not used.
import { useEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { flushSync } from 'react-dom';
import { whenIdle } from './idle';

/** Quiet for this long before a picture of the open board is taken. */
const calm = 700;
/** Each picture takes a few megabytes of the memory of the graphics card. */
const most = 6;

/** The board React draws, not one of the copies beside it. */
export const liveBoard = (surface: HTMLElement) =>
  surface.querySelector<HTMLElement>(':scope > .workspace:not([data-board-copy])');

/** A picture of an element made of the same elements: nothing in it lives or answers. */
export function stillCopy(element: HTMLElement) {
  const copy = element.cloneNode(true) as HTMLElement;
  copy.dataset.boardCopy = '';
  copy.inert = true;
  copy.ariaHidden = 'true';
  // A clone starts without what is not in the markup.
  const fields = 'canvas, input, textarea, select, img';
  const copies = copy.querySelectorAll(fields);
  element.querySelectorAll(fields).forEach((from, i) => {
    const to = copies[i];
    if (from instanceof HTMLCanvasElement) {
      if (from.width && from.height) (to as HTMLCanvasElement).getContext('2d')?.drawImage(from, 0, 0);
    } else if (from instanceof HTMLImageElement) {
      (to as HTMLImageElement).loading = 'eager';
      (to as HTMLImageElement).decoding = 'sync';
    } else (to as HTMLInputElement).value = (from as HTMLInputElement).value;
  });
  return copy;
}

/** Scrolls the copy like the original. Both must be on the page. */
export function copyScroll(from: Element, to: Element) {
  const scrolled: [Element, number, number][] = [];
  const copies = [to, ...to.getElementsByTagName('*')];
  [from, ...from.getElementsByTagName('*')].forEach((element, i) => {
    const copy = copies[i];
    if (element.scrollTop !== copy.scrollTop || element.scrollLeft !== copy.scrollLeft)
      scrolled.push([copy, element.scrollLeft, element.scrollTop]);
  });
  for (const [element, left, top] of scrolled) element.scrollTo({ left, top, behavior: 'instant' });
}

const paneKinds = ['grain-out', 'plate-out', 'grain-in', 'plate-in', 'blur'] as const;
let panes: Record<(typeof paneKinds)[number], HTMLElement> | undefined;

/** The glass. It stays on the page, unseen, so that it is drawn only once. */
export function layPanes(surface: HTMLElement) {
  if (panes?.blur.parentElement === surface) return panes;
  const glass = Object.fromEntries(paneKinds.map((kind): [string, HTMLElement] => {
    const element = document.createElement('div');
    element.className = 'board-pane';
    element.dataset.pane = kind;
    element.ariaHidden = 'true';
    return [kind, element];
  })) as NonNullable<typeof panes>;
  surface.append(...Object.values(glass));
  return panes = glass;
}

/** A hidden page has no frames, and must not wait for one. */
const nextFrame = () => new Promise<unknown>((resolve) => {
  requestAnimationFrame(resolve);
  setTimeout(resolve, 100);
});

export function useBoardPictures({ surface, boardId, boardIds, plain, describe }: {
  surface: RefObject<HTMLElement | null>;
  boardId: string;
  boardIds: string[];
  /** The open board looks the way it does when one comes to it: no open note, nothing picked or moving. */
  plain: boolean;
  /** Everything a board shows, as text: a picture is good while this is the same. */
  describe: (id: string) => string;
}) {
  const pictures = useRef(new Map<string, { element: HTMLElement; shows: string; markup: string }>());
  const now = useRef({ boardId, boardIds, plain, describe });
  now.current = { boardId, boardIds, plain, describe };

  function drop(id: string) {
    pictures.current.get(id)?.element.remove();
    pictures.current.delete(id);
  }

  function take(id: string) {
    const live = surface.current && liveBoard(surface.current);
    if (!live) return;
    const shows = now.current.describe(id);
    const markup = live.innerHTML;
    const known = pictures.current.get(id);
    if (known?.markup === markup) {
      known.shows = shows;
      return copyScroll(live, known.element);
    }
    drop(id);
    const element = stillCopy(live);
    pictures.current.set(id, { element, shows, markup });
    surface.current!.append(element);
    copyScroll(live, element);
    // The one taken longest ago goes first.
    for (const old of [...pictures.current.keys()].slice(0, -most)) drop(old);
  }

  // The open board, each time it has changed and is calm again.
  useEffect(() => {
    const live = surface.current && liveBoard(surface.current);
    // Pictures are for a computer: a phone shows its boards in a column and has less memory.
    if (!live || !boardId || !matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    layPanes(surface.current!);
    let timer = 0;
    let cancel = () => {};
    const later = () => {
      clearTimeout(timer);
      cancel();
      timer = window.setTimeout(() => {
        cancel = whenIdle(() => {
          if (document.documentElement.dataset.boardTransition || document.hidden) return later();
          if (now.current.plain) take(boardId);
          else drop(boardId);
        });
      }, calm);
    };
    // The board itself changes only when it moves.
    const observer = new MutationObserver((changes) => changes.some((change) => change.target !== live) && later());
    observer.observe(live, { subtree: true, childList: true, characterData: true, attributes: true });
    live.addEventListener('scroll', later, { capture: true, passive: true });
    later();
    return () => {
      clearTimeout(timer);
      cancel();
      observer.disconnect();
      live.removeEventListener('scroll', later, { capture: true });
    };
  }, [boardId, plain]);

  const known = boardIds.join();
  useEffect(() => {
    for (const id of pictures.current.keys()) if (!boardIds.includes(id)) drop(id);
  }, [known]);

  return {
    /** The picture of a board, unless the board has changed since. */
    pictureOf(id: string) {
      const picture = pictures.current.get(id);
      if (!picture || picture.shows !== now.current.describe(id)) return;
      // The timeline stays the same one on every board, and so does the place it is scrolled to.
      const [from, to] = [liveBoard(surface.current!), picture.element].map((board) => board?.querySelector('.timeline-view'));
      if (from && to && from.scrollLeft !== to.scrollLeft) to.scrollLeft = from.scrollLeft;
      return picture.element;
    },
    /** Behind the loading screen: shows the other boards one after another and takes a picture of each. */
    async takeAll(show: (id: string | undefined) => void) {
      if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
      try {
        const { boardId: open, boardIds: ids } = now.current;
        for (const id of ids.filter((item) => item !== open).slice(0, most - 1)) {
          flushSync(() => show(id));
          // Once for what is measured after the first drawing, once for what follows from it.
          await nextFrame();
          await nextFrame();
          take(id);
        }
      } finally {
        flushSync(() => show(undefined));
      }
    },
  };
}
