// A choice of the user kept in this browser. It stands on <html> as `data-<name>`, where style sheets read it.
import { useSyncExternalStore } from 'react';

/** One of `values`. At `first`, the default, <html> has no attribute. */
export function rootChoice<T extends string>(name: string, first: T, values: readonly T[]) {
  const attribute = 'data-' + name;
  const key = 'assist-' + name;
  const root = document.documentElement;
  const listeners = new Set<() => void>();
  const get = () => (root.getAttribute(attribute) ?? first) as T;

  try {
    const saved = localStorage.getItem(key) as T;
    if (saved !== first && values.includes(saved)) root.setAttribute(attribute, saved);
  } catch {
    // Without browser storage the default stays.
  }

  const listen = (listener: () => void) => {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  };
  return {
    get,
    set(value: T) {
      if (value === first) root.removeAttribute(attribute);
      else root.setAttribute(attribute, value);
      try {
        if (value === first) localStorage.removeItem(key);
        else localStorage.setItem(key, value);
      } catch {
        // The choice still holds until the page is closed.
      }
      for (const listener of listeners) listener();
    },
    listen,
    use: () => useSyncExternalStore(listen, get),
  };
}

/** On or off: at `value`, or at the default without an attribute. */
export function rootSetting(name: string, value: string) {
  const choice = rootChoice(name, '', ['', value]);
  return {
    get: () => choice.get() === value,
    set: (on: boolean) => choice.set(on ? value : ''),
    use: () => choice.use() === value,
  };
}
