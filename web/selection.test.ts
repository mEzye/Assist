import { describe, expect, it } from 'vitest';
import type { Note, Task } from './model';
import { linkedNotes, nextPick } from './selection';

const order = ['a', 'b', 'c', 'd'];
const plain = { toggle: false, range: false };
const ctrl = { toggle: true, range: false };
const shift = { toggle: false, range: true };

describe('nextPick', () => {
  it('takes the range from the anchor, in either direction', () => {
    const picked = nextPick(undefined, 'c', order, plain);
    expect(nextPick(picked, 'a', order, shift)).toEqual({ keys: ['a', 'b', 'c'], anchor: 'c' });
  });

  it('adds and removes one with Ctrl', () => {
    const two = nextPick({ keys: ['a'], anchor: 'a' }, 'c', order, ctrl);
    expect(two.keys).toEqual(['a', 'c']);
    expect(nextPick(two, 'a', order, ctrl).keys).toEqual(['c']);
  });

  it('selects only the clicked one when the anchor is not shown', () => {
    expect(nextPick({ keys: ['x'], anchor: 'x' }, 'b', order, shift)).toEqual({ keys: ['b'], anchor: 'b' });
  });
});

describe('linkedNotes', () => {
  const note = (id: string, body = '') => ({ id, body, title: id, boardId: 'home' }) as Note;

  it('finds the owner of a checkbox line and a note with the task inserted', () => {
    const notes = [
      note('owner'),
      note('inserted', 'x\r\n```assist\r\n{"type":"task","id":"t1"}\r\n```\r\n'),
      note('other', '```assist\n{"type":"task","id":"t2"}\n```'),
      note('mention', 'assist t1'),
    ];
    const linked = linkedNotes(notes, [{ id: 't1', noteId: 'owner' } as Task]);
    expect([...linked]).toEqual(['owner', 'inserted']);
  });
});
