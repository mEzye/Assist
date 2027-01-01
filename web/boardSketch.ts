// One board drawn once to a bitmap: its card, the tiles of its mosaic in their real proportions and a small
// sketch of each widget. The strip above the switcher then shows these pixels as dots.
import { HOME_BOARD } from '../shared/homeBoard';
import { readPlace } from '../shared/place';
import { isSingleWidget, singleWidgets } from '../shared/widgets';
import type { PlacedWidget, WidgetTemplate } from '../shared/widgets';
import { cardHeight, cardWidth } from './boardStripSize';
import { dateKey, dayMinutes, lanesFor } from './model';
import type { Board, Note, Task } from './model';
import { noteExcerpt } from './notePresentation';
import { shownTasks } from './selection';
import { layoutTiles, readTiles } from './tiles';
import { notesOfDay, tasksOfDay } from './widgets/daily/day';
import { mediaUrl } from './widgets/images';
import { describeWidget } from './widgets/registry';
import { idList } from './widgets/useBoardWidgets';

/** What `GET /api/board-covers` tells about the widgets, by widget id. */
export type BoardCovers = {
  /** The small picture ids of each picture widget. */
  covers: Record<string, string[]>;
  /** The text length of the first entries of each widget. */
  entries: Record<string, number[]>;
};

/** What the boards are drawn from. */
export type BoardContents = BoardCovers & {
  widgets: PlacedWidget[];
  templates: WidgetTemplate[];
  /** Tasks and notes of all boards. */
  tasks: Task[];
  notes: Note[];
};

type Kind = 'timeline' | 'rows' | 'weather' | 'cards' | 'covers' | 'empty';
/** The mark before a row: a colour of its own, an open check or a done one. */
const enum Mark { Icon, Open, Done }
/**
 * A tile in the units of the card. `items` are the few numbers its picture depends on, so that a card is drawn
 * again only when it would look different:
 * timeline - start, end and lane of each task, in minutes; rows - length of both lines and the mark of each row;
 * cards - lines of text of each card; weather - 1 by day, 0 by night, nothing without a place.
 */
type SketchTile = {
  kind: Kind; x: number; y: number; width: number; height: number;
  covers: string[]; items: number[];
  /** Of a timeline: the minutes its sides stand for and, if it is between them, the time now. */
  hours?: [number, number]; now?: number;
};
export type Sketch = { id: string; tiles: SketchTile[] };

/** At least this much of the day is on a timeline card. */
const leastSpan = 6 * 60;
/** The day of a timeline without tasks. */
const emptyDay: [number, number] = [8 * 60, 20 * 60];

/** The hours around the tasks of the day, so that a short task is still seen. */
function hoursOf(tasks: Task[]): [number, number] {
  if (!tasks.length) return emptyDay;
  const first = Math.min(...tasks.map((task) => task.start!));
  const last = Math.max(...tasks.map((task) => task.end ?? task.start! + 30));
  const from = Math.max(0, Math.floor((first - 30) / 60) * 60);
  const to = Math.min(24 * 60, Math.max(Math.ceil((last + 30) / 60) * 60, from + leastSpan));
  return [Math.min(from, to - leastSpan), to];
}
/** More than a tile has room for. */
const mostRows = 8;
const mostEvents = 12;

/** The length of a line of text in ten steps, so that a letter more does not redraw the card. */
const step = (length: number) => Math.ceil(Math.min(length, 40) / 4);

