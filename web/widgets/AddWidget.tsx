// The "Add widget" window: what was removed, ready widgets, the user's templates and a new one from JSON.
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { SingleWidget, WidgetTemplate } from '../../shared/widgets';
import { ConfirmDelete } from '../ConfirmDelete';
import type { DeleteRequest } from '../ConfirmDelete';
import { useT } from '../i18n';
import { Modal } from '../Modal';
import { api } from '../model';
import { kindOf, placeable, templateName } from './registry';
import './widgets.css';

const example = `{
  "name": "Books",
  "fields": { "cover": "image", "title": "text" },
  "view": { "type": "grid", "show": ["cover", "title"] }
}`;

export function AddWidget({ removed, templates, onRestore, onAdd, onCreated, onDelete, close }: {
  removed: SingleWidget[];
  templates: WidgetTemplate[];
  onRestore: (id: SingleWidget) => void;
  onAdd: (template: string) => Promise<unknown>;
  onCreated: (template: WidgetTemplate) => void;
  onDelete: (template: string) => Promise<unknown>;
  close: () => void;
}) {
  const t = useT();
  const [json, setJson] = useState('');
  const [busy, setBusy] = useState(false);
  /** Shown under the template field, or under the list it came from. */
  const [error, setError] = useState<{ at: 'ready' | 'json'; text: string }>();
  const [deleting, setDeleting] = useState<DeleteRequest>();

  async function run(at: 'ready' | 'json', operation: () => Promise<unknown>) {
    setError(undefined);
    setBusy(true);
    try {
      await operation();
    } catch (failure) {
      setError({ at, text: failure instanceof Error ? failure.message : String(failure) });
    }
    setBusy(false);
  }

  function create() {
    let template: unknown;
    try {
      template = JSON.parse(json);
    } catch {
      return setError({ at: 'json', text: t('widgets.badJson') });
    }
    void run('json', async () => {
      const made = await api<WidgetTemplate>('/templates', 'POST', template);
      onCreated(made);
      await onAdd(made.id);
    });
  }

  return (
    <>
      <Modal title={t('widget.add')} close={close}>
        <div className="form add-widget">
          {removed.length > 0 && (
            <section>
              <h3>{t('widgets.removed')}</h3>
              <div className="add-widget-choices">
                {removed.map((id) => {
                  const { icon: Icon, name } = kindOf(id);
                  return (
                    <button type="button" className="button subtle" key={id} onClick={() => onRestore(id)}>
                      <Icon size={16} /> {t(name!)}
                    </button>
                  );
                })}
              </div>
            </section>
          )}
          <section>
            <h3>{t('widgets.ready')}</h3>
            <div className="add-widget-choices">
              {placeable.map((template, index) => {
                const { icon: Icon } = kindOf(template.id);
                return (
                  <button type="button" className="button subtle" key={template.id} autoFocus={!index} disabled={busy}
                    onClick={() => void run('ready', () => onAdd(template.id))}>
                    <Icon size={16} /> {templateName(template)}
                  </button>
                );
              })}
            </div>
          </section>
          {templates.length > 0 && (
            <section>
              <h3>{t('widgets.own')}</h3>
              <div className="add-widget-choices">
                {templates.map((template) => (
                  <span className="add-widget-own" key={template.id}>
                    <button type="button" className="button subtle" disabled={busy}
                      onClick={() => void run('ready', () => onAdd(template.id))}>
                      <Plus size={15} /> {template.name}
                    </button>
                    <button type="button" className="icon-button quiet"
                      aria-label={t('widgets.deleteTemplate', { name: template.name })}
                      title={t('widgets.deleteTemplate', { name: template.name })}
                      onClick={() => setDeleting({
                        title: t('widgets.askDeleteTemplate', { name: template.name }),
                        fallback: '.add-widget button',
                        run: () => run('ready', () => onDelete(template.id)),
                      })}>
                      <Trash2 size={15} />
                    </button>
                  </span>
                ))}
              </div>
            </section>
          )}
          {error?.at === 'ready' && <p className="form-error" role="alert">{error.text}</p>}
          <section>
            <h3>{t('widgets.fromTemplate')}</h3>
            <textarea value={json} onChange={(event) => setJson(event.target.value)} placeholder={example}
              aria-label={t('widgets.templateJson')} spellCheck={false} />
            {error?.at === 'json' && <p className="form-error" role="alert">{error.text}</p>}
            <div className="modal-actions">
              <button type="button" className="button primary" disabled={busy || !json.trim()} onClick={create}>
                {t('common.create')}
              </button>
            </div>
          </section>
        </div>
      </Modal>
      {deleting && <ConfirmDelete request={deleting} close={() => setDeleting(undefined)} />}
    </>
  );
}
