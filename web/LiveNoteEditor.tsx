import { useLayoutEffect, useRef } from 'react';
import type { RefObject } from 'react';
import { Annotation, Compartment, EditorState, Transaction } from '@codemirror/state';
import type { Range } from '@codemirror/state';
import { Decoration, EditorView, keymap, ViewPlugin, WidgetType } from '@codemirror/view';
import type { ViewUpdate } from '@codemirror/view';
import { syntaxTree } from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { translate, useLang } from './i18n';

const external = Annotation.define<boolean>();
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

function decorate(view: EditorView) {
  const { state } = view;
  const ranges: Range<Decoration>[] = [];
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
      const reveal = active(from, to);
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
  return Decoration.set(ranges, true);
}

const liveMarkdown = ViewPlugin.fromClass(class {
  decorations;
  constructor(view: EditorView) { this.decorations = decorate(view); }
  update(update: ViewUpdate) {
    if (update.docChanged || update.selectionSet || update.focusChanged || update.viewportChanged ||
        update.startState.readOnly !== update.state.readOnly ||
        syntaxTree(update.startState) !== syntaxTree(update.state)) this.decorations = decorate(update.view);
  }
}, { decorations: (value) => value.decorations });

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
    const [, indent, old = ''] = /^([ \t]*)([-+*][ \t]+(?:\[[ xX]\][ \t]+)?)?/.exec(line.text)!;
    const matches = Boolean(old) && old.includes('[') === task;
    const from = line.from + indent.length;
    changes.push({ from, to: from + old.length, insert: matches ? '' : task ? '- [ ] ' : '- ' });
  }
  const update = view.state.changes(changes);
  view.dispatch({ changes: update, selection: { anchor: update.mapPos(head, 1) }, userEvent: 'input' });
  view.focus();
}

export function LiveNoteEditor({ body, source, readOnly, editor, onChange }: {
  body: string;
  source: boolean;
  readOnly: boolean;
  editor: RefObject<EditorView | null>;
  onChange: (body: string) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  const callback = useRef(onChange);
  callback.current = onChange;
  const preview = useRef(new Compartment());
  const writable = useRef(new Compartment());
  const lang = useLang();

  useLayoutEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      doc: body,
      extensions: [
        markdown({ base: markdownLanguage }), history(), keymap.of([...defaultKeymap, ...historyKeymap]),
        EditorView.lineWrapping,
        preview.current.of(source ? [] : liveMarkdown),
        writable.current.of([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
        EditorView.contentAttributes.of({ 'aria-label': translate('note.editorLabel'), spellcheck: 'true', autocapitalize: 'sentences' }),
        EditorState.changeFilter.of((tr) => !tr.docChanged || tr.newDoc.length <= 500000 || tr.newDoc.length < tr.startState.doc.length || tr.annotation(external) === true),
        EditorView.updateListener.of((update) => {
          if (update.docChanged && !update.transactions.some((tr) => tr.annotation(external)))
            callback.current(update.state.doc.toString());
        }),
      ],
    });
    editor.current = view;
    return () => { editor.current = null; view.destroy(); };
  }, []);

  // Labels are set once when the editor is created; refresh them when the language changes.
  useLayoutEffect(() => {
    const view = editor.current;
    if (!view) return;
    view.contentDOM.setAttribute('aria-label', translate('note.editorLabel'));
    view.contentDOM.querySelectorAll('.note-md-checkbox').forEach((box) => box.setAttribute('aria-label', translate('note.listItem')));
  }, [lang, editor]);

  useLayoutEffect(() => {
    const view = editor.current;
    if (!view || view.state.doc.toString() === body) return;
    view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: body }, annotations: [external.of(true), Transaction.addToHistory.of(false)] });
  }, [body, editor]);

  useLayoutEffect(() => {
    editor.current?.dispatch({ effects: [
      preview.current.reconfigure(source ? [] : liveMarkdown),
      writable.current.reconfigure([EditorState.readOnly.of(readOnly), EditorView.editable.of(!readOnly)]),
    ] });
  }, [source, readOnly, editor]);

  return <div className="note-live" ref={host} />;
}
