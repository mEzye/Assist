// The read and toggle forms of a value that cards and rows share.
import { ArrowUpRight, Check } from 'lucide-react';
import { isWebLink } from '../../shared/widgets';
import type { FieldValue } from '../../shared/widgets';
import { useT } from '../i18n';
import { linkName } from './fields';
import type { Field } from './fields';

export function CheckValue({ field, value, name, labelled, toggle }: {
  field: Field;
  value: FieldValue | undefined;
  name: string;
  labelled?: boolean;
  toggle?: (next: boolean) => void;
}) {
  const on = value === true;
  return (
    <button type="button" role="checkbox" aria-checked={on} className="item-check" data-no-drag
      aria-label={`${field.label}: ${name}`} title={labelled ? undefined : field.label}
      disabled={!toggle} onClick={() => toggle?.(!on)}>
      <span className={'checkbox' + (on ? ' checked' : '')}>{on && <Check size={12} strokeWidth={3} />}</span>
      {labelled && <span>{field.label}</span>}
    </button>
  );
}

export function LinkValue({ field, value, short, icon }: {
  field: Field;
  value: FieldValue | undefined;
  /** Named by its field rather than its address. */
  short?: boolean;
  /** Only the arrow. */
  icon?: boolean;
}) {
  const t = useT();
  if (!isWebLink(value)) return null;
  return (
    <a className="item-link" href={value} target="_blank" rel="noopener noreferrer" title={value}
      aria-label={t('items.openLink', { name: `${field.label}, ${linkName(value)}` })}>
      {!icon && <span>{short ? field.label : linkName(value)}</span>}
      <ArrowUpRight size={13} aria-hidden />
    </a>
  );
}
