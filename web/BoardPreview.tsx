// What the boards look like, above their names in the switcher. The drawing is in `boardStrip.ts`, in a worker; the names stay
// the way in for the keyboard and screen readers.
import { useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import type { Ref } from 'react';
import type { PlacedWidget, WidgetTemplate } from '../shared/widgets';
import './boardPreview.css';
import { describeBoard } from './boardSketch';
import type { BoardContents, BoardCovers } from './boardSketch';
import { openBoardStrip } from './boardStripLink';
import type { BoardStrip } from './boardStripLink';
import { whenIdle } from './idle';
import { api } from './model';
import type { Board } from './model';

/** How long the capsule takes to fade, see `boardPreview.css`. */
const capsuleFade = 300;

/** Asked once the boards are here and again each time the switcher opens. */
export function useBoardCovers(ready: boolean, open: boolean) {
  const [covers, setCovers] = useState<BoardCovers>({ covers: {}, entries: {} });
  useEffect(() => {
    if (!ready) return;
    // Without this answer the widgets with entries look empty.
    api<BoardCovers>('/board-covers').then(setCovers).catch(() => {});
  }, [ready, open]);
  return covers;
}

export type BoardPreviewsHandle = Pick<BoardStrip, 'follow' | 'leave' | 'place'>;

export function BoardPreviews({ ref, open, current, boards, widgets, templates, covers, tasks, notes, onPick, onGone }: {
  ref: Ref<BoardPreviewsHandle>;
  open: boolean;
  /** The place of the open board. */
  current: number;
  boards: Board[];
  /** All placed widgets of the user. */
  widgets: PlacedWidget[];
  templates: WidgetTemplate[];
  covers: BoardCovers;
  tasks: BoardContents['tasks'];
  notes: BoardContents['notes'];
  onPick: (id: string) => void;
  /** The strip and the capsule are gone, after `open` turned false. */
  onGone: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const strip = useRef<BoardStrip>(undefined);
  const fade = useRef<number>(undefined);
  const gone = useRef(onGone);
  gone.current = onGone;
  const capsule = () => canvas.current?.parentElement?.querySelector<HTMLElement>('.board-options') ?? null;

  useLayoutEffect(() => {
    strip.current = openBoardStrip(canvas.current!, {
      capsule,
      onUnder() {
        if (matchMedia('(prefers-reduced-motion: reduce)').matches) return gone.current();
        capsule()?.setAttribute('data-gone', '');
        fade.current = window.setTimeout(() => gone.current(), capsuleFade);
      },
    });
    return () => {
      clearTimeout(fade.current);
      strip.current?.destroy();
    };
  }, []);

  useImperativeHandle(ref, () => ({
    follow: (x, names) => strip.current?.follow(x, names),
    leave: () => strip.current?.leave(),
    place: (at) => strip.current?.place(at),
  }), []);

  // Unchanged boards are not drawn again. A closed strip draws them when the browser has nothing else to do.
  useLayoutEffect(() => {
    const draw = () => strip.current?.setBoards(boards.map((board) =>
      describeBoard(board, { ...covers, widgets, templates, tasks, notes })));
    if (open) return draw();
    return whenIdle(draw);
  }, [open, boards, widgets, templates, covers, tasks, notes]);

  useLayoutEffect(() => {
    if (!open) {
      if (!strip.current?.hide()) gone.current();
      return;
    }
    clearTimeout(fade.current);
    capsule()?.removeAttribute('data-gone');
    // No preview where there is no pointer to hover with.
    if (matchMedia('(hover: hover) and (pointer: fine)').matches) strip.current?.show(current);
  }, [open]);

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
          onPick(boards[at].id);
        }} />
    </>
  );
}
