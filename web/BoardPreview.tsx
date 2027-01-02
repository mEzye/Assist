// What the boards look like, above their names in the switcher. The drawing is in `boardStrip.ts`, in a worker; the names stay
// the way in for the keyboard and screen readers.
import { useEffect, useImperativeHandle, useLayoutEffect, useRef } from 'react';
import type { Ref } from 'react';
import './boardPreview.css';
import { canHover } from './boardMiniature';
import { openBoardStrip } from './boardStripLink';
import type { BoardStrip } from './boardStripLink';

/** How long the capsule takes to fade, see `boardPreview.css`. */
const capsuleFade = 300;

export type BoardPreviewsHandle = Pick<BoardStrip, 'follow' | 'leave' | 'place' | 'setPicture'>;

export function BoardPreviews({ ref, open, capsuleOpen, current, boards, onPick, onGone }: {
  ref: Ref<BoardPreviewsHandle>;
  open: boolean;
  /** The capsule also stays without the strip, under the panel of a board. */
  capsuleOpen: boolean;
  /** The place of the open board. */
  current: number;
  /** The ids. */
  boards: string[];
  onPick: (id: string) => void;
  /** The strip and the capsule are gone, after `capsuleOpen` turned false. */
  onGone: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strip = useRef<BoardStrip>(undefined);
  const fade = useRef<number>(undefined);
  const now = useRef({ capsuleOpen, onGone });
  now.current = { capsuleOpen, onGone };
  const capsule = () => canvas.current?.parentElement?.querySelector<HTMLElement>('.board-options') ?? null;

  function fadeCapsule() {
    if (now.current.capsuleOpen) return;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return now.current.onGone();
    capsule()?.setAttribute('data-gone', '');
    fade.current = window.setTimeout(() => now.current.onGone(), capsuleFade);
  }

  useLayoutEffect(() => {
    strip.current = openBoardStrip(canvas.current!, { capsule, onUnder: fadeCapsule });
    return () => {
      clearTimeout(fade.current);
      strip.current?.destroy();
    };
  }, []);

  useImperativeHandle(ref, () => ({
    follow: (x, names) => strip.current?.follow(x, names),
    leave: () => strip.current?.leave(),
    place: (at) => strip.current?.place(at),
    setPicture: async (id, picture) => canHover() ? strip.current?.setPicture(id, picture) : undefined,
  }), []);

  const known = boards.join();
  useLayoutEffect(() => strip.current?.setBoards(boards), [known]);

  useLayoutEffect(() => {
    if (open) {
      // No preview where there is no pointer to hover with.
      if (canHover()) strip.current?.show(current);
    } else if (!strip.current?.hide()) fadeCapsule();
  }, [open, capsuleOpen]);
  useLayoutEffect(() => {
    if (!capsuleOpen) return;
    clearTimeout(fade.current);
    capsule()?.removeAttribute('data-gone');
  }, [capsuleOpen]);

  useEffect(() => {
    if (open) strip.current?.place(current);
  }, [current]);

  return (
    <>
      <canvas ref={canvas} className="board-strip" aria-hidden="true" />
      {/* Takes the clicks on the middle of the strip and keeps the pointer inside the switcher on its way up. */}
      <button type="button" className="board-strip-hit" tabIndex={-1} aria-hidden="true" hidden={!open}
        onClick={(event) => {
          const at = strip.current?.boardAt(event.clientX);
          if (at === undefined) return;
          strip.current?.place(at);
          onPick(boards[at]);
        }} />
    </>
  );
}
