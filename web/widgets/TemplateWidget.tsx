// A placed widget drawn from its template: pictures as covers on a shelf, or rows.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, DragEvent, KeyboardEvent } from 'react';
import { ImagePlus, Undo2 } from 'lucide-react';
import type { PlacedWidget, WidgetTemplate } from '../../shared/widgets';
import { columnGap, gridColumns, ShowAll, useColumn, useFirstRows } from '../boardColumn';
import { useT } from '../i18n';
import type { TileRect } from '../tiles';
import { fieldsOf } from './fields';
import { isPicture, uploadImage } from './images';
import { cellShapes, ItemCard, ThoughtCard } from './ItemCard';
import type { CardActions } from './ItemCard';
import { ItemList } from './ItemList';
import { ItemView } from './ItemView';
import './items.css';
import { orderBetween } from './layout';
import { describeWidget } from './registry';
import { useItems } from './useItems';
import { useReorder } from './useReorder';
import { cardKeys, useUploads } from './useUploads';
import { WidgetFrame } from './WidgetFrame';

/** How many items a preview shows. */
const previewCount = 12;

export function TemplateWidget({ widget, template, tile, compact, onCollapse, onError }: {
  widget: PlacedWidget;
  template?: WidgetTemplate;
  tile?: TileRect;
  compact?: boolean;
  onCollapse: () => void;
  onError: (error: unknown) => void;
}) {
  const t = useT();
  const { items, add, change, remove, undo, removed } = useItems(widget.id, onError);
  const info = describeWidget(widget.id, [widget], template ? [template] : []);
  const view = template?.view;
  const fields = template ? fieldsOf(template) : { shown: [], all: [] };
  const imageField = fields.all.find((field) => field.type === 'image');
  const captionField = fields.shown.find((field) => field.type === 'text');
  const grid = view?.type === 'grid' && !!imageField;
  /** Cards of words: a grid without a picture, such as the ideas. */
  const thoughts = view?.type === 'grid' && !imageField && !!captionField;
  const { uploads, start, retry, dismiss, setCaption } =
    useUploads(widget.id, imageField?.key ?? '', captionField?.key, items, add);

  const body = useRef<HTMLDivElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [opened, setOpened] = useState<string>();
  /** The new cards still waiting for a caption; the cursor is in the first. */
  const [writing, setWriting] = useState<string[]>([]);
  const [dropping, setDropping] = useState(false);
  const [moved, setMoved] = useState('');
  /** Where to put the focus after the next draw: the key of a card. */
  const refocus = useRef<string>(undefined);

  const entries = [
    ...(items ?? []).map((item) => ({ key: cardKeys.get(item.id) ?? item.id, order: item.order, item, upload: undefined })),
    ...(grid ? uploads.map((upload) => ({ key: upload.key, order: upload.order, item: undefined, upload })) : []),
  ].sort((a, b) => a.order - b.order);
  const byKey = new Map(entries.map((entry) => [entry.key, entry]));
  /** A file that failed has no caption to type. */
  const writable = (key: string) => byKey.has(key) && !byKey.get(key)!.upload?.error;
  const writingNow = writing.find(writable);

  const ratio = (view?.type === 'grid' && view.ratio) || 'portrait';
  const column = useColumn();
  const columns = column ? gridColumns(column.width, ratio) : 0;
  // Two rows of covers, or four of a list.
  const rows = useFirstRows(entries.length, grid ? columns * 2 : 4);

  function place(key: string, order: string[]) {
    const entry = byKey.get(key);
    if (!entry?.item) return;
    const at = order.indexOf(key);
    change(entry.item.id, { order: orderBetween(byKey.get(order[at - 1])?.order, byKey.get(order[at + 1])?.order) });
    setMoved(t('items.moved', { place: at + 1, count: order.length }));
  }
  const reorder = useReorder(body, entries.map((entry) => entry.key), place);

  /** A new thought goes first, right under the field it was written in. */
  async function think(field: HTMLTextAreaElement) {
    const text = field.value.trim();
    if (!text || !items) return;
    field.value = '';
    rows.setOpen(false);
    const id = await add({ [captionField!.key]: text }, Math.min(1, ...items.map((item) => item.order)) - 1);
    // Refused: the words come back.
    if (!id && !field.value) field.value = text;
  }

  useEffect(() => {
    if (!refocus.current) return;
    body.current?.querySelector<HTMLElement>(`[data-key="${refocus.current}"] :is(.item-cover, .item-row-open, .item-thought-open)`)?.focus();
    refocus.current = undefined;
  });

  function addFiles(files: File[]) {
    // Before the list has loaded, adding would hide what is already stored.
    if (!items || !imageField || !files.length) return;
    // New ones go to the end, and must be seen arriving.
    rows.setOpen(true);
    if (grid) {
      const keys = start(files);
      if (captionField) setWriting(keys);
    } else {
      // Rows have no place to wait in: each appears when its picture is up.
      for (const file of files) void uploadImage(file).then((image) => add({ [imageField.key]: image })).catch(onError);
    }
  }
  const addRef = useRef(addFiles);
  addRef.current = addFiles;

  // A paste goes to the widget that has the focus or the pointer, never out of a text somewhere else.
  const takesPictures = !!imageField && !compact;
  useEffect(() => {
    if (!takesPictures) return;
    const paste = (event: ClipboardEvent) => {
      const files = [...(event.clipboardData?.files ?? [])].filter(isPicture);
      const section = body.current?.closest('[data-widget]');
      if (!files.length || !section || event.defaultPrevented || document.querySelector('[role="dialog"]')) return;
      const inside = section.contains(document.activeElement);
      const elsewhere = event.target instanceof Element &&
        event.target.closest('input, textarea, [contenteditable]:not([contenteditable="false"]), .cm-editor');
      if (!inside && (elsewhere || !section.matches(':hover'))) return;
      event.preventDefault();
      addRef.current(files);
    };
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  }, [takesPictures]);

  const withFiles = (event: DragEvent<HTMLElement>) =>
    event.dataTransfer.types.includes('Files') && event.currentTarget.contains(event.target as Node);
  const dropHandlers = takesPictures ? {
    onDragOver(event: DragEvent<HTMLElement>) {
      if (!withFiles(event)) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      setDropping(true);
    },
    onDragLeave(event: DragEvent<HTMLElement>) {
      if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
    },
    onDrop(event: DragEvent<HTMLElement>) {
      if (!withFiles(event)) return;
      event.preventDefault();
      setDropping(false);
      addFiles([...event.dataTransfer.files]);
    },
  } : {};

  const real = entries.filter((entry) => entry.item);
  const position = opened ? real.findIndex((entry) => entry.item!.id === opened) : -1;
  const current = position < 0 ? undefined : real[position];

  function takeAway(id: string) {
    const at = real.findIndex((entry) => entry.item!.id === id);
    refocus.current = (real[at + 1] ?? real[at - 1])?.key;
    setOpened(undefined);
    remove(id);
  }

  const actions: CardActions = {
    open: (id) => {
      if (!reorder.wasDragged()) setOpened(id);
    },
    remove: takeAway,
    toggle: (id, key, next) => change(id, { data: { [key]: next } }),
    dragStart: reorder.start,
    keyMove(key: string, event: KeyboardEvent) {
      const step = !event.shiftKey ? 0 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1
        : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : 0;
      if (!step) return;
      event.preventDefault();
      const order = entries.map((entry) => entry.key);
      const at = order.indexOf(key);
      if (at + step < 0 || at + step >= order.length) return;
      order.splice(at, 1);
      order.splice(at + step, 0, key);
      refocus.current = key;
      place(key, order);
    },
    retry,
    dismiss(key) {
      setWriting((list) => list.filter((other) => other !== key));
      dismiss(key);
    },
    type: setCaption,
    write(key, text, next) {
      const entry = byKey.get(key);
      const value = text.trim();
      if (entry?.upload) setCaption(key, value);
      else if (entry?.item && captionField && value !== (entry.item.data[captionField.key] ?? ''))
        change(entry.item.id, { data: { [captionField.key]: value || null } });
      // Enter moves on; leaving the field or Escape ends the round.
      if (next === 'blur') setWriting((list) => list.includes(key) && list.find(writable) === key ? [] : list);
      else {
        const rest = next === 'next' ? writing.slice(writing.indexOf(key) + 1).filter(writable) : [];
        if (!rest.length) refocus.current = key;
        setWriting(rest);
      }
    },
  };

  const pick = () => picker.current?.click();
  const shownKeys = reorder.order.slice(0, compact ? previewCount : rows.shown);
  const more = column && entries.length > 0 && (
    <div className="column-more">
      <ShowAll rows={rows} total={entries.length} />
      {grid && takesPictures && (
        <button type="button" className="column-add" onClick={pick}><ImagePlus size={16} />{t('items.addPictures')}</button>
      )}
    </div>
  );

  return (
    <WidgetFrame id={widget.id} className="template-widget" title={info.title} aria-label={info.title} tile={tile}
      collapseLabel={info.collapseLabel} onCollapse={compact ? undefined : onCollapse} {...dropHandlers}>
      <div className="widget-body items-body" ref={body} data-compact={compact || undefined}>
        {!template ? (
          <p className="widget-message">{t('widgets.templateGone')}</p>
        ) : !items ? null : thoughts ? (
          <>
            {!compact && (
              <textarea className="item-think" rows={1} maxLength={5000} enterKeyHint="enter"
                aria-label={t('ideas.field')} placeholder={t('ideas.placeholder')}
                onKeyDown={(event) => {
                  if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  void think(event.currentTarget);
                }} />
            )}
            {!items.length && compact && <p className="widget-message">{t('widgets.empty')}</p>}
            <ul className="item-thoughts">
              {shownKeys.map((key) => {
                const item = byKey.get(key)?.item;
                return item && (
                  <ThoughtCard key={key} cardKey={key} item={item} field={captionField!}
                    dragging={reorder.dragging === key} compact={compact} actions={actions} />
                );
              })}
            </ul>
            {more}
          </>
        ) : grid ? (
          <>
          <ul className="item-grid" data-ratio={ratio}
            style={column ? { '--columns': columns, columnGap } as CSSProperties : undefined}>
            {shownKeys.map((key) => {
              const entry = byKey.get(key);
              return entry && (
                <ItemCard key={key} cardKey={key} item={entry.item} upload={entry.upload} fields={fields.shown}
                  cell={cellShapes[ratio]} writing={writingNow === key} dragging={reorder.dragging === key} compact={compact} actions={actions} />
              );
            })}
            {!compact && !(column && entries.length) && (
              <li className="item-card item-new">
                <div className="item-cell">
                  <button type="button" className="item-cover" aria-label={t('items.addPictures')} title={t('items.dropHint')} onClick={pick}>
                    <ImagePlus size={20} />
                  </button>
                </div>
                {!entries.length && <p className="item-hint">{t('items.dropHint')}</p>}
              </li>
            )}
            {compact && !entries.length && <li className="widget-message">{t('widgets.empty')}</li>}
          </ul>
          {more}
          </>
        ) : (
          <>
            {!items.length && compact && <p className="widget-message">{t('widgets.empty')}</p>}
            <ItemList items={shownKeys.flatMap((key) => byKey.get(key)?.item ? [{ key, item: byKey.get(key)!.item! }] : [])}
              fields={fields.shown} compact={compact} dragging={reorder.dragging} actions={actions}
              add={(data) => {
                rows.setOpen(true);
                return add(data);
              }} pick={imageField ? pick : undefined} footer={more} />
          </>
        )}
      </div>

      {takesPictures && (
        <input ref={picker} type="file" accept="image/*" multiple hidden onChange={(event) => {
          addFiles([...(event.target.files ?? [])]);
          event.target.value = '';
        }} />
      )}
      {dropping && <div className="item-drop" aria-hidden><span>{t('items.drop')}</span></div>}
      {removed && !compact && (
        <div className="item-undo" role="status">
          <span>{t('items.deleted')}</span>
          <button type="button" onClick={() => {
            const id = undo();
            if (id) refocus.current = cardKeys.get(id) ?? id;
          }}>
            <Undo2 size={14} />
            {t('items.undo')}
          </button>
        </div>
      )}
      <span className="item-live" aria-live="polite">{moved}</span>

      {current && (
        <ItemView item={current.item!} fields={fields.all} onError={onError}
          close={() => {
            refocus.current = current.key;
            setOpened(undefined);
          }}
          previous={position > 0 ? () => setOpened(real[position - 1].item!.id) : undefined}
          next={position < real.length - 1 ? () => setOpened(real[position + 1].item!.id) : undefined}
          change={(id, data) => change(id, { data })}
          remove={takeAway} />
      )}
    </WidgetFrame>
  );
}
