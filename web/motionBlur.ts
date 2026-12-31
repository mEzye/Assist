// The "Motion blur" setting: on unless the user turned it off. Style sheets read `data-motion-blur="off"` on <html>,
// code asks `motionBlurOn()`. Reduced motion of the system always wins.
import { useSyncExternalStore } from 'react';

const key = 'assist-motion-blur';
const listeners = new Set<() => void>();
const root = document.documentElement;

try {
  if (localStorage.getItem(key) === 'off') root.dataset.motionBlur = 'off';
} catch {
  // Without browser storage the blur stays on.
}

const enabled = () => root.dataset.motionBlur !== 'off';

export function motionBlurOn() {
  return enabled() && !matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function setMotionBlur(on: boolean) {
  if (on) delete root.dataset.motionBlur;
  else root.dataset.motionBlur = 'off';
  try {
    localStorage.setItem(key, on ? 'on' : 'off');
  } catch {
    // The choice still holds until the page is closed.
  }
  for (const listener of listeners) listener();
}

/** The choice of the user, for the switch in the settings. */
export function useMotionBlur() {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, enabled);
}
