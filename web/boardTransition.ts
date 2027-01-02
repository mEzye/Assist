// The switch between boards: the old board recedes while the new one comes into focus, each behind its pane of
// frosted glass. Drawing a board takes many frames, so while something moves nothing is drawn: a board that has a
// picture (`boardPictures.ts`) comes in as that picture, and the live board takes its place once it stands. A board
// without a picture is drawn first, and a still copy of the old one leaves. The layers are in `style.css`.
import { flushSync } from 'react-dom';
import { HOME_BOARD } from '../shared/homeBoard';
import { copyScroll, layPanes, liveBoard, stillCopy } from './boardPictures';
import { motionBlurOn } from './motionBlur';

export type BoardDirection = 'next' | 'previous';
export type BoardTarget = {
  id: string;
  title: string;
  direction: BoardDirection;
  /** How the board looks now, if that is known. */
  picture?: HTMLElement;
};

type Transition = {
  /** The board that will be open when it ends. */
  target: BoardTarget;
  coming: HTMLElement;
  /** Shows the moment `time`, in milliseconds. */
  show: (time: number) => void;
  /** Leaves the target board open, or takes everything back. */
  end: (selected: boolean) => void;
  /** Takes the layers away and leaves the live board as it is. */
  clear: () => void;
};

let active: Transition | undefined;
let activeScroll: { move: (pixels: number) => void; cancel: () => void } | undefined;
let playing = 0;
const boardScrollDistance = 180;
const maxStep = 0.09;

/** How large the leaving board ends and the coming one starts. */
const scales = { next: { out: 0.89, in: 1.065 }, previous: { out: 1.075, in: 0.91 } };
const leaveTime = 225;
const comeTime = 265;
const leaveEase = bezier(0.28, 0.05, 0.44, 1);
const comeEase = bezier(0.16, 0.75, 0.28, 1);
/** The grain is a faint texture; the frames are seen whole. */
const grain = 0.35;

/** CSS `cubic-bezier()`. */
function bezier(x1: number, y1: number, x2: number, y2: number) {
  const at = (a: number, b: number, t: number) => 3 * a * t * (1 - t) ** 2 + 3 * b * t * t * (1 - t) + t ** 3;
  return (x: number) => {
    if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1;
    let low = 0, high = 1;
    for (let i = 0; i < 16; i++) {
      const middle = (low + high) / 2;
      if (at(x1, x2, middle) < x) low = middle;
      else high = middle;
    }
    return at(y1, y2, low);
  };
}

/** From 0 to 1 at `top` of the way and back. */
const rise = (part: number, top: number) => part < top ? part / top : (1 - part) / (1 - top);

export function isBoardSwitching() {
  return active !== undefined;
}

/** The board that is open or about to be. */
export const boardAhead = () => active?.target.id;

function place(element: HTMLElement, scale: number, opacity: number) {
  element.style.transform = scale === 1 ? 'none' : `scale(${scale})`;
  element.style.opacity = String(opacity);
}

function startTransition(surface: HTMLElement | null, target: BoardTarget, update: () => void): Transition | undefined {
  const root = document.documentElement;
  const live = surface && liveBoard(surface);
  const title = surface?.querySelector<HTMLElement>('.board-trigger > span:not([data-board-copy])');
  if (
    !live || !title ||
    root.matches('[data-theme-transition], [data-note-transition]') ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  ) return;
  const { direction, picture } = target;

  const oldTitle = stillCopy(title);
  // `offsetWidth` is rounded, and a width smaller by a part of a pixel would cut the name.
  oldTitle.style.cssText =
    `left:${title.offsetLeft}px;top:${title.offsetTop}px;width:${title.offsetWidth + 1}px;height:${title.offsetHeight}px`;
  // Another switch before the last one ended: the board that was coming leaves now, without having been drawn.
  const leaving = active && picture ? active.coming : picture ? live : stillCopy(live);
  active?.clear();
  // Home has its own icon beside the name, see `.board-trigger[data-home]`.
  const trigger = title.parentElement!;
  const text = title.textContent!;
  const home = trigger.hasAttribute('data-home');

  const glass = layPanes(surface);
  const soft = motionBlurOn();
  const coming = picture ?? live;
  const added = [oldTitle];
  title.after(oldTitle);
  if (!picture) {
    added.push(leaving);
    live.after(leaving);
    copyScroll(live, leaving);
  }
  root.dataset.boardTransition = direction;
  leaving.dataset.board = 'leaving';
  coming.dataset.board = 'coming';
  if (picture) {
    title.textContent = target.title;
    trigger.toggleAttribute('data-home', target.id === HOME_BOARD);
    if (live !== leaving && live !== coming) live.style.opacity = '0';
  } else flushSync(update);

  const scale = scales[direction];
  function show(time: number) {
    const out = Math.min(1, time / leaveTime), into = Math.min(1, time / comeTime);
    const gone = leaveEase(out), here = comeEase(into);
    const outScale = 1 + (scale.out - 1) * gone;
    const inScale = scale.in + (1 - scale.in) * here;
    place(leaving, outScale, 1 - gone);
    place(oldTitle, outScale, 1 - gone);
    place(coming, inScale, here);
    place(title!, inScale, here);
    const outLight = 0.75 * rise(out, 0.35), inLight = 0.85 * rise(into, 0.6);
    place(glass['grain-out'], outScale, grain * outLight);
    place(glass['plate-out'], outScale, outLight);
    place(glass['grain-in'], inScale, grain * inLight);
    place(glass['plate-in'], inScale, inLight);
    if (soft) {
      // As the coming board gets sharp; a leaving board on top of it stays soft until it is gone.
      const above = direction === 'previous' ? 2.4 * gone * (1 - gone) : 0;
      glass.blur.style.opacity = String(Math.min(1, time / 40) * Math.max(1 - here, above));
    }
  }

  function clear() {
    if (active !== transition) return;
    active = undefined;
    cancelAnimationFrame(playing);
    for (const element of added) element.remove();
    for (const element of [leaving, coming, live!, title!, ...Object.values(glass)]) {
      delete element.dataset.board;
      element.style.removeProperty('transform');
      element.style.removeProperty('opacity');
    }
    // React changes these itself, and must find what it left there.
    if (picture) {
      title!.textContent = text;
      trigger.toggleAttribute('data-home', home);
    }
    delete root.dataset.boardTransition;
  }
  const transition: Transition = {
    target, coming, show, clear,
    end(selected) {
      if (active !== transition) return;
      clear();
      // All in one frame, which the browser shows only when the live board is drawn: until then the picture stays
      // on the screen.
      if (picture && selected && picture !== live) flushSync(update);
    },
  };
  show(0);
  return active = transition;
}

