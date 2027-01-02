// One window for search, quick add and the shortcut list (Ctrl+K).
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties, KeyboardEvent, ReactNode } from 'react';
import { flushSync } from 'react-dom';
import {
  CalendarDays, CircleCheck, Clock3, FileText, House, Keyboard, LayoutGrid, Lightbulb, Link2, LocateFixed, Palette, Plus, Search,
  Square, SquarePen, X,
} from 'lucide-react';
import { HOME_BOARD } from '../shared/homeBoard';
import { withoutMarks } from '../shared/plainText';
import { findBoard, parseQuickAdd, type QuickTask } from '../shared/quickAdd';
import { tieEvents } from '../shared/ties';
import { dateLabel } from './dateLabel';
import { useT } from './i18n';
import { ice } from './ice/ice';
import { tieView } from './tieView';
import { clockText, dateKey, dayMinutes } from './model';
import type { Board, Note, Task } from './model';
import { search, searchIndex, type Hit, type Range } from './paletteSearch';

const mac = /Mac|iPhone|iPad/.test(navigator.platform);
export const paletteKey = mac ? '⌘K' : 'Ctrl K';
const commandKey = mac ? '⌘' : 'Ctrl';

type Row = {
  key: string;
  group: 'results' | 'create' | 'actions';
  icon: ReactNode;
  title: ReactNode;
  detail?: ReactNode;
  side?: ReactNode;
  disabled?: boolean;
  run: () => void;
};

function marked(text: string, marks: Range[]) {
  const parts: ReactNode[] = [];
  let at = 0;
  for (const [from, to] of marks) {
    parts.push(text.slice(at, from), <mark key={from}>{text.slice(from, to)}</mark>);
    at = to;
  }
  parts.push(text.slice(at));
  return parts;
}

const timeText = (start: number | null, end: number | null) =>
  start === null ? '' : clockText(start) + (end !== null && end > start ? '–' + clockText(end) : '');

