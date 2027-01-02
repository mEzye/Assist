/** `timeline`, `notes` or the id of a placed widget. */
export type WidgetId = string;
export type Axis = 'x' | 'y';
export type TileEdge = 'left' | 'right' | 'top' | 'bottom' | 'center';
export type Tile = WidgetId | Split;
type Split = { axis: Axis; ratio: number; compactRatio?: number; first: Tile; second: Tile };
type Size = { width: number; height: number };
export type TileRect = Size & { left: number; top: number };
export type Divider = {
  path: string;
  axis: Axis;
  compact: boolean;
  ratio: number;
  min: number;
  max: number;
  span: number;
  rect: TileRect;
};
export type TileResize = Pick<Divider, 'path' | 'compact' | 'ratio'>;
/** The smallest size of a widget, see `web/widgets/registry.tsx`. */
export type MinimumOf = (id: WidgetId) => Size;

const gap = 10;
/** A saved layout nested deeper than this is not read further. */
const depthLimit = 32;

/**
 * The saved layout of a board that has the widgets `ids`. Leaves that are not among them are dropped
 * and missing widgets are added by splitting the largest tile.
 */
export function readTiles(layout: Record<string, unknown> | undefined, ids: WidgetId[]): Tile {
  const known = new Set(ids);
  const seen = new Set<WidgetId>();

  function read(value: unknown, depth = 0): Tile | undefined {
    if (typeof value === 'string') {
      if (!known.has(value) || seen.has(value)) return;
      seen.add(value);
      return value;
    }
    if (!value || typeof value !== 'object' || depth >= depthLimit) return;
    const { axis, ratio, compactRatio, first, second } = value as Partial<Split>;
    if ((axis !== 'x' && axis !== 'y') || typeof ratio !== 'number' || !Number.isFinite(ratio)) return;
    const a = read(first, depth + 1);
    const b = read(second, depth + 1);
    if (!a || !b) return a ?? b;
    return { axis, ratio, compactRatio: Number.isFinite(compactRatio) ? compactRatio : undefined, first: a, second: b };
  }

  let tree = read(layout?.tiles);
  if (!tree) {
    const pair: Tile = layout?.notesFirst
      ? { axis: 'x', ratio: 0.25, compactRatio: 0.4, first: 'notes', second: 'timeline' }
      : { axis: 'x', ratio: 0.75, compactRatio: 0.6, first: 'timeline', second: 'notes' };
    if (known.has('timeline') && known.has('notes')) {
      tree = pair;
      seen.add('timeline').add('notes');
    } else {
      tree = ids[0];
      seen.add(tree);
    }
  }
  for (const id of ids) {
    if (seen.has(id)) continue;
    const largest = shares(tree).reduce((best, item) => item.width * item.height > best.width * best.height ? item : best);
    tree = placeTile(tree, id, largest.id, largest.width >= largest.height ? 'right' : 'bottom');
  }
  return tree;
}

/** The share of every leaf in a board of a usual shape, by the saved ratios. */
function shares(tile: Tile, width = 16, height = 9): ({ id: WidgetId } & Size)[] {
  if (typeof tile === 'string') return [{ id: tile, width, height }];
  const across = tile.axis === 'x';
  return [
    ...shares(tile.first, across ? width * tile.ratio : width, across ? height : height * tile.ratio),
    ...shares(tile.second, across ? width * (1 - tile.ratio) : width, across ? height : height * (1 - tile.ratio)),
  ];
}

/** The widgets as a column shows them: the tree read in order, first before second. */
export function columnOrder(tree: Tile, removed: WidgetId[]): WidgetId[] {
  if (typeof tree === 'string') return removed.includes(tree) ? [] : [tree];
  return [...columnOrder(tree.first, removed), ...columnOrder(tree.second, removed)];
}

function mapTiles(tile: Tile, map: (widget: WidgetId) => Tile): Tile {
  return typeof tile === 'string' ? map(tile) : {
    ...tile, first: mapTiles(tile.first, map), second: mapTiles(tile.second, map),
  };
}

function removeTile(tile: Tile, widget: WidgetId): Tile | undefined {
  if (typeof tile === 'string') return tile === widget ? undefined : tile;
  const first = removeTile(tile.first, widget);
  const second = removeTile(tile.second, widget);
  return first && second ? { ...tile, first, second } : first ?? second;
}

const hasSplit = (tile: Tile, axis: Axis, first: WidgetId, second: WidgetId): boolean =>
  typeof tile !== 'string' && (tile.axis === axis && tile.first === first && tile.second === second ||
    hasSplit(tile.first, axis, first, second) || hasSplit(tile.second, axis, first, second));

/** Moves `widget` next to `target`, or swaps the two. A widget that is not in the tree yet is added. */
export function placeTile(tree: Tile, widget: WidgetId, target: WidgetId, edge: TileEdge): Tile {
  if (edge === 'center')
    return mapTiles(tree, (id) => id === widget ? target : id === target ? widget : id);
  const without = removeTile(tree, widget);
  if (!without) return tree;
  const axis = edge === 'left' || edge === 'right' ? 'x' : 'y';
  const first = edge === 'left' || edge === 'top' ? widget : target;
  const second = first === widget ? target : widget;
  if (hasSplit(tree, axis, first, second)) return tree;
  return mapTiles(without, (id) => id === target ? { axis, ratio: 0.5, first, second } : id);
}

/** Changes the split at `path`: a string of `0` (first) and `1` (second) from the root. */
function changeSplit(tree: Tile, path: string, change: (split: Split) => Split): Tile {
  if (typeof tree === 'string') return tree;
  if (!path) return change(tree);
  const key = path[0] === '0' ? 'first' : 'second';
  return { ...tree, [key]: changeSplit(tree[key], path.slice(1), change) };
}

