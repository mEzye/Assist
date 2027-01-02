/* Buttons of Assist: one layer of ice under a group of buttons. It is whole at rest and parts around what matters:
   the button under the pointer, a chosen one, the main action.

   <div data-ice="group">  <button class="c">..</button> ..  </div>     several buttons
   <div data-ice="pick">   one of them is chosen (aria-pressed)         fires `pick`
   <div data-ice="many">   any of them are on (aria-pressed)            fires `pick`
   <div data-ice="menu">   rows, top to bottom
   <div data-ice="ask">    .c.bad asks on the spot, .c.no appears       fires `confirm`
   <button data-ice="one"><span class="c">  a button alone, never parted
   <button data-ice="switch"><span class="c"></span><span class="c"></span>  on and off (aria-checked), fires `pick`

   Style of one group, all optional: data-shape="round|square", data-from="left|right|top|bottom|center",
   data-size="s", data-hover (no ice at rest), data-dots (three dots at rest), data-column, data-solid (floats over a page).
   What is not said on the group comes from its kind, then from a parent with the same attribute, then from `Ice.style`.
   So one setting changes every button, and any button can still go its own way. */
const Ice = (() => {
  const style = { shape: 'round', from: 'right', theme: 'night' };
  const kinds = { menu: { shape: 'square' } };
  const live = new Set();
  const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
  const option = (host, key) => {
    if (host.dataset[key]) return host.dataset[key];
    if (kinds[host.dataset.ice]?.[key]) return kinds[host.dataset.ice][key];
    for (let e = host.parentNode; e; e = e.parentNode || e.host) if (e.dataset?.[key]) return e.dataset[key];
    return style[key];
  };
  const ease = (x, to, d, k) => x + (to - x) * Math.min(1, d * k);

  function make(h) {
    if (h.ice) return h.ice;
    const kind = h.dataset.ice, one = kind === 'one', sw = kind === 'switch', ask = kind === 'ask', pick = kind === 'pick' || sw;
    const V = kind === 'menu' || 'column' in h.dataset, rise = 'hover' in h.dataset || 'dots' in h.dataset, solid = 'solid' in h.dataset, names = h.classList.contains('names');
    const P = 6, c = document.createElement('canvas'), g = c.getContext('2d'), states = new WeakMap();
    h.prepend(c);
    if ('dots' in h.dataset) h.append(Object.assign(document.createElement('span'), { className: 'dots', innerHTML: '<i></i><i></i><i></i>' }));
    // Of a cell: gap after it, speed of the gap, how chosen, how hovered.
    const st = (x) => states.get(x) || (states.set(x, { g: 0, v: 0, s: 0, h: 0 }), states.get(x));
    let red = 0, at = null, held = null, open = rise ? 0 : 1, lit = 0, a0 = null, a1 = 0, p0 = null, p1 = 0, down = false, press = 0, run = 0, last = 0, cw = 0, ch = 0, fresh = true, until = 0;
    const round = () => (option(h, 'shape') === 'round' ? 1 : 0);
    let sp = round();
    const size = (x) => (V ? x.offsetHeight : x.offsetWidth), length = () => (V ? h.offsetHeight : h.offsetWidth);
    const cells = () => [...h.children].filter((x) => x.classList.contains('c') && size(x) > 5);
    const now = () => at || held;
    const chosen = (x) => (sw ? (x === h.querySelector('.c:last-of-type')) === (h.getAttribute('aria-checked') === 'true') : x.getAttribute('aria-pressed') === 'true');
    const main = (x) => x.classList.contains('cta') || h.classList.contains('cta');
    const apart = (x) => x === now() || chosen(x) || main(x);
    const edges = (C) => {
      const b = C.map((x) => (V ? [x.offsetTop, x.offsetTop + x.offsetHeight] : [x.offsetLeft, x.offsetLeft + x.offsetWidth]));
      return C.map((_, i) => [i ? (b[i - 1][1] + b[i][0]) / 2 : 0, i < C.length - 1 ? (b[i][1] + b[i + 1][0]) / 2 : length()]);
    };
    const step = (d, C, E) => {
      const on = now(), o = rise && !on ? 0 : 1;
      open = ease(open, o, d, o ? 15 : 13); lit = ease(lit, on ? 1 : 0, d, on ? 16 : 10); if (on) red = ease(red, on.classList.contains('bad') ? 1 : 0, d, 16); press = ease(press, down ? 1 : 0, d, down ? 40 : 9); sp = ease(sp, round(), d, 14);
      C.forEach((x, i) => {
        const s = st(x), t = i < C.length - 1 && !sw && !one && (apart(x) || apart(C[i + 1])) ? 1 : 0;
        s.v += ((t - s.g) * 430 - s.v * 37) * d; s.g += s.v * d; s.s = ease(s.s, chosen(x) ? 1 : 0, d, 16); s.h = ease(s.h, x === on || (one && on) ? 1 : 0, d, 16);
      });
      const k = on ? C.indexOf(on) : -1;
      if (k >= 0) { const t = one ? [0, length()] : E[k]; if (a0 === null) [a0, a1] = t; a0 = ease(a0, t[0], d, 18); a1 = ease(a1, t[1], d, 18); }
      const p = pick ? C.findIndex(chosen) : -1;
      if (p >= 0) { if (p0 === null) [p0, p1] = E[p]; p0 = ease(p0, E[p][0], d, 16); p1 = ease(p1, E[p][1], d, 16); }
    };
    const paint = (C, E) => {
      const W = h.offsetWidth, H = h.offsetHeight, q = Math.max(1, devicePixelRatio || 1), w = Math.ceil((W + P * 2) / 32) * 32, t = Math.ceil((H + P * 2) / 32) * 32;
      if (w !== cw || t !== ch) { cw = w; ch = t; c.width = w * q; c.height = t * q; c.style.width = w + 'px'; c.style.height = t + 'px'; }
      g.setTransform(q, 0, 0, q, P * q, P * q); g.clearRect(-P, -P, cw, ch);
      if (open < 0.02 || !C.length) return;
      const css = getComputedStyle(h), day = style.theme === 'day', n = C.length, len = length(), cr = V ? W : H, tall = V ? Math.min(W, C[0].offsetHeight + 4) : H;
      const G = sw ? 0 : tall >= 36 ? 5 : 3, full = Math.min(tall / 2, 19), mix = (a, b) => a + (b - a) * sp, RO = tall >= 36 ? 9 : tall >= 30 ? 8 : 7, RI = RO - 2;
      const from = option(h, 'from'), vis = rise ? len * open - (1 - open) * 30 : len, start = from === 'left' || from === 'top' ? 0 : from === 'center' ? (len - vis) / 2 : len - vis, stop = start + vis;
      const runs = []; let x0 = 0, r0 = mix(RO, full), i0 = 0;
      C.forEach((x, i) => {
        const end = i === n - 1, half = end ? 0 : Math.max(0, st(x).g) * G / 2;
        if (!end && half < 0.12) return;
        const r1 = end ? mix(RO, full) : mix(Math.min(RI, half * 3.4), Math.min(full, half / G * 2 * full));
        let a = x0, e = end ? len : E[i][1] - half, ra = r0, re = r1;
        if (rise && a < start) { a = start; ra = Math.max(ra, RO); }
        if (rise && e > stop) { e = stop; re = Math.max(re, RO); }
        if (e - a >= 6) runs.push({ a, e, ra, re, i0, i1: i });
        x0 = E[i][1] + half; r0 = r1; i0 = i + 1;
      });
      const seg = ({ a, e, ra, re }) => { const k = Math.min(1, (e - a) / (ra + re || 1)); ra *= k; re *= k; V ? g.roundRect(0.5, a + 0.5, cr - 1, e - a - 1, [ra, ra, re, re]) : g.roundRect(a + 0.5, 0.5, e - a - 1, cr - 1, [ra, re, re, ra]); };
      const path = (list = runs) => { g.beginPath(); list.forEach(seg); };
      const lin = (x0, y0, x1, y1, stops) => { const l = g.createLinearGradient(x0, y0, x1, y1); stops.forEach(([p, k]) => l.addColorStop(p, k)); return l; };
      const band = (a, e, k, A) => { if (A < 0.004) return; const f = 3, u = Math.min(0.49, 2 * f / (e - a + 2 * f)), l = V ? [0, a - f, 0, e + f] : [a - f, 0, e + f, 0]; g.fillStyle = lin(...l, [[0, `rgba(${k},0)`], [u, `rgba(${k},${A})`], [1 - u, `rgba(${k},${A})`], [1, `rgba(${k},0)`]]); g.fill(); };
      const K = day ? '20,28,44' : '206,222,250', hue = (day ? [[20, 28, 44], [196, 38, 66]] : [[206, 222, 250], [255, 120, 135]]), tone = hue[0].map((v, i) => Math.round(v + (hue[1][i] - v) * red)).join();
      g.globalAlpha = Math.min(1, open * 1.6);
      if (day && !solid) { // The lower lip of the cut catches the light.
        g.save(); g.beginPath(); g.rect(-P, -P, cw, ch); runs.forEach(seg); g.clip('evenodd'); g.translate(0, 1); path(); g.lineWidth = 1.2; g.strokeStyle = 'rgba(255,255,255,.95)'; g.stroke(); g.restore();
      }
      path();
      if (solid) { g.fillStyle = css.getPropertyValue('--solid'); g.fill(); }
      if (day) { if (!solid) { g.fillStyle = 'rgba(20,28,44,.045)'; g.fill(); } }
      else {
        g.fillStyle = lin(0, -10, W, H + 10, [[0, 'rgba(214,230,255,.2)'], [0.45, 'rgba(190,215,255,.085)'], [0.65, 'rgba(190,215,255,.075)'], [1, 'rgba(190,218,255,.16)']]); g.fill();
        g.fillStyle = lin(0, H - Math.min(13, H * 0.4), 0, H, [[0, 'rgba(150,196,255,0)'], [1, 'rgba(150,196,255,.18)']]); g.fill();
      }
      const S = day ? 0.075 : 0.2;
      if (pick && !sw && p0 !== null) band(p0, p1, K, S); else if (!sw) C.forEach((x, i) => band(E[i][0], E[i][1], K, S * st(x).s));
      // It always travels, also onto the main action, which is painted over it.
      if (a0 !== null) { const A = day ? 0.05 : one ? 0.13 : 0.19; band(a0, a1, tone, (A + ((day ? 0.1 : 0.16) - A) * red) * lit * (1 + press * 0.6)); }
      const flat = (r) => r.i0 === r.i1 && main(C[r.i0]);
      if (day) for (const r of runs) { // Light comes from above, so the upper edge throws its shade inside.
        if (flat(r)) continue;
        const s = st(C[r.i0]), deep = (solid ? 0 : 0.5) + (r.i0 === r.i1 ? 0.5 * Math.max(s.s, s.h) * (1 + press * 0.5) : 0);
        if (deep < 0.02) continue;
        g.save(); path([r]); g.clip(); path([r]); g.shadowColor = `rgba(20,28,44,${0.5 * deep})`; g.shadowBlur = (3 + 3 * deep) * q; g.shadowOffsetY = (0.8 + 1.5 * deep) * q; g.lineWidth = 1.4; g.strokeStyle = `rgba(20,28,44,${0.2 * deep})`; g.stroke(); g.restore();
      }
      path(); g.lineWidth = 1;
      g.strokeStyle = day ? (solid ? 'rgba(20,28,44,.13)' : lin(0, 0, 0, H, [[0, 'rgba(20,28,44,.2)'], [1, 'rgba(20,28,44,.07)']])) : lin(0, 0, 0, H, [[0, 'rgba(240,247,255,.46)'], [0.35, 'rgba(225,238,255,.16)'], [0.7, 'rgba(205,224,255,.16)'], [1, 'rgba(185,212,255,.38)']]);
      g.stroke();
      if (!sw) for (const r of runs) if (flat(r)) { path([r]); g.fillStyle = css.getPropertyValue('--cta'); g.fill(); g.fillStyle = `rgba(${day ? '255,255,255' : '120,150,210'},${0.16 * st(C[r.i0]).h * (1 + press * 0.6)})`; g.fill(); }
      if (sw && p0 !== null) { g.beginPath(); g.roundRect(p0 + 3, 3, p1 - p0 - 6, cr - 6, mix(5, (cr - 6) / 2)); g.fillStyle = h.getAttribute('aria-checked') === 'true' ? css.getPropertyValue('--cta') : day ? 'rgba(20,28,44,.38)' : 'rgba(200,216,245,.4)'; g.fill(); }
      g.globalAlpha = 1;
    };
    const still = (C, E) => {
      const on = now(), k = on ? C.indexOf(on) : -1, near = (x, t, e = 0.01) => Math.abs(x - t) < e;
      return near(open, rise && !on ? 0 : 1, 0.004) && near(lit, on ? 1 : 0) && (!on || near(red, on.classList.contains('bad') ? 1 : 0)) && near(press, down ? 1 : 0) && near(sp, round(), 0.004) && C.every((x) => { const s = st(x); return Math.abs(s.v) < 0.03 && near(s.s, chosen(x) ? 1 : 0) && (near(s.g, 0) || near(s.g, 1)) && near(s.h, x === on || (one && on) ? 1 : 0); }) && (k < 0 || one || (near(a0, E[k][0], 0.05) && near(a1, E[k][1], 0.05))) && (!pick || p0 === null || near(p0, E[Math.max(0, C.findIndex(chosen))][0], 0.05));
    };
    const frame = (time) => {
      let dt = Math.min(0.05, (time - last) / 1000 || 0.016); last = time;
      const C = cells(), E = edges(C);
      if (!C.length) { run = 0; return; }
      if (calm || fresh) for (let i = 0; i < 150; i++) step(0.01, C, E);
      fresh = false;
      while (dt > 0) { const d = Math.min(dt, 1 / 120); step(d, C, E); dt -= d; }
      paint(C, E);
      if (!now() && lit < 0.02) a0 = null;
      const rest = time > until && still(C, E);
      if (rest && rise && !now()) g.clearRect(-P, -P, cw, ch);
      run = rest ? 0 : requestAnimationFrame(frame);
      Ice.frames++;
    };
    const wake = (ms = 0) => { until = Math.max(until, performance.now() + ms); if (!run) { last = performance.now(); run = requestAnimationFrame(frame); } };
    const face = () => { const on = now(); for (const x of h.children) if (x.classList.contains('c')) x.classList.toggle('live', x === on); h.classList.toggle('on', !!on); wake(names ? 340 : 0); };
    const go = (x) => { if (x === at) return; at = x; face(); };
    h.addEventListener('pointermove', (e) => {
      const C = cells(); if (one || sw) return go(C[0]);
      const r = h.getBoundingClientRect(), p = V ? e.clientY - r.top : e.clientX - r.left;
      if ('dots' in h.dataset && !now() && (option(h, 'from') === 'left' ? p > 64 : p < length() - 64)) return;
      const i = edges(C).findIndex((x) => p >= x[0] && p < x[1]), x = C[i];
      if (x) go('still' in x.dataset || x.disabled ? null : x);
    });
    h.addEventListener('pointerleave', () => go(null));
    h.addEventListener('focusin', (e) => { if (e.target.matches(':focus-visible')) go(one || sw ? cells()[0] : e.target.closest('.c')); });
    h.addEventListener('focusout', () => { if (!h.matches(':hover')) go(null); });
    h.addEventListener('pointerdown', () => { down = true; wake(); addEventListener('pointerup', () => { down = false; wake(); }, { once: true }); });
    const tell = (name, detail) => h.dispatchEvent(new CustomEvent(name, { detail }));
    h.addEventListener('click', (e) => {
      const x = e.target.closest('.c'), C = [...h.querySelectorAll(':scope>.c')];
      if (sw) { const v = h.getAttribute('aria-checked') !== 'true'; h.setAttribute('aria-checked', v); tell('pick', v); }
      else if (x && kind === 'many') { x.setAttribute('aria-pressed', x.getAttribute('aria-pressed') !== 'true'); tell('pick', C.indexOf(x)); }
      else if (x && kind === 'pick') { C.forEach((y) => y.setAttribute('aria-pressed', y === x)); tell('pick', C.indexOf(x)); }
      wake();
    });
    if (ask) asking(h, wake, tell);
    const measure = () => { const l = Math.ceil(Math.max(0, ...[...h.querySelectorAll(':scope>.c:not([hidden]) .n>span')].map((x) => x.getBoundingClientRect().width))); h.style.setProperty('--w', l + 'px'); return l; };
    new ResizeObserver(() => { if (names) measure(); wake(60); }).observe(h);
    h.ice = { wake, measure, hold: (x) => { held = x; face(); } };
    live.add(h); wake();
    return h.ice;
  }
  /* Asks on the spot: the button turns into "yes", "no" parts from it. A fast second click does nothing. */
  function asking(h, wake, tell) {
    const yes = h.querySelector('.bad'), no = h.querySelector('.no'), word = yes.querySelector('span'), calmText = word.textContent; let since = 0, timer;
    const wide = (x) => { const o = x.style.cssText; x.style.transition = 'none'; x.style.width = 'auto'; x.style.padding = ''; const w = x.offsetWidth; x.style.cssText = o; x.offsetWidth; return w; };
    const turn = (text, on) => { yes.style.width = yes.offsetWidth + 'px'; word.textContent = text; yes.style.width = wide(yes) + 'px'; no.style.width = on ? wide(no) + 'px' : '0'; no.style.padding = on ? '' : '0'; no.style.marginLeft = on ? '' : '-4px'; no.tabIndex = on ? 0 : -1; wake(400); };
    const back = () => { since = 0; turn(calmText, false); };
    no.style.cssText = 'width:0;padding:0;margin-left:-4px'; no.tabIndex = -1;
    yes.addEventListener('click', () => { clearTimeout(timer); if (!since) { since = performance.now(); turn(h.dataset.ask || 'Так, видалити', true); } else if (performance.now() - since > 350) { since = 0; turn(h.dataset.done || 'Видалено', false); timer = setTimeout(back, 1300); tell('confirm'); } });
    no.addEventListener('click', back);
    h.addEventListener('pointerleave', () => { clearTimeout(timer); if (since) timer = setTimeout(back, 1800); });
  }
  const scan = (root) => { if (root.matches?.('[data-ice]')) make(root); root.querySelectorAll('[data-ice]').forEach(make); return root; };
  const set = (o) => { Object.assign(style, o); for (const h of live) h.isConnected ? h.ice.wake(60) : live.delete(h); };
  addEventListener('resize', () => set({}));
  return { style, kinds, make, scan, set, frames: 0 };
})();
