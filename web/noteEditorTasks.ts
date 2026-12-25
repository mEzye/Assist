// The live editor's parts for checkbox tasks: date chips, hidden `^t-` ids, the `@` menu,
// `assist` block widgets and applying a body changed by the server.
import { autocompletion, completionStatus, startCompletion } from '@codemirror/autocomplete';
import type { Completion, CompletionContext, CompletionResult } from '@codemirror/autocomplete';
import { ensureSyntaxTree, syntaxTree } from '@codemirror/language';
import { Annotation, EditorSelection, EditorState, Facet, StateEffect, StateField, Transaction } from '@codemirror/state';
import type { ChangeSpec, Extension, Line, Text } from '@codemirror/state';
import { isolateHistory } from '@codemirror/commands';
import { Decoration, EditorView, tooltips, WidgetType } from '@codemirror/view';
import type { DecorationSet } from '@codemirror/view';
import { readAssist } from './AssistBlock';
import { dateLabel } from './dateLabel';
import { translate } from './i18n';
import { clockText, dateKey, moveDay } from './model';
import type { NoteLine } from '../shared/noteTasks';

/** A change that did not come from the user. */
export const external = Annotation.define<boolean>();
/** Redraw labels, e.g. after the language changed. */
export const redraw = StateEffect.define<null>();

export class DateChip extends WidgetType {
  constructor(readonly label: string, readonly done: boolean, readonly open: (view: EditorView, chip: HTMLElement) => void) { super(); }
  eq(other: DateChip) { return this.label === other.label && this.done === other.done; }
  toDOM(view: EditorView) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'note-date-chip';
    chip.textContent = this.label;
    chip.title = translate('noteTasks.openTask');
    if (this.done) chip.dataset.done = '';
    chip.addEventListener('mousedown', (event) => event.preventDefault());
    chip.addEventListener('click', () => this.open(view, chip));
    return chip;
  }
  ignoreEvent() { return true; }
}

export function chipLabel({ value }: NoteLine) {
  const { date, start, end } = value!;
  const time = start === null ? '' : ' · ' + clockText(start) + (end !== null ? '–' + clockText(end) : '');
  return dateLabel(date!) + time;
}

const trailingId = /[ \t]\^t-[a-z0-9]+$/;
export function idStart(line: Line) {
  const match = trailingId.exec(line.text);
  return match ? line.from + match.index : null;
}

// The id is hidden, so nothing the user types, splits or deletes may land after it or inside it.
export const guardIds = EditorState.transactionFilter.of((tr) => {
  if (tr.annotation(external)) return tr;
  const doc = tr.startState.doc;
  if (tr.docChanged) {
    const changes: ChangeSpec[] = [];
    let cursorLine: number | null = null;
    let fixed = false;
    tr.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
      const line = doc.lineAt(from);
      const id = idStart(line);
      const text = inserted.toString();
      if (id !== null && to === id && text.startsWith('\n')) {
        // Enter at the visible end of the line: the id stays on it.
        if (from < to) changes.push({ from, to });
        changes.push({ from: line.to, insert: text });
        cursorLine = line.to;
        fixed = true;
      } else if (id !== null && from === id && to > from && to <= line.to && !text) {
        // Delete at the visible end joins the next line.
        if (line.to < doc.length) changes.push({ from: line.to, to: line.to + 1 });
        fixed = true;
      } else changes.push({ from, to, insert: inserted });
    });
    if (fixed) {
      const set = tr.startState.changes(changes);
      return {
        changes: set,
        selection: cursorLine === null ? tr.startState.selection.map(set) : { anchor: set.mapPos(cursorLine, 1) },
        userEvent: tr.isUserEvent('delete') ? 'delete' : 'input',
        scrollIntoView: true,
      };
    }
  }
  const range = tr.newSelection.main;
  if (!range.empty) return tr;
  const line = tr.newDoc.lineAt(range.head);
  const id = idStart(line);
  if (id === null || range.head <= id) return tr;
  const before = tr.startState.selection.main.head;
  // Arrow right from the visible end goes on to the next line.
  const onward = !tr.docChanged && !tr.isUserEvent('select.pointer') && before === id && line.to < tr.newDoc.length;
  return [tr, { selection: { anchor: onward ? line.to + 1 : id }, sequential: true }];
});