export function resizeTiles(tree: Tile, resize: TileResize): Tile {
  return changeSplit(tree, resize.path, (split) => ({ ...split, [resize.compact ? 'compactRatio' : 'ratio']: resize.ratio }));
}

/** The two sides of a split trade places. The ratios stay with the place. */
export const swapSides = (tree: Tile, path: string) =>
  changeSplit(tree, path, (split) => ({ ...split, first: split.second, second: split.first }));

export const turnSplit = (tree: Tile, path: string) =>
  changeSplit(tree, path, (split) => ({ ...split, axis: split.axis === 'x' ? 'y' : 'x', ratio: 0.5 }));

type VisibleTile = WidgetId | {
  split: Split; path: string; first: VisibleTile; second: VisibleTile;
};

function visible(tile: Tile, collapsed: WidgetId[], path = ''): VisibleTile | undefined {
  if (typeof tile === 'string') return collapsed.includes(tile) ? undefined : tile;
  const first = visible(tile.first, collapsed, path + '0');
  const second = visible(tile.second, collapsed, path + '1');
  return first && second ? { split: tile, path, first, second } : first ?? second;
}

/** The split on screen that puts `widget` beside its neighbour. None when it is alone. */
export function neighbourSplit(tree: Tile, hidden: WidgetId[], widget: WidgetId) {
  let found: { path: string; axis: Axis; first: Tile; second: Tile } | undefined;
  function walk(tile: VisibleTile): boolean {
    if (typeof tile === 'string') return tile === widget;
    const inside = walk(tile.first) || walk(tile.second);
    // The deepest split that holds the widget is reached first.
    if (inside) found ??= { path: tile.path, axis: tile.split.axis, first: tile.split.first, second: tile.split.second };
    return inside;
  }
  const root = visible(tree, hidden);
  if (root) walk(root);
  return found;
}

function minimumWidth(tile: VisibleTile, min: MinimumOf): number {
  if (typeof tile === 'string') return min(tile).width;
  const first = minimumWidth(tile.first, min);
  const second = minimumWidth(tile.second, min);
  return tile.split.axis === 'x' ? first + second + gap : Math.max(first, second);
}

/** Whether two tiles fit beside each other in `width`, with nothing of them hidden. */
export function canSplitSideBySide(first: Tile, second: Tile, width: number, min: MinimumOf, hidden: WidgetId[] = []) {
  const sides = [visible(first, hidden), visible(second, hidden)];
  return width >= sides.reduce((sum, side) => sum + (side ? minimumWidth(side, min) : 0), gap);
}

export function clampTileRatio(ratio: number, min: number, max: number) {
  return Math.min(max, Math.max(min, ratio));
}

function limits(span: number, first: number, second: number) {
  return span >= first + second ? { min: first / span, max: 1 - second / span } : { min: 0.5, max: 0.5 };
}

export function layoutTiles(tree: Tile, collapsed: WidgetId[], size: Size, min: MinimumOf, resize?: TileResize) {
  const tiles = new Map<WidgetId, TileRect>();
  const dividers: Divider[] = [];
  const root = visible(resize ? resizeTiles(tree, resize) : tree, collapsed);

  function splitMetrics(tile: Exclude<VisibleTile, WidgetId>, width: number) {
    const first = minimumWidth(tile.first, min);
    const second = minimumWidth(tile.second, min);
    const compact = tile.split.axis === 'x' && width < first + second + gap;
    const axis = compact ? 'y' : tile.split.axis;
    const range = limits(Math.max(0, width - gap), first, second);
    const horizontal = clampTileRatio(tile.split.ratio, range.min, range.max) * (width - gap);
    return { compact, axis, horizontal };
  }

  function minimumHeight(tile: VisibleTile, width: number): number {
    if (typeof tile === 'string') return min(tile).height;
    const { axis, horizontal } = splitMetrics(tile, width);
    if (axis === 'y') return minimumHeight(tile.first, width) + gap + minimumHeight(tile.second, width);
    return Math.max(minimumHeight(tile.first, horizontal), minimumHeight(tile.second, width - horizontal - gap));
  }

  const minHeight = root ? minimumHeight(root, size.width) : 0;

  function place(tile: VisibleTile, rect: TileRect) {
    if (typeof tile === 'string') {
      tiles.set(tile, rect);
      return;
    }
    const { compact, axis } = splitMetrics(tile, rect.width);
    const across = axis === 'x';
    const span = (across ? rect.width : rect.height) - gap;
    const range = across
      ? limits(span, minimumWidth(tile.first, min), minimumWidth(tile.second, min))
      : limits(span, minimumHeight(tile.first, rect.width), minimumHeight(tile.second, rect.width));
    const ratio = clampTileRatio(compact ? tile.split.compactRatio ?? 0.5 : tile.split.ratio, range.min, range.max);
    // Whole pixels, or everything inside is blurred.
    const cut = Math.round(span * ratio);
    const rest = span - cut;
    const boundary = (across ? rect.left : rect.top) + cut;
    dividers.push({ path: tile.path, axis, compact, ratio, min: range.min, max: range.max, span, rect: across
      ? { ...rect, left: boundary, width: gap }
      : { ...rect, top: boundary, height: gap },
    });
    place(tile.first, across ? { ...rect, width: cut } : { ...rect, height: cut });
    place(tile.second, across
      ? { ...rect, left: boundary + gap, width: rest }
      : { ...rect, top: boundary + gap, height: rest });
  }

  if (root && size.width > 0)
    place(root, { left: 0, top: 0, width: size.width, height: Math.max(minHeight, size.height) });
  return { tiles, dividers, minHeight };
}
