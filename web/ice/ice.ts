/* The buttons of Assist: one layer of ice under a group of buttons. It is whole at rest and parts around what
   matters: the button under the pointer, a chosen one, the main action. Labels and icons never move.

   <div data-ice="group" ref={ice}> <button className="ice-cell">..</button> .. </div>

   Kinds:  group   several buttons, any of them may be chosen
           pick    exactly one is chosen, and the choice travels
           menu    rows, top to bottom, always square
           one     a button alone, never parted: use <Button>
           switch  on and off: use <Switch>
   Group:  data-from="left" (where the ice comes from; else the right), data-size="s", data-hover (no ice at rest), data-dots (three dots at rest), data-column,
           data-solid (floats over a page), data-names (a button widens and shows its .ice-name).
           A solid group, and one with data-glass, is see-through: what is under it shows blurred.
   Button: aria-pressed, aria-current or aria-expanded "true" is chosen; data-main, data-danger, data-still (a heading).
   The side comes from the group, else from a parent with the same attribute; the shape from the settings. */
import { rootSetting } from '../rootSetting';

/** The shape of all buttons: round unless the user chose square. */
export const squareButtons = rootSetting('buttons', 'square');

const root = document.documentElement;
/** Room around the group for the light on its edges. */
const around = 6;

type Cell = { gap: number; speed: number; chosen: number; hover: number };
type Stop = [number, string];

const ease = (from: number, to: number, time: number, rate: number) => from + (to - from) * Math.min(1, time * rate);
const near = (value: number, to: number, by = 0.01) => Math.abs(value - to) < by;

