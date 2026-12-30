// The small forms of boards and widgets: a new board with what is on it, and a new name of a widget.
import { useState } from 'react';
import type { FormEvent } from 'react';
import { singleWidgets } from '../../shared/widgets';
import type { WidgetTemplate } from '../../shared/widgets';
import { useT } from '../i18n';
import { api } from '../model';
import type { Board } from '../model';
import { kindOf, placeable, templateName } from './registry';
import './widgets.css';

/** `onCreated` shows the new board. */
export function NewBoardForm({ color, templates, onCreated, onError }: {
  color: string;
  templates: WidgetTemplate[];
  onCreated: (id: string) => Promise<unknown>;
  onError: (error: unknown) => void;
}) {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const choices = [
    ...singleWidgets.map((id) => ({ id: id as string, name: t(kindOf(id).name!), checked: true })),
    ...[...placeable, ...templates].map((item) => ({ id: item.id, name: templateName(item), checked: false })),
  ];

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const picked = values.getAll('widget').map(String);
    const removedWidgets = singleWidgets.filter((id) => !picked.includes(id));
    setBusy(true);
    let board: Board | undefined;
    try {
      board = await api<Board>('/boards', 'POST', {
        title: String(values.get('title')).trim(),
        color,
        ...(removedWidgets.length ? { layout: { removedWidgets } } : {}),
      });
      for (const template of picked.filter((id) => !singleWidgets.some((single) => single === id)))
        await api('/widgets', 'POST', { boardId: board.id, template });
    } catch (error) {
      onError(error);
    }
    // A board whose widgets failed is still there.
    if (board) await onCreated(board.id);
    else setBusy(false);
  }

  return (
    <form className="form" onSubmit={(event) => void create(event)}>
      <label>
        {t('board.name')}
        <input name="title" maxLength={100} required autoFocus />
      </label>
      <fieldset className="widget-choices">
        <legend>{t('widgets.onBoard')}</legend>
        {choices.map((choice) => (
          <label className="check-label" key={choice.id}>
            <input type="checkbox" name="widget" value={choice.id} defaultChecked={choice.checked} />
            {choice.name}
          </label>
        ))}
      </fieldset>
      <div className="modal-actions">
        <button className="button primary" disabled={busy}>{t('common.create')}</button>
      </div>
    </form>
  );
}

export function RenameForm({ title, placeholder, save, onError }: {
  title: string;
  /** The name of the template, which an empty title stands for. */
  placeholder: string;
  save: (title: string) => Promise<unknown>;
  onError: (error: unknown) => void;
}) {
  const t = useT();
  return (
    <form className="form" onSubmit={(event) => {
      event.preventDefault();
      save(String(new FormData(event.currentTarget).get('title')).trim()).catch(onError);
    }}>
      <label>
        {t('widgets.name')}
        <input name="title" maxLength={100} defaultValue={title} placeholder={placeholder} autoFocus />
      </label>
      <div className="modal-actions">
        <button className="button primary">{t('widgets.save')}</button>
      </div>
    </form>
  );
}
