// The items of a placed widget: loaded when it is shown, kept while the page lives, changed at once.
import { useCallback, useEffect, useSyncExternalStore } from 'react';
import type { WidgetItem } from '../../shared/widgets';
import { api, ApiError } from '../model';

const lists = new Map<string, WidgetItem[]>();
/** Counts local changes, so that an older answer does not undo them. */
const versions = new Map<string, number>();
/** How many requests of a widget are on their way: an answer read meanwhile may miss them. */
const busy = new Map<string, number>();
/** The requests of one item run one after another. */
const queues = new Map<string, Promise<unknown>>();
/** The stored id of an item added here. */
const stored = new Map<string, string>();
/** Deleted items that can still be taken back; nothing was sent for them yet. */
const trash = new Map<string, { widgetId: string; item: WidgetItem; timer: number; onError: (error: unknown) => void }>();
/** The newest of them for each widget, the one "Undo" brings back. */
const lastRemoved = new Map<string, string>();
const listeners = new Set<() => void>();
let added = 0;

/** How long "Undo" stays. */
const undoTime = 7000;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify() {
  for (const listener of listeners) listener();
}

function update(widgetId: string, change: (items: WidgetItem[]) => WidgetItem[]) {
  lists.set(widgetId, change(lists.get(widgetId) ?? []));
  versions.set(widgetId, (versions.get(widgetId) ?? 0) + 1);
  notify();
}

function queue(widgetId: string, key: string, request: () => Promise<unknown>) {
  busy.set(widgetId, (busy.get(widgetId) ?? 0) + 1);
  const next = (queues.get(key) ?? Promise.resolve()).then(request);
  queues.set(key, next.catch(() => {}).then(() => busy.set(widgetId, busy.get(widgetId)! - 1)));
  return next;
}

const inOrder = (items: WidgetItem[]) => [...items].sort((a, b) => a.order - b.order);
const itemPath = (widgetId: string, id: string) => `/widgets/${widgetId}/items/${stored.get(id) ?? id}`;

/** The same merge the server does with the data of a PATCH: `null` clears a field. */
function merge(old: WidgetItem['data'], patch: WidgetItem['data']) {
  const data = { ...old, ...patch };
  for (const [key, value] of Object.entries(data)) if (value === null || value === '') delete data[key];
  return data;
}

function sendDelete(id: string) {
  const entry = trash.get(id);
  if (!entry) return;
  const { widgetId, item, onError } = entry;
  clearTimeout(entry.timer);
  if (lastRemoved.get(widgetId) === id) lastRemoved.delete(widgetId);
  notify();
  void queue(widgetId, id, async () => {
    // An item that failed to be added is not on the server.
    if (!(id.startsWith('new-') && !stored.has(id))) {
      try {
        await api(itemPath(widgetId, id), 'DELETE');
      } catch (error) {
        // Already gone, for example with its widget.
        if (!(error instanceof ApiError && error.status === 404)) {
          update(widgetId, (list) => inOrder([...list, item]));
          onError(error);
        }
      }
    }
    trash.delete(id);
  });
}

// A page that closes still deletes what was deleted.
globalThis.addEventListener?.('pagehide', () => {
  for (const [id, entry] of trash) {
    if (id.startsWith('new-') && !stored.has(id)) continue;
    clearTimeout(entry.timer);
    lastRemoved.delete(entry.widgetId);
    void fetch('/api' + itemPath(entry.widgetId, id), { method: 'DELETE', keepalive: true });
  }
});

/** Adds an entry first in a widget that need not be on the screen. */
export async function addFirst(widgetId: string, data: WidgetItem['data']) {
  const path = `/widgets/${widgetId}/items`;
  const known = lists.get(widgetId) ?? (await api<{ items: WidgetItem[] }>(path)).items;
  const order = Math.min(1, ...known.map((item) => item.order)) - 1;
  const saved = await api<WidgetItem>(path, 'POST', { data, order });
  // A widget that has its list shows the new one at once.
  if (lists.has(widgetId)) update(widgetId, (list) => inOrder([...list, saved]));
}

/** Grows with every change of the items of a widget. */
export const itemsVersion = (widgetId: string) => versions.get(widgetId) ?? 0;

