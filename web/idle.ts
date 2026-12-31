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
