import { describe, expect, it } from 'vitest';
import {
  canSplitSideBySide, clampTileRatio, layoutTiles, neighbourSplit, placeTile, readTiles, resizeTiles, swapSides, type Tile, columnOrder,
} from './tiles';

const defaultTree: Tile = { axis: 'x', ratio: 0.75, compactRatio: 0.6, first: 'timeline', second: 'notes' };
const pair = ['timeline', 'notes'];
const min = (id: string) => id === 'timeline' ? { width: 252, height: 164 } : { width: 188, height: 124 };
const leaves = (tile: Tile): string[] => typeof tile === 'string' ? [tile] : [...leaves(tile.first), ...leaves(tile.second)];

describe('readTiles', () => {
  it('falls back to the default layout when nothing is saved, honouring notesFirst', () => {
    expect(readTiles(undefined, pair)).toEqual(defaultTree);
    expect(readTiles({ notesFirst: true }, pair)).toMatchObject({ first: 'notes', second: 'timeline' });
  });

  it('restores a layout saved before there were placed widgets', () => {
    const saved = { axis: 'y', ratio: 0.3, compactRatio: 0.4, first: 'notes', second: 'timeline' };
    expect(readTiles({ tiles: saved }, pair)).toEqual(saved);
    expect(readTiles({ tiles: saved, notesFirst: true }, pair)).toEqual(saved);
  });

  it('keeps the saved places and adds a widget that has none', () => {
    const tree = readTiles({ tiles: defaultTree }, [...pair, 'a']);
    expect(tree).toMatchObject({ ratio: 0.75, second: 'notes', first: { first: 'timeline', second: 'a' } });
  });

  it('drops a leaf of a widget that is gone and closes its split', () => {
    const saved = { axis: 'x', ratio: 0.5, first: 'timeline', second: { axis: 'y', ratio: 0.3, first: 'gone', second: 'notes' } };
    expect(readTiles({ tiles: saved }, pair)).toMatchObject({ ratio: 0.5, first: 'timeline', second: 'notes' });
  });

  it.each([
    ['unknown axis', { axis: 'z', ratio: 0.5, first: 'timeline', second: 'notes' }],
    ['infinite ratio', { axis: 'x', ratio: Infinity, first: 'timeline', second: 'notes' }],
    ['garbage', 42],
  ])('ignores a saved layout with %s', (_name, tiles) => {
    expect(readTiles({ tiles }, pair)).toEqual(defaultTree);
  });

  it('shows every widget once, whatever was saved', () => {
    let deep: unknown = 'timeline';
    for (let i = 0; i < 50; i++) deep = { axis: 'x', ratio: 0.5, first: deep, second: 'notes' };
    for (const tiles of [deep, 'a', { axis: 'x', ratio: 0.5, first: 'a', second: 'a' }])
      expect(leaves(readTiles({ tiles }, [...pair, 'a'])).sort()).toEqual(['a', 'notes', 'timeline']);
  });
});

describe('placeTile', () => {
  it('swaps the two widgets when dropped on the center', () => {
    expect(placeTile(defaultTree, 'notes', 'timeline', 'center')).toMatchObject({ first: 'notes', second: 'timeline' });
  });

  it('re-docks a widget to another edge, changing axis', () => {
    const result = placeTile(defaultTree, 'notes', 'timeline', 'top');
    expect(result).toEqual({ axis: 'y', ratio: 0.5, first: 'notes', second: 'timeline' });
  });

  it('keeps the tree (and its ratios) when the widget is already at that edge', () => {
    expect(placeTile(defaultTree, 'notes', 'timeline', 'right')).toBe(defaultTree);
  });

  it('adds, moves and swaps among three or more widgets without losing one', () => {
    const three = placeTile(defaultTree, 'a', 'timeline', 'bottom');
    expect(leaves(three)).toEqual(['timeline', 'a', 'notes']);
    expect(leaves(placeTile(three, 'notes', 'a', 'left'))).toEqual(['timeline', 'notes', 'a']);
    // The neighbour of `notes` is the pair beside it, of `a` the timeline alone.
    expect(leaves(swapSides(three, neighbourSplit(three, [], 'notes')!.path))).toEqual(['notes', 'timeline', 'a']);
    expect(leaves(swapSides(three, neighbourSplit(three, [], 'a')!.path))).toEqual(['a', 'timeline', 'notes']);
    // With the timeline hidden the neighbour of `a` is `notes`.
    expect(neighbourSplit(three, ['timeline'], 'a')!.path).toBe('');
  });

  it('gives every widget its own room when three are placed', () => {
    const three = placeTile(defaultTree, 'a', 'timeline', 'bottom');
    const { tiles, minHeight } = layoutTiles(three, [], { width: 1000, height: 100 }, min);
    expect(tiles.size).toBe(3);
    expect(minHeight).toBe(164 + 10 + 124);
  });
});

