// The two fields that `@` opens in place of a line: a task's name, then its date and time.
// The note's text stays as it was until they are finished.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { isolateHistory } from '@codemirror/commands';
import { StateEffect, StateField } from '@codemirror/state';
import type { EditorState, Extension, TransactionSpec } from '@codemirror/state';
import { Decoration, EditorView, WidgetType } from '@codemirror/view';
import { blockAt, idStart, leaveBlocks, trailingId, valueLabel, within } from './noteEditorTasks';
import { useT } from './i18n';
import { clockText, dateKey, dayMinutes, moveDay } from './model';
import type { Task } from './model';
import { tieEvents, tieText } from '../shared/ties';
import type { Tie } from '../shared/ties';
import { dateToken, readLine } from '../shared/noteTasks';
import type { NoteLine } from '../shared/noteTasks';
import { parseQuickAdd } from '../shared/quickAdd';

/** `readLine`, which also finds the date of a checkbox that has no name (yet, or any more). */
export function dateIn(line: string, today: string): NoteLine | null {
  const task = readLine(line, today);
  if (!task || task.token || task.title) return task;
  const named = readLine(line.slice(0, task.content) + 'x ' + line.slice(task.content), today);
  const token = named?.token;
  return token ? { ...task, value: named.value, token: { ...token, from: token.from - 2, to: token.to - 2 } } : task;
}

const marker = /^([ \t]*(?:>[ \t]*)*)(?:((?:[-+*]|\d{1,9}[.)])[ \t]+)(\[[ xX]\](?:[ \t]+|$))?|#{1,6}(?:[ \t]+|$))?/;

/** A line as the fields see it: the checkbox it becomes, its name and its date. */
function lineParts(line: string, today: string) {
  const [all, lead, bullet = '- ', box] = marker.exec(line)!;
  const head = lead + bullet + (box ? box.trimEnd() + ' ' : '[ ] ');
  const rest = line.slice(all.length).replace(trailingId, '');
  const task = dateIn(head + rest, today);
  if (!task?.token) return { head, title: rest.trim(), when: '' };
  const title = (rest.slice(0, task.token.from - head.length) + rest.slice(task.token.to - head.length)).replace(/[ \t]{2,}/g, ' ').trim();
  return { head, title, when: dateToken(task.value!).slice(1) };
}

type Fields = {
  key: number;
  /** Start of the line the fields stand for. */
  from: number;
  /** Where `@` was typed; null when the toolbar opened the fields. */
  at: number | null;
  head: string;
  name: string;
  when: string;
};

const open = StateEffect.define<Fields>();
const close = StateEffect.define<null>();

export const fields = StateField.define<Fields | null>({
  create: () => null,
  update(value, tr) {
    if (value && tr.docChanged) {
      // A save may add text while the fields are open: they stay on their line.
      value = { ...value, from: tr.newDoc.lineAt(tr.changes.mapPos(value.from, 1)).from, at: value.at === null ? null : tr.changes.mapPos(value.at, -1) };
    }
    for (const effect of tr.effects) {
      if (effect.is(open)) value = effect.value;
      if (effect.is(close)) value = null;
    }
    return value;
  },
});

let opened = 0;

export function openSpec(state: EditorState, at: number | null): TransactionSpec {
  const line = state.doc.lineAt(at ?? state.selection.main.head);
  const { head, title, when } = lineParts(line.text, dateKey());
  return { effects: open.of({ key: ++opened, from: line.from, at, head, name: title, when }), scrollIntoView: true };
}

/** Writes the checkbox line. `move` puts the cursor after its text. `tied` is a `tieText` in place of a date. */
export function finishSpec(state: EditorState, name: string, when: string, move: boolean, tied?: string): TransactionSpec {
  const session = state.field(fields)!;
  const line = state.doc.lineAt(session.from);
  const today = dateKey();
  const read = parseQuickAdd(tied ? '' : when, today, []);
  const now = lineParts(line.text, today);
  // Words the date field did not understand join the name, so nothing typed is lost.
  const title = [name, read.title].map((part) => part.trim()).filter(Boolean).join(' ');
  // Another device may have removed or rewritten the line: then ours goes above, over nothing.
  const same = now.title === session.name;
  const token = tied ?? dateToken(read);
  const text = (same ? now.head : session.head) + (title ? title + (token && ' ' + token) : token && token + ' ');
  return {
    // The hidden id is left where it is.
    changes: same ? { from: line.from, to: idStart(line) ?? line.to, insert: text } : { from: line.from, insert: text + '\n' },
    selection: move ? { anchor: line.from + text.length } : undefined,
    effects: close.of(null),
    annotations: isolateHistory.of('full'),
    userEvent: 'input.complete',
    scrollIntoView: move,
  };
}