/** Asks the server for the items of a widget; an answer with nothing new draws nothing. */
export async function loadItems(widgetId: string) {
  const version = versions.get(widgetId) ?? 0;
  if (busy.get(widgetId)) return;
  const answer = await api<{ items: WidgetItem[] }>(`/widgets/${widgetId}/items`);
  if ((versions.get(widgetId) ?? 0) !== version || busy.get(widgetId)) return;
  // An item added here keeps the id it was shown with.
  const local = new Map([...stored].map(([mine, theirs]) => [theirs, mine]));
  const items = inOrder(answer.items
    .map((item) => ({ ...item, id: local.get(item.id) ?? item.id }))
    .filter((item) => !trash.has(item.id)));
  if (JSON.stringify(items) !== JSON.stringify(lists.get(widgetId))) update(widgetId, () => items);
  return items;
}

/** `items` is undefined until the first load. */
export function useItems(widgetId: string, onError: (error: unknown) => void) {
  const items = useSyncExternalStore(subscribe, () => lists.get(widgetId));
  const removed = useSyncExternalStore(subscribe, () => lastRemoved.get(widgetId));
  const path = `/widgets/${widgetId}/items`;

  useEffect(() => {
    const load = () => {
      if (!document.hidden) loadItems(widgetId).catch(onError);
    };
    load();
    // Back on this page: another device may have changed the entries.
    document.addEventListener('visibilitychange', load);
    return () => document.removeEventListener('visibilitychange', load);
  }, [widgetId]);

  /** Resolves to the id of the new item, or null when the server refused it. */
  const add = useCallback((data: WidgetItem['data'], at?: number, onAdded?: (id: string) => void) => {
    const id = `new-${++added}`;
    const order = at ?? Math.max(0, ...(lists.get(widgetId) ?? []).map((item) => item.order)) + 1;
    const item = { id, order, data: merge({}, data) };
    onAdded?.(id);
    update(widgetId, (list) => inOrder([...list, item]));
    return queue(widgetId, id, async () => {
      try {
        const saved = await api<WidgetItem>(path, 'POST', { data: item.data, order });
        stored.set(id, saved.id);
        // A change made while it was on its way stays.
        update(widgetId, (list) => list.map((other) => other === item ? { ...saved, id } : other));
        return id;
      } catch (error) {
        update(widgetId, (list) => list.filter((other) => other.id !== id));
        onError(error);
        return null;
      }
    }) as Promise<string | null>;
  }, [widgetId, onError]);

  const change = useCallback((id: string, patch: Partial<Pick<WidgetItem, 'data' | 'order'>>) => {
    const before = lists.get(widgetId)?.find((item) => item.id === id);
    if (!before) return;
    const after = {
      ...before,
      order: patch.order ?? before.order,
      data: patch.data ? merge(before.data, patch.data) : before.data,
    };
    update(widgetId, (list) => inOrder(list.map((item) => item.id === id ? after : item)));
    void queue(widgetId, id, async () => {
      try {
        await api(itemPath(widgetId, id), 'PATCH', patch);
      } catch (error) {
        // A newer change of the same item stays.
        update(widgetId, (list) => inOrder(list.map((item) => item === after ? before : item)));
        onError(error);
      }
    });
  }, [widgetId, onError]);

  /** The item goes at once; the server hears of it when "Undo" is gone. */
  const remove = useCallback((id: string) => {
    const item = lists.get(widgetId)?.find((other) => other.id === id);
    if (!item) return;
    trash.set(id, { widgetId, item, onError, timer: window.setTimeout(() => sendDelete(id), undoTime) });
    lastRemoved.set(widgetId, id);
    update(widgetId, (list) => list.filter((other) => other.id !== id));
  }, [widgetId, onError]);

  const undo = useCallback(() => {
    const id = lastRemoved.get(widgetId);
    const entry = id && trash.get(id);
    if (!id || !entry) return;
    clearTimeout(entry.timer);
    trash.delete(id);
    // The one deleted before it, if it still waits.
    const earlier = [...trash].reverse().find(([, other]) => other.widgetId === widgetId);
    if (earlier) lastRemoved.set(widgetId, earlier[0]);
    else lastRemoved.delete(widgetId);
    update(widgetId, (list) => inOrder([...list, entry.item]));
    return id;
  }, [widgetId]);

  return { items, add, change, remove, undo, removed };
}