describe('resizeTiles', () => {
  const nested: Tile = {
    axis: 'x', ratio: 0.5,
    first: { axis: 'y', ratio: 0.5, first: 'timeline', second: 'notes' },
    second: 'notes',
  };

  it('updates ratio or compactRatio on the targeted split only', () => {
    expect(resizeTiles(defaultTree, { path: '', compact: false, ratio: 0.3 })).toMatchObject({ ratio: 0.3, compactRatio: 0.6 });
    expect(resizeTiles(defaultTree, { path: '', compact: true, ratio: 0.3 })).toMatchObject({ ratio: 0.75, compactRatio: 0.3 });
  });

  it('reaches a nested split by path without touching its parent', () => {
    const result = resizeTiles(nested, { path: '0', compact: false, ratio: 0.9 }) as Exclude<Tile, string>;
    expect(result.ratio).toBe(0.5);
    expect(result.first).toMatchObject({ ratio: 0.9 });
    expect(nested).toMatchObject({ first: { ratio: 0.5 } });
  });
});

describe('layoutTiles', () => {
  const height = 400;

  it('places two tiles side by side without overlap, separated by a gap divider', () => {
    const { tiles, dividers } = layoutTiles(defaultTree, [], { width: 1000, height }, min);
    const timeline = tiles.get('timeline')!;
    const notes = tiles.get('notes')!;
    expect(timeline.left + timeline.width + dividers[0].rect.width).toBe(notes.left);
    expect(notes.left + notes.width).toBeCloseTo(1000);
    expect(timeline.width / (timeline.width + notes.width)).toBeCloseTo(0.75, 1);
    expect(dividers[0]).toMatchObject({ axis: 'x', compact: false });
  });

  it('never lets a tile shrink below its minimum width, even for an extreme ratio', () => {
    const extreme = { ...defaultTree, ratio: 0.99 } as Tile;
    const { tiles } = layoutTiles(extreme, [], { width: 1000, height }, min);
    expect(tiles.get('notes')!.width).toBeCloseTo(188);
    const tiny = { ...defaultTree, ratio: 0.01 } as Tile;
    expect(layoutTiles(tiny, [], { width: 1000, height }, min).tiles.get('timeline')!.width).toBeCloseTo(252);
  });

  it('gives the full area to the only visible tile when the other is collapsed', () => {
    const { tiles, dividers } = layoutTiles(defaultTree, ['notes'], { width: 800, height }, min);
    expect(tiles.has('notes')).toBe(false);
    expect(tiles.get('timeline')).toMatchObject({ left: 0, top: 0, width: 800, height });
    expect(dividers).toEqual([]);
  });

  it('stacks tiles using compactRatio when the width cannot fit both side by side', () => {
    const { tiles, dividers, minHeight } = layoutTiles(defaultTree, [], { width: 300, height: 1000 }, min);
    const timeline = tiles.get('timeline')!;
    const notes = tiles.get('notes')!;
    expect(dividers[0]).toMatchObject({ axis: 'y', compact: true });
    expect(timeline.width).toBe(300);
    expect(notes.top).toBeGreaterThan(timeline.top + timeline.height - 1);
    expect(timeline.height / (timeline.height + notes.height)).toBeCloseTo(0.6, 1);
    expect(minHeight).toBe(164 + 10 + 124);
  });

  it('grows the board to the minimum height when the viewport is too short', () => {
    const { tiles, minHeight } = layoutTiles(defaultTree, [], { width: 300, height: 50 }, min);
    expect(minHeight).toBeGreaterThan(50);
    const bottom = Math.max(...[...tiles.values()].map((r) => r.top + r.height));
    expect(bottom).toBeCloseTo(minHeight);
  });

  it('applies an in-progress resize without mutating the tree', () => {
    const { tiles } = layoutTiles(defaultTree, [], { width: 1000, height }, min, { path: '', compact: false, ratio: 0.5 });
    expect(tiles.get('timeline')!.width).toBeCloseTo(495);
    expect(defaultTree).toMatchObject({ ratio: 0.75 });
  });

  it('lays out nothing for a zero-width container', () => {
    expect(layoutTiles(defaultTree, [], { width: 0, height }, min).tiles.size).toBe(0);
  });
});

describe('side-by-side threshold and ratio clamp', () => {
  it('allows a split exactly at the combined minimum width plus gap', () => {
    expect(canSplitSideBySide('timeline', 'notes', 450, min)).toBe(true);
    expect(canSplitSideBySide('timeline', 'notes', 449, min)).toBe(false);
  });

  it('clamps a ratio into its range', () => {
    expect(clampTileRatio(0.1, 0.2, 0.8)).toBe(0.2);
    expect(clampTileRatio(0.95, 0.2, 0.8)).toBe(0.8);
    expect(clampTileRatio(0.5, 0.2, 0.8)).toBe(0.5);
  });
});

describe('columnOrder', () => {
  it('reads the saved tree in order and leaves out removed widgets', () => {
    const tree = readTiles({ tiles: {
      axis: 'x', ratio: 0.5,
      first: { axis: 'y', ratio: 0.5, first: 'b', second: 'notes' },
      second: 'a',
    } }, ['timeline', 'notes', 'a', 'b']);
    expect(columnOrder(tree, ['timeline'])).toEqual(['b', 'notes', 'a']);
  });
});
