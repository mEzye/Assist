import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { Compartment, EditorState, Prec } from '@codemirror/state';
import type { Extension, Range } from '@codemirror/state';
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType } from '@codemirror/view';
import type { ViewUpdate } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { translate, useLang } from './i18n';
import { AssistBlock, readAssist } from './AssistBlock';
import { applyExternal, assistBlocks, blockAt, chipLabel, DateChip, external, guardIds, idStart, leaveBlocks, redraw, removeCheckbox } from './noteEditorTasks';
import type { Slot } from './noteEditorTasks';
import { dateIn, NoteFields, noteFields } from './NoteFields';
import type { FieldsSlot } from './NoteFields';
import { dateKey } from './model';
import type { Task } from './model';
import { readLine } from '../shared/noteTasks';
import { tieView } from './tieView';
import type { TieView } from './tieView';

const hide = Decoration.replace({});
const muted = Decoration.mark({ class: 'note-syntax' });
const inlineStyles: Record<string, string> = {
  StrongEmphasis: 'note-md-bold', Emphasis: 'note-md-italic',
  Strikethrough: 'note-md-strike', InlineCode: 'note-md-code', Link: 'note-md-link',
};

class Bullet extends WidgetType {
  toDOM() {
    const bullet = document.createElement('span');
    bullet.className = 'note-md-bullet';
    bullet.textContent = '•';
    return bullet;
  }
}

class CheckBox extends WidgetType {
  constructor(readonly from: number, readonly checked: boolean, readonly disabled: boolean) { super(); }
  eq(other: CheckBox) { return this.from === other.from && this.checked === other.checked && this.disabled === other.disabled; }
  toDOM(view: EditorView) {
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.className = 'note-md-checkbox';
    input.checked = this.checked;
    input.disabled = this.disabled;
    input.setAttribute('aria-label', translate('note.listItem'));
    input.addEventListener('change', () => {
      const mark = view.state.doc.sliceString(this.from, this.from + 3);
      if (view.state.readOnly || !/^\[[ xX]\]$/.test(mark)) return;
      view.dispatch({ changes: { from: this.from + 1, to: this.from + 2, insert: input.checked ? 'x' : ' ' }, userEvent: 'input' });
    });
    return input;
  }
}

const bullet = Decoration.replace({ widget: new Bullet() });

/** A double click in the empty space under the text starts writing there instead of selecting the last word. */
const writeBelow = EditorView.domEventHandlers({
  mousedown(event, view) {
    const { length } = view.state.doc;
    if (event.button || event.detail < 2 || event.clientY <= view.documentTop + view.lineBlockAt(length).bottom) return false;
    view.dispatch({ selection: { anchor: length } });
    view.focus();
    return true;
  },
});

/** The task behind a checkbox line: open it, or name the event it is tied to. */
type Lines = { open: (blockId: string) => boolean; tie: (blockId: string) => TieView | null };

type Span = { from: number; to: number };

