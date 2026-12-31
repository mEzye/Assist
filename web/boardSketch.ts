// One board drawn once to a bitmap: its card, the tiles of its mosaic in their real proportions and a small
// sketch of each widget. The strip above the switcher then shows these pixels as dots.
import { isSingleWidget, singleWidgets } from '../shared/widgets';
import type { PlacedWidget, WidgetTemplate } from '../shared/widgets';
import type { Board } from './model';
import { layoutTiles, readTiles } from './tiles';
import { mediaUrl } from './widgets/images';
import { describeWidget } from './widgets/registry';
import { idList } from './widgets/useBoardWidgets';

export const cardWidth = 176;
export const cardHeight = 112;

/** The small picture ids of each picture widget, by widget id. */
export type BoardCovers = Record<string, string[]>;

type Kind = 'timeline' | 'notes' | 'tasks' | 'weather' | 'ideas' | 'covers' | 'plain';
/** A tile in the units of the card. */
type SketchTile = { kind: Kind; x: number; y: number; width: number; height: number; covers: string[] };
export type Sketch = { id: string; tiles: SketchTile[] };

/** A board of a usual desktop shape; the card is this, scaled down. */
const board = { width: 1200, height: 720 };
/** The gap `layoutTiles` leaves between tiles, and the one the card shows. */
const boardGap = 10;
const cardGap = 4;
const inset = 6;

const builtin: Record<string, Kind> = {
  timeline: 'timeline', notes: 'notes', dayNotes: 'notes', today: 'tasks', weather: 'weather', ideas: 'ideas',
};

export function describeBoard(
  item: Board, widgets: PlacedWidget[], templates: WidgetTemplate[], covers: BoardCovers,
): Sketch {
  const placed = widgets.filter((widget) => widget.boardId === item.id);
  const ids = [...singleWidgets, ...placed.map((widget) => widget.id)];
  const hidden = [
    ...idList(item.layout?.removedWidgets).filter(isSingleWidget),
    ...idList(item.layout?.collapsed),
  ];
  const describe = (id: string) => describeWidget(id, placed, templates);
  const { tiles, minHeight } = layoutTiles(readTiles(item.layout, ids), hidden, board, (id) => describe(id).min);
  const scaleX = (cardWidth - 2 * inset + cardGap) / (board.width + boardGap);
  const scaleY = (cardHeight - 2 * inset + cardGap) / (Math.max(board.height, minHeight) + boardGap);

  return {
    id: item.id,
    tiles: Array.from(tiles, ([id, tile]) => {
      const { widget, template } = describe(id);
      const pictures = covers[id] ?? [];
      const fields = Object.values(template?.fields ?? {});
      const kind: Kind = builtin[widget?.template ?? id]
        ?? (fields.includes('image') ? 'covers' : template?.view.type === 'list' ? 'notes' : 'plain');
      // Both edges are placed from the same grid, so every gap comes out equally wide.
      const x = inset + tile.left * scaleX;
      const y = inset + tile.top * scaleY;
      return {
        kind,
        x,
        y,
        width: inset + (tile.left + tile.width + boardGap) * scaleX - cardGap - x,
        height: inset + (tile.top + tile.height + boardGap) * scaleY - cardGap - y,
        covers: pictures,
      };
    }),
  };
}

const tokens = [
  'paper', 'ink', 'accent-line', 'accent-soft', 'success-fill',
  'task-blue-edge', 'task-green-edge', 'task-purple-edge',
] as const;
type Colours = Record<(typeof tokens)[number], string>;

/** The theme as it is now: a canvas cannot read `var(--…)` itself. */
function themeColours() {
  const style = getComputedStyle(document.documentElement);
  return Object.fromEntries(tokens.map((token) => [token, style.getPropertyValue('--' + token).trim()])) as Colours;
}

/** Loaded covers, kept while the page lives. */
const images = new Map<string, HTMLImageElement>();

/** A picture that is not here yet calls `loaded` when it arrives, so the card can be drawn again. */
function cover(file: string, loaded: () => void) {
  let image = images.get(file);
  if (!image) {
    image = new Image();
    images.set(file, image);
    image.src = mediaUrl(file);
  }
  if (image.complete) return image.naturalWidth ? image : undefined;
  image.onload = loaded;
}

type Painter = {
  context: CanvasRenderingContext2D;
  colours: Colours;
  /** A rounded rectangle of a theme colour, `strength` of it over what is there. */
  box: (x: number, y: number, width: number, height: number, radius: number, colour: keyof Colours, strength?: number) => void;
};

/** A row per line of text: an icon (or a task's check) and two lines. */
function rows({ box }: Painter, width: number, height: number, tasks: boolean) {
  const icons = ['task-purple-edge', 'task-blue-edge', 'task-green-edge'] as const;
  for (let i = 0; i * 15 + 8 < height; i++) {
    const y = 8 + i * 15;
    if (!tasks) box(7, y, 8, 8, 2, icons[i % 3], 0.65);
    else if (i === 1) box(7, y, 8, 8, 2, 'success-fill');
    else box(7, y, 8, 8, 2, 'ink', 0.19);
    box(20, y, (width - 29) * [0.8, 0.55, 0.9, 0.65, 0.75][i % 5], 2.6, 1, 'ink', 0.5);
    box(20, y + 5, (width - 29) * [0.5, 0.7, 0.4, 0.6, 0.45][i % 5], 2, 1, 'ink', 0.19);
  }
}

