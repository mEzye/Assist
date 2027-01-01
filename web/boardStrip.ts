// The strip of board cards above the switcher, drawn on one canvas. Every card is a swarm of dots that carry
// their own piece of its picture: whole in the middle, smaller, scattered and faint at the sides. The strip flows
// out from under the capsule as a wave of water and back again. It all runs in a worker (`boardStrip.worker.ts`), so it
// neither waits for the page nor holds it up; the page talks to it through `boardStripLink.ts`.
import { cardHeight, cardWidth, pitch, stripHeight as height, stripWidth as width } from './boardStripSize';

const centreX = width / 2;
const centreY = height / 2;

/** Side dots let go of their place from this much of the way to the edge. */
const letGo = 0.3;
const dotEdge = 3;
/** Room beside a row of sums for the longest smear: 20 pixels at the largest scale, and its offset. */
const blurPad = 96;

// The wave: every dot starts hidden behind the capsule, a front drives them up and out, they bunch into a
// crest, and each one passes its place a little before it comes back.
const origin = height - 2;
/** The front is an ellipse, wider than it is tall. */
const slant = 0.4;
const delay = 100;
const duration = 1100 + delay;
const reach = 350;
const ahead = 230;
const crestWidth = 24;
const overshoot = 7;

/** How far the pointer goes from where it stopped before the strip follows it, as a share of the step between names. */
const chaseAfter = 0.65;
const restTime = 200;
/** After this long without any movement the loop stops until something happens. */
const idleTime = 2000;
/** How long a card takes to change into new pixels. */
const changeTime = 300;

