import { describe, expect, it } from 'vitest';
import {
  canSplitSideBySide, clampTileRatio, layoutTiles, placeTile, readTiles, resizeTiles, type Tile,
} from './tiles';

const defaultTree: Tile = { axis: 'x', ratio: 0.75, compactRatio: 0.6, first: 'timeline', second: 'notes' };

describe('readTiles', () => {
  it('falls back to the default layout when nothing is saved, honouring notesFirst', () => {
    expect(readTiles()).toEqual(defaultTree);
    expect(readTiles({ notesFirst: true })).toMatchObject({ first: 'notes', second: 'timeline' });
  });

  it('restores a valid saved layout', () => {
    const saved = { axis: 'y', ratio: 0.3, compactRatio: 0.4, first: 'notes', second: 'timeline' };
    expect(readTiles({ tiles: saved })).toEqual(saved);
  });

  it('drops a non-numeric compactRatio but keeps the rest', () => {
    const tree = readTiles({ tiles: { axis: 'x', ratio: 0.5, compactRatio: 'x', first: 'timeline', second: 'notes' } });
    expect(tree).toEqual({ axis: 'x', ratio: 0.5, compactRatio: undefined, first: 'timeline', second: 'notes' });
  });

  it.each([
    ['unknown axis', { axis: 'z', ratio: 0.5, first: 'timeline', second: 'notes' }],
    ['string ratio', { axis: 'x', ratio: '0.5', first: 'timeline', second: 'notes' }],
    ['infinite ratio', { axis: 'x', ratio: Infinity, first: 'timeline', second: 'notes' }],
    ['same widget twice', { axis: 'x', ratio: 0.5, first: 'timeline', second: 'timeline' }],
    ['missing widget', { axis: 'x', ratio: 0.5, first: 'timeline', second: 'calendar' }],
    ['a widget repeated alongside a complete pair', { axis: 'x', ratio: 0.5, first: { axis: 'y', ratio: 0.5, first: 'timeline', second: 'notes' }, second: 'timeline' }],
    ['a single widget only', 'timeline'],
    ['garbage', 42],
  ])('ignores a saved layout with %s', (_name, tiles) => {
    expect(readTiles({ tiles })).toEqual(defaultTree);
  });

  it('terminates on a deeply nested saved layout', () => {
    let deep: unknown = 'timeline';
    for (let i = 0; i < 50; i++) deep = { axis: 'x', ratio: 0.5, first: deep, second: 'notes' };
    expect(readTiles({ tiles: deep })).toEqual(defaultTree);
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
    const { tiles, dividers } = layoutTiles(defaultTree, [], { width: 1000, height });
    const timeline = tiles.get('timeline')!;
    const notes = tiles.get('notes')!;
    expect(timeline.left + timeline.width + dividers[0].rect.width).toBe(notes.left);
    expect(notes.left + notes.width).toBeCloseTo(1000);
    expect(timeline.width / (timeline.width + notes.width)).toBeCloseTo(0.75, 1);
    expect(dividers[0]).toMatchObject({ axis: 'x', compact: false });
  });

  it('never lets a tile shrink below its minimum width, even for an extreme ratio', () => {
    const extreme = { ...defaultTree, ratio: 0.99 } as Tile;
    const { tiles } = layoutTiles(extreme, [], { width: 1000, height });
    expect(tiles.get('notes')!.width).toBeCloseTo(188);
    const tiny = { ...defaultTree, ratio: 0.01 } as Tile;
    expect(layoutTiles(tiny, [], { width: 1000, height }).tiles.get('timeline')!.width).toBeCloseTo(252);
  });

  it('gives the full area to the only visible tile when the other is collapsed', () => {
    const { tiles, dividers } = layoutTiles(defaultTree, ['notes'], { width: 800, height });
    expect(tiles.has('notes')).toBe(false);
    expect(tiles.get('timeline')).toMatchObject({ left: 0, top: 0, width: 800, height });
    expect(dividers).toEqual([]);
  });

  it('stacks tiles using compactRatio when the width cannot fit both side by side', () => {
    const { tiles, dividers, minHeight } = layoutTiles(defaultTree, [], { width: 300, height: 1000 });
    const timeline = tiles.get('timeline')!;
    const notes = tiles.get('notes')!;
    expect(dividers[0]).toMatchObject({ axis: 'y', compact: true });
    expect(timeline.width).toBe(300);
    expect(notes.top).toBeGreaterThan(timeline.top + timeline.height - 1);
    expect(timeline.height / (timeline.height + notes.height)).toBeCloseTo(0.6, 1);
    expect(minHeight).toBe(164 + 10 + 124);
  });

  it('grows the board to the minimum height when the viewport is too short', () => {
    const { tiles, minHeight } = layoutTiles(defaultTree, [], { width: 300, height: 50 });
    expect(minHeight).toBeGreaterThan(50);
    const bottom = Math.max(...[...tiles.values()].map((r) => r.top + r.height));
    expect(bottom).toBeCloseTo(minHeight);
  });

  it('applies an in-progress resize without mutating the tree', () => {
    const { tiles } = layoutTiles(defaultTree, [], { width: 1000, height }, { path: '', compact: false, ratio: 0.5 });
    expect(tiles.get('timeline')!.width).toBeCloseTo(495);
    expect(defaultTree).toMatchObject({ ratio: 0.75 });
  });

  it('lays out nothing for a zero-width container', () => {
    expect(layoutTiles(defaultTree, [], { width: 0, height }).tiles.size).toBe(0);
  });
});

describe('side-by-side threshold and ratio clamp', () => {
  it('allows a split exactly at the combined minimum width plus gap', () => {
    expect(canSplitSideBySide('timeline', 'notes', 450)).toBe(true);
    expect(canSplitSideBySide('timeline', 'notes', 449)).toBe(false);
  });

  it('clamps a ratio into its range', () => {
    expect(clampTileRatio(0.1, 0.2, 0.8)).toBe(0.2);
    expect(clampTileRatio(0.95, 0.2, 0.8)).toBe(0.8);
    expect(clampTileRatio(0.5, 0.2, 0.8)).toBe(0.5);
  });
});
