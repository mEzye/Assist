// The dots of the loading screen in their own thread: while they move, the page prepares the boards behind them,
// and would stop them for up to a third of a second at a time.
import { fallMs, riseMs, shownAtLeast } from './loaderTimes';

export type LoaderCall =
  /** `still` for those who asked for less motion. */
  | { canvas: OffscreenCanvas; ratio: number; dot: string; light: string; still: boolean }
  | { phase: 'in' | 'out' }
  | { stop: true };

const FIRST_PASS = shownAtLeast + fallMs; // the first wave pass fits the shortest show
const S = 200; // canvas size, CSS px
const STEP = 5.5; // checkerboard grid pitch, CSS px
const R = 1.45; // final dot radius
const WAVE = 2600; // one loading-wave pass after the first, ms
const SPACING = 4.2; // distance between dots on the contour, CSS px
const FALL = STEP * 2.1; // how far from the edge the membrane still visibly stretches
const MARK = 'M19 43 31 19l13 24m-20-7h15';
const k = S / 44;
const ox = -9.5 * k;
const oy = -8 * k; // viewBox 9.5 8 44 44 -> canvas

type Dot = { x: number; y: number; tx: number; ty: number; w: number; r: number; edge: boolean };

const ease = (t: number) => 1 - (1 - t) ** 3;
const clamp = (t: number) => Math.min(1, Math.max(0, t));

const makeContext = (size: number) => new OffscreenCanvas(size, size).getContext('2d')!;

function drawMark(g: OffscreenCanvasRenderingContext2D, scale: number) {
  g.setTransform(k * scale, 0, 0, k * scale, ox * scale, oy * scale);
  g.lineWidth = 4.5;
  g.lineCap = g.lineJoin = 'round';
  g.stroke(new Path2D(MARK));
  g.beginPath();
  g.arc(45, 19, 3, 0, 7);
  g.fill();
}

function contour() {
  const pts: [number, number][] = [];
  // Trace the outline of the thick mark on a 4x raster, then place dots at equal arc-length steps,
  // so straight runs, diagonals and curves all get the same, gap-free spacing.
  const Q = 4;
  const W = S * Q;
  const g = makeContext(W);
  drawMark(g, Q);
  const d = g.getImageData(0, 0, W, W).data;
  const on = (x: number, y: number) => d[(y * W + x) * 4 + 3] > 127;
  const edge = new Set<number>();
  for (let y = 1; y < W - 1; y++)
    for (let x = 1; x < W - 1; x++)
      if (on(x, y) && !(on(x + 1, y) && on(x - 1, y) && on(x, y + 1) && on(x, y - 1))) edge.add(y * W + x);
  const step = SPACING * Q;
  while (edge.size) {
    // Walk one closed loop: always move to an unvisited 8-neighbour (then 2-ring as a fallback).
    const cur = edge.values().next().value as number;
    edge.delete(cur);
    let px = cur % W;
    let py = (cur / W) | 0;
    let acc = step;
    for (;;) {
      if (acc >= step) {
        pts.push([(px + 0.5) / Q, (py + 0.5) / Q]);
        acc = 0;
      }
      let next = -1;
      for (let r = 1; r <= 2 && next < 0; r++)
        for (let dy = -r; dy <= r && next < 0; dy++)
          for (let dx = -r; dx <= r; dx++) {
            const id = (py + dy) * W + px + dx;
            if (edge.has(id)) {
              next = id;
              break;
            }
          }
      if (next < 0) break;
      edge.delete(next);
      const nx = next % W;
      const ny = (next / W) | 0;
      acc += Math.hypot(nx - px, ny - py);
      px = nx;
      py = ny;
    }
  }
  return pts;
}

function buildDots(): Dot[] {
  const mask = makeContext(S);
  drawMark(mask, 1);
  const markMask = mask.getImageData(0, 0, S, S).data;
  const inMark = (x: number, y: number) => markMask[(Math.round(y) * S + Math.round(x)) * 4 + 3] > 127;
  // 1. Evenly spaced targets on the contour (drop any point closer than SPACING to one already kept).
  const targets: [number, number][] = [];
  for (const [x, y] of contour())
    if (targets.every(([a, b]) => (a - x) ** 2 + (b - y) ** 2 >= (SPACING * 0.6) ** 2)) targets.push([x, y]);
  // 2. Fixed checkerboard grid of home positions: a square grid keeping only cells where (i + j) is even.
  const grid: { x: number; y: number; used: boolean }[] = [];
  const cell = STEP / Math.SQRT2;
  for (let j = 0, y = cell / 2; y < S; j++, y += cell)
    for (let i = 0, x = cell / 2; x < S; i++, x += cell) if ((i + j) % 2 === 0) grid.push({ x, y, used: false });
  // 3. Each target is pulled from the nearest free grid dot (one dot per target): the sharp edge.
  const out: Dot[] = targets.map(([tx, ty]) => {
    let best = grid[0];
    let bd = Infinity;
    for (const g of grid)
      if (!g.used) {
        const q = (g.x - tx) ** 2 + (g.y - ty) ** 2;
        if (q < bd) {
          bd = q;
          best = g;
        }
      }
    best.used = true;
    return { x: best.x, y: best.y, tx, ty, w: 1, r: 1, edge: true };
  });
  // 4. Tension: the free dots around the edge (inside the stroke and outside it) are dragged part of the way
  //    toward the edge and fade with distance, so the membrane reads as stretched, not flat.
  for (const g of grid) {
    if (g.used) continue;
    let bd = Infinity;
    let tx = 0;
    let ty = 0;
    for (const [cx, cy] of targets) {
      const q = (g.x - cx) ** 2 + (g.y - cy) ** 2;
      if (q < bd) {
        bd = q;
        tx = cx;
        ty = cy;
      }
    }
    const d = Math.sqrt(bd);
    const f = 1 - d / FALL;
    if (f <= 0) continue;
    const inside = inMark(g.x, g.y);
    const pull = (inside ? 0.6 : 0.45) * f;
    const w = (inside ? 0.9 : 0.65) * f;
    if (w < 0.18) continue; // no barely-visible specks: they only read as blur
    out.push({ x: g.x, y: g.y, tx: g.x + (tx - g.x) * pull, ty: g.y + (ty - g.y) * pull, w, r: 0.7 + 0.25 * f, edge: false });
  }
  return out;
}

