// What "Add widget" opens: what was removed, ready widgets, the user's templates, and a new one from JSON behind the braces.
import { useState } from 'react';
import { Braces, ChevronLeft, Trash2 } from 'lucide-react';
import type { SingleWidget, WidgetTemplate } from '../../shared/widgets';
import { Button } from '../ice/Button';
import { ice } from '../ice/ice';
import { useT } from '../i18n';
import { api } from '../model';
import { kindOf, placeable, templateName } from './registry';
import './widgets.css';

const example = `{ "name": "Books",
  "fields": { "cover": "image", "title": "text" },
  "view": { "type": "grid" } }`;

export function AddWidget({ removed, templates, onRestore, onAdd, onCreated, onDelete, onError }: {
  removed: SingleWidget[];
  templates: WidgetTemplate[];
  onRestore: (id: SingleWidget) => void;
  onAdd: (template: string) => Promise<unknown>;
  onCreated: (template: WidgetTemplate) => void;
  onDelete: (template: string) => Promise<unknown>;
  onError: (error: unknown) => void;
}) {
  const t = useT();
  /** Whether the template is typed; undefined until it was opened once. */
  const [own, setOwn] = useState<boolean>();
  const [json, setJson] = useState('');
  const [busy, setBusy] = useState(false);
  /** The template whose row asks whether to delete it. */
  const [asked, setAsked] = useState<string>();

  async function run(operation: () => Promise<unknown>) {
    setBusy(true);
    await operation().catch(onError);
    setBusy(false);
  }
  const create = () => run(async () => {
    let template: unknown;
    try {
      template = JSON.parse(json);
    } catch {
      throw new Error(t('widgets.badJson'));
    }
    const made = await api<WidgetTemplate>('/templates', 'POST', template);
    onCreated(made);
    await onAdd(made.id);
  });

  if (own) return (
    <div className="add-own">
      <div className="add-own-head">
        <div data-ice="group" data-hover data-size="s" ref={ice}>
          <button type="button" className="ice-cell" aria-label={t('repeat.back')} onClick={() => setOwn(false)}>
            <ChevronLeft size={18} />
          </button>
        </div>
        {t('widgets.own')}
      </div>
      <textarea value={json} onChange={(event) => setJson(event.target.value)} placeholder={example}
        aria-label={t('widgets.templateJson')} spellCheck={false} autoFocus />
      <Button main small disabled={busy || !json.trim()} onClick={() => void create()}>{t('common.create')}</Button>
    </div>
  );
  return (
    <div className="add-widget" data-ice="menu" data-solid data-back={own === false || undefined} ref={ice}>
      <div className="ice-cell" data-still>
        <span className="ice-text">{t('widget.add')}</span>
        <div data-ice="group" data-hover data-size="s" ref={ice}>
          <button type="button" className="ice-cell" aria-label={t('widgets.own')} title={t('widgets.own')}
            autoFocus={own === false} onClick={() => setOwn(true)}>
            <Braces size={16} />
          </button>
        </div>
      </div>
      {[...removed, ...placeable].map((item) => {
        const id = typeof item === 'string' ? item : item.id;
        const { icon: Icon, name } = kindOf(id);
        return (
          <button type="button" className="ice-cell" key={id} disabled={busy}
            onClick={() => typeof item === 'string' ? onRestore(item) : void run(() => onAdd(id))}>
            <Icon size={18} /> {t(name!)}
          </button>
        );
      })}
      {templates.map((template) => {
        const { icon: Icon } = kindOf(template.id), ask = asked === template.id;
        const remove = () => void run(() => onDelete(template.id));
        return (
          <div className="ice-cell" key={template.id} data-danger={ask || undefined} onPointerLeave={() => setAsked(undefined)}>
            <Icon size={18} />
            <button type="button" className="add-row" disabled={busy}
              onClick={ask ? remove : () => void run(() => onAdd(template.id))}>
              {ask ? t('widgets.askDeleteTemplate') : templateName(template)}
            </button>
            <button type="button" className="add-bin" disabled={busy} title={t('widgets.deleteTemplate', { name: template.name })}
              aria-label={t('widgets.deleteTemplate', { name: template.name })}
              onClick={ask ? remove : () => setAsked(template.id)}>
              <Trash2 size={16} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
