// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { history, undo } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { EditorSelection, EditorState, Transaction } from '@codemirror/state';
import { assistBlocks, external, guardIds, removeCheckbox, strayIds } from './noteEditorTasks';
import { escapeSpec, fields, finishSpec, openSpec } from './NoteFields';

const block = '```assist\n{"type":"timeline","date":"today"}\n```';

function editor(doc: string, anchor = 0) {
  let state = EditorState.create({ doc, extensions: [markdown(), history(), assistBlocks(() => {}, () => {}), guardIds] });
  const dispatch = (tr: Transaction) => { state = tr.state; };
  dispatch(state.update({ selection: { anchor } }));
  return {
    get doc() { return state.doc.toString(); },
    get head() { return state.selection.main.head; },
    undo: () => undo({ state, dispatch }),
    change: (from: number, to: number, insert = '') => dispatch(state.update({ changes: { from, to, insert }, userEvent: insert ? 'input' : 'delete' })),
    move: (anchor: number) => dispatch(state.update({ selection: EditorSelection.cursor(anchor), userEvent: 'select' })),
  };
}

describe('solid assist blocks', () => {
  const inserted = `abc\n\n${block}\n`;
  const start = 5;
  const end = start + block.length;

  it.each([
    ['Backspace on the empty line below', inserted, end, end + 1, 'abc'],
    ['Delete at the end of the line above', `abc\n${block}\ndef`, 3, 4, 'abc\ndef'],
    ['Backspace on the empty line between paragraphs', `abc\n\n${block}\n\ndef`, end, end + 1, 'abc\n\ndef'],
    ['a deletion reaching into the fence', inserted, end - 2, end, 'abc'],
  ])('removes the whole element: %s', (_name, doc, from, to, left) => {
    const view = editor(doc, to);
    view.change(from, to);
    expect(view.doc).toBe(left);
    view.undo();
    expect(view.doc).toBe(doc);
  });

  it('never lets the cursor or typing into the block', () => {
    const view = editor(`abc\n${block}`, 3);
    view.move(4);
    expect(view.doc).toBe(`abc\n${block}\n`);
    expect(view.head).toBe(view.doc.length);
    view.move(4 + block.length);
    expect(view.head).toBe(3);

    const first = editor(block);
    first.change(0, 0, 'x');
    expect(first.doc).toBe(`x\n${block}`);
  });

  it('keeps a pasted element on its own lines and leaves a broken block editable', () => {
    const view = editor('ab', 1);
    view.change(1, 1, block);
    expect(view.doc).toBe(`a\n${block}\nb`);

    const broken = editor('```assist\n{oops}\n```', 12);
    broken.change(11, 12);
    expect(broken.doc).toBe('```assist\n{ops}\n```');
    expect(broken.head).toBe(11);
  });
});

