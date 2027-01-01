// Work for when the browser has nothing else to do. Safari has no `requestIdleCallback`.

/** Returns what takes the work back. */
export function whenIdle(work: () => void) {
  if (!window.requestIdleCallback) {
    const timer = setTimeout(work, 50);
    return () => clearTimeout(timer);
  }
  const idle = requestIdleCallback(work);
  return () => cancelIdleCallback(idle);
}

/** After a click, a key or a turn of the wheel another one often follows, and with it a movement. */
const quietAfter = 1000;
let touched = -quietAfter;
for (const type of ['pointerdown', 'keydown', 'wheel'])
  globalThis.addEventListener?.(type, () => { touched = performance.now(); }, { capture: true, passive: true });

/** For heavier work nobody waits for: never while the boards move or the user is busy. Returns what takes it back. */
export function whenQuiet(work: () => void) {
  let cancel = () => {};
  function wait() {
    const left = touched + quietAfter - performance.now();
    if (left > 0 || document.documentElement.dataset.boardTransition) {
      const timer = setTimeout(wait, Math.max(left, 100));
      cancel = () => clearTimeout(timer);
    } else cancel = whenIdle(() => touched + quietAfter > performance.now() ? wait() : work());
  }
  wait();
  return () => cancel();
}