const checkboxStart = /^[ \t]*(?:>[ \t]*)*(?:[-+*]|\d+[.)])[ \t]+\[[ xX]\][ \t]/;

function pickDate(view: EditorView, from: number, to: number) {
  const input = document.createElement('input');
  input.type = 'date';
  input.className = 'note-date-input';
  const at = view.coordsAtPos(from);
  input.style.left = `${at?.left ?? 0}px`;
  input.style.top = `${at?.bottom ?? 0}px`;
  input.value = dateKey();
  document.body.append(input);
  input.addEventListener('change', () => {
    if (input.value) insertDate(view, from, to, input.value);
    input.remove();
  });
  input.addEventListener('blur', () => window.setTimeout(() => input.remove(), 200));
  input.focus();
  try { input.showPicker(); } catch { /* The focused field still accepts typing. */ }
}

function insertDate(view: EditorView, from: number, to: number, date: string) {
  const insert = `@${date} `;
  view.dispatch({ changes: { from, to, insert }, selection: { anchor: from + insert.length }, userEvent: 'input.complete' });
  view.focus();
  startCompletion(view);
}

function dateOptions(context: CompletionContext): CompletionResult | null {
  const line = context.state.doc.lineAt(context.pos);
  if (!checkboxStart.test(line.text)) return null;
  const before = line.text.slice(0, context.pos - line.from);

  const time = /(?:^|[ \t])@\d{4}-\d{2}-\d{2} (\d{0,2}:?\d{0,2})$/.exec(before);
  if (time && context.explicit) {
    const slots = ['09:00-10:00', '12:00-13:00', '14:00-15:00', '18:00-19:00'];
    return {
      from: context.pos - time[1].length,
      options: [
        { label: translate('noteTasks.noTime'), apply: '', boost: 1 },
        ...slots.map((slot): Completion => ({ label: slot.replace('-', '–'), apply: slot })),
      ],
      validFor: /^\d{0,2}:?\d{0,2}$/,
    };
  }

  const word = /(?:^|[ \t])@(\p{L}*)$/u.exec(before);
  if (!word) return null;
  const typed = word[1].toLowerCase();
  const today = dateKey();
  const day = (label: string, words: string[], date: string) => ({
    words, option: {
      label, detail: dateLabelNumeric(date),
      apply: (view: EditorView, _: Completion, from: number, to: number) => insertDate(view, from, to, date),
    } as Completion,
  });
  const options = [
    day(translate('noteTasks.today'), ['today', 'сьогодні'], today),
    day(translate('noteTasks.tomorrow'), ['tomorrow', 'завтра'], moveDay(today, 1)),
    { words: ['date', 'дата'], option: { label: translate('noteTasks.pickDate'), apply: (view: EditorView, _: Completion, from: number, to: number) => pickDate(view, from, to) } as Completion },
  ].filter(({ words, option }) => [...words, option.label.toLowerCase()].some((item) => item.startsWith(typed)))
    .map(({ option }) => option);
  if (!options.length) return null;
  return { from: context.pos - typed.length - 1, options: options.map((option, index) => ({ ...option, boost: -index })), filter: false };
}

const dateLabelNumeric = (date: string) => date.slice(8) + '.' + date.slice(5, 7);

export const dateMenu: Extension = [
  autocompletion({ override: [dateOptions], icons: false }),
  tooltips({ parent: typeof document === 'undefined' ? undefined : document.body }),
];

export type Slot = { element: HTMLElement; source: string };

type Hooks = { mount: (slot: Slot) => void; unmount: (element: HTMLElement) => void };
type Block = { from: number; to: number };

const hooks = Facet.define<Hooks, Hooks>({ combine: (values) => values[0] });

class BlockWidget extends WidgetType {
  constructor(readonly source: string, readonly hooks: Hooks) { super(); }
  eq(other: BlockWidget) { return this.source === other.source; }
  toDOM(view: EditorView) {
    const element = document.createElement('div');
    element.className = 'note-widget';
    const observer = new ResizeObserver(() => view.requestMeasure());
    observer.observe(element);
    // The widget's own padding leads to the line above or below, the only way there by touch.
    element.addEventListener('mousedown', (event) => {
      if (event.target !== element) return;
      event.preventDefault();
      const at = view.posAtDOM(element);
      const box = element.getBoundingClientRect();
      const block = solidBlocks(view.state).find((item) => item.from === at);
      if (block) stepBeside(view, block, event.clientY < box.top + box.height / 2);
    });
    this.hooks.mount({ element, source: this.source });
    return element;
  }
  destroy(element: HTMLElement) { this.hooks.unmount(element); }
  ignoreEvent() { return true; }
}