const sketches: Record<Exclude<Kind, 'covers'>, (painter: Painter, width: number, height: number) => void> = {
  // Hours, a few events and the line of now.
  timeline({ box }, width, height) {
    for (let x = 14; x < width; x += 18) box(x, 0, 0.6, height, 0, 'ink', 0.09);
    const x = width / 118;
    const y = height / 100;
    box(10 * x, 16 * y, 34 * x, 14 * y, 3, 'task-blue-edge', 0.6);
    box(52 * x, 38 * y, 46 * x, 14 * y, 3, 'task-green-edge', 0.6);
    box(70 * x, 60 * y, 34 * x, 14 * y, 3, 'task-purple-edge', 0.6);
    box(width * 0.42, 0, 1.6, height, 0, 'accent-line');
  },
  notes: (painter, width, height) => rows(painter, width, height, false),
  tasks: (painter, width, height) => rows(painter, width, height, true),
  // The sun, the temperature and the next days.
  weather({ context, box }, width) {
    // The theme has no colour for the sun.
    context.globalAlpha = 1;
    context.fillStyle = '#f0c15a';
    context.beginPath();
    context.arc(width / 2, 22, 8, 0, 7);
    context.fill();
    box(width / 2 - 9, 38, 18, 5, 2, 'ink', 0.56);
    for (const y of [54, 65, 76]) {
      box(7, y, 8, 2.4, 1, 'ink', 0.27);
      box(width - 15, y, 8, 2.4, 1, 'ink', 0.5);
    }
  },
  ideas({ box }, width, height) {
    const x = width / 164;
    const y = height / 100;
    const cards = [[6, 6, 46, 34], [58, 6, 46, 50], [110, 6, 46, 26], [6, 46, 46, 46], [58, 62, 46, 30], [110, 38, 46, 46]];
    for (const [left, top, w, h] of cards) {
      box(left * x, top * y, w * x, h * y, 4, 'accent-soft');
      box(left * x + 6, top * y + 7, Math.max(0, w * x - 14), 2.6, 1, 'ink', 0.5);
      box(left * x + 6, top * y + 13, Math.max(0, w * x - 22), 2.4, 1, 'ink', 0.25);
    }
  },
  plain({ box }, width, height) {
    for (let i = 0; i * 11 + 10 < height; i++)
      box(7, 8 + i * 11, (width - 14) * [0.9, 0.65, 0.8, 0.45][i % 4], 3, 1.5, 'ink', 0.19);
  },
};

/** The first pictures side by side, or their empty places while there are none. */
function covers(painter: Painter, tile: SketchTile, loaded: () => void) {
  const { context, box } = painter;
  const { width, height } = tile;
  const count = tile.covers.length || 4;
  const each = width / count;
  for (let i = 0; i < count; i++) {
    const image = tile.covers[i] ? cover(tile.covers[i], loaded) : undefined;
    const x = i * each + (i ? 1 : 0);
    const space = each - (i ? 1 : 0);
    if (!image) {
      box(x, 0, space, height, 0, 'ink', i % 2 ? 0.08 : 0.12);
      continue;
    }
    const scale = Math.max(each / image.width, height / image.height);
    context.save();
    context.globalAlpha = 1;
    context.beginPath();
    context.rect(x, 0, space, height);
    context.clip();
    context.drawImage(image, i * each + (each - image.width * scale) / 2, (height - image.height * scale) / 2,
      image.width * scale, image.height * scale);
    context.restore();
  }
}

/** The pixels of the card, `scale` device pixels to one of its units. */
export function drawCard(sketch: Sketch, scale: number, loaded: () => void): ImageData {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(cardWidth * scale);
  canvas.height = Math.round(cardHeight * scale);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.scale(scale, scale);
  const colours = themeColours();
  const painter: Painter = {
    context,
    colours,
    box(x, y, width, height, radius, colour, strength = 1) {
      context.globalAlpha = strength;
      context.fillStyle = colours[colour];
      context.beginPath();
      context.roundRect(x, y, Math.max(0, width), Math.max(0, height), radius);
      context.fill();
    },
  };
  // Opaque: the neighbouring boards and the page never show through a card.
  painter.box(0, 0, cardWidth, cardHeight, 13, 'paper');
  painter.box(0, 0, cardWidth, cardHeight, 13, 'ink', 0.015);
  context.globalAlpha = 0.12;
  context.strokeStyle = colours.ink;
  context.beginPath();
  context.roundRect(0.5, 0.5, cardWidth - 1, cardHeight - 1, 12.5);
  context.stroke();
  // Whole device pixels keep the edges of the tiles crisp.
  const snap = (value: number) => Math.round(value * scale) / scale;
  for (const tile of sketch.tiles) {
    const x = snap(tile.x);
    const y = snap(tile.y);
    const width = snap(tile.x + tile.width) - x;
    const height = snap(tile.y + tile.height) - y;
    context.save();
    context.beginPath();
    context.roundRect(x, y, width, height, 6);
    context.clip();
    painter.box(x, y, width, height, 0, 'ink', 0.055);
    context.translate(x, y);
    if (tile.kind === 'covers') covers(painter, { ...tile, width, height }, loaded);
    else sketches[tile.kind](painter, width, height);
    context.restore();
  }
  return context.getImageData(0, 0, canvas.width, canvas.height);
}