function make(host: HTMLElement) {
  const kind = host.dataset.ice;
  const one = kind === 'one', knob = kind === 'switch', pick = kind === 'pick' || knob;
  const down = kind === 'menu' || 'column' in host.dataset;
  const rises = 'hover' in host.dataset || 'dots' in host.dataset;
  const solid = 'solid' in host.dataset, names = 'names' in host.dataset;
  // The browser blurs inside round corners, but not inside a path: every piece of the ice gets a pane of its own.
  const glass = solid || 'glass' in host.dataset;
  const panes: HTMLElement[] = [];
  const born = performance.now();
  /** From 0, opaque, to 1: a menu that still fades in could not see through to the page. */
  let clear = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d')!;
  canvas.ariaHidden = 'true';
  host.prepend(canvas);

  const states = new WeakMap<Element, Cell>();
  function state(cell: Element) {
    let known = states.get(cell);
    if (!known) states.set(cell, known = { gap: 0, speed: 0, chosen: 0, hover: 0 });
    return known;
  }
  let over: HTMLElement | undefined;
  let day = false, round = 1, fromLeft = false;
  let open = rises ? 0 : 1, lit = 0, red = 0, press = 0, pressed = false, shape = 1;
  // The light under the pointer and the chosen place, each from one edge to the other.
  let light: [number, number] | undefined, place: [number, number] | undefined;
  let frame = 0, last = 0, until = 0, fresh = true;

  const size = (cell: HTMLElement) => down ? cell.offsetHeight : cell.offsetWidth;
  const length = () => down ? host.offsetHeight : host.offsetWidth;
  const cells = () => [...host.children].filter((child): child is HTMLElement =>
    child.classList.contains('ice-cell') && size(child as HTMLElement) > 5);
  const is = (cell: Element, name: string) => cell.getAttribute('aria-' + name) === 'true';
  const chosen = (cell: Element) => knob
    ? (cell === host.lastElementChild) === is(host, 'checked')
    : is(cell, 'pressed') || is(cell, 'expanded') || is(cell, 'current');
  const now = () => over?.isConnected ? over : host.querySelector<HTMLElement>(':scope > .ice-cell[aria-expanded="true"]');
  const main = (cell: HTMLElement) => 'main' in cell.dataset || 'main' in host.dataset;
  const alarming = (cell: HTMLElement) => 'danger' in cell.dataset || 'danger' in host.dataset ? 1 : 0;

  /** The edges of every cell; the space between two belongs half to each. */
  function edges(list: HTMLElement[]) {
    const boxes = list.map((cell) => {
      const start = down ? cell.offsetTop : cell.offsetLeft;
      return [start, start + size(cell)];
    });
    return boxes.map(([start, end], i): [number, number] => [
      i ? (boxes[i - 1][1] + start) / 2 : 0,
      i < boxes.length - 1 ? (end + boxes[i + 1][0]) / 2 : length(),
    ]);
  }

  function look() {
    day = root.dataset.theme !== 'dark';
    round = kind === 'menu' || squareButtons.get() ? 0 : 1;
    fromLeft = Boolean(host.closest('[data-from="left"]'));
    // A picture of the board is taken again when this changes.
    canvas.dataset.look = (day ? 'day' : 'night') + round;
  }

  function step(time: number, list: HTMLElement[], at: [number, number][]) {
    const on = now();
    open = ease(open, rises && !on ? 0 : 1, time, rises && !on ? 13 : 15);
    lit = ease(lit, on ? 1 : 0, time, on ? 16 : 10);
    if (on) red = ease(red, alarming(on), time, 16);
    press = ease(press, pressed ? 1 : 0, time, pressed ? 40 : 9);
    shape = ease(shape, round, time, 14);
    if (solid) clear = ease(clear, performance.now() - born > 240 ? 1 : 0, time, 12);
    const apart = (cell: HTMLElement) => cell === on || chosen(cell) || main(cell);
    list.forEach((cell, i) => {
      const cellNow = state(cell);
      const gap = i < list.length - 1 && !knob && !one && (apart(cell) || apart(list[i + 1])) ? 1 : 0;
      cellNow.speed += ((gap - cellNow.gap) * 430 - cellNow.speed * 37) * time;
      cellNow.gap += cellNow.speed * time;
      cellNow.chosen = ease(cellNow.chosen, chosen(cell) ? 1 : 0, time, 16);
      cellNow.hover = ease(cellNow.hover, cell === on || one && on ? 1 : 0, time, 16);
    });
    const travel = (now: [number, number] | undefined, to: [number, number], rate: number): [number, number] =>
      now ? [ease(now[0], to[0], time, rate), ease(now[1], to[1], time, rate)] : [...to];
    const hovered = on ? list.indexOf(on) : -1;
    if (hovered >= 0) light = travel(light, one ? [0, length()] : at[hovered], 18);
    const picked = pick ? list.findIndex(chosen) : -1;
    if (picked >= 0) place = travel(place, at[picked], 16);
  }

  /** Lays a pane under every piece; a style is written only when it changes. */
  function frost(pieces: { start: number; end: number; first: number; last: number }[], across: number) {
    for (let i = 0; i < Math.max(pieces.length, panes.length); i++) {
      let style = 'display: none';
      if (i < pieces.length) {
        const { start: a, end: b, first, last: second } = pieces[i];
        const fits = Math.min(1, (b - a) / (first + second || 1)), p = first * fits + 'px', q = second * fits + 'px';
        const [left, top, width, height] = down ? [0, a, across, b - a] : [a, 0, b - a, across];
        style = `left: ${left}px; top: ${top}px; width: ${width}px; height: ${height}px; opacity: ${Math.min(1, open * 1.6)}; ` +
          `border-radius: ${down ? `${p} ${p} ${q} ${q}` : `${p} ${q} ${q} ${p}`}`;
      }
      let pane = panes[i];
      if (!pane) {
        pane = panes[i] = document.createElement('i');
        pane.className = 'frost';
        pane.ariaHidden = 'true';
        host.insertBefore(pane, canvas);
      }
      // Compared as written here: the browser rewrites what it reads back.
      if (pane.dataset.at !== style) pane.style.cssText = pane.dataset.at = style;
    }
  }

  function paint(list: HTMLElement[], at: [number, number][]) {
    const width = host.offsetWidth, height = host.offsetHeight, ratio = Math.max(1, devicePixelRatio || 1);
    // In steps, so that a group that widens does not make a new canvas in every frame.
    const room = [width, height].map((side) => Math.ceil((side + around * 2) / 32) * 32);
    if (canvas.width !== Math.round(room[0] * ratio) || canvas.height !== Math.round(room[1] * ratio)) {
      canvas.width = Math.round(room[0] * ratio);
      canvas.height = Math.round(room[1] * ratio);
      canvas.style.width = room[0] + 'px';
      canvas.style.height = room[1] + 'px';
    }
    g.setTransform(ratio, 0, 0, ratio, around * ratio, around * ratio);
    g.clearRect(-around, -around, room[0], room[1]);
    if (open < 0.02 || !list.length) return frost([], 0);

    const css = getComputedStyle(host);
    const all = length(), across = down ? width : height;
    const tall = down ? Math.min(width, list[0].offsetHeight + 4) : height;
    const space = knob ? 0 : tall >= 36 ? 5 : 3, full = Math.min(tall / 2, 19);
    const outer = tall >= 36 ? 9 : tall >= 30 ? 8 : 7, inner = outer - 2;
    const mix = (square: number, circle: number) => square + (circle - square) * shape;
    // While the ice comes, only a part of it is there.
    const seen = rises ? all * open - (1 - open) * 30 : all;
    const start = fromLeft ? 0 : all - seen;
    const stop = start + seen;

    type Piece = { start: number; end: number; first: number; last: number; cells: [number, number] };
    const pieces: Piece[] = [];
    let begin = 0, corner = mix(outer, full), firstCell = 0;
    list.forEach((cell, i) => {
      const end = i === list.length - 1, half = end ? 0 : Math.max(0, state(cell).gap) * space / 2;
      if (!end && half < 0.12) return;
      const next = end ? mix(outer, full) : mix(Math.min(inner, half * 3.4), Math.min(full, half / space * 2 * full));
      const piece: Piece = { start: begin, end: end ? all : at[i][1] - half, first: corner, last: next, cells: [firstCell, i] };
      if (rises && piece.start < start) { piece.start = start; piece.first = Math.max(corner, outer); }
      if (rises && piece.end > stop) { piece.end = stop; piece.last = Math.max(next, outer); }
      if (piece.end - piece.start >= 6) pieces.push(piece);
      begin = at[i][1] + half;
      corner = next;
      firstCell = i + 1;
    });
    const trace = ({ start: a, end: b, first, last: second }: Piece) => {
      const fits = Math.min(1, (b - a) / (first + second || 1)), r = first * fits, s = second * fits;
      if (down) g.roundRect(0.5, a + 0.5, across - 1, b - a - 1, [r, r, s, s]);
      else g.roundRect(a + 0.5, 0.5, b - a - 1, across - 1, [r, s, s, r]);
    };
    if (glass) frost(pieces, across);
    const outline = (some = pieces) => { g.beginPath(); some.forEach(trace); };
    const gradient = (line: [number, number, number, number], stops: Stop[]) => {
      const made = g.createLinearGradient(...line);
      for (const stop of stops) made.addColorStop(...stop);
      return made;
    };
    const fill = (paint: string | CanvasGradient) => { g.fillStyle = paint; g.fill(); };
    /** Light over a part of the ice, soft at its ends. */
    const band = ([a, b]: [number, number], colour: string, strength: number) => {
      if (strength < 0.004) return;
      const soft = Math.min(0.49, 6 / (b - a + 6));
      const clear = `rgba(${colour},0)`, bright = `rgba(${colour},${strength})`;
      fill(gradient(down ? [0, a - 3, 0, b + 3] : [a - 3, 0, b + 3, 0], [[0, clear], [soft, bright], [1 - soft, bright], [1, clear]]));
    };

    g.globalAlpha = Math.min(1, open * 1.6);
    if (day && !solid) {
      // Pressed into the page: the lower lip of the cut catches the light.
      g.save();
      g.beginPath();
      g.rect(-around, -around, room[0], room[1]);
      pieces.forEach(trace);
      g.clip('evenodd');
      g.translate(0, 1);
      outline();
      g.lineWidth = 1.2;
      g.strokeStyle = 'rgba(255,255,255,.95)';
      g.stroke();
      g.restore();
    }
    outline();
    if (solid) {
      fill(css.getPropertyValue('--ice-clear'));
      g.globalAlpha *= 1 - clear;
      fill(css.getPropertyValue('--ice-solid'));
      g.globalAlpha = Math.min(1, open * 1.6);
    }
    if (!day) {
      fill(gradient([0, -10, width, height + 10], [[0, 'rgba(214,230,255,.2)'], [0.45, 'rgba(190,215,255,.085)'],
        [0.65, 'rgba(190,215,255,.075)'], [1, 'rgba(190,218,255,.16)']]));
      fill(gradient([0, height - Math.min(13, height * 0.4), 0, height], [[0, 'rgba(150,196,255,0)'], [1, 'rgba(150,196,255,.18)']]));
    } else if (!solid) {
      // Without a pane there is nothing to brighten what is under, so the ice is whiter itself.
      const [top, bottom] = glass ? [0.34, 0.14] : [0.85, 0.6];
      fill(gradient([0, 0, 0, height], [[0, `rgba(255,255,255,${top})`], [1, `rgba(255,255,255,${bottom})`]]));
    }

    const plain = day ? [20, 28, 44] : [206, 222, 250], alarm = day ? [196, 38, 66] : [255, 120, 135];
    const chosenLight = day ? 0.075 : 0.2;
    if (pick && !knob && place) band(place, plain.join(), chosenLight);
    else if (!knob) list.forEach((cell, i) => band(at[i], plain.join(), chosenLight * state(cell).chosen));
    if (light) {
      // It always travels, also onto the main action, which is painted over it.
      const calmLight = day ? 0.05 : one ? 0.13 : 0.19;
      band(light, plain.map((value, i) => Math.round(value + (alarm[i] - value) * red)).join(),
        (calmLight + ((day ? 0.1 : 0.16) - calmLight) * red) * lit * (1 + press * 0.6));
    }
    const coloured = ({ cells: [a, b] }: Piece) => a === b && main(list[a]);
    if (day) for (const piece of pieces) {
      // The light comes from above, so the upper edge throws its shade inside.
      if (coloured(piece)) continue;
      const cell = state(list[piece.cells[0]]), alone = piece.cells[0] === piece.cells[1];
      const deep = (solid ? 0 : 0.5) + (alone ? 0.5 * Math.max(cell.chosen, cell.hover) * (1 + press * 0.5) : 0);
      if (deep < 0.02) continue;
      g.save();
      outline([piece]);
      g.clip();
      outline([piece]);
      g.shadowColor = `rgba(20,28,44,${0.5 * deep})`;
      g.shadowBlur = (3 + 3 * deep) * ratio;
      g.shadowOffsetY = (0.8 + 1.5 * deep) * ratio;
      g.lineWidth = 1.4;
      g.strokeStyle = `rgba(20,28,44,${0.2 * deep})`;
      g.stroke();
      g.restore();
    }
    outline();
    g.lineWidth = 1;
    g.strokeStyle = day
      ? solid ? 'rgba(20,28,44,.13)' : gradient([0, 0, 0, height], [[0, 'rgba(20,28,44,.2)'], [1, 'rgba(20,28,44,.07)']])
      : gradient([0, 0, 0, height], [[0, 'rgba(240,247,255,.46)'], [0.35, 'rgba(225,238,255,.16)'],
        [0.7, 'rgba(205,224,255,.16)'], [1, 'rgba(185,212,255,.38)']]);
    g.stroke();
    if (!knob) for (const piece of pieces) if (coloured(piece)) {
      outline([piece]);
      fill(css.getPropertyValue('--cta'));
      fill(`rgba(${day ? '255,255,255' : '120,150,210'},${0.16 * state(list[piece.cells[0]]).hover * (1 + press * 0.6)})`);
    }
    if (knob && place) {
      g.beginPath();
      g.roundRect(place[0] + 3, 3, place[1] - place[0] - 6, across - 6, mix(5, (across - 6) / 2));
      fill(is(host, 'checked') ? css.getPropertyValue('--cta') : day ? 'rgba(20,28,44,.38)' : 'rgba(200,216,245,.4)');
    }
    g.globalAlpha = 1;
  }

  function still(list: HTMLElement[], at: [number, number][]) {
    const on = now(), hovered = on ? list.indexOf(on) : -1, picked = pick ? list.findIndex(chosen) : -1;
    return near(open, rises && !on ? 0 : 1, 0.004) && near(lit, on ? 1 : 0) && (!on || near(red, alarming(on))) &&
      near(press, pressed ? 1 : 0) && near(shape, round, 0.004) &&
      (!solid || near(clear, 1, 0.005)) &&
      list.every((cell) => {
        const { gap, speed, chosen: bright, hover } = state(cell);
        return Math.abs(speed) < 0.03 && (near(gap, 0) || near(gap, 1)) && near(bright, chosen(cell) ? 1 : 0) &&
          near(hover, cell === on || one && on ? 1 : 0);
      }) &&
      (hovered < 0 || one || near(light![0], at[hovered][0], 0.05) && near(light![1], at[hovered][1], 0.05)) &&
      (picked < 0 || near(place![0], at[picked][0], 0.05));
  }

  function draw(time: number) {
    frame = 0;
    let left = Math.min(0.05, (time - last) / 1000 || 0.016);
    last = time;
    look();
    const list = cells(), at = edges(list);
    if (!list.length) return;
    if (calm || fresh) for (let i = 0; i < 150; i++) step(0.01, list, at);
    fresh = false;
    for (; left > 0; left -= 1 / 120) step(Math.min(left, 1 / 120), list, at);
    paint(list, at);
    if (!now() && lit < 0.02) light = undefined;
    const rest = time > until && still(list, at);
    if (rest && rises && !now()) g.clearRect(-around, -around, canvas.width, canvas.height);
    if (!rest) frame = requestAnimationFrame(draw);
  }

  /** Draws until everything stands, and at least for `time` milliseconds while a style sheet moves the cells. */
  function wake(time = 0) {
    until = Math.max(until, performance.now() + time);
    if (frame) return;
    last = performance.now();
    frame = requestAnimationFrame(draw);
  }
  function face() {
    const on = now();
    for (const cell of host.children) if (cell.classList.contains('ice-cell')) cell.toggleAttribute('data-live', cell === on);
    host.toggleAttribute('data-on', Boolean(on));
    wake(names ? 340 : 0);
  }
  function measure() {
    // A text is a part of a pixel wide, which would blur every button beside it.
    for (const cell of host.querySelectorAll<HTMLElement>(':scope > .ice-cell[data-text]')) {
      cell.style.minWidth = '';
      const { width, flexGrow } = getComputedStyle(cell);
      if (flexGrow === '0') cell.style.minWidth = Math.ceil(parseFloat(width)) + 'px';
    }
    if (!names) return;
    const texts = host.querySelectorAll(':scope > .ice-cell:not([hidden]) .ice-name > span');
    host.style.setProperty('--ice-name', Math.ceil(Math.max(0, ...Array.from(texts, (text) => text.getBoundingClientRect().width))) + 'px');
  }
  function go(cell: HTMLElement | undefined) {
    if (cell === over) return;
    over = cell;
    face();
  }

  const stop = new AbortController(), { signal } = stop;
  host.addEventListener('pointermove', (event) => {
    const list = cells();
    if (one || knob) return go(list[0]);
    const box = host.getBoundingClientRect();
    const point = down ? event.clientY - box.top : event.clientX - box.left;
    // The three dots open it, not the empty place beside them.
    if ('dots' in host.dataset && !now() && point < length() - 64) return;
    const cell = list[edges(list).findIndex(([a, b]) => point >= a && point < b)] as HTMLElement | undefined;
    if (cell) go('still' in cell.dataset || (cell as HTMLButtonElement).disabled ? undefined : cell);
  }, { signal });
  host.addEventListener('pointerleave', () => {
    if (!root.matches(changing)) return go(undefined);
    // The browser takes the pointer from the page while the theme or the board changes. It may never have moved.
    const settled = new MutationObserver(() => {
      if (root.matches(changing)) return;
      settled.disconnect();
      if (!host.contains(document.elementFromPoint(...pointer))) go(undefined);
    });
    settled.observe(root, { attributes: true });
  }, { signal });
  host.addEventListener('focusin', (event) => {
    const target = event.target as HTMLElement;
    if (target.matches(':focus-visible')) go(one || knob ? cells()[0] : target.closest<HTMLElement>('.ice-cell') ?? undefined);
  }, { signal });
  host.addEventListener('focusout', () => !host.matches(':hover') && go(undefined), { signal });
  host.addEventListener('pointerdown', () => {
    pressed = true;
    wake();
    addEventListener('pointerup', () => { pressed = false; wake(); }, { once: true, signal });
  }, { signal });
  const resized = new ResizeObserver(() => { measure(); wake(60); });
  resized.observe(host);
  // React changes the buttons, the ice only follows.
  const changed = new MutationObserver(() => { measure(); face(); });
  changed.observe(host, {
    subtree: true, childList: true, characterData: true,
    attributeFilter: ['aria-pressed', 'aria-expanded', 'aria-current', 'aria-checked', 'disabled', 'hidden', 'data-main'],
  });
  const restyled = () => wake(60);
  live.add(restyled);
  measure();
  // Drawn at once: nothing may show up a frame later than the page.
  look();
  shape = round;
  draw(performance.now());

  return () => {
    stop.abort();
    resized.disconnect();
    changed.disconnect();
    cancelAnimationFrame(frame);
    live.delete(restyled);
    canvas.remove();
    for (const pane of panes) pane.remove();
  };
}

/** A view transition runs. */
const changing = '[data-theme-transition], [data-note-transition], [data-board-transition]';
let pointer: [number, number] = [-1, -1];
addEventListener('pointermove', (event) => { pointer = [event.clientX, event.clientY]; }, { capture: true, passive: true });

/** Every group on the page, to be drawn again when the theme, the shape or the screen changes. */
const live = new Set<() => void>();
const redraw = () => { for (const wake of live) wake(); };
new MutationObserver(redraw).observe(root, { attributeFilter: ['data-theme', 'data-buttons'] });
addEventListener('resize', redraw);

/** The `ref` of an element with `data-ice`. */
export const ice = (host: HTMLElement | null) => host ? make(host) : undefined;
