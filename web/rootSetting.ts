// A choice of the user kept in this browser. It stands on <html> as `data-<name>`, where style sheets read it.
import { useSyncExternalStore } from 'react';

/** The setting is at `value` or at its default, where <html> has no attribute. */
export function rootSetting(name: string, value: string) {
  const attribute = 'data-' + name;
  const key = 'assist-' + name;
  const root = document.documentElement;
  const listeners = new Set<() => void>();
  const get = () => root.getAttribute(attribute) === value;

  try {
    if (localStorage.getItem(key) === value) root.setAttribute(attribute, value);
  } catch {
    // Without browser storage the default stays.
  }

  return {
    get,
    set(on: boolean) {
      if (on) root.setAttribute(attribute, value);
      else root.removeAttribute(attribute);
      try {
        if (on) localStorage.setItem(key, value);
        else localStorage.removeItem(key);
      } catch {
        // The choice still holds until the page is closed.
      }
      for (const listener of listeners) listener();
    },
    use: () => useSyncExternalStore((listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    }, get),
  };
}
