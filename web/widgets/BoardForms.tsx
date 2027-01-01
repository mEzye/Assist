// The small forms of boards and widgets: a new board with what is on it, and a new name of a widget.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { Sun } from 'lucide-react';
import { singleWidgets } from '../../shared/widgets';
import type { WidgetTemplate } from '../../shared/widgets';
import { useT } from '../i18n';
import { api } from '../model';
import type { Board } from '../model';
import { kindOf, placeable, templateName } from './registry';
import './widgets.css';

const daily = ['weather', 'today', 'dayNotes'];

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
    ...singleWidgets.map((id) => ({ id: id as string, name: t(kindOf(id).name!), icon: kindOf(id).icon, checked: true })),
    ...[...placeable, ...templates].map((item) =>
      ({ id: item.id, name: templateName(item), icon: kindOf(item.id).icon, checked: false })),
  ];

  /** The ready set of Daily: it fills the name and chooses its widgets and nothing else. */
  function chooseDaily(form: HTMLFormElement) {
    (form.elements.namedItem('title') as HTMLInputElement).value = t('daily.name');
    for (const box of form.querySelectorAll<HTMLInputElement>('input[name="widget"]')) box.checked = daily.includes(box.value);
  }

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
      const ids: Record<string, string> = {};
      for (const template of picked.filter((id) => !singleWidgets.some((single) => single === id)))
        ids[template] = (await api<{ id: string }>('/widgets', 'POST', { boardId: board.id, template })).id;
      // Daily lies well from the start: today large, the weather and the notes beside it.
      if (picked.length === daily.length && daily.every((id) => ids[id]))
        await api('/boards/' + board.id, 'PATCH', { layout: { removedWidgets, tiles: {
          axis: 'x', ratio: 0.24, first: ids.weather,
          second: { axis: 'x', ratio: 0.64, first: ids.today, second: ids.dayNotes },
        } } });
    } catch (error) {
      onError(error);
    }
    // A board whose widgets failed is still there.
    if (board) await onCreated(board.id);
    else setBusy(false);
  }

  return (
    <form className="form" onSubmit={(event) => void create(event)}>
      <button type="button" className="button subtle" onClick={(event) => chooseDaily(event.currentTarget.form!)}>
        <Sun size={16} /> {t('daily.name')}
      </button>
      <label>
        {t('board.name')}
        <input name="title" maxLength={100} required autoFocus />
      </label>
      <fieldset className="widget-choices">
        <legend>{t('widgets.onBoard')}</legend>
        <div className="widget-tiles">
          {choices.map((choice) => (
            <label className="widget-tile" key={choice.id}>
              <input type="checkbox" name="widget" value={choice.id} defaultChecked={choice.checked} />
              <choice.icon size={22} aria-hidden="true" />
              <span>{choice.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="modal-actions">
        <button className="button primary" disabled={busy}>{t('common.create')}</button>
      </div>
    </form>
  );
}

/** The first four go around for new boards. */
export const boardColors = [
  '#2865f6', '#8a61e5', '#178668', '#e48749', '#d6457f', '#d23f3f', '#c9a21a', '#1597ad', '#64748b',
];

/** The name of a board and the colour of its dot. The colour is saved at once, the name when the form goes away. */
export function EditBoardForm({ board, save, done }: {
  board: Board;
  save: (change: { title?: string; color?: string }) => void;
  done: () => void;
}) {
  const t = useT();
  const [title, setTitle] = useState(board.title);
  const [color, setColor] = useState(board.color.toLowerCase());
  const own = !boardColors.includes(color);

  function saveChanges() {
    const name = title.trim();
    const change = {
      ...(name && name !== board.title && { title: name }),
      ...(color !== board.color.toLowerCase() && { color }),
    };
    if (Object.keys(change).length) save(change);
  }
  const last = useRef(saveChanges);
  last.current = saveChanges;
  useEffect(() => () => last.current(), []);
  // The own colour changes many times while it is being picked.
  useEffect(() => {
    if (color === board.color.toLowerCase()) return;
    const timer = setTimeout(() => save({ color }), 200);
    return () => clearTimeout(timer);
  }, [color]);

  return (
    <form
      className="board-form"
      onSubmit={(event) => {
        event.preventDefault();
        done();
      }}
      onKeyDown={(event) => event.key === 'Escape' && flushSync(() => setTitle(board.title))}
    >
      <input aria-label={t('board.name')} maxLength={100} value={title} onChange={(event) => setTitle(event.target.value)}
        onFocus={(event) => event.currentTarget.select()} />
      <fieldset className="board-colours" aria-label={t('board.colour')}>
        {boardColors.map((value, index) => (
          <label key={value} title={t('board.colourNumber', { number: index + 1 })} style={{ '--board-color': value } as CSSProperties}>
            <input type="radio" name="color" aria-label={t('board.colourNumber', { number: index + 1 })}
              checked={value === color} onChange={() => setColor(value)} />
          </label>
        ))}
        <label className="own-colour" title={t('board.ownColour')} data-chosen={own || undefined}
          style={own ? { '--board-color': color } as CSSProperties : undefined}>
          <input type="color" aria-label={t('board.ownColour')} value={color} onChange={(event) => setColor(event.target.value)} />
        </label>
      </fieldset>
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
