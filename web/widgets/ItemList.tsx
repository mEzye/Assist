// Rows: the fields of one view in columns, a check and a link work in place, and a fast row to add.
import { useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import type { WidgetItem } from '../../shared/widgets';
import { useT } from '../i18n';
import { ice } from '../ice/ice';
import '../ice/ice.css';
import { asImage, asText, nameOf, readLink } from './fields';
import type { Field } from './fields';
import { CheckValue, LinkValue } from './FieldValues';
import { mediaUrl } from './images';
import type { CardActions } from './ItemCard';

const columns = { text: 'minmax(0, 1fr)', link: 'minmax(0, 1fr)', number: 'minmax(0, 0.5fr)', check: '24px', image: '32px' };

export function ItemList({ items, fields, compact, dragging, actions, add, pick, footer }: {
  /** Already in the order to show, with the key of each. */
  items: { key: string; item: WidgetItem }[];
  fields: Field[];
  compact?: boolean;
  dragging?: string;
  actions: CardActions;
  /** Resolves to null when it was not saved. */
  add: (data: WidgetItem['data']) => Promise<string | null>;
  /** Set when the items have a picture. */
  pick?: () => void;
  /** Between the rows and the row that adds. */
  footer?: ReactNode;
}) {
  const t = useT();
  const [wrong, setWrong] = useState<string>();
  const form = useRef<HTMLFormElement>(null);
  const typed = fields.filter((field) => field.type === 'text' || field.type === 'link' || field.type === 'number');
  const main = fields.find((field) => field.type === 'text');
  const style = { '--columns': fields.map((field) => columns[field.type]).join(' ') } as CSSProperties;

  return (
    <div className="item-list" style={style}>
      {!compact && items.length > 0 && (
        <div className="item-heads" aria-hidden>
          {fields.map((field) => <span key={field.key}>{field.type === 'check' || field.type === 'image' ? '' : field.label}</span>)}
        </div>
      )}
      <ul>
        {items.map(({ key, item }) => {
          const name = nameOf(item, fields) || t('items.untitled');
          return (
            <li key={key} className="item-row" data-key={key} data-dragging={dragging === key || undefined}
              onPointerDown={compact ? undefined : (event) => actions.dragStart(key, event)}>
              {!compact && (
                <button type="button" className="item-row-open" aria-label={t('items.open', { name })}
                  aria-description={t('items.moveHint')} onClick={() => actions.open(item.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Delete') {
                      event.preventDefault();
                      actions.remove(item.id);
                    } else actions.keyMove(key, event);
                  }} />
              )}
              {fields.map((field) => {
                const value = item.data[field.key];
                if (field.type === 'check')
                  return <CheckValue key={field.key} field={field} value={value} name={name}
                    toggle={compact ? undefined : (next) => actions.toggle(item.id, field.key, next)} />;
                if (field.type === 'image') {
                  const image = asImage(value);
                  return image
                    ? <img key={field.key} src={mediaUrl(image.small)} alt="" width={32} height={32} loading="lazy" decoding="async" draggable={false} />
                    : <span key={field.key} />;
                }
                return (
                  <span key={field.key} className={field === main ? 'item-main' : 'item-side'}>
                    {field.type === 'link' ? <LinkValue field={field} value={value} /> : asText(value)}
                  </span>
                );
              })}
              {!compact && (
                <button type="button" className="item-tool" data-no-drag aria-label={`${t('items.delete')}: ${name}`}
                  onClick={() => actions.remove(item.id)}>
                  <Trash2 size={14} />
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {footer}
      {!compact && typed.length > 0 && (
        <form ref={form} className="item-addrow" noValidate onSubmit={(event) => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          const data: WidgetItem['data'] = {};
          for (const field of typed) {
            const text = String(values.get(field.key) ?? '').trim();
            if (!text) continue;
            const value = field.type === 'link' ? readLink(text) : field.type === 'number' ? Number(text.replace(',', '.')) : text;
            if (value === undefined || (typeof value === 'number' && !Number.isFinite(value))) {
              setWrong(field.key);
              (event.currentTarget.elements.namedItem(field.key) as HTMLInputElement).focus();
              return;
            }
            data[field.key] = value;
          }
          setWrong(undefined);
          if (!Object.keys(data).length) return;
          const row = event.currentTarget;
          void add(data).then((id) => {
            // Not saved: the text comes back, unless the next row is being typed already.
            if (id || typed.some((field) => (row.elements.namedItem(field.key) as HTMLInputElement).value)) return;
            for (const field of typed)
              (row.elements.namedItem(field.key) as HTMLInputElement).value = String(values.get(field.key) ?? '');
          });
          row.reset();
          (event.currentTarget.elements[0] as HTMLInputElement).focus();
        }}>
          {typed.map((field) => (
            <input key={field.key} name={field.key} autoComplete="off" maxLength={field.type === 'link' ? 2000 : 5000}
              inputMode={field.type === 'number' ? 'decimal' : field.type === 'link' ? 'url' : undefined}
              aria-label={field.label} aria-invalid={wrong === field.key || undefined} placeholder={field.label}
              onChange={() => wrong && setWrong(undefined)} />
          ))}
          <div data-ice="group" data-hover="" ref={ice}>
            {pick && (
              <button type="button" className="ice-cell" aria-label={t('items.addPictures')} onClick={pick}>
                <ImagePlus size={18} />
              </button>
            )}
            <button type="submit" className="ice-cell" aria-label={t('items.addRow')}><Plus size={18} /></button>
          </div>
          {wrong && typed.find((field) => field.key === wrong)?.type === 'link' && (
            <p className="form-error" role="alert">{t('items.badLink')}</p>
          )}
        </form>
      )}
    </div>
  );
}
