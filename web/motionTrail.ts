// A blur along the way a thing travels, stronger the faster it goes and gone when it stands. An SVG filter
// does it, since the CSS blur() has no direction; it is on the element only while the element moves.
import { motionBlurOn } from './motionBlur';

const maxBlur = 4;
/** Pixels of blur per pixel of travel in a millisecond. */
const blurPerSpeed = 2.4;
const svg = 'http://www.w3.org/2000/svg';

let filters: SVGSVGElement | undefined;
let count = 0;

function createFilter() {
  if (!filters) {
    filters = document.createElementNS(svg, 'svg');
    filters.setAttribute('aria-hidden', 'true');
    filters.setAttribute('width', '0');
    filters.setAttribute('height', '0');
    filters.style.position = 'fixed';
    document.body.append(filters);
  }
  const filter = document.createElementNS(svg, 'filter');
  filter.id = `motion-trail-${++count}`;
  // Without sRGB the colours of the blurred thing shift for the time of the movement.
  filter.setAttribute('color-interpolation-filters', 'sRGB');
  // One along and one across give the same picture as one slanted blur, for which the graphics card would first
  // prepare a program: a stop of a quarter of a second in the first drag.
  const along = document.createElementNS(svg, 'feGaussianBlur');
  const across = document.createElementNS(svg, 'feGaussianBlur');
  filter.append(along, across);
  filters.append(filter);
  return {
    value: `url(#${filter.id})`,
    set(x: number, y: number) {
      along.setAttribute('stdDeviation', `${x.toFixed(2)} 0`);
      across.setAttribute('stdDeviation', `0 ${y.toFixed(2)}`);
    },
    remove: () => filter.remove(),
  };
}

/** The filter by itself, see `warmEffects.ts`. */
export const trailSample = createFilter;

/** Watches where a thing is, frame by frame, until `keep` says no and it stands still. */
function follow(read: () => [number, number], show: (filter: string) => void, keep: () => boolean) {
  const filter = createFilter();
  let [x, y] = read();
  let time = performance.now();
  let blurX = 0;
  let blurY = 0;
  let calm = 0;
  let frame = requestAnimationFrame(step);

  function step(now: number) {
    const elapsed = now - time;
    if (elapsed > 0) {
      const [nextX, nextY] = read();
      const target = (distance: number) => Math.min(maxBlur, (Math.abs(distance) / elapsed) * blurPerSpeed);
      // Up fast and down slower: a frame without a pointer event must not flicker.
      const ease = (blur: number, to: number) => blur + (to - blur) * (to > blur ? 0.6 : 0.3);
      blurX = ease(blurX, target(nextX - x));
      blurY = ease(blurY, target(nextY - y));
      [x, y, time] = [nextX, nextY, now];
      // Only the main direction, unless the way is truly diagonal.
      const shownX = blurX < 0.35 || blurX < blurY / 2 ? 0 : blurX;
      const shownY = blurY < 0.35 || blurY < blurX / 2 ? 0 : blurY;
      if (shownX || shownY) {
        filter.set(shownX, shownY);
        show(filter.value);
        calm = 0;
      } else {
        show('');
        calm++;
      }
    }
    if (calm > 8 && !keep()) stop();
    else frame = requestAnimationFrame(step);
  }

  function stop() {
    cancelAnimationFrame(frame);
    show('');
    filter.remove();
  }
  return stop;
}

const trails = new WeakMap<HTMLElement, () => void>();

/** Blurs an element along its way while it moves. `held` keeps watching it while it stands still. */
export function trail(element: HTMLElement, held: () => boolean = () => false) {
  trails.get(element)?.();
  if (!motionBlurOn()) return () => {};
  const stop = follow(
    () => {
      const box = element.getBoundingClientRect();
      return [box.x + box.width / 2, box.y + box.height / 2];
    },
    (filter) => { element.style.filter = filter; },
    () => element.isConnected && held(),
  );
  trails.set(element, stop);
  return stop;
}

/** A stack of the timeline that unfolds or folds: its cards blur along the way. A ref of the track, since
    React does not deliver `transitionrun` in Chrome. */
export function blurStacks(track: HTMLElement | null) {
  if (!track) return;
  const run = (event: TransitionEvent) => {
    const card = event.target as HTMLElement;
    if (event.propertyName === 'transform' && card.matches('.stacked')) trail(card);
  };
  track.addEventListener('transitionrun', run);
  return () => track.removeEventListener('transitionrun', run);
}

/** The same for the widgets that travel in a view transition of the document. */
export function trailViewTransition(transition: ViewTransition) {
  if (!motionBlurOn()) return;
  const root = document.documentElement;
  let over = false;
  const stops: (() => void)[] = [];
  void transition.ready.then(() => {
    if (over) return;
    for (const animation of document.getAnimations()) {
      const pseudoElement = (animation.effect as KeyframeEffect | null)?.pseudoElement;
      if (!pseudoElement?.startsWith('::view-transition-group(') || pseudoElement.includes('assist-dock')) continue;
      let applied: Animation | undefined;
      stops.push(follow(
        () => {
          const style = getComputedStyle(root, pseudoElement);
          const place = new DOMMatrix(style.transform === 'none' ? '' : style.transform);
          return [place.m41 + parseFloat(style.width) / 2, place.m42 + parseFloat(style.height) / 2];
        },
        (filter) => {
          if (!filter || applied) return;
          applied = root.animate({ filter: [filter, filter] }, { duration: 1000, pseudoElement, fill: 'forwards' });
          const stopped = applied;
          stops.push(() => stopped.cancel());
        },
        () => !over,
      ));
    }
  }, () => {});
  function finish() {
    over = true;
    for (const stop of stops) stop();
  }
  void transition.finished.then(finish, finish);
}