export function CommandPalette({
  boards,
  tasks,
  notes,
  boardId,
  help: startWithHelp,
  idea,
  onCreateIdea,
  onClose,
  onTask,
  onNote,
  onBoard,
  onEditBoard,
  onNewTask,
  onNewNote,
  onToday,
  onCreateTask,
  onCreateNote,
}: {
  boards: Board[];
  tasks: Task[];
  notes: Note[];
  boardId: string;
  /** Open on the list of shortcuts. */
  help: boolean;
  /** Open ready to write an idea: the text is only that, and Enter saves it. */
  idea?: boolean;
  onCreateIdea: (text: string) => Promise<boolean>;
  /** `restoreFocus` is false when what follows takes the focus itself. */
  onClose: (restoreFocus?: boolean) => void;
  onTask: (task: Task) => void;
  onNote: (note: Note) => void;
  onBoard: (id: string) => void;
  /** Name and colour of the open board; Home has none to change. */
  onEditBoard?: () => void;
  onNewTask: () => void;
  onNewNote: () => void;
  onToday: () => void;
  /** Resolves to false when saving failed, so the text is kept. */
  onCreateTask: (task: QuickTask) => Promise<boolean>;
  onCreateNote: (title: string, boardId: string) => Promise<boolean>;
}) {
  const t = useT();
  const [query, setQuery] = useState('');
  const [help, setHelp] = useState(startWithHelp);
  const [active, setActive] = useState(0);
  const [busy, setBusy] = useState(false);
  const saving = useRef(false);
  const overlay = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  // Focus inside the opening click, or a phone does not raise its keyboard.
  useLayoutEffect(() => input.current?.focus(), []);
  // A phone keyboard covers the page without resizing it: keep the window inside what is visible.
  useLayoutEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const fit = () => {
      const style = overlay.current!.style;
      style.top = view.offsetTop + 'px';
      style.height = view.height + 'px';
    };
    fit();
    view.addEventListener('resize', fit);
    view.addEventListener('scroll', fit);
    return () => {
      view.removeEventListener('resize', fit);
      view.removeEventListener('scroll', fit);
    };
  }, []);

  const index = useMemo(() => searchIndex(boards, tasks, notes), [boards, tasks, notes]);
  const hits = useMemo(() => search(index, query), [index, query]);
  const text = query.trim();
  const minutes = dayMinutes();
  const quick = parseQuickAdd(text, dateKey(), boards, { tasks, minutes });
  const tied = quick.tie && tieView({ tie: quick.tie } as Task, tasks);
  const targetId = quick.boardId ?? boardId;
  const boardOf = (id: string) => boards.find((item) => item.id === id);
  // A note keeps dates in its name: only the board tag is taken out.
  const tag = findBoard(text, boards);
  const noteTitle = (tag ? text.slice(0, tag.from) + text.slice(tag.to) : text).replace(/\s{2,}/g, ' ').trim();

  async function save(operation: () => Promise<boolean>) {
    if (saving.current) return;
    saving.current = true;
    setBusy(true);
    await operation();
    saving.current = false;
    setBusy(false);
  }
  const createTask = () => quick.title && save(() => onCreateTask({ ...quick, boardId: targetId }));
  const createNote = () => noteTitle && save(() => onCreateNote(noteTitle, targetId));
  const createIdea = () => text && save(() => onCreateIdea(text));
  const ideaRow: Row = {
    key: 'create-idea', group: 'create', icon: <Lightbulb size={16} />,
    title: t('palette.createIdea', { title: text }), run: createIdea,
  };
  const then = (run: () => void) => () => {
    onClose(false);
    run();
  };

  const boardChip = (id: string) => {
    const board = boardOf(id);
    if (!board) return null;
    return (
      <span className="palette-board" style={{ '--board-color': board.color } as CSSProperties}>
        {id === HOME_BOARD ? <House size={11} /> : <i />}
        <span>{board.title}</span>
      </span>
    );
  };
  function hitRow(hit: Hit): Row {
    if (hit.kind === 'board') {
      return {
        key: hit.key, group: 'results', title: marked(hit.title, hit.marks),
        icon: hit.board.id === HOME_BOARD ? <House size={16} /> : <LayoutGrid size={16} />,
        side: <span className="palette-kind">{t('palette.typeBoard')}</span>,
        run: then(() => onBoard(hit.board.id)),
      };
    }
    if (hit.kind === 'note') {
      return {
        key: hit.key, group: 'results', title: marked(hit.title, hit.marks), icon: <FileText size={16} />,
        detail: hit.snippet?.text ? marked(hit.snippet.text, hit.snippet.marks) : undefined,
        side: boardChip(hit.boardId),
        run: then(() => onNote(hit.note)),
      };
    }
    const { shown } = hit;
    return {
      key: hit.key, group: 'results', title: marked(hit.title, hit.marks),
      icon: hit.done ? <CircleCheck size={16} aria-label={t('palette.done')} /> : <Square size={16} />,
      detail: [shown.date ? dateLabel(shown.date) : t('palette.noDate'), timeText(shown.start, shown.end)]
        .filter(Boolean).join(' · '),
      side: boardChip(hit.boardId),
      run: then(() => onTask(hit.task)),
    };
  }

  // A date, time or board in the text means a new task, and so does text that finds nothing.
  const writing = quick.date !== null || quick.boardId !== null || !hits.length;
  let rows: Row[] = [];
  if (idea) {
    if (text) rows = [ideaRow];
  } else if (text) {
    const create: Row[] = [
      {
        key: 'create-task', group: 'create', icon: <Plus size={17} />,
        title: quick.title ? t('palette.createTask', { title: quick.title }) : t('palette.needTitle'),
        disabled: !quick.title, run: createTask,
      },
      {
        key: 'create-note', group: 'create', icon: <SquarePen size={16} />,
        title: t('palette.createNote', { title: noteTitle }),
        side: <span className="palette-keys"><kbd>Shift</kbd><kbd>Enter</kbd></span>,
        disabled: !noteTitle, run: createNote,
      },
      ideaRow,
    ];
    const found = hits.map(hitRow);
    // A new task comes first, so Enter creates it.
    rows = writing ? [...create, ...found] : [...found, ...create];
  } else if (!help) {
    const action = (key: string, icon: ReactNode, title: string, hint: string, run: () => void): Row => ({
      key, group: 'actions', icon, title, side: hint && <span className="palette-keys"><kbd>{hint}</kbd></span>, run,
    });
    rows = [
      action('new-task', <Plus size={17} />, t('palette.newTask'), 'N', then(onNewTask)),
      action('new-note', <SquarePen size={16} />, t('palette.newNote'), 'M', then(onNewNote)),
      action('today', <LocateFixed size={16} />, t('palette.today'), 'T', then(onToday)),
      ...(onEditBoard ? [action('edit-board', <Palette size={16} />, t('board.edit'), '', then(onEditBoard))] : []),
      action('help', <Keyboard size={17} />, t('palette.shortcuts'), '?', () => setHelp(true)),
    ];
  }
  const selected = Math.min(active, rows.length - 1);
  const showHelp = help && !text;

  useEffect(() => {
    list.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [selected, query]);

  function keyDown(event: KeyboardEvent<HTMLElement>) {
    // Nothing behind the window reacts to its keys.
    event.stopPropagation();
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape' || (event.code === 'KeyK' && (event.ctrlKey || event.metaKey))) {
      event.preventDefault();
      onClose();
    } else if (event.key === 'Tab') {
      // The input and the close button are the only stops.
      event.preventDefault();
      if (document.activeElement === input.current) overlay.current?.querySelector('button')?.focus();
      else input.current?.focus();
    } else if (event.target !== input.current && event.target !== event.currentTarget) {
      return;
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      if (rows.length) setActive((selected + step + rows.length) % rows.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (event.shiftKey && text && !idea) createNote();
      else if (!rows[selected]?.disabled) rows[selected]?.run();
    }
  }

  const groups = rows.reduce<{ name: Row['group']; rows: { row: Row; at: number }[] }[]>((all, row, at) => {
    const last = all[all.length - 1];
    if (last?.name === row.group) last.rows.push({ row, at });
    else all.push({ name: row.group, rows: [{ row, at }] });
    return all;
  }, []);
  const shortcuts: [string[], string][] = [
    [[paletteKey, '/'], t('palette.keyPalette')],
    [['N'], t('palette.newTask')],
    [['I'], t('ideas.new')],
    [['M'], t('palette.newNote')],
    [['T'], t('palette.today')],
    [['←', '→'], t('palette.keyDays')],
    [['1 – 9'], t('palette.keyBoards')],
    [['?'], t('palette.keyHelp')],
    [[commandKey, 'Shift', t('select.click')], t('select.keySeveral')],
    [['Enter'], t('select.keyOpen')],
    [['Delete'], t('select.keyDelete')],
  ];
  // How the text reads as a task: not shown over a plain search until the task row is chosen.
  const chips = !idea && text && (writing || rows[selected]?.key === 'create-task') && (
    <div className="palette-chips" id="palette-understood">
      <span className="palette-chip" data-empty={!quick.date || undefined}>
        <CalendarDays size={13} /> {quick.date ? dateLabel(quick.date) : t('palette.noDate')}
      </span>
      {quick.start !== null && (
        <span className="palette-chip"><Clock3 size={13} /> {timeText(quick.start, quick.end)}</span>
      )}
      {tied && <span className="palette-chip"><Link2 size={13} /> {tied.word} {tied.name}</span>}
      <span className="palette-chip">{boardChip(targetId)}</span>
    </div>
  );

  // What can be written in the text, with a real board and the nearest event for an example.
  const [nearest] = tieEvents(tasks, dateKey(), minutes);
  const event = nearest && withoutMarks(nearest.title);
  const board = boards.find((item) => item.id !== HOME_BOARD)?.title;
  const hints = [
    { label: t('palette.hintDay'), used: quick.date !== null, words: [t('noteTasks.tomorrow').toLowerCase(), t('palette.hintWeekday'), '26.12'] },
    { label: t('palette.hintTime'), used: quick.start !== null, words: ['14:00', '14:00-15:30'] },
    ...(board ? [{ label: t('palette.hintBoard'), used: quick.boardId !== null, words: ['#' + board] }] : []),
    ...(event ? [{
      label: t('palette.hintEvent'), used: Boolean(quick.tie),
      words: [`@${t('ties.wordBefore')} ${event}`, `@${t('ties.wordAfter')} ${event}`],
    }] : []),
  ];
  /** Adds the words after the text; the cursor stays where it was, so the name can be typed before them. */
  function insert(words: string) {
    const field = input.current!;
    const at = field.selectionStart ?? query.length;
    flushSync(() => {
      setQuery((query.trimEnd() + ' ' + words).slice(0, 200));
      setActive(0);
    });
    field.focus();
    const caret = Math.min(at, query.trimEnd().length);
    field.setSelectionRange(caret, caret);
  }
  const hintButton = (words: string) => (
    <button type="button" className="palette-hint" key={words} tabIndex={-1} title={words}
      onMouseDown={(event) => event.preventDefault()} onClick={() => insert(words)}>{words}</button>
  );
  const unused = hints.filter((hint) => !hint.used);

  return (
    <div className="palette-overlay" ref={overlay} onPointerDown={(event) => {
      if (event.target === event.currentTarget) {
        // Or the press moves focus to the page after it was given back.
        event.preventDefault();
        onClose();
      }
    }}>
      <section className="palette" role="dialog" aria-modal="true" aria-label={t('palette.label')} tabIndex={-1}
        onKeyDown={keyDown}>
        <div className="palette-head">
          <Search size={19} aria-hidden="true" />
          <input
            ref={input}
            className="palette-input"
            role="combobox"
            aria-expanded={rows.length > 0}
            aria-controls="palette-list"
            aria-activedescendant={rows.length ? 'palette-row-' + selected : undefined}
            aria-autocomplete="list"
            aria-describedby={chips ? 'palette-understood' : undefined}
            aria-label={t('palette.label')}
            aria-busy={busy}
            placeholder={t(idea ? 'palette.ideaPlaceholder' : 'palette.placeholder')}
            value={query}
            maxLength={idea ? 2000 : 200}
            autoComplete="off"
            spellCheck={false}
            enterKeyHint="go"
            onChange={(event) => {
              setQuery(event.target.value);
              setActive(0);
              setHelp(false);
            }}
          />
          <div data-ice="group" data-hover="" ref={ice}>
            <button type="button" className="ice-cell" aria-label={t('common.close')} title="Esc" onClick={() => onClose()}>
              <X size={18} />
            </button>
          </div>
        </div>
        {chips}
        {chips && unused.length > 0 && (
          <div className="palette-more"><span>{t('palette.hintMore')}</span>{unused.map((hint) => hintButton(hint.words[0]))}</div>
        )}
        <div className="palette-body" ref={list}>
          <div id="palette-list" role="listbox" aria-label={t('palette.results')}
            // The input keeps the focus while rows are clicked.
            onMouseDown={(event) => event.preventDefault()}>
            {groups.map((group) => (
              <div role="group" aria-label={t(`palette.${group.name}`)} key={group.name}>
                <div className="palette-group" aria-hidden="true">{t(`palette.${group.name}`)}</div>
                {group.rows.map(({ row, at }) => (
                  <div
                    role="option"
                    id={'palette-row-' + at}
                    key={row.key}
                    className="palette-row"
                    data-kind={row.group}
                    aria-selected={at === selected}
                    aria-disabled={row.disabled || undefined}
                    onPointerMove={() => at !== selected && setActive(at)}
                    onClick={() => !row.disabled && row.run()}
                  >
                    <span className="palette-icon">{row.icon}</span>
                    <span className="palette-text">
                      <span className="palette-title">{row.title}</span>
                      {row.detail && <small>{row.detail}</small>}
                    </span>
                    {row.side}
                  </div>
                ))}
              </div>
            ))}
          </div>
          {showHelp && (
            <dl className="palette-help">
              {shortcuts.map(([keys, label]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{keys.map((key) => <kbd key={key}>{key}</kbd>)}</dd>
                </div>
              ))}
            </dl>
          )}
          {idea && !text && <p className="palette-note">{t('palette.ideaHint')}</p>}
          {!idea && !text && !help && <>
            <div className="palette-group">{t('palette.hints')}</div>
            <dl className="palette-hints">
              {hints.map(({ label, words }) => (
                <div key={label}><dt>{label}</dt><dd>{words.map(hintButton)}</dd></div>
              ))}
            </dl>
          </>}
        </div>
        <div className="palette-foot" aria-hidden="true">
          <span><kbd>↑</kbd><kbd>↓</kbd> {t('palette.select')}</span>
          <span><kbd>Enter</kbd> {t('palette.run')}</span>
          {!idea && <span><kbd>Shift</kbd><kbd>Enter</kbd> {t('palette.note')}</span>}
          <span><kbd>Esc</kbd> {t('common.close')}</span>
        </div>
        <p className="visually-hidden" role="status">
          {text ? hits.length ? t('palette.count', { count: hits.length }) : t('palette.nothing') : ''}
        </p>
      </section>
    </div>
  );
}