function decorate(view: EditorView, lines: Lines, wasChip: (from: number, to: number) => boolean) {
  const { state } = view;
  const ranges: Range<Decoration>[] = [];
  const atoms: Range<Decoration>[] = [];
  const chips: Span[] = [];
  const today = dateKey();
  function active(from: number, to: number) {
    if (!view.hasFocus) return false;
    const first = state.doc.lineAt(from).from;
    const last = state.doc.lineAt(Math.max(from, to - 1)).to;
    return state.selection.ranges.some((selection) => selection.from <= last && selection.to >= first);
  }

  for (const visible of view.visibleRanges) {
    syntaxTree(state).iterate({ from: visible.from, to: visible.to, enter(node) {
      const { name, from, to } = node;
      const line = state.doc.lineAt(from);
      const heading = /^(?:ATX|Setext)Heading([1-6])$/.exec(name);
      if (heading) ranges.push(Decoration.line({ class: `note-md-h${heading[1]}` }).range(line.from));
      if (name === 'FencedCode') {
        const start = state.doc.lineAt(Math.max(from, visible.from)).number;
        const end = state.doc.lineAt(Math.min(visible.to, Math.max(from, to - 1))).number;
        for (let number = start; number <= end; number++)
          ranges.push(Decoration.line({ class: 'note-md-code-line' }).range(state.doc.line(number).from));
        return false;
      }
      if (name === 'QuoteMark') ranges.push(Decoration.line({ class: 'note-md-quote' }).range(line.from));
      if (inlineStyles[name]) ranges.push(Decoration.mark({ class: inlineStyles[name] }).range(from, to));
      // A checkbox stays one while the text is typed: its Markdown shows only with the cursor inside it.
      const box = name === 'TaskMarker' || name === 'ListMark' ? readLine(line.text, today) : null;
      const reveal = box
        ? view.hasFocus && state.selection.ranges.some((range) => range.from < line.from + box.mark + 3 && range.to >= line.from)
        : active(from, to);
      if (name === 'TaskMarker') {
        const task = dateIn(line.text, today);
        const id = idStart(line);
        if (task && id !== null) {
          ranges.push(hide.range(id, line.to));
          atoms.push(hide.range(id, line.to));
        }
        if (task?.done) ranges.push(Decoration.line({ class: 'note-md-done' }).range(line.from));
        if (task?.token) {
          const start = line.from + task.token.from;
          const end = line.from + task.token.to;
          // A date stays text while it is being typed. Once a chip, it is one solid piece.
          const typing = view.hasFocus && !wasChip(start, end) &&
            state.selection.ranges.some((range) => range.from <= end && range.to >= start);
          if (!typing) {
            const chip = Decoration.replace({ widget: new DateChip(chipLabel(task), task.done, (editor, element) => {
              // An equal chip keeps its DOM while the line changes, so the line is read at the click.
              const at = editor.state.doc.lineAt(editor.posAtDOM(element));
              const now = dateIn(at.text, dateKey());
              // Before the first save there is no task yet: put the cursor after the date.
              if (now?.id && lines.open(now.id.value)) return;
              editor.dispatch({ selection: { anchor: at.from + (now?.token?.to ?? at.length) } });
              editor.focus();
            }, task.id && lines.tie(task.id.value)) }).range(start, end);
            ranges.push(chip);
            atoms.push(chip);
            chips.push({ from: start, to: end });
          }
        }
      }
      if (name === 'TaskMarker' && !reveal) {
        const checked = /[xX]/.test(state.doc.sliceString(from, to));
        ranges.push(Decoration.replace({ widget: new CheckBox(from, checked, state.readOnly) }).range(from, to));
      }
      if (name === 'ListMark' && !reveal && /^[-+*]$/.test(state.doc.sliceString(from, to))) {
        const isTask = /^\s+\[[ xX]\](?:\s|$)/.test(state.doc.sliceString(to, line.to));
        ranges.push((isTask ? hide : bullet).range(from, to));
      }
      if (name === 'HeaderMark' || name === 'QuoteMark') {
        if (reveal) ranges.push(muted.range(from, to));
        else {
          const spaces = /^[ \t]*/.exec(state.doc.sliceString(to, line.to))?.[0].length ?? 0;
          ranges.push(hide.range(from, to + spaces));
        }
      }
      if (name === 'EmphasisMark' || name === 'StrikethroughMark' || name === 'CodeMark')
        ranges.push((reveal ? muted : hide).range(from, to));
      if (name === 'Link' && !reveal && node.node.getChild('URL') && line.to >= to) {
        const [open, close] = node.node.getChildren('LinkMark');
        if (open && close) {
          ranges.push(hide.range(open.from, open.to), hide.range(close.from, to));
          return false;
        }
      }
    } });
  }
  return { decorations: Decoration.set(ranges, true), atoms: Decoration.set(atoms, true), chips };
}

const liveMarkdown = (lines: Lines) => ViewPlugin.fromClass(class {
  decorations;
  atoms;
  chips: Span[];
  constructor(view: EditorView) {
    ({ decorations: this.decorations, atoms: this.atoms, chips: this.chips } = decorate(view, lines, () => true));
  }
  update(update: ViewUpdate) {
    if (update.docChanged || update.selectionSet || update.focusChanged || update.viewportChanged ||
        update.startState.readOnly !== update.state.readOnly ||
        update.transactions.some((tr) => tr.effects.some((effect) => effect.is(redraw))) ||
        syntaxTree(update.startState) !== syntaxTree(update.state)) {
      const kept = this.chips.map(({ from, to }) => ({ from: update.changes.mapPos(from, 1), to: update.changes.mapPos(to, -1) }));
      const wasChip = (from: number, to: number) => {
        let whole = false;
        update.changes.iterChangedRanges((_from, _to, start, end) => { whole ||= start <= from && end >= to; });
        return whole || kept.some((chip) => chip.from === from && chip.to === to);
      };
      ({ decorations: this.decorations, atoms: this.atoms, chips: this.chips } = decorate(update.view, lines, wasChip));
    }
  }
}, {
  decorations: (value) => value.decorations,
  provide: (plugin) => EditorView.atomicRanges.of((view) => view.plugin(plugin)?.atoms ?? Decoration.none),
});

export function toggleNoteStyle(view: EditorView, marker: string) {
  const { from, to } = view.state.selection.main;
  const doc = view.state.doc;
  const start = from - marker.length;
  const end = to + marker.length;
  if (start >= 0 && end <= doc.length && doc.sliceString(start, from) === marker && doc.sliceString(to, end) === marker) {
    view.dispatch({ changes: [{ from: start, to: from }, { from: to, to: end }], selection: { anchor: start, head: to - marker.length }, userEvent: 'input' });
  } else {
    view.dispatch({ changes: { from, to, insert: marker + doc.sliceString(from, to) + marker }, selection: { anchor: from + marker.length, head: to + marker.length }, userEvent: 'input' });
  }
  view.focus();
}

