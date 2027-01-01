// The page's side of the board strip: finds its place, draws the cards and passes the calls on to the worker.
import { blankCard, drawMiniature, writeMiniature } from './boardMiniature';
import type { Miniature } from './boardMiniature';
import type { StripCall, StripNews } from './boardStrip.worker';
import { pitch, stripHeight, stripWidth } from './boardStripSize';
import { whenIdle } from './idle';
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

  let boards: string[] = [];
  const miniatures = new Map<string, Miniature>();
  const cards = new Map<string, Uint8ClampedArray<ArrayBuffer>>();
  let queue = Promise.resolve();
  let ratio = 0;
  let left = 0;
  let position = 0;
  let visible = false;
  let under = false;
  let turn = 0;

  worker.onmessage = ({ data }: MessageEvent<StripNews>) => {
    if ('position' in data) position = data.position;
    // News of an earlier opening may arrive after the next one.
    else if ('under' in data) {
      if (data.under !== turn || !visible) return;
      under = true;
      onUnder();
    } else if (data.gone === turn) {
      visible = false;
      canvas.hidden = true;
    }
  };

  const deal = () => ratio && tell({ cards: boards.map((id) => ({ id, pixels: cards.get(id) ?? blankCard(ratio) })) });

  /** One board at a time, each when the browser has nothing else to do. */
  function redraw(ids = boards) {
    for (const id of ids) queue = queue.then(() => new Promise<void>((done) => void whenIdle(done))).then(async () => {
      const miniature = miniatures.get(id);
      const size = ratio;
      if (!miniature || !size) return;
      const pixels = await drawMiniature(miniature, size);
      // The screen or the board has changed meanwhile: its next drawing is in the queue.
      if (size !== ratio || miniatures.get(id) !== miniature) return;
      cards.set(id, pixels);
      deal();
    }).catch(() => {});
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
    cards.clear();
    deal();
    redraw();
  }

  const resized = () => visible && place();
  addEventListener('resize', resized);
  const theme = new MutationObserver(() => redraw());
  theme.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  return {
    setBoards(next: string[]) {
      boards = next;
      for (const known of [miniatures, cards]) for (const id of known.keys()) if (!next.includes(id)) known.delete(id);
      if (ratio) deal();
      else place();
    },
    /** `picture` is the board as it looks now, on the page. */
    async setPicture(id: string, picture: HTMLElement) {
      const miniature = await writeMiniature(picture);
      if (!miniature || !boards.includes(id)) return;
      miniatures.set(id, miniature);
      redraw([id]);
    },
    /** Flows out with the card `at` in the middle; midway back it turns around where it is. */
    show(at: number) {
      visible = true;
      under = false;
      canvas.hidden = false;
      tell({ motion: { still: matchMedia('(prefers-reduced-motion: reduce)').matches, soft: motionBlurOn() } });
      place();
      tell({ show: at, turn: ++turn });
    },
    /** False when there is nothing above the capsule to take back. */
    hide() {
      if (!visible || under) return false;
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
