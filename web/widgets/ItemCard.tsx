// One card: the picture on the common line, its caption and the quiet rest.
import { useRef } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { RotateCw, Trash2, X } from 'lucide-react';
import type { WidgetItem } from '../../shared/widgets';
import { useT } from '../i18n';
import { asImage, asText, nameOf } from './fields';
import type { Field } from './fields';
import { CheckValue, LinkValue } from './FieldValues';
import { mediaUrl } from './images';
import { coverBox } from './layout';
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

/** An entry that is only words: a small card with the whole thought. */
export function ThoughtCard({ cardKey, item, field, dragging, compact, actions }: {
  cardKey: string;
  item: WidgetItem;
  field: Field;
  dragging: boolean;
  compact?: boolean;
  actions: CardActions;
}) {
  const t = useT();
  const text = asText(item.data[field.key]);
  // Long thoughts would be read out whole as the name of each button.
  const name = text.length > 60 ? text.slice(0, 60) + '…' : text || t('items.untitled');
  return (
    <li className="item-thought" data-key={cardKey} data-dragging={dragging || undefined}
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
      <p>{text}</p>
      {!compact && (
        <button type="button" className="item-tool" data-no-drag aria-label={`${t('items.delete')}: ${name}`}
          onClick={() => actions.remove(item.id)}>
          <Trash2 size={14} />
        </button>
      )}
    </li>
  );
}

export function ItemCard({ cardKey, item, upload, fields, cell, writing, dragging, compact, actions }: {
  cardKey: string;
  item?: WidgetItem;
  upload?: Upload;
  fields: Field[];
  cell: number;
  writing: boolean;
  dragging: boolean;
  compact?: boolean;
  actions: CardActions;
}) {
  const t = useT();
  const imageField = fields.find((field) => field.type === 'image');
  const captionField = fields.find((field) => field.type === 'text');
  const image = imageField && item ? asImage(item.data[imageField.key]) : undefined;
  const caption = captionField && item ? asText(item.data[captionField.key]) : '';
  const name = (item && nameOf(item, fields)) || t('items.untitled');
  // The local file is shown until the stored copy has arrived, so an upload does not blink.
  const local = useRef(upload?.preview);
  const box = image ? coverBox(image.width, image.height, cell) : undefined;

  const rest = item ? fields.filter((field) => field !== imageField && field !== captionField) : [];
  const lines = rest.filter((field) => (field.type === 'text' || field.type === 'number') && asText(item!.data[field.key]));
  const checks = rest.filter((field) => field.type === 'check');
  const links = rest.filter((field) => field.type === 'link');
  // A single check or link needs no name of its own: it stands beside the caption.
  const check = checks.length === 1 ? checks[0] : undefined;
  const link = links.length === 1 && item?.data[links[0].key] ? links[0] : undefined;
  const tools = [...(check ? [] : checks), ...(links.length > 1 ? links.filter((field) => item!.data[field.key]) : [])];

  const art = image ? (
    <span className="item-art" style={{ width: box!.width + '%', height: box!.height + '%' }}>
      <img src={mediaUrl(image.small)} alt="" width={image.width} height={image.height} loading="lazy" decoding="async"
        draggable={false} style={local.current ? { backgroundImage: `url("${local.current}")` } : undefined} />
    </span>
  ) : upload ? (
    <span className="item-art item-pending" style={{ width: '100%', height: '100%' }}>
      <img src={upload.preview} alt="" draggable={false}
        onError={(event) => { event.currentTarget.style.visibility = 'hidden'; }} />
    </span>
  ) : (
    // Without a picture the name is the cover.
    <span className="item-art item-blank" style={{ width: '100%', height: '100%' }}><span>{name}</span></span>
  );

  return (
    <li className="item-card" data-key={cardKey} data-dragging={dragging || undefined}
      data-failed={upload?.error ? true : undefined}
      onPointerDown={item && !compact ? (event) => actions.dragStart(cardKey, event) : undefined}>
      <div className="item-cell">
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
        {item && !compact && (
          <button type="button" className="item-tool" data-no-drag aria-label={`${t('items.delete')}: ${name}`}
            onClick={() => actions.remove(item.id)}>
            <Trash2 size={14} />
          </button>
        )}
        {upload?.error && (
          <div className="item-error" role="alert">
            <p>{upload.error}</p>
            {!upload.hopeless && (
              <button type="button" onClick={() => actions.retry(cardKey)}><RotateCw size={13} />{t('items.retry')}</button>
            )}
            <button type="button" onClick={() => actions.dismiss(cardKey)}><X size={13} />{t('items.dismiss')}</button>
          </div>
        )}
        {upload && !upload.error && <span className="item-busy" role="status" aria-label={t('items.uploading', { name: upload.name })} />}
      </div>

      {upload?.error ? null : writing && captionField ? (
        <textarea className="item-write" autoFocus rows={2} maxLength={5000} defaultValue={upload?.caption ?? caption}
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
      ) : !compact && item && ((image && caption) || check || link) ? (
        <div className="item-label">
          {check && (
            <CheckValue field={check} value={item.data[check.key]} name={name}
              toggle={(next) => actions.toggle(item.id, check.key, next)} />
          )}
          {image && caption && <p className="item-caption">{caption}</p>}
          {link && <LinkValue field={link} value={item.data[link.key]} icon />}
        </div>
      ) : null}

      {!compact && lines.map((field) => (
        <p key={field.key} className="item-line" title={field.label}>{asText(item!.data[field.key])}</p>
      ))}
      {!compact && tools.length > 0 && (
        <div className="item-meta">
          {tools.map((field) => field.type === 'check' ? (
            <CheckValue key={field.key} field={field} value={item!.data[field.key]} name={name} labelled
              toggle={(next) => actions.toggle(item!.id, field.key, next)} />
          ) : (
            <LinkValue key={field.key} field={field} value={item!.data[field.key]} short />
          ))}
        </div>
      )}
    </li>
  );
}
