// One item opened large: its picture with the fields beside it, saved as they are edited.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, ImagePlus, Trash2, X } from 'lucide-react';
import type { FieldValue, WidgetItem } from '../../shared/widgets';
import { useT } from '../i18n';
import { Button } from '../ice/Button';
import { ice } from '../ice/ice';
import { asImage, asText, nameOf, readLink } from './fields';
import type { Field } from './fields';
import { CheckValue, LinkValue } from './FieldValues';
import { mediaUrl, uploadImage } from './images';

/** A text, link or number: kept while it is typed, saved after a pause, on leaving and on closing. */
function Editor({ field, value, save }: { field: Field; value: FieldValue | undefined; save: (value: FieldValue) => void }) {
  const t = useT();
  const [text, setText] = useState(() => asText(value));
  const [wrong, setWrong] = useState(false);
  const timer = useRef<number>(undefined);
  const commit = useRef(() => {});
  const last = useRef(text);
  commit.current = () => {
    clearTimeout(timer.current);
    if (text === last.current) return;
    const next = field.type === 'link' ? readLink(text)
      : field.type === 'number' ? (text.trim() ? Number(text.replace(',', '.')) : null)
      : text.trim() ? text : null;
    if (next === undefined || (typeof next === 'number' && !Number.isFinite(next))) return setWrong(true);
    last.current = text;
    save(next);
  };
  useEffect(() => {
    if (text === last.current) return;
    timer.current = window.setTimeout(() => commit.current(), 900);
    return () => clearTimeout(timer.current);
  }, [text]);
  useEffect(() => () => commit.current(), []);

  const shared = {
    value: text,
    'aria-label': field.label,
    'aria-invalid': wrong || undefined,
    onBlur: () => commit.current(),
    onChange: (event: { target: { value: string } }) => {
      setText(event.target.value);
      setWrong(false);
    },
  };
  return (
    <div className="item-field">
      <span aria-hidden>{field.label}</span>
      {field.type === 'text' ? (
        <textarea {...shared} rows={1} maxLength={5000} />
      ) : (
        <input {...shared} inputMode={field.type === 'number' ? 'decimal' : 'url'} maxLength={2000}
          onKeyDown={(event) => event.key === 'Enter' && commit.current()} />
      )}
      {wrong && field.type === 'link' && <p className="form-error" role="alert">{t('items.badLink')}</p>}
      {field.type === 'link' && <LinkValue field={field} value={value} />}
    </div>
  );
}

export function ItemView({ item, fields, close, previous, next, change, remove, onError }: {
  item: WidgetItem;
  fields: Field[];
  close: () => void;
  previous?: () => void;
  next?: () => void;
  change: (id: string, data: WidgetItem['data']) => void;
  remove: (id: string) => void;
  onError: (error: unknown) => void;
}) {
  const t = useT();
  const panel = useRef<HTMLElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const imageField = fields.find((field) => field.type === 'image');
  const image = imageField && asImage(item.data[imageField.key]);
  const name = nameOf(item, fields) || t('items.untitled');

  useEffect(() => panel.current?.focus(), []);
  // A button that went away or became disabled must not take the keys with it.
  useEffect(() => {
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus();
  });

  async function setPicture(picture: File | undefined) {
    if (!picture || !imageField) return;
    setUploading(true);
    try {
      change(item.id, { [imageField.key]: await uploadImage(picture) });
    } catch (error) {
      onError(error);
    }
    setUploading(false);
  }

  return createPortal(
    <div className="overlay item-overlay" onClick={(event) => event.target === event.currentTarget && event.detail <= 1 && close()}>
      <section ref={panel} tabIndex={-1} className="modal panel item-view" data-picture={image ? true : undefined}
        role="dialog" aria-modal="true" aria-label={name}
        onKeyDown={(event) => {
          const typing = (event.target as Element).closest('input, textarea');
          if (event.key === 'Escape') {
            event.preventDefault();
            close();
          } else if (!typing && event.key === 'ArrowLeft') {
            event.preventDefault();
            previous?.();
          } else if (!typing && event.key === 'ArrowRight') {
            event.preventDefault();
            next?.();
          } else if (event.key === 'Tab') {
            const stops = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input:not([type="file"]), textarea')];
            const edge = event.shiftKey ? stops[0] : stops.at(-1);
            if (document.activeElement === edge || document.activeElement === event.currentTarget) {
              event.preventDefault();
              (event.shiftKey ? stops.at(-1) : stops[0])?.focus();
            }
          }
        }}>
        {image && (
          <div className="item-view-picture">
            {/* The small copy shows until the large one has arrived. */}
            <img key={image.large} src={mediaUrl(image.large)} alt={name} width={image.width} height={image.height}
              style={{ backgroundImage: `url("${mediaUrl(image.small)}")` }} />
          </div>
        )}
        <div className="item-view-side">
          <div className="item-view-head">
            <div data-ice="group" data-hover="" ref={ice}>
              <button type="button" className="ice-cell" aria-label={t('items.previous')} disabled={!previous} onClick={previous}>
                <ChevronLeft size={19} />
              </button>
              <button type="button" className="ice-cell" aria-label={t('items.next')} disabled={!next} onClick={next}>
                <ChevronRight size={19} />
              </button>
            </div>
            <Button className="item-view-close" aria-label={t('common.close')} onClick={close}>
              <X size={19} />
            </Button>
          </div>
          {fields.map((field) => field.type === 'image' ? null : field.type === 'check' ? (
            <CheckValue key={field.key} field={field} value={item.data[field.key]} name={name} labelled
              toggle={(next) => change(item.id, { [field.key]: next })} />
          ) : (
            <Editor key={item.id + field.key} field={field} value={item.data[field.key]}
              save={(value) => change(item.id, { [field.key]: value })} />
          ))}
          <div className="item-view-actions" data-ice="group" ref={ice}>
            {imageField && (
              <button type="button" className="ice-cell" data-text="" disabled={uploading} onClick={() => file.current?.click()}>
                <ImagePlus size={16} />
                {t(image ? 'items.replacePicture' : 'items.addPicture')}
              </button>
            )}
            <button type="button" className="ice-cell" data-danger="" aria-label={t('items.delete')} title={t('items.delete')}
              onClick={() => remove(item.id)}>
              <Trash2 size={17} />
            </button>
          </div>
          {imageField && (
            <input ref={file} type="file" accept="image/*" hidden
              onChange={(event) => {
                void setPicture(event.target.files?.[0]);
                event.target.value = '';
              }} />
          )}
        </div>
      </section>
    </div>,
    document.body,
  );
}