/** Complete `assist` blocks with valid content. A broken or unfinished one stays text. */
function findBlocks(state: EditorState) {
  const blocks: (Block & { source: string })[] = [];
  (ensureSyntaxTree(state, state.doc.length, 50) ?? syntaxTree(state)).iterate({ enter(node) {
    if (node.name !== 'FencedCode') return;
    const first = state.doc.lineAt(node.from);
    const last = state.doc.lineAt(node.to);
    const fence = /^(`{3,}|~{3,})assist\s*$/.exec(first.text)?.[1];
    if (!fence || last.number === first.number || !new RegExp(`^ {0,3}${fence[0]}{${fence.length},}\\s*$`).test(last.text)) return false;
    const source = state.doc.sliceString(first.to + 1, Math.max(first.to + 1, last.from - 1));
    if (readAssist(source)) blocks.push({ from: first.from, to: last.to, source });
    return false;
  } });
  return blocks;
}

function draw(state: EditorState, blocks: ReturnType<typeof findBlocks>) {
  const use = state.facet(hooks);
  return Decoration.set(blocks.map(({ from, to, source }) =>
    Decoration.replace({ widget: new BlockWidget(source, use), block: true }).range(from, to)));
}

const solid = StateField.define<DecorationSet>({
  create: (state) => draw(state, findBlocks(state)),
  update(value, tr) {
    if (!tr.docChanged && !tr.selection && syntaxTree(tr.startState) === syntaxTree(tr.state)) return value;
    const was = new Set<number>();
    value.between(0, tr.startState.doc.length, (from) => { was.add(tr.changes.mapPos(from, 1)); });
    const arrived = (block: Block) => {
      let whole = false;
      tr.changes.iterChangedRanges((_from, _to, from, to) => { whole ||= from <= block.from && to >= block.to; });
      return whole;
    };
    // A block typed by hand turns solid only after the cursor has left it.
    return draw(tr.state, findBlocks(tr.state).filter((block) => was.has(block.from) || arrived(block) ||
      !tr.state.selection.ranges.some((range) => range.from <= block.to && range.to >= block.from)));
  },
  provide: (self) => [
    EditorView.decorations.from(self),
    EditorView.atomicRanges.of((view) => view.state.field(self)),
  ],
});

function solidBlocks(state: EditorState) {
  const blocks: Block[] = [];
  state.field(solid, false)?.between(0, state.doc.length, (from, to) => { blocks.push({ from, to }); });
  return blocks;
}

/** The solid block that holds `pos`, its edges included. */
export function blockAt(state: EditorState, pos: number) {
  return solidBlocks(state).find((block) => pos >= block.from && pos <= block.to);
}

const visibleEnd = (doc: Text, pos: number) => Math.min(pos, idStart(doc.lineAt(pos)) ?? pos);

/** The nearest text position above or below a block; a line is added when the note has none there. */
function beside(doc: Text, blocks: Block[], block: Block, above: boolean): { pos: number; changes?: ChangeSpec } {
  let current = block;
  for (;;) {
    if (above ? current.from === 0 : current.to === doc.length)
      return above ? { pos: 0, changes: { from: 0, insert: '\n' } } : { pos: doc.length + 1, changes: { from: doc.length, insert: '\n' } };
    const pos = above ? current.from - 1 : current.to + 1;
    const next = blocks.find((item) => pos >= item.from && pos <= item.to);
    if (!next) return { pos: visibleEnd(doc, pos) };
    current = next;
  }
}

function stepBeside(view: EditorView, block: Block, above: boolean) {
  const { pos, changes } = beside(view.state.doc, solidBlocks(view.state), block, above);
  if (!changes || !view.state.readOnly) view.dispatch({ changes, selection: { anchor: pos }, userEvent: 'select' });
  view.focus();
}

/** Moves the cursor out of a solid block, e.g. after leaving Markdown source. */
export function leaveBlocks(view: EditorView) {
  const block = blockAt(view.state, view.state.selection.main.head);
  if (block) stepBeside(view, block, false);
}

/** Takes a whole element out, with the empty lines that inserting it added. */
function removal(doc: Text, block: Block, head: number) {
  let start = doc.lineAt(block.from).number;
  const last = doc.lineAt(block.to).number;
  let end = last;
  const above = start > 1 && !doc.line(start - 1).length;
  const below = end < doc.lines && !doc.line(end + 1).length;
  if (above) start--;
  if (below) end++;
  // Two paragraphs that had empty lines on both sides keep one between them.
  if (above && below && start > 1 && end < doc.lines && doc.line(start - 1).length && doc.line(end + 1).length) end = last;
  if (end === doc.lines) {
    const from = start > 1 ? doc.line(start - 1).to : 0;
    return { from, to: doc.length, cursor: from };
  }
  const from = doc.line(start).from;
  const onward = head <= block.from || doc.lineAt(head).number > end;
  return { from, to: doc.line(end + 1).from, cursor: onward ? from : Math.max(0, from - 1) };
}

const opensAssist = /^(`{3,}|~{3,})assist/;
const closesFence = /(`{3,}|~{3,})$/;

// No edit may cut into a solid block: it goes whole, or the text lands on a line next to it.
const keepWhole = EditorState.transactionFilter.of((tr) => {
  if (!tr.docChanged || tr.annotation(external)) return tr;
  const doc = tr.startState.doc;
  const blocks = solidBlocks(tr.startState);
  const head = tr.startState.selection.main.head;
  const changes: { from: number; to: number; insert: string }[] = [];
  let cursor = 0;
  let fixed = false;
  let removed = false;
  tr.changes.iterChanges((from, to, _fromB, _toB, inserted) => {
    const original = inserted.toString();
    let text = original;
    let lead = 0;
    let caret: number | null = null;
    const lineBreak = !text && to === from + 1 && doc.sliceString(from, to) === '\n';
    const touched = to > from ? blocks.filter((block) =>
      (from < block.to && to > block.from) || (lineBreak && (from === block.to || to === block.from))) : [];
    if (touched.length) {
      const start = Math.min(from, touched[0].from);
      const end = Math.max(to, touched[touched.length - 1].to);
      const [block] = touched;
      if (!text && touched.length === 1 && /^\n*$/.test(doc.sliceString(start, block.from) + doc.sliceString(block.to, end))) {
        const cut = removal(doc, block, head);
        ({ from, to } = cut);
        caret = cut.cursor;
        removed = fixed = true;
      } else if (start !== from || end !== to) {
        from = start;
        to = end;
        fixed = true;
      }
    } else if (text) {
      const inside = from === to ? blocks.find((block) => from >= block.from && from <= block.to) : undefined;
      if (inside && from > inside.from) {
        // Right after the block, or (a moved line) somewhere within it.
        from = to = inside.to;
        if (!text.startsWith('\n')) { text = '\n' + text; lead = 1; fixed = true; }
      } else if (inside) {
        if (!text.endsWith('\n')) { text += '\n'; fixed = true; }
      }
      // A pasted element needs lines of its own to stay an element.
      if (opensAssist.test(text) && from > doc.lineAt(from).from) { text = '\n' + text; lead++; fixed = true; }
      if (/(^|\n)(`{3,}|~{3,})assist/.test(text) && closesFence.test(text) && to < doc.lineAt(to).to) { text += '\n'; fixed = true; }
    }
    changes.push({ from, to, insert: text });
    cursor = caret ?? from + lead + original.length;
  });
  if (!fixed) return tr;
  const set = tr.startState.changes(changes);
  const next = set.apply(doc);
  return {
    changes: set,
    selection: changes.length === 1 ? { anchor: visibleEnd(next, cursor) } : tr.startState.selection.map(set),
    userEvent: tr.annotation(Transaction.userEvent) ?? 'input',
    // One undo brings the element back and nothing else with it.
    annotations: removed ? isolateHistory.of('full') : [],
    scrollIntoView: true,
  };
});

