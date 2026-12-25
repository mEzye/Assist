// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { history, undo } from '@codemirror/commands';
import { markdown } from '@codemirror/lang-markdown';
import { EditorSelection, EditorState } from '@codemirror/state';
import type { Transaction } from '@codemirror/state';
import { assistBlocks, guardIds } from './noteEditorTasks';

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
