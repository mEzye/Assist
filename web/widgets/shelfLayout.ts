// Where pictures stand on the shelves of a widget of a given size.
import { coverBox } from './layout';

export type ShelfEntry = { key: string; name: string; done?: boolean; width?: number; height?: number };

export type Place = {
  x: number;
  y: number;
  w: number;
  h: number;
  spine?: boolean;
  open?: boolean;
  /** Of a spine: how wide it is closed and open. */
  widths?: [closed: number, open: number];
  /** The size of the name on a spine. */
  font?: number;
};

export type Shelves = {
  places: Map<string, Place>;
  /** The top of every plank. */
  lines: number[];
  /** Where the heading of the watched ones stands. */
  label?: { x: number; y: number };
  height: number;
};

/** The space between covers side by side, and between spines. */
const gap = 14;
export const thin = 4;

let pen: CanvasRenderingContext2D | null;
function textWidth(text: string) {
  pen ??= document.createElement('canvas').getContext('2d');
  if (!pen) return text.length * 7;
  pen.font = '620 12.5px Inter, "Segoe UI", sans-serif';
  return pen.measureText(text).width;
}

/** The largest covers with which all `n` are in view. */
function fit(W: number, H: number, n: number, ratio: number, under: number, max: number) {
  let best = { w: 0, cols: 1, rows: 1 };
  for (let rows = 1; rows <= n; rows++) {
    const cols = Math.ceil(n / rows);
    const w = Math.min((W - gap * (cols - 1)) / cols, ((H - 6 * (rows - 1)) / rows - under) * ratio, max);
    if (w > best.w + 0.5) best = { w, cols, rows };
  }
  return best;
}

/** Room for the name under a cover: one line or two. */
const roomUnder = (list: ShelfEntry[], w: number) => list.some((item) => textWidth(item.name) > w + 8) ? 45 : 30;

/** Covers of a good size on shelves that go on downwards. */
function downwards(list: ShelfEntry[], W: number) {
  const cols = Math.max(3, Math.round((W + 8) / 118));
  const w = (W - 6 - gap * (cols - 1)) / cols;
  return { w, cols, rows: Math.ceil(list.length / cols), under: roomUnder(list, w), down: true };
}

/** Covers with names under them; null when the names would not be readable any more. */
function faces(list: ShelfEntry[], W: number, H: number, ratio: number) {
  let under = 30, best = fit(W, H, list.length, ratio, under, 210);
  if (roomUnder(list, best.w) > under) best = fit(W, H, list.length, ratio, under = 45, 210);
  // Many of them in a widget with room: covers keep a good size and the shelves go on downwards.
  const down = downwards(list, W);
  const good = down.w >= 84 && H >= down.w / ratio + 46;
  if (best.w >= (good ? down.w * 0.9 : 78)) return { ...best, under, down: false };
  return good ? down : null;
}

/** A cover stands on the plank in the middle of its place, whatever its proportions. */
function stand(item: ShelfEntry, x: number, base: number, w: number, ratio: number): Place {
  const box = item.width && item.height ? coverBox(item.width, item.height, ratio) : { width: 100, height: 100 };
  const own = w * box.width / 100, h = w / ratio * box.height / 100;
  return { x: x + (w - own) / 2, y: base - h, w: own, h };
}

/** Books with their spines out, one of every shelf open, so that any number has a name on it. */
function spines(places: Shelves['places'], list: ShelfEntry[], x0: number, y0: number, W: number, H: number, ratio: number,
  front: string[], { max = 190, keep = true, tail = 10 } = {}) {
  const n = list.length;
  let plan: { per: number; h: number; o: number; s: number; R: number } | undefined;
  for (let R = 1; R <= n && !plan; R++) {
    const h = Math.min(H / R - tail, max, W * 0.55 / ratio);
    if (h < 74) break;
    const o = h * ratio, per = Math.ceil(n / R), s = per > 1 ? (W - o - thin * (per - 1)) / (per - 1) : 40;
    if (s >= 24) plan = { R, per, h, o, s: Math.min(s, 46) };
  }
  if (!plan) {
    const h = Math.min(max, 132), o = h * ratio, per = Math.max(2, Math.floor((W - 8 - o) / (28 + thin)) + 1);
    plan = { per, h, o, s: 28, R: Math.ceil(n / per) };
  }
  const { R, per, h, o, s } = plan, pitch = Math.max(h + tail, H / R), lines: number[] = [];
  for (let r = 0; r < R; r++) {
    const row = list.slice(r * per, r * per + per), y = y0 + pitch * (r + 1) - tail - h;
    // The last one under the pointer stays open; on a shelf of things to keep in view, the first one otherwise.
    const open = front.find((key) => row.some((item) => item.key === key)) ?? (keep ? row[0]?.key : undefined);
    let x = x0;
    for (const item of row) {
      const on = item.key === open, w = on ? o : s;
      places.set(item.key, {
        x, y, w, h, spine: true, open: on, widths: [s, o],
        font: Math.max(9.5, Math.min(13, s * 0.4, (h - 26) / textWidth(item.name) * 12)),
      });
      x += w + thin;
    }
    lines.push(y + h);
  }
  return { lines, h, full: Math.min(per, n) * (s + thin) - thin + o - s, bottom: lines[R - 1] + tail };
}