// The cursor never rests on a solid block: it steps over, to the line beyond.
const keepOutside = EditorState.transactionFilter.of((tr) => {
  if (tr.annotation(external) || (!tr.docChanged && !tr.selection)) return tr;
  const range = tr.newSelection.main;
  if (!range.empty) return tr;
  const blocks = solidBlocks(tr.state);
  const block = blocks.find((item) => range.head >= item.from && range.head <= item.to);
  const before = tr.startState.selection.main.head;
  if (!block || (!tr.docChanged && range.head === before)) return tr;
  const above = tr.docChanged ? range.head === block.from : before > block.to;
  const { pos, changes } = beside(tr.newDoc, blocks, block, above);
  if (changes && tr.startState.readOnly) return tr;
  return [tr, { changes, selection: { anchor: pos }, sequential: true }];
});

/** `assist` fenced blocks drawn as widgets that behave as one solid object each. */
export function assistBlocks(mount: (slot: Slot) => void, unmount: (element: HTMLElement) => void): Extension {
  // The later filter runs first, so `keepOutside` sees the repaired edit.
  return [hooks.of({ mount, unmount }), solid, keepOutside, keepWhole];
}

type Change = { from: number; to: number; insert: string };

/** The smallest word-level changes from `old` to `next`, so the cursor and undo history stay put. */
function textChanges(old: string, next: string): Change[] {
  const a: string[] = old.match(/\s|\S+/g) ?? [];
  const b: string[] = next.match(/\s|\S+/g) ?? [];
  let start = 0;
  let offset = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) offset += a[start++].length;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  const rows = endA - start;
  const columns = endB - start;
  if (!rows && !columns) return [];
  // A very large rewrite is replaced as one piece.
  if (rows * columns > 4_000_000)
    return [{ from: offset, to: offset + a.slice(start, endA).join('').length, insert: b.slice(start, endB).join('') }];

  const common = new Uint32Array((rows + 1) * (columns + 1));
  const at = (i: number, j: number) => i * (columns + 1) + j;
  for (let i = rows - 1; i >= 0; i--)
    for (let j = columns - 1; j >= 0; j--)
      common[at(i, j)] = a[start + i] === b[start + j]
        ? common[at(i + 1, j + 1)] + 1 : Math.max(common[at(i + 1, j)], common[at(i, j + 1)]);

  const changes: Change[] = [];
  let open: Change | null = null;
  let i = 0;
  let j = 0;
  while (i < rows || j < columns) {
    if (i < rows && j < columns && a[start + i] === b[start + j]) {
      offset += a[start + i].length;
      i++; j++; open = null;
      continue;
    }
    if (!open) changes.push(open = { from: offset, to: offset, insert: '' });
    if (j >= columns || (i < rows && common[at(i + 1, j)] >= common[at(i, j + 1)])) {
      offset += a[start + i++].length;
      open.to = offset;
    } else open.insert += b[start + j++];
  }
  return changes;
}

