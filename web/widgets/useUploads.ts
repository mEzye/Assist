// Pictures on their way to a widget: each has its place in the widget before the server knows it.
import { translate } from '../i18n';
import { useCallback, useSyncExternalStore } from 'react';
import type { WidgetItem } from '../../shared/widgets';
import { UnreadableImage, uploadImage } from './images';
import { orderBetween } from './layout';

export type Upload = {
  /** Also the key of its card, which the item keeps once it is added. */
  key: string;
  order: number;
  name: string;
  file: Blob;
  /** A local address to show it from while it uploads. */
  preview: string;
  /** Typed before the item existed. */
  caption: string;
  error?: string;
  /** Trying again cannot help. */
  hopeless?: boolean;
};

const uploads = new Map<string, readonly Upload[]>();
/** The card key of an item that came from an upload. */
export const cardKeys = new Map<string, string>();
const listeners = new Set<() => void>();
const none: readonly Upload[] = [];
let made = 0;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function set(widgetId: string, list: readonly Upload[]) {
  uploads.set(widgetId, list);
  for (const listener of listeners) listener();
}

const replace = (widgetId: string, upload: Upload) =>
  set(widgetId, (uploads.get(widgetId) ?? []).map((other) => other.key === upload.key ? upload : other));
const drop = (widgetId: string, key: string) =>
  set(widgetId, (uploads.get(widgetId) ?? []).filter((other) => other.key !== key));

export function useUploads(
  widgetId: string,
  imageField: string,
  captionField: string | undefined,
  items: WidgetItem[] | undefined,
  add: (data: WidgetItem['data'], order: number, onAdded: (id: string) => void) => Promise<string | null>,
) {
  const list = useSyncExternalStore(subscribe, () => uploads.get(widgetId) ?? none);

  const current = (key: string) => uploads.get(widgetId)?.find((other) => other.key === key);

  const run = async (key: string) => {
    const upload = current(key);
    if (!upload) return;
    try {
      const image = await uploadImage(upload.file);
      // It may have been dismissed while it uploaded.
      const latest = current(key);
      if (!latest) return;
      const data: WidgetItem['data'] = { [imageField]: image };
      if (captionField && latest.caption) data[captionField] = latest.caption;
      const id = await add(data, latest.order, (id) => {
        cardKeys.set(id, key);
        drop(widgetId, key);
      });
      // Not saved: the card comes back with its picture and caption, to try again.
      if (!id) set(widgetId, [...(uploads.get(widgetId) ?? []), { ...latest, error: translate('items.notSaved') }]);
      // The card is drawn from the local file for a moment longer.
      else setTimeout(() => URL.revokeObjectURL(latest.preview), 3000);
    } catch (error) {
      const latest = current(key);
      if (latest) replace(widgetId, { ...latest, error: (error as Error).message, hopeless: error instanceof UnreadableImage });
    }
  };

  /** Returns the card keys in the order of the files. */
  const start = useCallback((files: File[]) => {
    const taken = [...(items ?? []), ...(uploads.get(widgetId) ?? [])].map((item) => item.order);
    let order = taken.length ? Math.max(...taken) : 0;
    const next = files.map((file) => {
      order = orderBetween(order, undefined);
      return { key: `upload-${++made}`, order, name: file.name, file, preview: URL.createObjectURL(file), caption: '' };
    });
    set(widgetId, [...(uploads.get(widgetId) ?? []), ...next]);
    for (const upload of next) void run(upload.key);
    return next.map((upload) => upload.key);
  }, [widgetId, items, add]);

  return {
    uploads: list,
    start,
    retry(key: string) {
      const upload = current(key);
      if (!upload) return;
      replace(widgetId, { ...upload, error: undefined });
      void run(key);
    },
    dismiss(key: string) {
      const upload = current(key);
      if (!upload) return;
      URL.revokeObjectURL(upload.preview);
      drop(widgetId, key);
    },
    setCaption(key: string, caption: string) {
      const upload = current(key);
      // Kept in place: typing needs no redraw.
      if (upload) upload.caption = caption;
    },
  };
}