export function toggleNoteList(view: EditorView, task: boolean) {
  const { from, to, head } = view.state.selection.main;
  const { doc } = view.state;
  const changes = [];
  for (let number = doc.lineAt(from).number; number <= doc.lineAt(Math.max(from, to - 1)).number; number++) {
    const line = doc.line(number);
    if (blockAt(view.state, line.from)) continue;
    const [, indent, old = ''] = /^([ \t]*)([-+*][ \t]+(?:\[[ xX]\][ \t]+)?)?/.exec(line.text)!;
    const matches = Boolean(old) && old.includes('[') === task;
    const from = line.from + indent.length;
    changes.push({ from, to: from + old.length, insert: matches ? '' : task ? '- [ ] ' : '- ' });
  }
  const update = view.state.changes(changes);
  view.dispatch({ changes: update, selection: { anchor: update.mapPos(head, 1) }, userEvent: 'input' });
  view.focus();
}

export function LiveNoteEditor({ body, source, readOnly, takeFocus, editor, onChange, noteId, boardId, tasks, onTask, renderTimeline }: {
  body: string;
  noteId: string;
  boardId: string;
  tasks: Task[];
  onTask: (task: Task) => void;
  renderTimeline: (date: string, boardId: string) => ReactNode;
  source: boolean;
  readOnly: boolean;
  takeFocus: () => boolean;
  editor: RefObject<EditorView | null>;
  onChange: (body: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const callback = useRef(onChange);
  callback.current = onChange;
  const preview = useRef(new Compartment());
  const writable = useRef(new Compartment());
  const lang = useLang();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [form, setForm] = useState<FieldsSlot | null>(null);
  const links = useRef({ noteId, tasks, onTask });
  links.current = { noteId, tasks, onTask };
  const lineTask = (blockId: string) =>
    links.current.tasks.find((item) => item.noteId === links.current.noteId && item.blockId === blockId);
  const live = useRef<Extension>(null);
  live.current ??= [
    liveMarkdown({
      open: (blockId) => {
        const task = lineTask(blockId);
        if (task) links.current.onTask(task);
        return Boolean(task);
      },
      tie: (blockId) => {
        const task = lineTask(blockId);
        return task ? tieView(task, links.current.tasks) : null;
      },
    }),
    assistBlocks(
      (slot) => setSlots((current) => [...current, slot]),
      (element) => setSlots((current) => current.filter((slot) => slot.element !== element)),
    ),
    guardIds,
    noteFields(setForm, (element) => setForm((current) => current?.element === element ? null : current)),
    Prec.highest(keymap.of([{ key: 'Backspace', run: removeCheckbox }])),
  ];

  useLayoutEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      doc: body,
      extensions: [
        markdown({ base: markdownLanguage }), history(), keymap.of([...defaultKeymap, ...historyKeymap]),
        EditorView.lineWrapping, writeBelow,
        preview.current.of(source ? [] : live.current!),
        writable.current.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
        EditorView.contentAttributes.of({ 'aria-label': translate('note.editorLabel'), spellcheck: 'true', autocapitalize: 'sentences' }),
        EditorState.changeFilter.of((tr) => !tr.docChanged || tr.newDoc.length <= 500000 || tr.newDoc.length < tr.startState.doc.length || tr.annotation(external) === true),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !update.transactions.some((tr) => tr.annotation(external)))
            // Another listener may have changed the text since this update.
            callback.current(update.view.state.doc.toString());
        }),
      ],
    });
    editor.current = view;
    if (takeFocus()) {
      // A new note may start with a heading: writing goes on after it.
      view.dispatch({ selection: { anchor: view.state.doc.length } });
      view.focus();
    }
    return () => { editor.current = null; view.destroy(); };
  }, []);

  // Labels are set once when the editor is created; refresh them when the language changes.
  useLayoutEffect(() => {
    const view = editor.current;
    if (!view) return;
    view.contentDOM.setAttribute('aria-label', translate('note.editorLabel'));
    view.contentDOM.querySelectorAll('.note-md-checkbox').forEach((box) => box.setAttribute('aria-label', translate('note.listItem')));
    view.dispatch({ effects: redraw.of(null) });
  }, [lang, editor]);

  useLayoutEffect(() => {
    const view = editor.current;
    if (view && view.state.doc.toString() !== body) applyExternal(view, body);
  }, [body, editor]);

  // A chip follows its task's tie and the event's name.
  useEffect(() => {
    editor.current?.dispatch({ effects: redraw.of(null) });
  }, [tasks, editor]);

  useLayoutEffect(() => {
    editor.current?.dispatch({ effects: [
      preview.current.reconfigure(source ? [] : live.current!),
      writable.current.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
    ] });
  }, [source, readOnly, editor]);

  useLayoutEffect(() => {
    if (!source && editor.current) leaveBlocks(editor.current);
  }, [source, editor]);

  return (
    <>
      <div className="note-live" ref={host} />
      {slots.map(({ element, source }, index) => createPortal(
        <AssistBlock block={readAssist(source)!} boardId={boardId} tasks={tasks} onTask={onTask} renderTimeline={renderTimeline} />,
        element,
        `${index}:${source}`,
      ))}
      {form && editor.current && createPortal(<NoteFields view={editor.current} element={form.element} tasks={tasks} noteId={noteId} />, form.element, `fields:${form.key}`)}
    </>
  );
}