const list = buildDots();
let frame = 0;

/** Starts the dots on a canvas and returns what tells them the phase. */
function start({ canvas, ratio, dot, light, still }: Extract<LoaderCall, { canvas: OffscreenCanvas }>) {
  canvas.width = canvas.height = Math.round(S * ratio);
  const g = canvas.getContext('2d')!;
  g.scale(ratio, ratio);
  const shown = performance.now(); // the wave runs from here
  let phase: 'in' | 'out' = 'in';
  let since = shown;
  const cur = new Float32Array(list.length); // per-dot progress of the last drawn frame
  let from = cur.slice(); // and when the current rise or fall began
  const draw = () => {
    const now = performance.now();
    g.clearRect(0, 0, S, S);
    const tIn = (now - since) / riseMs;
    const tOut = (now - since) / fallMs;
    // On exit, all dots at once: the attraction lets go while the dots shrink and fade to zero.
    const relax = phase === 'out' && !still ? 1 - ease(clamp(tOut)) : 1;
    // Loading wave = a travelling pulse in the attraction itself (bottom-left -> top-right): as it passes,
    // contour dots briefly let go toward their grid home and snap back, tension dots get pulled harder.
    // First pass is quick (bottom-left -> top-right within the shortest show); after that the slow passes.
    const elapsed = now - shown;
    const f1 = clamp(elapsed / FIRST_PASS);
    const front =
      elapsed < FIRST_PASS
        ? -0.2 + 1.45 * (f1 * f1 * (3 - 2 * f1))
        : -0.2 + 1.45 * (((elapsed - FIRST_PASS) % WAVE) / WAVE);
    for (let n = 0; n < list.length; n++) {
      const d = list[n];
      const yb = 1 - d.y / S; // 0 at bottom: bottom dots go first
      let p: number;
      if (still) p = 1;
      else if (phase === 'out') p = from[n]; // frozen; the dots relax toward their grid homes while shrinking and fading
      else p = from[n] + (1 - from[n]) * ease(clamp(tIn * 1.6 - yb * 0.6));
      cur[n] = p;
      if (p <= 0) continue;
      // The membrane keeps breathing: tension dots slide toward and away from the edge in a slow wave.
      const breathe = d.edge || still ? 1 : 1 + 0.45 * Math.sin(now / 900 - d.y / 40);
      const along = (d.x + (S - d.y)) / (2 * S); // 0 at bottom-left, 1 at top-right
      const wv = still ? 0 : Math.exp(-(((along - front) / 0.17) ** 2));
      const m = p * breathe * (d.edge ? 1 - 0.45 * wv : 1 + 0.6 * wv) * relax;
      const wx = d.x + (d.tx - d.x) * m;
      const wy = d.y + (d.ty - d.y) * m;
      g.globalAlpha = p * d.w * relax;
      g.fillStyle = dot;
      g.beginPath();
      g.arc(wx, wy, R * d.r * (0.4 + 0.6 * p) * relax, 0, 7);
      g.fill();
      // Highlight: the dots under the wave light up.
      if (wv > 0.02) {
        g.globalAlpha = p * Math.min(1, d.w + 0.3) * wv * 0.9 * relax;
        g.fillStyle = light;
        g.fill();
      }
    }
    if (!still) frame = requestAnimationFrame(draw);
  };
  frame = requestAnimationFrame(draw);
  return (next: 'in' | 'out') => {
    if (next === phase) return;
    phase = next;
    since = performance.now();
    from = cur.slice();
  };
}

let setPhase: ReturnType<typeof start> | undefined;
self.onmessage = ({ data }: MessageEvent<LoaderCall>) => {
  if ('phase' in data) return setPhase?.(data.phase);
  cancelAnimationFrame(frame);
  setPhase = 'canvas' in data ? start(data) : undefined;
};