const clamp = (value: number, min = 0, max = 1) => value < min ? min : value > max ? max : value;
/** 0 below `from`, 1 above `to`, smooth in between. */
const smooth = (from: number, to: number, value: number) => {
  const t = clamp((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};
const front = (time: number) => reach * (1 - (1 - Math.max(0, time - delay) / (duration - delay)) ** 1.7);
/** A dot ahead of the front is still growing, one in the crest is swollen. */
const swell = (passed: number) => passed < 0 ? 1.3 * smooth(-ahead, 14, passed) : 1 + 0.3 * (1 - smooth(15, 90, passed));
/** How loose a dot is for its distance from the middle of the canvas. */
const sideOf = (x: number) => smooth(66, 284, Math.abs(x - centreX));

/** A dot belongs to a card, not to the screen: `x`, `y` are its piece of the picture. */
type Dot = {
  x: number; y: number;
  /** Which way it leans, how far it goes and how late it lets go. */
  leanX: number; leanY: number; far: number; late: number;
  spring: number; phase: number;
  offsetX: number; offsetY: number; speedX: number; speedY: number;
  /** Not reached by the wave: it appears in its place, without a spring. */
  fresh: boolean;
  /** The average colour of its piece. */
  red: number; green: number; blue: number;
};

/** A board as the strip draws it: the pixels of its card. */
export type Card = { id: string; pixels: Uint8ClampedArray<ArrayBuffer> };
export type StripPlace = {
  /** Device pixels to a CSS pixel. */
  ratio: number;
  /** The left edge of the canvas on the page. */
  left: number;
  /** The glass capsule with the names, on the canvas: the strip flows from under it and never shows through it. */
  capsule?: { x: number; y: number; width: number; height: number };
};
export type StripMotion = { still: boolean; soft: boolean };
/** A name in the switcher: its left and right edge on the page. */
export type NameSpan = [left: number, right: number];

export function createBoardStrip(canvas: OffscreenCanvas, { onUnder, onGone, onMove }: {
  /** The boards have flowed back under the capsule, which may go too. */
  onUnder: () => void;
  /** Nothing is left on the canvas. */
  onGone: () => void;
  /** Which card is in the middle, as it changes. */
  onMove: (position: number) => void;
}) {
  const context = canvas.getContext('2d')!;
  const layer = new OffscreenCanvas(1, 1);
  const layerContext = layer.getContext('2d')!;

  // Everything below is in whole device pixels, so dots and pictures stay crisp.
  let ratio = 0;
  let pixelsWide = 0, pixelsHigh = 0, cardPixelsWide = 0, cardPixelsHigh = 0;
  let cell = 0, fullRadius = 0, leastRadius = 0;
  /** The rows the cards can touch, the only ones blurred. */
  let bandTop = 0, bandBottom = 0;
  let output: ImageData;
  let covered: Float32Array, frame: Float32Array, shown: Float32Array, sums: Float32Array;
  let capsule: StripPlace['capsule'];
  let motion: StripMotion = { still: false, soft: true };

  let boards: Card[] = [];
  const swarms = new Map<string, Dot[]>();
  /**
   * Cards changing into new pixels. Meanwhile the card draws `mix`; `colours` holds six numbers to a dot,
   * its colour before and after.
   */
  const changes = new Map<string, {
    from: Card['pixels']; to: Card['pixels']; mix: Card['pixels']; colours: Float32Array; start: number;
  }>();

  /** Which card is in the middle; between two whole numbers while moving. */
  let position = 0;
  let goal = 0;
  /** Extra looseness while the strip moves fast. */
  let loose = 0;
  let speed = 0;
  let waveTime = 0;
  let drawnTime = 0;
  let closing = true;
  let under = true;
  let visible = false;
  let request = 0;
  let previous = 0;
  let stirred = 0;

  let settleTimer: ReturnType<typeof setTimeout> | undefined;
  let restTimer: ReturnType<typeof setTimeout> | undefined;
  let stoppedAt: number | null = null;
  let chasing = false;

  function makeDots() {
    const dots: Dot[] = [];
    for (let row = 0, y = cell >> 1; y < cardPixelsHigh + cell; row++, y += cell)
      for (let column = 0, x = cell >> 1; x < cardPixelsWide + cell; column++, x += cell) {
        if ((column + row) % 2) continue;
        const angle = Math.random() * 6.283;
        dots.push({
          x, y, leanX: Math.cos(angle), leanY: Math.sin(angle), far: 0.6 + 0.7 * Math.random(), late: Math.random() - 0.5,
          spring: 0.05 + 0.07 * Math.random(), phase: angle, offsetX: 0, offsetY: 0, speedX: 0, speedY: 0, fresh: false,
          red: 0, green: 0, blue: 0,
        });
      }
    return dots;
  }

  function averageColours(dots: Dot[], picture: Uint8ClampedArray) {
    const around = cell >> 1;
    for (const dot of dots) {
      // A dot past the edge takes the colour of the nearest place on the card.
      const x = clamp(dot.x, 0, cardPixelsWide - 1 - around);
      const y = clamp(dot.y, 0, cardPixelsHigh - 1 - around);
      let red = 0, green = 0, blue = 0, weight = 0;
      for (let v = Math.max(0, y - around); v <= y + around; v++)
        for (let u = Math.max(0, x - around); u <= x + around; u++) {
          const s = (v * cardPixelsWide + u) * 4;
          const alpha = picture[s + 3];
          red += picture[s] * alpha;
          green += picture[s + 1] * alpha;
          blue += picture[s + 2] * alpha;
          weight += alpha;
        }
      weight ||= 1;
      dot.red = red / weight;
      dot.green = green / weight;
      dot.blue = blue / weight;
    }
  }

  function samePixels(a: Card['pixels'], b: Card['pixels']) {
    const one = new Uint32Array(a.buffer), other = new Uint32Array(b.buffer);
    for (let i = 0; i < one.length; i++) if (one[i] !== other[i]) return false;
    return true;
  }

  function setCards(next: Card[]) {
    const old = new Map(boards.map((card) => [card.id, card.pixels]));
    boards = next;
    goal = clamp(goal, 0, Math.max(0, boards.length - 1));
    for (const card of boards) {
      const { id, pixels } = card;
      // Another screen scale makes other dots.
      if (pixels.length !== cardPixelsWide * cardPixelsHigh * 4) continue;
      const dots = swarms.get(id) ?? makeDots();
      swarms.set(id, dots);
      const now = old.get(id);
      const change = changes.get(id);
      const last = change?.to ?? now;
      if (last && samePixels(last, pixels)) {
        if (change) card.pixels = change.mix;
        continue;
      }
      if (!now || !visible || motion.still) {
        changes.delete(id);
        averageColours(dots, pixels);
        continue;
      }
      // From what is shown now. In the middle of a change that is its mix, and its old start is free to mix into.
      const mix = change ? change.from : new Uint8ClampedArray(pixels.length);
      mix.set(now);
      const colours = new Float32Array(dots.length * 6);
      dots.forEach((dot, i) => colours.set([dot.red, dot.green, dot.blue], i * 6));
      averageColours(dots, pixels);
      dots.forEach((dot, i) => {
        colours.set([dot.red, dot.green, dot.blue], i * 6 + 3);
        dot.red = colours[i * 6];
        dot.green = colours[i * 6 + 1];
        dot.blue = colours[i * 6 + 2];
      });
      card.pixels = mix;
      changes.set(id, { from: now, to: pixels, mix, colours, start: 0 });
    }
    for (const id of changes.keys()) if (!boards.some((card) => card.id === id)) changes.delete(id);
    wake();
  }

  /** Takes the changing cards to where they are at `now`; with `finish`, all the way. */
  function advance(now: number, finish: boolean) {
    for (const card of boards) {
      const change = changes.get(card.id);
      if (!change) continue;
      // Counted from the first frame that shows it.
      change.start ||= now;
      const part = finish ? 1 : clamp((now - change.start) / changeTime);
      const eased = 1 - (1 - part) ** 3;
      const { colours } = change;
      swarms.get(card.id)!.forEach((dot, i) => {
        const c = i * 6;
        dot.red = colours[c] + (colours[c + 3] - colours[c]) * eased;
        dot.green = colours[c + 1] + (colours[c + 4] - colours[c + 1]) * eased;
        dot.blue = colours[c + 2] + (colours[c + 5] - colours[c + 2]) * eased;
      });
      if (part === 1) {
        card.pixels = change.to;
        changes.delete(card.id);
        continue;
      }
      // Whole pixels at once, two channels in one multiplication: four times fewer steps than byte by byte.
      const a = new Uint32Array(change.from.buffer), b = new Uint32Array(change.to.buffer);
      const out = new Uint32Array(change.mix.buffer);
      const after = Math.round(eased * 256), before = 256 - after;
      for (let i = 0; i < out.length; i++) {
        const x = a[i], y = b[i];
        const low = (x & 0xff00ff) * before + (y & 0xff00ff) * after + 0x800080;
        const high = (x >>> 8 & 0xff00ff) * before + (y >>> 8 & 0xff00ff) * after + 0x800080;
        out[i] = (low >>> 8 & 0xff00ff) | (high & 0xff00ff00);
      }
    }
  }

  /** Sizes the buffers for the screen. */
  function setPlace(next: StripPlace) {
    capsule = next.capsule;
    if (next.ratio !== ratio) {
      ratio = next.ratio;
      pixelsWide = Math.round(width * ratio);
      pixelsHigh = Math.round(height * ratio);
      cardPixelsWide = Math.round(cardWidth * ratio);
      cardPixelsHigh = Math.round(cardHeight * ratio);
      cell = Math.max(2, Math.round(4 * ratio));
      fullRadius = cell + 0.6;
      leastRadius = 1.45 * ratio;
      bandTop = Math.max(0, Math.round((centreY - cardHeight / 2 - 24) * ratio));
      bandBottom = Math.min(pixelsHigh, Math.round((centreY + cardHeight / 2 + 60) * ratio));
      canvas.width = layer.width = pixelsWide;
      canvas.height = layer.height = pixelsHigh;
      output = context.createImageData(pixelsWide, pixelsHigh);
      covered = new Float32Array(pixelsWide * pixelsHigh);
      frame = new Float32Array(pixelsWide * pixelsHigh * 4);
      shown = new Float32Array(pixelsWide * pixelsHigh * 4);
      sums = new Float32Array((pixelsWide + 2 * blurPad + 2) * 4);
      swarms.clear();
      changes.clear();
      boards = [];
    }
    wake();
  }

  /** The capsule is glass: nothing of the strip may be seen through it. */
  function cutCapsule() {
    if (!capsule) return;
    context.save();
    context.globalCompositeOperation = 'destination-out';
    context.fillStyle = '#000';
    context.beginPath();
    context.roundRect(capsule.x * ratio, capsule.y * ratio, capsule.width * ratio, capsule.height * ratio,
      capsule.height / 2 * ratio);
    context.fill();
    context.restore();
  }

  /** Draws the dots of every card in reach into `frame`. True while any of them is still moving. */
  function paint(wave: number, now: number, step: number, still: boolean) {
    // Locals in the pixel loops: the engine reads them much faster than the variables around.
    const to = frame, taken = covered;
    const wide = pixelsWide, high = pixelsHigh, cardWide = cardPixelsWide, cardHigh = cardPixelsHigh;
    let moving = false;
    taken.fill(0);
    // The whole part of the shift is drawn pixel for pixel; the fraction and the blur are added at the end.
    const shift = Math.floor((centreX - cardWidth / 2 - position * pitch) * ratio + 0.002);
    const cardTop = Math.round((centreY - cardHeight / 2) * ratio);
    const inward = Math.ceil(2 * ratio);
    const half = cell >> 1;
    for (let n = 0; n < boards.length; n++) {
      const picture = boards[n].pixels;
      const cardLeft = shift + Math.round(n * pitch * ratio);
      if (cardLeft < -cardWide || cardLeft > wide) continue;
      for (const dot of swarms.get(boards[n].id) ?? []) {
        const atX = (cardLeft + dot.x) / ratio;
        const atY = (cardTop + dot.y) / ratio;
        const fromX = (atX - centreX) * (1 - slant);
        const fromY = origin - atY;
        const home = Math.hypot(fromX, fromY);
        const passed = wave - home;
        if (passed <= -ahead) {
          dot.fresh = true;
          continue;
        }
        // `aim` is where the dot flies (past its place), `ride` how much the front still carries it.
        const aim = home + overshoot * Math.exp(-passed * passed / 1800);
        const crest = 0.01 + crestWidth * dot.far * Math.min(1, wave / 45);
        const behind = aim - wave;
        const ride = behind > 0 ? 1 - Math.exp(-behind / crest) : 0;
        const push = behind > 0 ? wave + crest * ride - home : aim - home;

        const side = clamp(sideOf(atX) * (1 + loose * 0.6) + loose);
        let t = smooth(0.06, 1, side);
        t = clamp(t + dot.late * 0.55 * t * (1 - t));
        // A dot that lets go leaves its place on the card, and the pull brings it back.
        const go = t <= letGo ? 0 : (t - letGo) / (1 - letGo);
        let targetX = 0;
        let targetY = 0;
        if (go) {
          const away = go * go * (3 - 2 * go) * dot.far * ratio;
          targetX = Math.round(away * (9 * clamp((atX - centreX) / 80, -1, 1) + 5 * dot.leanX));
          targetY = Math.round(away * 5 * dot.leanY);
        }
        if (t >= 1 || dot.fresh || still) {
          dot.offsetX = targetX;
          dot.offsetY = targetY;
          dot.speedX = dot.speedY = 0;
          dot.fresh = false;
          if (t >= 1) continue;
        }
        if (!still && (go || dot.offsetX || dot.offsetY)) {
          const drag = 0.74 ** step;
          dot.speedX = (dot.speedX + (targetX - dot.offsetX) * dot.spring * step + speed * ratio * 0.05 * go * dot.far) * drag;
          dot.speedY = (dot.speedY + (targetY - dot.offsetY) * dot.spring * step) * drag;
          dot.offsetX += dot.speedX * step;
          dot.offsetY += dot.speedY * step;
          if (Math.abs(dot.offsetX - targetX) + Math.abs(dot.offsetY - targetY) + Math.abs(dot.speedX) + Math.abs(dot.speedY) < 0.12) {
            dot.offsetX = targetX;
            dot.offsetY = targetY;
            dot.speedX = dot.speedY = 0;
          } else moving = true;
        }
        // A dot at home with its neighbours closed up: copy its cell, which is three times cheaper than a circle.
        // Under the first shrinking dots the cell stays and fades, so the gaps between them open softly and not as
        // a grid of dark pinholes.
        const under = passed > 0 && Math.abs(push) < 0.45 ? 1 - smooth(0.2, 0.5, t) : 0;
        if (under > 0.02) {
          const whole = t <= 0 && !dot.offsetX && !dot.offsetY;
          const mark = whole ? 50 : under;
          // Every other row starts one cell in: its first dot also fills the cell before it.
          const fromColumn = Math.max(0, dot.x - half === cell ? 0 : dot.x - half, -cardLeft);
          const toColumn = Math.min(cardWide, dot.x - half + cell * 2, wide - cardLeft);
          const fromRow = Math.max(0, dot.y - half);
          const toRow = Math.min(cardHigh, dot.y - half + cell);
          for (let v = fromRow; v < toRow; v++)
            for (let u = fromColumn, s = (v * cardWide + u) * 4, i = (v + cardTop) * wide + cardLeft + u; u < toColumn; u++, s += 4, i++) {
              const alpha = picture[s + 3];
              if (!alpha || taken[i] >= mark) continue;
              taken[i] = mark;
              const h = alpha / 255 * under;
              const k = i * 4;
              to[k] = picture[s] * h;
              to[k + 1] = picture[s + 1] * h;
              to[k + 2] = picture[s + 2] * h;
              to[k + 3] = alpha * under;
            }
          if (whole) continue;
        }
        const breath = still ? 0 : 0.07 * go * Math.sin(now / 700 + dot.phase);
        let radius = fullRadius * (1 - t) ** 0.85 * (1 - 0.3 * go) * swell(passed) * (1 + breath);
        // An outer dot does not vanish at once: all of it grows fainter while its edge stays sharp.
        const see = smooth(0.45, 2, radius / ratio);
        if (see < 0.02) continue;
        if (radius < leastRadius) radius = leastRadius;
        // Its piece of the picture moves with the dot, pixel for pixel. The nearer the middle, the more firmly
        // it holds its own place, so the card there is always whole.
        const loosened = smooth(0, 0.45, go);
        const pictureX = cardLeft + Math.round(dot.offsetX * loosened + (push * fromX / home + 7 * dot.leanX * ride) * ratio);
        const pictureY = cardTop + Math.round(dot.offsetY * loosened + (4 * dot.leanY * ride - push * fromY / home) * ratio);
        const x = pictureX + dot.x;
        const y = pictureY + dot.y;
        // A loose dot is one clean colour: stripes and letters of a picture in it look like splinters.
        const own = 1 - smooth(0, 0.35, go);
        const red = dot.red * (1 - own), green = dot.green * (1 - own), blue = dot.blue * (1 - own);
        const beyond = Math.max(smooth(0.05, 0.4, go), smooth(0, 0.3, ride));
        const outer = radius + 0.5 / dotEdge;
        const squared = radius * radius;
        const sharp = dotEdge / 2 / radius;
        const x0 = Math.max(0, Math.ceil(x - outer));
        const x1 = Math.min(wide - 1, Math.floor(x + outer));
        const y0 = Math.max(0, Math.ceil(y - outer));
        const y1 = Math.min(high - 1, Math.floor(y + outer));
        for (let q = y0; q <= y1; q++)
          for (let p = x0; p <= x1; p++) {
            const c = (squared - (p - x) * (p - x) - (q - y) * (q - y)) * sharp + 0.5;
            const i = q * wide + p;
            if (c <= 0 || c * see <= taken[i]) continue;
            // A dot on the very edge of the card stays round: what is past the edge it takes from the next pixel.
            let u = p - pictureX;
            let v = q - pictureY;
            let a = 1;
            if (u < 0 || v < 0 || u >= cardWide || v >= cardHigh) {
              a = beyond;
              u = u < 0 ? inward : u >= cardWide ? cardWide - 1 - inward : u;
              v = v < 0 ? inward : v >= cardHigh ? cardHigh - 1 - inward : v;
            }
            if (!a) continue;
            const s = (v * cardWide + u) * 4;
            const k = i * 4;
            a *= picture[s + 3];
            if (!a) continue;
            taken[i] = c * see;
            const z = a * see * (c < 1 ? c : 1);
            const h = z / 255;
            to[k] = (picture[s] * own + red) * h;
            to[k + 1] = (picture[s + 1] * own + green) * h;
            to[k + 2] = (picture[s + 2] * own + blue) * h;
            to[k + 3] = z;
          }
      }
    }
    return moving;
  }

  /**
   * Motion blur. `length` is how far the strip moved in the frame, smeared along the movement. `mix` blends the new
   * frame into the previous one, so the last alignment does not jump by a pixel. At rest the picture is sharp.
   */
  function blur(part: number, length: number, mix: number) {
    const target = output.data;
    const from = frame, kept = shown, total = sums, wide = pixelsWide;
    if (part || length > 0.05) {
      const over = 1 / (1 + length);
      const offset = part + length / 2;
      const row = wide * 4;
      // Each pixel is the sum from `x - offset` over `1 + length` pixels. Both ends lie the same whole number of
      // pixels and the same fraction away for every x, so those are found once.
      const first = Math.floor(-offset), last = Math.floor(1 + length - offset);
      const fa = -offset - first, ga = 1 - fa;
      const fz = 1 + length - offset - last, gz = 1 - fz;
      for (let y = bandTop; y < bandBottom; y++) {
        const o = y * row;
        let r = 0, g = 0, b = 0, a = 0, low = -1, high = 0;
        for (let x = 0, k = blurPad * 4; x < wide; x++, k += 4) {
          const alpha = from[o + x * 4 + 3];
          if (alpha) {
            r += from[o + x * 4];
            g += from[o + x * 4 + 1];
            b += from[o + x * 4 + 2];
            a += alpha;
            if (low < 0) low = x;
            high = x;
          }
          total[k + 4] = r;
          total[k + 5] = g;
          total[k + 6] = b;
          total[k + 7] = a;
        }
        if (low < 0) continue;
        low = Math.max(0, low - Math.ceil(length) - 1);
        high = Math.min(wide - 1, high + Math.ceil(length) + 2);
        // Past the row the sum stays what it is. Before the row it is zero, and that part is never written.
        for (let k = (blurPad + wide + 1) * 4, end = k + blurPad * 4; k < end; k += 4) {
          total[k] = r;
          total[k + 1] = g;
          total[k + 2] = b;
          total[k + 3] = a;
        }
        for (let x = low, e = o + low * 4, p = (blurPad + low + first) * 4, q = (blurPad + low + last) * 4; x <= high; x++, e += 4, p += 4, q += 4) {
          from[e] = (total[q] * gz + total[q + 4] * fz - total[p] * ga - total[p + 4] * fa) * over;
          from[e + 1] = (total[q + 1] * gz + total[q + 5] * fz - total[p + 1] * ga - total[p + 5] * fa) * over;
          from[e + 2] = (total[q + 2] * gz + total[q + 6] * fz - total[p + 2] * ga - total[p + 6] * fa) * over;
          from[e + 3] = (total[q + 3] * gz + total[q + 7] * fz - total[p + 3] * ga - total[p + 7] * fa) * over;
        }
      }
    }
    for (let k = bandTop * wide * 4, end = bandBottom * wide * 4; k < end; k += 4) {
      const next = from[k + 3];
      const old = kept[k + 3];
      if (next < 0.4 && old < 0.4) {
        if (old) kept[k] = kept[k + 1] = kept[k + 2] = kept[k + 3] = target[k + 3] = 0;
        continue;
      }
      const alpha = kept[k + 3] = old + (next - old) * mix;
      const full = 255 / alpha;
      target[k] = (kept[k] += (from[k] - kept[k]) * mix) * full;
      target[k + 1] = (kept[k + 1] += (from[k + 1] - kept[k + 1]) * mix) * full;
      target[k + 2] = (kept[k + 2] += (from[k + 2] - kept[k + 2]) * mix) * full;
      target[k + 3] = alpha;
    }
  }

  /**
   * Motion blur of the wave: the finished frame is laid over itself a few times, stretched away from the capsule by
   * as much as the wave ran in the frame. Only where the crest rolls: a card behind it already stands and stays sharp.
   */
  function smear(wave: number, gone: number) {
    layerContext.putImageData(output, 0, 0);
    context.clearRect(0, 0, pixelsWide, pixelsHigh);
    context.drawImage(layer, 0, 0);
    const copies = Math.min(8, 3 + Math.ceil(gone / 2.5));
    const x = centreX * ratio;
    const y = origin * ratio;
    for (const [back, part] of [[70, 0.25], [48, 0.5], [26, 0.75], [6, 1]]) {
      const inner = Math.max(0, wave - back);
      context.save();
      context.beginPath();
      context.rect(0, 0, pixelsWide, pixelsHigh);
      context.ellipse(x, y, inner / (1 - slant) * ratio, inner * ratio, 0, 0, 7);
      context.clip('evenodd');
      context.clearRect(0, 0, pixelsWide, pixelsHigh);
      context.globalCompositeOperation = 'lighter';
      context.globalAlpha = 1 / copies;
      for (let i = 0; i < copies; i++) {
        const scale = 1 - Math.min(gone, 15) * 0.7 * part / Math.max(40, wave) * (i / (copies - 1) - 0.5);
        context.setTransform(scale, 0, 0, scale, x * (1 - scale), y * (1 - scale));
        context.drawImage(layer, 0, 0);
      }
      context.restore();
    }
  }

  function draw(now: number, step: number, still: boolean) {
    if (waveTime <= delay) {
      shown.fill(0);
      output.data.fill(0);
      context.clearRect(0, 0, pixelsWide, pixelsHigh);
      drawnTime = waveTime;
      return false;
    }
    const soft = !still && motion.soft;
    const wave = front(waveTime);
    const gone = Math.abs(wave - front(drawnTime));
    const rolling = soft && gone > 0.6 && wave < 330;
    drawnTime = waveTime;
    frame.fill(0);
    const moving = paint(wave, now, step, still);
    const exact = (centreX - cardWidth / 2 - position * pitch) * ratio;
    const part = exact - Math.floor(exact + 0.002);
    const length = soft ? Math.min(20 * ratio, Math.max(0, Math.abs(speed) * ratio * 0.65 - 0.1)) : 0;
    const blend = soft ? 1 - (0.76 - 0.64 * Math.min(1, Math.max(Math.abs(speed) / 5, rolling ? gone / 11 : 0))) ** step : 1;
    blur(part < 0.004 ? 0 : part, length, blend);
    if (rolling) smear(wave, gone);
    else context.putImageData(output, 0, 0);
    cutCapsule();
    return moving;
  }

  function tick(now: number) {
    request = 0;
    const elapsed = clamp(now - (previous || now - 16), 1, 40);
    const step = elapsed / 16.7;
    previous = now;
    const { still } = motion;
    const before = position;
    position = still ? goal : position + (goal - position) * (1 - 0.885 ** step);
    if (Math.abs(goal - position) < 0.0008) position = goal;
    loose += ((still ? 0 : Math.min(0.2, Math.abs(position - before) / step * 4)) - loose) * (1 - 0.9 ** step);
    if (position !== before) onMove(position);
    const waveBefore = waveTime;
    // Back under the capsule faster than out of it, and fastest where there is nothing left to see.
    if (closing) waveTime = still ? 0 : Math.max(0, waveTime - elapsed * (front(waveTime) > 270 ? 9 : 2.4));
    else waveTime = still ? duration : Math.min(duration, waveTime + elapsed);
    speed = still ? 0 : speed + ((position - before) * pitch - speed) * 0.5;
    const changing = changes.size > 0;
    if (changing) advance(now, still);
    const springs = draw(now, Math.min(step, 2), still);
    if (closing && !under && waveTime <= delay + 60) {
      under = true;
      onUnder();
    }
    if (closing && !waveTime) return stop();
    if (springs || changing || position !== goal || waveTime !== waveBefore || loose > 0.002 || Math.abs(speed) > 0.05) stirred = now;
    if (now - stirred < idleTime) request = requestAnimationFrame(tick);
    else previous = 0;
  }

  function wake() {
    stirred = performance.now();
    if (visible && !request) request = requestAnimationFrame(tick);
  }

  function stop() {
    cancelAnimationFrame(request);
    request = 0;
    previous = 0;
    visible = false;
    advance(0, true);
    onGone();
  }

  /** Moves to a card; with `rest` it ends on that one, otherwise on the nearest, once nothing else asks. */
  function glide(to: number, rest?: number) {
    goal = clamp(to, 0, Math.max(0, boards.length - 1));
    clearTimeout(settleTimer);
    settleTimer = setTimeout(() => {
      goal = rest ?? Math.round(goal);
      wake();
    }, restTime);
    wake();
  }

  function leave() {
    stoppedAt = null;
    chasing = false;
    clearTimeout(restTimer);
  }

  return {
    setCards,
    setPlace,
    setMotion(next: StripMotion) {
      motion = next;
    },
    /** Flows out with the card `at` in the middle; midway back it turns around where it is. */
    show(at: number) {
      if (!visible) {
        position = goal = at;
        onMove(position);
      } else goal = at;
      closing = false;
      under = false;
      visible = true;
      wake();
    },
    hide() {
      leave();
      clearTimeout(settleTimer);
      if (!visible) return;
      closing = true;
      wake();
    },
    /** `at` may lie between two cards, while the boards are being scrolled. */
    place(at: number) {
      leave();
      clearTimeout(settleTimer);
      goal = clamp(at, 0, Math.max(0, boards.length - 1));
      wake();
    },
    /**
     * The pointer over the names. The strip stays on the board under it and follows it only after it has travelled a
     * good part of a step; when it stops, the strip settles on the board under it.
     */
    follow(x: number, names: NameSpan[]) {
      if (!names.length || closing) return;
      const middle = ([from, to]: NameSpan) => (from + to) / 2;
      const distance = ([from, to]: NameSpan) => Math.max(from - x, x - to, 0);
      const hovered = names.reduce((best, box, i) => distance(box) < distance(names[best]) ? i : best, 0);
      if (stoppedAt === null) {
        stoppedAt = x;
        chasing = false;
        glide(hovered, hovered);
      }
      const step = (middle(names[names.length - 1]) - middle(names[0])) / Math.max(1, names.length - 1);
      if (Math.abs(x - stoppedAt) >= chaseAfter * step) chasing = true;
      if (chasing) {
        // Where the pointer is between two names, eased so that it lingers on each.
        let between = x <= middle(names[0]) ? 0 : names.length - 1;
        for (let i = 1; i < names.length && x > middle(names[0]); i++)
          if (x < middle(names[i])) {
            const part = (x - middle(names[i - 1])) / (middle(names[i]) - middle(names[i - 1]));
            between = i - 1 + part * part * (3 - 2 * part);
            break;
          }
        glide(between, hovered);
      }
      clearTimeout(restTimer);
      restTimer = setTimeout(() => {
        stoppedAt = x;
        chasing = false;
        glide(hovered, hovered);
      }, restTime);
    },
    leave,
  };
}
