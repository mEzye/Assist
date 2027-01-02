// What a template says about its fields, and how their values read.
import { isWebLink } from '../../shared/widgets';
import type { FieldType, FieldValue, ImageValue, WidgetItem, WidgetTemplate } from '../../shared/widgets';
import { translate } from '../i18n';

export type Field = { key: string; type: FieldType; label: string };

/** The shown fields of a view first, in its order, then the rest. */
export function fieldsOf(template: WidgetTemplate) {
  const view = template.view;
  const show = view.type === 'grid' || view.type === 'list' ? view.show : Object.keys(template.fields);
  const read = (key: string): Field => ({ key, type: template.fields[key], label: template.labels?.[key] ??
    (template.id === 'pictures' ? translate(key === 'photo' ? 'items.picture' : 'items.caption') : key) });
  const shown = show.map(read);
  return { shown, all: [...shown, ...Object.keys(template.fields).filter((key) => !show.includes(key)).map(read)] };
}

export const asImage = (value: FieldValue | undefined) =>
  value && typeof value === 'object' ? value as ImageValue : undefined;

export const asText = (value: FieldValue | undefined) =>
  typeof value === 'string' ? value : typeof value === 'number' ? String(value) : '';

/** What an item is called: its first text, or what else it has. */
export function nameOf(item: WidgetItem, fields: Field[]) {
  for (const type of ['text', 'number', 'link'] as const)
    for (const field of fields)
      if (field.type === type && asText(item.data[field.key])) return asText(item.data[field.key]);
  return '';
}

export const linkName = (url: string) => new URL(url).hostname.replace(/^www\./, '');

/** A link as typed: `null` when empty, `undefined` when it is not one. */
export function readLink(text: string) {
  const value = text.trim();
  if (!value) return null;
  if (isWebLink(value)) return value;
  const full = 'https://' + value;
  return /^[^\s/:]+\.[a-z]{2,}(?:[/?#]\S*)?$/i.test(value) && isWebLink(full) ? full : undefined;
}
