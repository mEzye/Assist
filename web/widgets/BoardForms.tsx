// The small panels of boards above the switcher: a new one, and the name and colour of one.
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { singleWidgets } from '../../shared/widgets';
import type { WidgetTemplate } from '../../shared/widgets';
import { useT } from '../i18n';
import { Button } from '../ice/Button';
import { ice } from '../ice/ice';
import { api } from '../model';
import type { Board } from '../model';
import { kindOf, placeable, templateName } from './registry';
import './widgets.css';

const daily = ['weather', 'today', 'dayNotes'];

/** The first four go around for new boards. */
export const boardColors = [
  '#2865f6', '#8a61e5', '#178668', '#e48749', '#d6457f', '#d23f3f', '#c9a21a', '#1597ad', '#64748b',
];

/** The dots of colours, the last one is the user's own. */
function Colours({ color, setColor }: { color: string; setColor: (color: string) => void }) {
  const t = useT();
  const own = !boardColors.includes(color);
  return (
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
  );
}

/** A new board with what is on it. `onCreated` shows it. */
export function NewBoardForm({ color: first, templates, onCreated, onError }: {
  color: string;
  templates: WidgetTemplate[];
  onCreated: (id: string) => Promise<unknown>;
  onError: (error: unknown) => void;
}) {
  const t = useT();
  const [color, setColor] = useState(first);
  const [picked, setPicked] = useState<string[]>([...singleWidgets]);
  const [busy, setBusy] = useState(false);
  const choices = [
    ...singleWidgets.map((id) => ({ id: id as string, name: t(kindOf(id).name!) })),
    ...[...placeable, ...templates].map((item) => ({ id: item.id, name: templateName(item) })),
  ];

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const removedWidgets = singleWidgets.filter((id) => !picked.includes(id));
    setBusy(true);
    let board: Board | undefined;
    try {
      board = await api<Board>('/boards', 'POST', {
        title: String(new FormData(event.currentTarget).get('title')).trim(),
        color,
        ...(removedWidgets.length ? { layout: { removedWidgets } } : {}),
      });
      const ids: Record<string, string> = {};
      for (const template of picked.filter((id) => !singleWidgets.some((single) => single === id)))
        ids[template] = (await api<{ id: string }>('/widgets', 'POST', { boardId: board.id, template })).id;
      // A board of the day lies well from the start: today large, the weather and the notes beside it.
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
    <form className="board-form" onSubmit={(event) => void create(event)}>
      <input name="title" aria-label={t('board.name')} placeholder={t('board.name')} maxLength={100} required autoComplete="off" />
      <Colours color={color} setColor={setColor} />
      <div className="board-widgets" role="group" aria-label={t('widgets.onBoard')}>
        {Array.from({ length: Math.ceil(choices.length / 4) }, (_, row) => (
          <div data-ice="group" key={row} ref={ice}>
            {choices.slice(row * 4, row * 4 + 4).map(({ id, name }) => {
              const { icon: Icon } = kindOf(id), on = picked.includes(id);
              return (
                <button type="button" className="ice-cell" key={id} aria-pressed={on} title={name}
                  onClick={() => setPicked(on ? picked.filter((item) => item !== id) : [...picked, id])}>
                  <Icon size={17} /><span>{name}</span>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      <div className="board-form-end">
        {t('widgets.chosen', { count: picked.length })}
        <Button main small type="submit" disabled={busy}>{t('common.create')}</Button>
      </div>
    </form>
  );
}

/** The name of a board and the colour of its dot. The colour is saved at once, the name when the form goes away. */
export function EditBoardForm({ board, save, done }: {
  board: Board;
  save: (change: { title?: string; color?: string }) => void;
  done: () => void;
}) {
  const t = useT();
  const [title, setTitle] = useState(board.title);
  const [color, setColor] = useState(board.color.toLowerCase());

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
      <Colours color={color} setColor={setColor} />
    </form>
  );
}