function contentOf(
  item: Board, kind: string, widget: PlacedWidget | undefined, template: WidgetTemplate | undefined,
  contents: BoardContents, now: Date,
): Pick<SketchTile, 'kind' | 'items' | 'hours' | 'now'> {
  const { tasks, notes, entries } = contents;
  const today = dateKey(now);
  const noteRows = (list: Note[]) => list.slice(0, mostRows)
    .flatMap((note) => [step(note.title.length), step(noteExcerpt(note).length), Mark.Icon]);

  if (kind === 'timeline') {
    const shown = shownTasks(tasks, item.id, today, today).filter((task) => task.date === today && task.start !== null);
    const minutes = Math.floor(dayMinutes(now) / 15) * 15;
    const hours = hoursOf(shown);
    return {
      kind,
      hours,
      items: lanesFor(shown).slice(0, mostEvents)
        .flatMap(({ cards: [task], lane }) => [task.start!, task.end ?? task.start!, lane]),
      now: minutes >= hours[0] && minutes <= hours[1] ? minutes : undefined,
    };
  }
  if (kind === 'notes') {
    const own = notes.filter((note) => item.id === HOME_BOARD || note.boardId === item.id);
    return { kind: 'rows', items: noteRows(own) };
  }
  if (kind === 'dayNotes')
    return { kind: 'rows', items: noteRows(notesOfDay(tasks, notes, today).map(({ note }) => note)) };
  // The second line of a task stands for its time.
  if (kind === 'today')
    return {
      kind: 'rows',
      items: tasksOfDay(tasks, today).slice(0, mostRows)
        .flatMap((task) => [step(task.title.length), 2, task.done ? Mark.Done : Mark.Open]),
    };
  if (kind === 'weather')
    return {
      kind,
      // The sun or the moon by the hour: the weather itself is not known here.
      items: readPlace(widget?.settings.place) ? [Number(now.getHours() >= 6 && now.getHours() < 18)] : [],
    };

  const lengths = (widget && entries[widget.id]) || [];
  const fields = Object.values(template?.fields ?? {});
  // As `TemplateWidget` draws it: covers, cards of words or rows.
  if (template?.view.type === 'grid')
    return fields.includes('image')
      ? { kind: 'covers', items: [] }
      : { kind: 'cards', items: lengths.map((length) => Math.max(1, Math.min(4, Math.ceil(length / 25)))) };
  if (template?.view.type === 'list')
    return { kind: 'rows', items: lengths.slice(0, mostRows).flatMap((length) => [step(length), 0, Mark.Icon]) };
  return { kind: 'empty', items: [] };
}

/** A board of a usual desktop shape; the card is this, scaled down. */
const board = { width: 1200, height: 720 };
/** The gap `layoutTiles` leaves between tiles, and the one the card shows. */
const boardGap = 10;
const cardGap = 4;
const inset = 6;