describe('hidden task ids', () => {
  it.each([
    ['the checkbox is removed', '- [ ] a ^t-1\nb', 0, 6, '', 'a\nb'],
    ['a line left over from before is edited', 'a ^t-1', 1, 1, 'b', 'ab'],
    ['the next line joins by Backspace', '- [ ] a ^t-1\nb', 12, 13, '', '- [ ] ab ^t-1'],
    ['the next line joins by Delete', '- [ ] a ^t-1\nb', 7, 12, '', '- [ ] ab ^t-1'],
    ['two tasks join', '- [ ] a ^t-1\nb ^t-2', 12, 13, '', '- [ ] ab ^t-1'],
  ])('never show when %s', (_name, doc, from, to, insert, left) => {
    const view = editor(doc, to);
    view.change(from, to, insert);
    expect(view.doc).toBe(left);
    view.undo();
    expect(view.doc).toBe(doc);
  });

  it.each([
    ['a task', '', '- [ ] Buy', '- [ ] Buy ^t-a', ''],
    ['a task with a date', '', '- [ ] Buy @tomorrow', '- [ ] Buy @2026-12-26 ^t-a', ''],
    ['two tasks', 'intro', '\n- [ ] a\n- [ ] b', 'intro\n- [ ] a ^t-a\n- [ ] b ^t-b', 'intro'],
    ['the second task', '- [ ] a ^t-a', '\n- [ ] b', '- [ ] a ^t-a\n- [ ] b ^t-b', '- [ ] a ^t-a'],
  ])('go away when typing is undone after a save: %s', (_name, before, typed, saved, left) => {
    let state = EditorState.create({ doc: before, extensions: [markdown(), history(), guardIds] });
    state = state.update({ changes: { from: before.length, insert: typed }, userEvent: 'input' }).state;
    // The save adds its text word by word, as `applyExternal` does.
    const stamps = saved.split('\n').flatMap((line, index) => {
      const own = state.doc.line(index + 1);
      if (line === own.text) return [];
      const date = own.text.indexOf('@');
      return date < 0 ? [{ from: own.to, insert: line.slice(own.length) }]
        : [{ from: own.from + date, to: own.to, insert: '@2026-12-26' + line.slice(line.indexOf(' ^')) }];
    });
    state = state.update({ changes: stamps, annotations: [external.of(true), Transaction.addToHistory.of(false)] }).state;
    expect(state.doc.toString()).toBe(saved);
    undo({ state, dispatch: (tr) => { state = tr.state.update({ changes: strayIds(tr), filter: false }).state; } });
    expect(state.doc.toString()).toBe(left);
  });

  it('stay in a code block, where they are just code', () => {
    const view = editor('```\na ^t-1\n```', 5);
    view.change(5, 5, 'b');
    expect(view.doc).toBe('```\nab ^t-1\n```');
  });

  it('Backspace at the start of a task takes its checkbox off whole', () => {
    const erase = (doc: string, anchor: number) => {
      let state = EditorState.create({ doc, selection: { anchor }, extensions: guardIds });
      return removeCheckbox({ state, dispatch: (tr) => { state = tr.state; } }) ? state.doc.toString() : null;
    };
    expect(erase('- [ ] a ^t-1', 6)).toBe('a');
    expect(erase('  - [x] ^t-1', 7)).toBe('  ');
    expect(erase('- [ ] a ^t-1', 7)).toBeNull();
    expect(erase('- [ ]', 5)).toBeNull();
  });
});

describe('@ fields', () => {
  // Opens the fields on the line at `at`, as typing `@` there does.
  function opened(doc: string, at: number) {
    let state = EditorState.create({ doc, extensions: [markdown(), history(), fields, guardIds] });
    const dispatch = (tr: Transaction) => { state = tr.state; };
    dispatch(state.update(openSpec(state, at)));
    return {
      get doc() { return state.doc.toString(); },
      finish: (name: string, when: string) => dispatch(state.update(finishSpec(state, name, when, true))),
      escape: () => dispatch(state.update(escapeSpec(state))),
      remote: (from: number, to: number, insert: string) => dispatch(state.update({ changes: { from, to, insert }, annotations: external.of(true) })),
      undo: () => undo({ state, dispatch }),
    };
  }

  it('writes one checkbox line, keeping the hidden id, undone in one step', () => {
    const doc = 'Plan\n- [ ] Call ^t-1\nb';
    const view = opened(doc, 15);
    view.finish('Call mum', '2026-12-26 14:00-15:30');
    expect(view.doc).toBe('Plan\n- [ ] Call mum @2026-12-26 14:00-15:30 ^t-1\nb');
    view.undo();
    expect(view.doc).toBe(doc);
  });

  it('leaves the typed @ on Escape', () => {
    const view = opened('Milk ', 5);
    view.escape();
    expect(view.doc).toBe('Milk @');
  });

  it('never writes over another line when its own was removed by a save', () => {
    const view = opened('one\ntwo', 4);
    view.remote(3, 7, '');
    view.finish('two', '');
    expect(view.doc).toBe('- [ ] two\none');
  });
});
