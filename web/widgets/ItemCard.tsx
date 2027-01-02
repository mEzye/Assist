// One card: a picture on its shelf, or a thought.
import { useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, PointerEvent } from 'react';
import { Check, RotateCw, X } from 'lucide-react';
import type { WidgetItem } from '../../shared/widgets';
import { useT } from '../i18n';
import { asImage, asText, nameOf } from './fields';
import type { Field } from './fields';
import { mediaUrl } from './images';
import type { Place } from './shelfLayout';
import type { Upload } from './useUploads';

export const cellShapes = { portrait: 2 / 3, square: 1, landscape: 3 / 2 };

export type CardActions = {
  open: (id: string) => void;
  remove: (id: string) => void;
  toggle: (id: string, key: string, next: boolean) => void;
  dragStart: (key: string, event: PointerEvent<HTMLElement>) => void;
  keyMove: (key: string, event: KeyboardEvent) => void;
  retry: (key: string) => void;
  dismiss: (key: string) => void;
  /** A caption being typed under a new picture. */
  type: (key: string, text: string) => void;
  /** Saves it; `next` moves on to the following new picture. */
  write: (key: string, text: string, next: 'next' | 'stop' | 'blur') => void;
};

/** What was searched for, marked inside a text. */
export function marked(text: string, query: string) {
  const at = query ? text.toLowerCase().indexOf(query) : -1;
  return at < 0 ? text
    : <>{text.slice(0, at)}<mark>{text.slice(at, at + query.length)}</mark>{text.slice(at + query.length)}</>;
}

/** An entry that is only words: a small card with the whole thought. */
export function ThoughtCard({ cardKey, item, field, query, dragging, compact, actions }: {
  cardKey: string;
  item: WidgetItem;
  field: Field;
  query: string;
  dragging: boolean;
  compact?: boolean;
  actions: CardActions;
}) {
  const t = useT();
  const text = asText(item.data[field.key]);
  // Long thoughts would be read out whole as the name of each button.
  const name = text.length > 60 ? text.slice(0, 60) + '…' : text || t('items.untitled');
  // Two tints, the same one for a thought wherever it stands.
  const tinted = item.id.charCodeAt(item.id.length - 1) % 2 === 1;
  return (
    <li className="item-thought" data-key={cardKey} data-dragging={dragging || undefined} data-tinted={tinted || undefined}
      data-length={text.length < 20 ? 'short' : text.length < 48 ? 'middle' : 'long'}
      onPointerDown={compact ? undefined : (event) => actions.dragStart(cardKey, event)}>
      {!compact && (
        <button type="button" className="item-thought-open" aria-label={t('items.open', { name })}
          aria-description={t('items.moveHint')} onClick={() => actions.open(item.id)}
          onKeyDown={(event) => {
            if (event.key === 'Delete') {
              event.preventDefault();
              actions.remove(item.id);
            } else actions.keyMove(cardKey, event);
          }} />
      )}
      <p>{marked(text, query)}</p>
      {!compact && (
        <button type="button" className="item-tool" data-no-drag aria-label={`${t('items.delete')}: ${name}`}
          onClick={() => actions.remove(item.id)}>
          <X size={14} />
        </button>
      )}
    </li>
  );
}

/** The colour of the left edge of a cover, which its spine goes on with. */
const tints = new Map<string, Record<string, string>>();

function tintOf(image: HTMLImageElement) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const g = canvas.getContext('2d')!;
  const { naturalWidth: w, naturalHeight: h } = image;
  g.drawImage(image, 0, h * 0.04, w * 0.06, h * 0.36, 0, 0, 1, 1);
  const [r, green, b] = g.getImageData(0, 0, 1, 1).data;
  const light = r * 0.3 + green * 0.59 + b * 0.11 > 140;
  return { '--tint': `rgb(${r} ${green} ${b})`, '--on-tint': light ? '#1a1d26' : '#f5f1e8' };
}

