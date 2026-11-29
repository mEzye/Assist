const widgetIds = ['timeline', 'notes'] as const;
export type WidgetId = (typeof widgetIds)[number];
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

const gap = 10;
const minimums: Record<WidgetId, Size> = {
  timeline: { width: 252, height: 164 },
  notes: { width: 188, height: 124 },
};

export function isWidgetId(value: unknown): value is WidgetId {
  return widgetIds.some((id) => id === value);
}

export function readTiles(layout?: Record<string, unknown>): Tile {
  const seen = new Set<WidgetId>();

  function read(value: unknown, depth = 0): Tile | undefined {
    if (isWidgetId(value) && !seen.has(value)) {
      seen.add(value);
      return value;
    }
    if (!value || typeof value !== 'object' || depth >= widgetIds.length) return;
    const { axis, ratio, compactRatio, first, second } = value as Partial<Split>;
    if ((axis !== 'x' && axis !== 'y') || typeof ratio !== 'number' || !Number.isFinite(ratio)) return;
    const a = read(first, depth + 1);
    const b = read(second, depth + 1);
    if (!a || !b) return;
    return { axis, ratio, compactRatio: Number.isFinite(compactRatio) ? compactRatio : undefined, first: a, second: b };
  }

  const saved = read(layout?.tiles);
  if (saved && seen.size === widgetIds.length) return saved;
  return layout?.notesFirst
    ? { axis: 'x', ratio: 0.25, compactRatio: 0.4, first: 'notes', second: 'timeline' }
    : { axis: 'x', ratio: 0.75, compactRatio: 0.6, first: 'timeline', second: 'notes' };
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

export function placeTile(tree: Tile, widget: WidgetId, target: WidgetId, edge: TileEdge): Tile {
  if (edge === 'center')
    return mapTiles(tree, (id) => id === widget ? target : id === target ? widget : id);
  const without = removeTile(tree, widget);
  if (!without) return tree;
  const axis = edge === 'left' || edge === 'right' ? 'x' : 'y';
  const first = edge === 'left' || edge === 'top' ? widget : target;
  const second = first === widget ? target : widget;
  if (typeof tree !== 'string' && tree.axis === axis && tree.first === first && tree.second === second)
    return tree;
  return mapTiles(without, (id) => id === target ? { axis, ratio: 0.5, first, second } : id);
}

export function resizeTiles(tree: Tile, resize: TileResize, path = ''): Tile {
  if (typeof tree === 'string') return tree;
  if (path === resize.path)
    return { ...tree, [resize.compact ? 'compactRatio' : 'ratio']: resize.ratio };
  const key = resize.path[path.length] === '0' ? 'first' : 'second';
  return { ...tree, [key]: resizeTiles(tree[key], resize, path + (key === 'first' ? '0' : '1')) };
}

type VisibleTile = WidgetId | {
  split: Split; path: string; first: VisibleTile; second: VisibleTile;
};

function visible(tile: Tile, collapsed: WidgetId[], path = ''): VisibleTile | undefined {
  if (typeof tile === 'string') return collapsed.includes(tile) ? undefined : tile;
  const first = visible(tile.first, collapsed, path + '0');
  const second = visible(tile.second, collapsed, path + '1');
  return first && second ? { split: tile, path, first, second } : first ?? second;
}

function minimumWidth(tile: VisibleTile): number {
  if (typeof tile === 'string') return minimums[tile].width;
  const first = minimumWidth(tile.first);
  const second = minimumWidth(tile.second);
  return tile.split.axis === 'x' ? first + second + gap : Math.max(first, second);
}

export function canSplitSideBySide(first: WidgetId, second: WidgetId, width: number) {
  return width >= minimums[first].width + minimums[second].width + gap;
}

export function clampTileRatio(ratio: number, min: number, max: number) {
  return Math.min(max, Math.max(min, ratio));
}

function limits(span: number, first: number, second: number) {
  return span >= first + second ? { min: first / span, max: 1 - second / span } : { min: 0.5, max: 0.5 };
}

function splitMetrics(tile: Exclude<VisibleTile, WidgetId>, width: number) {
  const first = minimumWidth(tile.first);
  const second = minimumWidth(tile.second);
  const compact = tile.split.axis === 'x' && width < first + second + gap;
  const axis = compact ? 'y' : tile.split.axis;
  const range = limits(Math.max(0, width - gap), first, second);
  const horizontal = clampTileRatio(tile.split.ratio, range.min, range.max) * (width - gap);
  return { compact, axis, horizontal };
}

function minimumHeight(tile: VisibleTile, width: number): number {
  if (typeof tile === 'string') return minimums[tile].height;
  const { axis, horizontal } = splitMetrics(tile, width);
  if (axis === 'y') return minimumHeight(tile.first, width) + gap + minimumHeight(tile.second, width);
  return Math.max(minimumHeight(tile.first, horizontal), minimumHeight(tile.second, width - horizontal - gap));
}

export function layoutTiles(tree: Tile, collapsed: WidgetId[], size: Size, resize?: TileResize) {
  const tiles = new Map<WidgetId, TileRect>();
  const dividers: Divider[] = [];
  const root = visible(resize ? resizeTiles(tree, resize) : tree, collapsed);
  const minHeight = root ? minimumHeight(root, size.width) : 0;

  function place(tile: VisibleTile, rect: TileRect) {
    if (typeof tile === 'string') {
      tiles.set(tile, rect);
      return;
    }
    const { compact, axis } = splitMetrics(tile, rect.width);
    const across = axis === 'x';
    const span = (across ? rect.width : rect.height) - gap;
    const { min, max } = across
      ? limits(span, minimumWidth(tile.first), minimumWidth(tile.second))
      : limits(span, minimumHeight(tile.first, rect.width), minimumHeight(tile.second, rect.width));
    const ratio = clampTileRatio(compact ? tile.split.compactRatio ?? 0.5 : tile.split.ratio, min, max);
    const cut = span * ratio;
    const rest = span - cut;
    const boundary = (across ? rect.left : rect.top) + cut;
    dividers.push({ path: tile.path, axis, compact, ratio, min, max, span, rect: across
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