/** The first frame puts the layers in place, which is slow on a phone: the movement does not jump over that time. */
function play(transition: Transition) {
  let start = 0;
  let frames = 0;
  const frame = (now: number) => {
    start ||= now;
    if (++frames === 2) start = Math.max(start, now - 17);
    const time = now - start;
    transition.show(time);
    if (time < comeTime) playing = requestAnimationFrame(frame);
    else playing = requestAnimationFrame(() => transition.end(true));
  };
  playing = requestAnimationFrame(frame);
}

/** Without a `target` the board changes at once. */
export function animateBoardSwitch(surface: HTMLElement | null, target: BoardTarget | undefined, update: () => void) {
  activeScroll?.cancel();
  // Only a picture can take over from a switch on its way.
  if (!target?.picture) active?.end(true);
  const transition = target && startTransition(surface, target, update);
  if (transition) play(transition);
  else {
    active?.clear();
    update();
  }
}

export function moveBoardScroll(pixels: number) {
  if (!activeScroll) return false;
  activeScroll.move(pixels);
  return true;
}

/** The wheel plays the transition by hand. */
export function startBoardScroll(
  surface: HTMLElement | null,
  target: BoardTarget,
  pixels: number,
  /** Draws the target board; not needed with its picture. */
  preview: () => void,
  settle: (selected: boolean) => void,
  track?: (progress: number) => void,
) {
  activeScroll?.cancel();
  active?.end(true);
  const transition = startTransition(surface, target, () => target.picture ? settle(true) : preview());
  if (!transition) return false;

  let progress = 0;
  let goal = 0;
  let timer = 0;
  let frame = 0;
  const sign = target.direction === 'next' ? 1 : -1;
  const scroll = { move, cancel: () => finish(false) };
  activeScroll = scroll;

  function finish(selected: boolean) {
    if (activeScroll !== scroll) return;
    activeScroll = undefined;
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
    if (!target.picture || !selected) flushSync(() => settle(selected));
    transition!.end(selected);
  }

  function show(value: number) {
    progress = value;
    track?.(value);
    transition!.show(value * comeTime);
  }

  function snap() {
    const start = progress;
    const end = goal >= 0.5 ? 1 : 0;
    goal = end;
    const duration = 90 + 150 * Math.abs(end - start);
    const started = performance.now();

    function advance(now: number) {
      const t = Math.min(1, Math.max(0, now - started) / duration);
      show(start + (end - start) * (1 - (1 - t) ** 3));
      if (t === 1) finish(end === 1);
      else frame = requestAnimationFrame(advance);
    }

    if (start === end) finish(end === 1);
    else frame = requestAnimationFrame(advance);
  }

  // The shown progress chases the requested one at a capped speed, so a fast wheel
  // still plays the animation instead of jumping straight to the end and snapping.
  function chase() {
    const diff = goal - progress;
    show(Math.abs(diff) <= maxStep ? goal : progress + Math.sign(diff) * maxStep);
    if (progress === 1) finish(true);
    else if (progress !== goal) frame = requestAnimationFrame(chase);
  }

  function move(delta: number) {
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
    goal = Math.min(1, Math.max(0, goal + sign * delta / boardScrollDistance));
    chase();
    if (goal < 1 && activeScroll === scroll) timer = window.setTimeout(snap, 150);
  }

  move(pixels);
  return true;
}