export function ItemCard({ cardKey, item, upload, fields, check, place, query, writing, dragging, compact, actions, peek, landing, landed }: {
  cardKey: string;
  item?: WidgetItem;
  upload?: Upload;
  fields: Field[];
  /** The field that says a film was watched. */
  check?: Field;
  place: Place;
  query: string;
  writing: boolean;
  dragging: boolean;
  compact?: boolean;
  actions: CardActions;
  /** Opens a spine under the pointer or the keyboard. */
  peek: () => void;
  landing: boolean;
  landed: () => void;
}) {
  const t = useT();
  const imageField = fields.find((field) => field.type === 'image');
  const captionField = fields.find((field) => field.type === 'text');
  const image = imageField && item ? asImage(item.data[imageField.key]) : undefined;
  const caption = captionField && item ? asText(item.data[captionField.key]) : upload?.caption ?? '';
  const name = (item && nameOf(item, fields)) || upload?.caption || t('items.untitled');
  // The local file is shown until the stored copy has arrived, so an upload does not blink.
  const local = useRef(upload?.preview);
  const source = image ? mediaUrl(image.small) : upload?.preview;
  const [tint, setTint] = useState(() => source ? tints.get(source) : undefined);
  const done = check && item ? item.data[check.key] === true : false;
  const saying = caption || name;

  const top = Math.round(place.y);
  const art = source ? (
    <img src={source} alt="" loading="lazy" decoding="async" draggable={false}
      style={image && local.current ? { backgroundImage: `url("${local.current}")` } : undefined}
      onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }}
      onLoad={(event) => {
        const found = tints.get(source) ?? tintOf(event.currentTarget);
        tints.set(source, found);
        setTint(found);
      }} />
  ) : (
    // Without a picture the name is the cover.
    <span className="item-blank"><span>{marked(name, query)}</span></span>
  );

  return (
    <li className={'item-card' + (place.spine ? ' spine' : '') + (place.open ? ' open' : '') + (done ? ' done' : '') + (landing ? ' landing' : '')}
      onAnimationEnd={landing ? landed : undefined}
      data-key={cardKey} data-dragging={dragging || undefined} data-failed={upload?.error ? true : undefined}
      style={{ left: Math.round(place.x), top, width: Math.round(place.w),
        height: Math.round(place.y + place.h) - top,
        ...tint, '--spine-font': place.font && place.font + 'px',
        ...(place.widths && { '--closed': Math.round(place.widths[0]) + 'px', '--open': Math.round(place.widths[1]) + 'px' }) } as CSSProperties}
      onFocus={place.spine ? peek : undefined}
      onPointerDown={item && !compact ? (event) => actions.dragStart(cardKey, event) : undefined}>
      <div className="item-cv">
        {upload?.error ? null : item && !compact ? (
          <button type="button" className="item-cover" aria-label={t('items.open', { name })}
            aria-description={t('items.moveHint')} onClick={() => actions.open(item.id)}
            onKeyDown={(event) => {
              if (event.key === 'Delete') {
                event.preventDefault();
                actions.remove(item.id);
              } else actions.keyMove(cardKey, event);
            }}>
            {art}
          </button>
        ) : (
          <div className="item-cover">{art}</div>
        )}
        {place.spine && <span className="item-spine" aria-hidden><span>{marked(saying, query)}</span></span>}
        {place.open && <span className="item-over" aria-hidden>{marked(saying, query)}</span>}
        {check && item && !compact && (
          <button type="button" role="checkbox" aria-checked={done} className="item-tick ice-glass" data-no-drag
            aria-label={`${check.label}: ${name}`} title={check.label}
            onClick={() => actions.toggle(item.id, check.key, !done)}>
            <Check size={14} strokeWidth={3} />
          </button>
        )}
        {upload?.error && (
          <div className="item-error" role="alert">
            <p>{upload.error}</p>
            {!upload.hopeless && (
              <button type="button" onClick={() => actions.retry(cardKey)}><RotateCw size={14} />{t('items.retry')}</button>
            )}
            <button type="button" onClick={() => actions.dismiss(cardKey)}><X size={14} />{t('items.dismiss')}</button>
          </div>
        )}
        {upload && !upload.error && <span className="item-busy" role="status" aria-label={t('items.uploading', { name: upload.name })} />}
      </div>

      {upload?.error || place.spine ? null : writing && captionField ? (
        <textarea className="item-write" autoFocus rows={1} maxLength={5000} defaultValue={upload?.caption ?? caption}
          aria-label={captionField.label} placeholder={captionField.label}
          onChange={(event) => actions.type(cardKey, event.target.value)}
          onBlur={(event) => actions.write(cardKey, event.target.value, 'blur')}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return;
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault();
              actions.write(cardKey, event.currentTarget.value, 'next');
            } else if (event.key === 'Escape') {
              event.preventDefault();
              event.stopPropagation();
              actions.write(cardKey, event.currentTarget.value, 'stop');
            }
          }} />
      ) : caption ? (
        <p className="item-name">{marked(caption, query)}</p>
      ) : null}
    </li>
  );
}
