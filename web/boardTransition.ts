import { flushSync } from 'react-dom';
import { motionBlurOn } from './motionBlur';

export type BoardDirection = 'next' | 'previous';
type BoardSurface = HTMLElement & {
  startViewTransition?: (update: () => void) => ViewTransition;
};

let activeTransition: ViewTransition | undefined;
let activeScroll: { move: (pixels: number) => void; cancel: () => void } | undefined;
const boardScrollDistance = 180;
const maxStep = 0.09;

export function isBoardSwitching() {
  return activeTransition !== undefined;
}

function clearTransition() {
  const root = document.documentElement;
  activeTransition = undefined;
  delete root.dataset.boardTransition;
  delete root.dataset.boardScrub;
  delete root.dataset.boardPlate;
  root.style.removeProperty('--board-blur');
}

function startTransition(surface: BoardSurface | null, direction: BoardDirection, update: () => void) {
  const root = document.documentElement;
  if (
    !surface?.startViewTransition ||
    root.matches('[data-theme-transition], [data-note-transition]') ||
    matchMedia('(prefers-reduced-motion: reduce)').matches
  ) return;

  root.dataset.boardTransition = direction;
  root.style.setProperty('--board-blur', motionBlurOn() ? `${9 + Math.random() * 2}px` : '0px');
  const transition = surface.startViewTransition(() => {
    if (activeTransition !== transition) return;
    // Plate and grain exist only in the new capture, so the live page never shows them.
    root.dataset.boardPlate = '';
    flushSync(update);
  });
  activeTransition = transition;
  return transition;
}

export function animateBoardSwitch(
  surface: BoardSurface | null,
  direction: BoardDirection | undefined,
  update: () => void,
) {
  activeScroll?.cancel();
  if (activeTransition) {
    activeTransition.skipTransition();
    clearTransition();
  }

  const transition = direction && startTransition(surface, direction, update);
  if (!transition) {
    update();
    return;
  }

  function finish() {
    if (activeTransition === transition) clearTransition();
  }
  void transition.ready.catch(() => {});
  void transition.finished.then(finish, finish);
}

export function moveBoardScroll(pixels: number) {
  if (!activeScroll) return false;
  activeScroll.move(pixels);
  return true;
}

export function startBoardScroll(
  surface: BoardSurface | null,
  direction: BoardDirection,
  pixels: number,
  preview: () => void,
  settle: (selected: boolean) => void,
  track?: (progress: number) => void,
) {
  const started = startTransition(surface, direction, preview);
  if (!started) return false;
  const transition = started;

  let progress = 0;
  let goal = 0;
  let timer = 0;
  let frame = 0;
  let animations: Animation[] = [];
  const sign = direction === 'next' ? 1 : -1;
  document.documentElement.dataset.boardScrub = '';
  const scroll = { move, cancel: () => finish(false) };
  activeScroll = scroll;

  function finish(selected: boolean) {
    if (activeScroll !== scroll) return;
    activeScroll = undefined;
    window.clearTimeout(timer);
    cancelAnimationFrame(frame);
    flushSync(() => settle(selected));
    transition.skipTransition();
    if (activeTransition === transition) clearTransition();
  }

  function show(value: number) {
    progress = value;
    track?.(value);
    for (const animation of animations) {
      animation.currentTime = value * Number(animation.effect?.getTiming().duration);
    }
  }

  function snap() {
    const start = progress;
    const target = goal >= 0.5 ? 1 : 0;
    goal = target;
    const duration = 90 + 150 * Math.abs(target - start);
    const started = performance.now();

    function advance(now: number) {
      const t = Math.min(1, (now - started) / duration);
      show(start + (target - start) * (1 - (1 - t) ** 3));
      if (t === 1) finish(target === 1);
      else frame = requestAnimationFrame(advance);
    }

    if (start === target) finish(target === 1);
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
    if (!animations.length) return;
    chase();
    if (goal < 1) timer = window.setTimeout(snap, 150);
  }

  move(pixels);
  void transition.ready.then(() => {
    if (activeScroll !== scroll) return;
    animations = document.getAnimations().filter((animation) =>
      animation instanceof CSSAnimation &&
      (animation.animationName === 'board-recede' || animation.animationName === 'board-focus' || animation.animationName.startsWith('board-plate-')));
    if (animations.length) move(0);
    else finish(goal >= 0.5);
  }, () => finish(goal >= 0.5));
  void transition.finished.then(() => finish(false), () => finish(false));
  return true;
}