export function describeBoard(item: Board, contents: BoardContents): Sketch {
  const { widgets, templates, covers } = contents;
  const now = new Date();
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
      // Both edges are placed from the same grid, so every gap comes out equally wide.
      const x = inset + tile.left * scaleX;
      const y = inset + tile.top * scaleY;
      return {
        ...contentOf(item, widget?.template ?? id, widget, template, contents, now),
        x,
        y,
        width: inset + (tile.left + tile.width + boardGap) * scaleX - cardGap - x,
        height: inset + (tile.top + tile.height + boardGap) * scaleY - cardGap - y,
        covers: covers[id] ?? [],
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

/** A row per thing: its mark and its one or two lines. */
function rows({ box }: Painter, width: number, height: number, items: number[]) {
  const icons = ['task-purple-edge', 'task-blue-edge', 'task-green-edge'] as const;
  const line = (length: number) => (width - 29) * (0.2 + 0.08 * length);
  for (let i = 0; i * 3 < items.length && i * 15 + 8 < height; i++) {
    const [first, second, mark] = items.slice(i * 3, i * 3 + 3);
    const y = 8 + i * 15;
    if (mark === Mark.Icon) box(7, y, 8, 8, 2, icons[i % 3], 0.65);
    else if (mark === Mark.Done) box(7, y, 8, 8, 2, 'success-fill');
    else box(7, y, 8, 8, 2, 'ink', 0.19);
    box(20, y, line(first), 2.6, 1, 'ink', 0.5);
    if (second) box(20, y + 5, line(second), 2, 1, 'ink', 0.19);
  }
}

type Draw = (painter: Painter, tile: SketchTile, loaded: () => void) => void;

const sketches: Record<Kind, Draw> = {
  // Hour lines, the tasks of today and the line of now.
  timeline({ box }, { width, height, items, hours: [from, to] = emptyDay, now }) {
    const across = (minutes: number) => (minutes - from) / (to - from) * width;
    const between = to - from > 8 * 60 ? 120 : 60;
    for (let hour = from + between; hour < to; hour += between) box(across(hour), 0, 0.6, height, 0, 'ink', 0.09);
    const colours = ['task-blue-edge', 'task-green-edge', 'task-purple-edge'] as const;
    const lanes = items.reduce((most, value, i) => i % 3 === 2 ? Math.max(most, value + 1) : most, 3);
    const down = height / 100;
    const apart = Math.min(22, 72 / lanes);
    for (let i = 0; i < items.length; i += 3) {
      const [start, end, lane] = items.slice(i, i + 3);
      const left = across(start);
      // A point in time has no length of its own.
      box(left, (16 + lane * apart) * down, Math.max(5, across(end) - left - 1), apart * 0.64 * down, 3,
        colours[(i / 3) % 3], 0.6);
    }
    if (now !== undefined) box(across(now), 0, 1.6, height, 0, 'accent-line');
  },
  rows: (painter, { width, height, items }) => rows(painter, width, height, items),
  // The sun or the moon, the temperature and the next days.
  weather({ context, box, colours }, { width, items: [day] }) {
    if (day === undefined) return;
    // The theme has no colour for the sun.
    context.globalAlpha = 1;
    context.fillStyle = day ? '#f0c15a' : colours['accent-line'];
    context.beginPath();
    context.arc(width / 2, 22, 8, 0, 7);
    context.fill();
    // The moon is the same circle with a bite out of it.
    if (!day) {
      context.fillStyle = colours.paper;
      context.beginPath();
      context.arc(width / 2 + 4, 19, 6.5, 0, 7);
      context.fill();
    }
    box(width / 2 - 9, 38, 18, 5, 2, 'ink', 0.56);
    for (const y of [54, 65, 76]) {
      box(7, y, 8, 2.4, 1, 'ink', 0.27);
      box(width - 15, y, 8, 2.4, 1, 'ink', 0.5);
    }
  },
  // Cards side by side, each as tall as its text.
  cards({ box }, { width, height, items }) {
    const columns = Math.max(1, Math.min(3, Math.floor(width / 50)));
    const wide = (width - 6 * (columns + 1)) / columns;
    const tops = Array<number>(columns).fill(6);
    items.forEach((lines, i) => {
      const column = i % columns;
      const left = 6 + column * (wide + 6);
      const top = tops[column];
      if (top >= height) return;
      box(left, top, wide, 12 + lines * 6, 4, 'accent-soft');
      for (let line = 0; line < lines; line++)
        box(left + 6, top + 7 + line * 6, Math.max(0, wide - (line && line === lines - 1 ? 22 : 14)), 2.6 - (line ? 0.2 : 0), 1,
          'ink', line ? 0.25 : 0.5);
      tops[column] += 18 + lines * 6;
    });
  },
  // The first pictures side by side; one faint place while there are none.
  covers({ context, box }, tile, loaded) {
    const { width, height, covers } = tile;
    // Room for as many upright pictures as fit, so that a single one does not fill the tile.
    const places = Math.max(covers.length, Math.min(4, Math.round(width / (height * 2 / 3))), 1);
    const each = width / places;
    if (!covers.length) return box(0, 0, each, height, 0, 'ink', 0.08);
    covers.forEach((file, i) => {
      const image = cover(file, loaded);
      const x = i * each + (i ? 1 : 0);
      const space = each - (i ? 1 : 0);
      if (!image) return box(x, 0, space, height, 0, 'ink', 0.1);
      const scale = Math.max(each / image.width, height / image.height);
      context.save();
      context.globalAlpha = 1;
      context.beginPath();
      context.rect(x, 0, space, height);
      context.clip();
      context.drawImage(image, i * each + (each - image.width * scale) / 2, (height - image.height * scale) / 2,
        image.width * scale, image.height * scale);
      context.restore();
    });
  },
  empty() {},
};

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
    sketches[tile.kind](painter, { ...tile, width, height }, loaded);
    context.restore();
  }
  return context.getImageData(0, 0, canvas.width, canvas.height);
}