const top = 6;

/** `H` is missing where the widget is as tall as it needs, as in a column. */
export function layBooks(list: ShelfEntry[], W: number, H: number | undefined, ratio: number, front: string[]): Shelves {
  const places: Shelves['places'] = new Map();
  const n = list.length;
  const shelves = !n ? null : H === undefined ? downwards(list, W) : faces(list, W, H - top, ratio);
  if (!shelves) {
    if (!n) return { places, lines: [], height: H ?? 0 };
    const r = spines(places, list, 0, top, W, H! - top, ratio, front, { max: 240 });
    return { places, lines: r.lines, height: Math.max(H!, r.bottom) };
  }
  let { w, cols, rows, under, down } = shelves;
  const lines: number[] = [];
  if (down) {
    const row = w / ratio + under + gap;
    for (let i = 0; i < rows; i++) lines.push(top + 2 + row * i + w / ratio);
    list.forEach((item, i) => places.set(item.key, stand(item, (i % cols) * (w + gap), lines[Math.floor(i / cols)], w, ratio)));
    return { places, lines, height: Math.max(H ?? 0, top + row * rows) };
  }
  // They start at the top left, as on a real shelf. Empty room below takes one more, empty shelf.
  let planks = rows;
  const more = ((H! - top) / (rows + 1) - under - 6) * ratio;
  if (more >= w * 0.8 && more >= 78) {
    planks++;
    w = Math.min(w, more);
  }
  const pitch = (H! - top) / planks;
  const between = Math.min(24, cols > 1 ? (W - w * cols) / (cols - 1) : 0);
  for (let r = 0; r < planks; r++) lines.push(top + pitch * r + w / ratio);
  list.forEach((item, i) =>
    places.set(item.key, stand(item, (i % cols) * (w + between), lines[Math.floor(i / cols)], w, ratio)));
  return { places, lines, height: H! };
}

/** What to watch stands large with its face out, the watched ones stand as spines beside or below. */
export function layFilms(list: ShelfEntry[], W: number, H: number | undefined, ratio: number, front: string[]): Shelves {
  const places: Shelves['places'] = new Map();
  const ahead = list.filter((item) => !item.done), done = list.filter((item) => item.done);
  const n = ahead.length;
  let side = !!done.length && H !== undefined && W > H * 1.45;
  if (side && n) {
    const w = W - Math.min(W * 0.42, done.length * 30 + 70) - 26;
    if (!faces(ahead, w, H! - top, ratio) && n * 28 + 70 > w && W < 420) side = false;
  }
  const low = done.length && !side ? 138 : 0;
  const lines: number[] = [];
  let bottom = top, x = 0, tall = Math.min((H ?? 270) - top - 30, 230);
  const beside = side ? Math.min(W * (n ? 0.42 : 1), done.length * 30 + tall * 0.5) : 0;
  const width = W - beside - (side && n ? 26 : 0);
  if (n) {
    const shelves = H === undefined ? downwards(ahead, width) : faces(ahead, width, H - top - low, ratio);
    if (shelves) {
      const { w, cols, rows, under, down } = shelves;
      tall = w / ratio;
      const row = tall + under + 6;
      ahead.forEach((item, i) =>
        places.set(item.key, stand(item, (i % cols) * (w + gap), top + Math.floor(i / cols) * row + tall, w, ratio)));
      for (let r = 0; r < rows; r++) lines.push(top + r * row + tall);
      bottom = top + rows * row + (down ? 8 : 0);
      x = cols * (w + gap) + 12;
      if (rows > 1) tall = Math.min((H ?? 270) - top - 30, 230);
    } else {
      const r = spines(places, ahead, 0, top, width, Math.max(104, H! - top - low - (side ? 24 : 0)), ratio, front, { max: 230 });
      lines.push(...r.lines);
      bottom = r.bottom + (side ? 0 : 8);
      tall = Math.min(tall, r.h);
      x = r.full + 26;
    }
  }
  let end = bottom, label: Shelves['label'];
  if (done.length) {
    const rest = { keep: false, tail: 0 };
    if (side) {
      const r = spines(places, done, x, top, W - x, tall, ratio, front, { ...rest, max: tall });
      lines.push(...r.lines);
      label = { x, y: r.bottom + 10 };
      end = Math.max(r.bottom + 18, n && bottom > H! + 6 ? bottom : 0);
    } else {
      const y = Math.max(bottom + 2, H === undefined ? 0 : H - low + 4);
      label = { x: 0, y };
      const r = spines(places, done, 0, y + 22, W, low - 32, ratio, front, { ...rest, max: 106 });
      lines.push(...r.lines);
      end = r.bottom + 2;
    }
  }
  return { places, lines, label, height: H === undefined || end > H + 2 ? Math.max(H ?? 0, end) : H };
}