/** Closes the fields; a typed `@` goes into the text after all. */
export function escapeSpec(state: EditorState): TransactionSpec {
  const { at } = state.field(fields)!;
  return at === null ? { effects: close.of(null) }
    : { changes: { from: at, insert: '@' }, selection: { anchor: at + 1 }, effects: close.of(null), userEvent: 'input.type' };
}

/** `@` opens the fields at the start of a line or after a space, outside code and elements. */
export function opensAt(state: EditorState, pos: number) {
  const line = state.doc.lineAt(pos);
  if (state.readOnly || (pos > line.from && !/\s/.test(state.sliceDoc(pos - 1, pos))) || blockAt(state, pos)) return false;
  const code = /^(FencedCode|CodeBlock|InlineCode)$/;
  return !within(state, pos, -1, code) && !within(state, pos, 1, code);
}

export function attachDate(view: EditorView, openLine: (blockId: string) => boolean) {
  // Markdown source mode has no fields.
  if (view.state.readOnly || view.state.field(fields, false) === undefined) return;
  leaveBlocks(view);
  const { head } = view.state.selection.main;
  const task = readLine(view.state.doc.lineAt(head).text, dateKey());
  if (task?.token && task.id && openLine(task.id.value)) return;
  // Inline code is fine here: the fields rewrite the whole line.
  if (!within(view.state, head, -1, /^(FencedCode|CodeBlock)$/)) view.dispatch(openSpec(view.state, null));
}

export type FieldsSlot = { element: HTMLElement; key: number };
type Hooks = { mount: (slot: FieldsSlot) => void; unmount: (element: HTMLElement) => void };

class FieldsWidget extends WidgetType {
  constructor(readonly key: number, readonly hooks: Hooks) { super(); }
  eq(other: FieldsWidget) { return this.key === other.key; }
  toDOM(view: EditorView) {
    const element = document.createElement('div');
    element.className = 'note-fields';
    new ResizeObserver(() => view.requestMeasure()).observe(element);
    this.hooks.mount({ element, key: this.key });
    return element;
  }
  destroy(element: HTMLElement) { this.hooks.unmount(element); }
  ignoreEvent() { return true; }
}

export function noteFields(mount: Hooks['mount'], unmount: Hooks['unmount']): Extension {
  return [
    fields,
    EditorView.decorations.compute([fields, 'doc'], (state) => {
      const session = state.field(fields);
      if (!session) return Decoration.none;
      const line = state.doc.lineAt(session.from);
      return Decoration.set(Decoration.replace({ widget: new FieldsWidget(session.key, { mount, unmount }), block: true }).range(line.from, line.to));
    }),
    EditorView.inputHandler.of((view, from, to, text) => {
      if (text !== '@' || from !== to || !opensAt(view.state, from)) return false;
      view.dispatch(openSpec(view.state, from));
      return true;
    }),
  ];
}

const STEP = 15;
const LAST = 1440 - STEP;

/** A scrolling list of times. It keeps the chosen one, or `near`, in view. */
function TimeList({ label, none, from, value, near, pick }: {
  label: string;
  /** The row for no time at all. */
  none: string;
  from: number;
  value: number | null;
  near: number;
  pick: (minute: number | null) => void;
}) {
  const list = useRef<HTMLDivElement>(null);
  const times: number[] = [];
  for (let minute = from; minute <= LAST; minute += STEP) times.push(minute);
  // A typed time may fall between the steps.
  if (value !== null && !times.includes(value)) times.push(value);
  times.sort((a, b) => a - b);
  const target = value ?? near;
  useLayoutEffect(() => {
    const row = list.current?.querySelector<HTMLElement>(`[data-minute="${target}"]`);
    // One row stays visible above, so it is clear that the list goes on.
    if (row) list.current!.scrollTop = row.offsetTop - row.offsetHeight;
  }, [target, from]);
  const row = (minute: number | null, text: string) => (
    <button type="button" key={text} tabIndex={-1} data-minute={minute ?? undefined} aria-pressed={minute === value}
      onMouseDown={(event) => event.preventDefault()} onClick={() => pick(minute)}>{text}</button>
  );
  return (
    <div className="note-fields-times" role="group" aria-label={label} ref={list}>
      {row(null, none)}
      {times.map((minute) => row(minute, clockText(minute)))}
    </div>
  );
}

/** "before …", "до …": the field asks for an event, not a date. */
const eventWords = /^\s*@?(before|after|до|після)(?:\s+(.*))?$/iu;

