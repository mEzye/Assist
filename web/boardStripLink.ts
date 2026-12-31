// The page's side of the board strip: finds its place, draws the cards and passes the calls on to the worker.
import { drawCard } from './boardSketch';
import type { Sketch } from './boardSketch';
import type { StripCall, StripNews } from './boardStrip.worker';
import { pitch, stripHeight, stripWidth } from './boardStripSize';
import { motionBlurOn } from './motionBlur';

/** How far the bottom of the canvas reaches below the top of the capsule. */
const underCapsule = 25;

export type BoardStrip = ReturnType<typeof openBoardStrip>;

export function openBoardStrip(canvas: HTMLCanvasElement, { capsule, onUnder }: {
  capsule: () => HTMLElement | null;
  /** The boards have flowed back under the capsule, which may go too. */
  onUnder: () => void;
}) {
  const worker = new Worker(new URL('./boardStrip.worker.ts', import.meta.url), { type: 'module' });
  const tell = (call: StripCall, transfer: Transferable[] = []) => worker.postMessage(call, transfer);
  const surface = canvas.transferControlToOffscreen();
  tell({ canvas: surface }, [surface]);
  canvas.hidden = true;

  let boards: Sketch[] = [];
  let boardsKey = '';
  let ratio = 0;
  let left = 0;
  let position = 0;
  let visible = false;
  let turn = 0;

  worker.onmessage = ({ data }: MessageEvent<StripNews>) => {
    if ('position' in data) position = data.position;
    // News of an earlier opening may arrive after the next one.
    else if ('under' in data) {
      if (data.under === turn && visible) onUnder();
    } else if (data.gone === turn) {
      visible = false;
      canvas.hidden = true;
    }
  };

  function redraw() {
    if (!ratio) return;
    const cards = boards.map((board) => ({ id: board.id, pixels: drawCard(board, ratio, redraw).data }));
    tell({ cards }, cards.map((card) => card.pixels.buffer));
  }

  /** Puts the canvas on whole device pixels over the capsule. */
  function place() {
    const next = Math.min(3, devicePixelRatio || 1);
    const glass = capsule();
    const parent = glass?.offsetParent;
    const snap = (value: number) => Math.round(value * next) / next;
    let box: { x: number; y: number; width: number; height: number } | undefined;
    if (glass && parent) {
      // Offsets, not the rectangle: the capsule may be in the middle of its appearing animation.
      const around = parent.getBoundingClientRect();
      const middle = around.left + around.width / 2;
      const top = snap(around.top + glass.offsetTop + underCapsule - stripHeight);
      left = snap(middle - stripWidth / 2);
      canvas.style.left = left + 'px';
      canvas.style.top = top + 'px';
      box = {
        x: middle - glass.offsetWidth / 2 - left, y: around.top + glass.offsetTop - top,
        width: glass.offsetWidth, height: glass.offsetHeight,
      };
    }
    canvas.style.width = Math.round(stripWidth * next) / next + 'px';
    canvas.style.height = Math.round(stripHeight * next) / next + 'px';
    tell({ place: { ratio: next, left, capsule: box } });
    if (next === ratio) return;
    ratio = next;
    redraw();
  }

  const resized = () => visible && place();
  addEventListener('resize', resized);
  const theme = new MutationObserver(redraw);
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  return {
    setBoards(next: Sketch[]) {
      const key = JSON.stringify(next);
      if (key === boardsKey) return;
      boardsKey = key;
      boards = next;
      if (ratio) redraw();
      else place();
    },
    /** Flows out with the card `at` in the middle; midway back it turns around where it is. */
    show(at: number) {
      visible = true;
      canvas.hidden = false;
      tell({ motion: { still: matchMedia('(prefers-reduced-motion: reduce)').matches, soft: motionBlurOn() } });
      place();
      tell({ show: at, turn: ++turn });
    },
    /** False when there was nothing on screen to take back. */
    hide() {
      if (!visible) return false;
      tell({ hide: true });
      return true;
    },
    /** `at` may lie between two cards, while the boards are being scrolled. */
    place: (at: number) => tell({ at }),
    /** The pointer over the names. */
    follow: (x: number, names: DOMRect[]) => tell({ follow: x, names: names.map((box) => [box.left, box.right]) }),
    leave: () => tell({ leave: true }),
    /** The card under a point of the screen. */
    boardAt(clientX: number) {
      const at = Math.round(position + (clientX - left - stripWidth / 2) / pitch);
      return at >= 0 && at < boards.length ? at : undefined;
    },
    destroy() {
      worker.terminate();
      removeEventListener('resize', resized);
      theme.disconnect();
    },
  };
}