export function applyExternal(view: EditorView, body: string) {
  const changes = textChanges(view.state.doc.toString(), body.replace(/\r\n?/g, '\n'));
  if (!changes.length) return;
  const set = view.state.changes(changes);
  // A cursor at the end of a rewritten word stays at its end; one at an insertion point stays before it.
  const map = (pos: number) => set.mapPos(pos, changes.some((change) => change.from < pos && change.to === pos) ? 1 : -1);
  const mapped = view.state.update({ changes: set }).state;
  // Nor may it end up behind a hidden id, where typing would not count.
  const place = (pos: number) => {
    const next = map(pos);
    return Math.min(next, idStart(mapped.doc.lineAt(next)) ?? next);
  };
  const { ranges, mainIndex } = view.state.selection;
  const selection = EditorSelection.create(ranges.map((range) => EditorSelection.range(place(range.anchor), place(range.head))), mainIndex);
  const menuOpen = completionStatus(view.state) !== null;
  view.dispatch({
    changes: set,
    // Setting a selection closes the `@` menu, so only do it when the cursor has to move differently.
    selection: selection.eq(mapped.selection) ? undefined : selection,
    annotations: [external.of(true), Transaction.addToHistory.of(false)],
  });
  // A save lands while the `@` menu is open: the added id must not take the menu away.
  if (menuOpen) startCompletion(view);
}