export function NoteFields({ view, element, tasks, noteId }: {
  view: EditorView;
  element: HTMLElement;
  tasks: Task[];
  noteId: string;
}) {
  const t = useT();
  const [session] = useState(() => view.state.field(fields)!);
  const [name, setName] = useState(session.name);
  const [when, setWhen] = useState(session.when);
  const [inWhen, setInWhen] = useState(false);
  const [unknown, setUnknown] = useState(false);
  // The day row the arrow keys are on.
  const [row, setRow] = useState(-1);
  const nameField = useRef<HTMLInputElement>(null);
  const whenField = useRef<HTMLInputElement>(null);
  const picker = useRef<HTMLInputElement>(null);
  const today = dateKey();
  const tomorrow = moveDay(today, 1);
  // The task of this line cannot be its own event.
  const [ownId] = useState(() => {
    const id = readLine(view.state.doc.lineAt(session.from).text, today)?.id?.value;
    return id && tasks.find((item) => item.noteId === noteId && item.blockId === id)?.id;
  });
  const events = tieEvents(tasks, today, dayMinutes()).filter((item) => item.id !== ownId);
  const asked = events.length ? eventWords.exec(when) : null;
  const query = (asked?.[2] ?? '').trim().toLowerCase();
  const matches = asked ? events.filter((item) => item.title.toLowerCase().includes(query)) : [];
  const word = asked && (/^(before|до)$/i.test(asked[1]) ? 'before' : 'after');
  // "before tomorrow" is a date, unless an event is called so.
  const dated = word === 'before' && !matches.length && parseQuickAdd(query, today, []).date !== null;
  const side: Tie['when'] | null = dated ? null : word;
  const typed = dated ? asked![2] : when;
  const read = parseQuickAdd(typed, today, []);
  const exact = matches.find((item) => item.title.toLowerCase() === query);
  // Typed words choose the nearest event that has them, without the arrows.
  const at = row >= 0 || !query ? row : exact ? matches.indexOf(exact) : matches.length ? 0 : -1;
  const eventList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    eventList.current?.querySelector('[data-active]')?.scrollIntoView({ block: 'nearest' });
  }, [row]);
  const current = () => view.state.field(fields, false)?.key === session.key;

  function finish(move: boolean, event = exact) {
    if (!current() || view.state.readOnly) return;
    view.dispatch(finishSpec(view.state, name, typed, move, side && event ? tieText(side, event) : undefined));
    if (move) view.focus();
  }

  // A click elsewhere finishes what was started, and otherwise leaves the line alone.
  const away = useRef(() => {});
  away.current = () => {
    if (!current()) return;
    if (name !== session.name || when !== session.when) finish(false);
    else view.dispatch({ effects: close.of(null) });
  };
  useEffect(() => {
    const outside = (event: Event) => { if (!element.contains(event.target as Node)) away.current(); };
    const reveal = () => element.scrollIntoView({ block: 'nearest' });
    document.addEventListener('click', outside, true);
    // Focus may also leave by keyboard or the phone's own "next" button.
    document.addEventListener('focusin', outside);
    window.visualViewport?.addEventListener('resize', reveal);
    return () => {
      document.removeEventListener('click', outside, true);
      document.removeEventListener('focusin', outside);
      window.visualViewport?.removeEventListener('resize', reveal);
    };
  }, [element]);

  useLayoutEffect(() => { (session.name ? whenField : nameField).current?.focus(); }, [session]);

  // The choices make the fields taller: keep all of them above the keyboard.
  useEffect(() => { element.scrollIntoView({ block: 'nearest' }); }, [element, inWhen, read.date]);

  function keys(event: KeyboardEvent, last: boolean) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      if (current()) view.dispatch(escapeSpec(view.state));
      view.focus();
    } else if (last && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      const by = event.key === 'ArrowDown' ? 1 : -1;
      if (side) {
        if (matches.length) setRow(at < 0 ? (by > 0 ? 0 : matches.length - 1) : (at + by + matches.length) % matches.length);
      } else if (!read.date) setRow((row + by + days.length) % days.length);
      else if (read.start === null) pickStart(near);
      else pickStart(Math.min(LAST, Math.max(0, (by > 0 ? Math.floor(read.start / STEP) : Math.ceil(read.start / STEP)) * STEP + by * STEP)));
    } else if ((event.key === 'Enter' || event.key === 'Tab' && !event.shiftKey) && last && side) {
      event.preventDefault();
      if (matches[at]) finish(true, matches[at]);
      else setUnknown(true);
    } else if (event.key === 'Enter' && last && !read.date && row >= 0) {
      event.preventDefault();
      days[row].run();
    } else if (event.key === 'Enter' || event.key === 'Tab') {
      event.preventDefault();
      if (event.shiftKey && event.key === 'Tab') nameField.current?.focus();
      else if (!last) whenField.current?.focus();
      else if (when.trim() && (!read.date || read.title)) setUnknown(true);
      else finish(true);
    }
  }

  function choose(date: string, start = read.start, end = read.end) {
    const day = date === today ? t('noteTasks.today').toLowerCase()
      : date === tomorrow ? t('noteTasks.tomorrow').toLowerCase() : date;
    setWhen([day, dateToken({ date, start, end }).split(' ')[1]].filter(Boolean).join(' '));
    setUnknown(false);
    whenField.current?.focus();
  }

  /** A start keeps the length it had, an hour at first. */
  function pickStart(start: number | null) {
    const length = read.start !== null && read.end !== null ? read.end - read.start : read.start === null ? 60 : null;
    choose(read.date!, start, start === null || length === null || start + length > 1439 ? null : start + length);
  }

  const now = new Date();
  // Nothing is chosen yet: today starts from the next hour, another day from the morning.
  const near = read.date === today ? Math.min(23, now.getHours() + 1) * 60 : 540;
  const numeric = (date: string) => date.slice(8) + '.' + date.slice(5, 7);
  const days = [
    { label: t('noteTasks.today'), detail: numeric(today), run: () => choose(today) },
    { label: t('noteTasks.tomorrow'), detail: numeric(tomorrow), run: () => choose(tomorrow) },
    { label: t('noteTasks.pickDate'), detail: '', run: () => {
      try { picker.current?.showPicker(); } catch { picker.current?.focus(); }
    } },
    ...(events.length ? (['ties.beforeEvent', 'ties.afterEvent'] as const).map((key) => ({
      label: t(key), detail: '', run: () => {
        setWhen(t(key === 'ties.beforeEvent' ? 'ties.wordBefore' : 'ties.wordAfter') + ' ');
        setRow(-1);
        setUnknown(false);
        whenField.current?.focus();
      },
    })) : []),
  ];

  return (
    <>
      <span className="note-fields-box" aria-hidden="true" />
      <div className="note-fields-body">
        <div className="note-fields-row">
          <input ref={nameField} className="note-fields-name" aria-label={t('noteTasks.name')} placeholder={t('noteTasks.name')}
            value={name} maxLength={500} enterKeyHint="next" autoComplete="off"
            onFocus={() => setInWhen(false)} onChange={(event) => setName(event.target.value)} onKeyDown={(event) => keys(event, false)} />
          <input ref={whenField} className="note-fields-when" aria-label={t('noteTasks.when')} placeholder={t('noteTasks.when')}
            value={when} enterKeyHint="done" autoComplete="off" autoCapitalize="none" aria-invalid={unknown || undefined}
            onFocus={() => setInWhen(true)}
            onChange={(event) => { setWhen(event.target.value); setUnknown(false); setRow(-1); }} onKeyDown={(event) => keys(event, true)} />
        </div>
        {(inWhen || unknown) && (
          <div className="note-fields-choices">
            {unknown && <p role="alert">{t(side ? 'ties.noMatch' : 'noteTasks.unknownDate')}</p>}
            {side ? (
              <div className="note-fields-events" ref={eventList}>
                {!matches.length && !unknown && <p>{t('ties.noMatch')}</p>}
                {matches.map((item, index) => (
                  <button type="button" key={item.id + ':' + (item.occurrence ?? '')} tabIndex={-1}
                    data-active={index === at || undefined}
                    onMouseDown={(event) => event.preventDefault()} onClick={() => finish(true, item)}>
                    <span>{item.title}</span><span>{valueLabel(item.date!, item.start, null)}</span>
                  </button>
                ))}
              </div>
            ) : read.date ? <>
              <p role="status" className={read.date === today || read.date === tomorrow ? 'visually-hidden' : undefined}>
                {valueLabel(read.date, read.start, read.end)}
              </p>
              <div className="note-fields-range">
                <TimeList label={t('noteTasks.start')} none={t('noteTasks.noTime')} from={0} value={read.start} near={near} pick={pickStart} />
                {read.start !== null && (
                  <TimeList label={t('noteTasks.end')} none={t('noteTasks.noEnd')} from={read.start + STEP} value={read.end}
                    near={read.start + 60} pick={(end) => choose(read.date!, read.start, end)} />
                )}
              </div>
            </> : days.map(({ label, detail, run }, index) => (
              <button type="button" key={label} tabIndex={-1} data-active={index === row || undefined}
                onMouseDown={(event) => event.preventDefault()} onClick={run}>{label}<span>{detail}</span></button>
            ))}
            <input ref={picker} type="date" className="note-date-input" tabIndex={-1} aria-hidden="true"
              onChange={(event) => { if (event.target.value) choose(event.target.value); }} />
          </div>
        )}
      </div>
    </>
  );
}
