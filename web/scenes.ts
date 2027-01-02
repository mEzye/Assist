// The drawn backgrounds: each one has a day and a night, and fits a window of any shape.
export type Draw = (g: CanvasRenderingContext2D, w: number, h: number, dark: boolean) => void;

export const canFilter = 'filter' in CanvasRenderingContext2D.prototype;

/** Tones spread evenly, or at their own places: `['#fff', 0.3]`. */
function blend(g: CanvasRenderingContext2D, [x0, y0, x1, y1]: number[], tones: (string | [string, number])[]) {
  const gradient = g.createLinearGradient(x0, y0, x1, y1);
  tones.forEach((tone, i) => typeof tone === 'string' ? gradient.addColorStop(i / (tones.length - 1), tone) : gradient.addColorStop(tone[1], tone[0]));
  return gradient;
}
function fill(g: CanvasRenderingContext2D, w: number, h: number, tones: (string | [string, number])[], across = false) {
  g.fillStyle = blend(g, [0, 0, across ? w : 0, h], tones);
  g.fillRect(0, 0, w, h);
}
function disc(g: CanvasRenderingContext2D, x: number, y: number, r: number) {
  g.beginPath();
  g.arc(x, y, r, 0, 7);
  g.fill();
}

export const hills: Draw = (g, w, h, dark) => {
  fill(g, w, h, dark ? [['#0b1524', 0], ['#21374a', 0.45], ['#b4694a', 0.85]] : [['#b9d2df', 0], ['#e4e3d8', 0.45], ['#f4c79b', 0.85]]);
  g.fillStyle = dark ? '#f0c08a' : '#fff6e2';
  disc(g, w * 0.68, h * 0.3, h * 0.05);
  (dark ? ['#3a4a57', '#24333f', '#15212b', '#0a121a'] : ['#a9bdc0', '#86a3a5', '#5f8586', '#3f6668']).forEach((tone, i) => {
    g.fillStyle = tone;
    g.beginPath();
    g.moveTo(0, h);
    for (let x = 0; x <= w + 6; x += 6)
      g.lineTo(x, h * (0.44 + i * 0.13 + 0.07 * Math.sin(x / w * (6 + i * 0.8) + i * 2.1) + 0.03 * Math.sin(x / w * (17 - i * 2) + i)));
    g.lineTo(w, h);
    g.fill();
  });
};

/** A large sun over the water by day, a moon at night, with their path of light. */
export const sea: Draw = (g, w, h, dark) => {
  const line = h * 0.56, x = w * 0.64, r = h * 0.2;
  fill(g, w, line, dark ? ['#071019', '#0e2836', '#1f5560', '#5d9a91'] : ['#ffd9a0', '#ffb784', '#fb8f74', '#ef6f6c']);
  g.fillStyle = blend(g, [0, line - r * 1.6, 0, line], dark ? ['#fff3d6', '#f2cf9a'] : ['#fffbe9', '#ffe3a3']);
  disc(g, x, line - r * 0.62, r);
  // Long flat clouds, one across the sun.
  g.lineCap = 'round';
  for (const [cx, cy, length, width] of [[0.52, 0.42, 0.2, 0.016], [0.72, 0.35, 0.16, 0.011], [0.2, 0.2, 0.22, 0.014], [0.3, 0.235, 0.14, 0.01], [0.88, 0.15, 0.12, 0.01]]) {
    g.strokeStyle = dark ? 'rgb(18 56 68 / 80%)' : 'rgb(255 236 205 / 75%)';
    g.lineWidth = h * width;
    g.beginPath();
    g.moveTo(w * (cx - length / 2), h * cy);
    g.lineTo(w * (cx + length / 2), h * cy);
    g.stroke();
  }
  g.save();
  g.beginPath();
  g.rect(0, line, w, h);
  g.clip();
  g.translate(0, line);
  fill(g, w, h - line, dark ? ['#2b6a70', '#123f4c', '#081d28'] : ['#7cc4b4', '#2f9a9c', '#0f6b7c']);
  // The path of light: wide far away, broken into strokes closer.
  for (let i = 0; i < 15; i++) {
    const near = i / 14, y = (h - line) * (0.035 + near ** 1.5 * 0.9), long = r * (1.75 - near * 0.9) * (0.72 + 0.28 * Math.sin(i * 2.4));
    g.strokeStyle = dark ? `rgb(250 226 180 / ${75 - near * 55}%)` : `rgb(255 238 190 / ${92 - near * 55}%)`;
    g.lineWidth = h * (0.005 + near * 0.009);
    g.beginPath();
    g.moveTo(x - long / 2 + Math.sin(i * 1.9) * r * 0.16, y);
    g.lineTo(x + long / 2 + Math.sin(i * 1.9) * r * 0.16, y);
    g.stroke();
  }
  g.restore();
  // The shore in front.
  (dark ? ['#0a2029', '#050f16'] : ['#12576a', '#0b3f52']).forEach((tone, i) => {
    g.fillStyle = tone;
    g.beginPath();
    g.moveTo(0, h);
    for (let at = 0; at <= w + 6; at += 6) {
      const t = at / w;
      g.lineTo(at, h * (0.8 + i * 0.09 + 0.16 * Math.min(1, t * (1.5 - i * 0.2)) ** 1.6 + 0.012 * Math.sin(t * 19 + i * 2)));
    }
    g.lineTo(w, h);
    g.fill();
  });
};

/** Wide folds of silk, each with its own light and a shadow under it. */
export const silk: Draw = (g, w, h, dark) => {
  const folds = dark
    ? [['#0c1a2b', '#1d5f74', '#2aa198'], ['#102b44', '#c2543f', '#f0a35e'], ['#1b1222', '#8f2f45', '#e2604a'], ['#0b1a2a', '#1a6c78', '#58c0a4'], ['#070d17', '#123246', '#1d6070']]
    : [['#ffe7bd', '#ffc27a', '#ff9a62'], ['#ffd1c4', '#ff8f7d', '#f45f62'], ['#fff0d4', '#ffd585', '#ffb04c'], ['#c9efe6', '#63cbc0', '#1f9aa4'], ['#e6f6ee', '#9fdccb', '#4fb4ae']];
  fill(g, w, h, dark ? ['#070c15', '#0f2434'] : ['#fff6e6', '#ffe2c2'], true);
  const edge = (i: number, t: number) => h * (0.1 + i * 0.185 + 0.2 * Math.sin(t * 3.4 + i * 0.75 + 0.4) * (1 - i * 0.09) + 0.07 * Math.sin(t * 7.1 - i * 1.3));
  folds.forEach((tones, i) => {
    const path = new Path2D();
    path.moveTo(-9, h * 1.1);
    for (let x = -9; x <= w + 9; x += 6) path.lineTo(x, edge(i, x / w));
    path.lineTo(w + 9, h * 1.1);
    g.save();
    g.shadowColor = dark ? 'rgb(0 0 0 / 65%)' : 'rgb(150 62 40 / 32%)';
    g.shadowBlur = h * 0.07;
    g.shadowOffsetY = -h * 0.008;
    g.fillStyle = blend(g, i % 2 ? [w, 0, w * 0.1, h * 0.75] : [0, h * 0.1, w, h * 0.85], tones);
    g.fill(path);
    g.restore();
    if (!canFilter) return;
    // The light lies along the fold, a little under its edge.
    g.save();
    g.clip(path);
    g.filter = `blur(${h * 0.022}px)`;
    g.strokeStyle = dark ? 'rgb(255 226 190 / 26%)' : 'rgb(255 255 255 / 70%)';
    g.lineWidth = h * 0.035;
    g.beginPath();
    for (let x = -9; x <= w + 9; x += 6) g.lineTo(x, edge(i, x / w) + h * 0.018);
    g.stroke();
    g.restore();
  });
};

/** Sheets of paper with a hole in each, one over another. */
export const paper: Draw = (g, w, h, dark) => {
  const sheets = dark
    ? ['#f2a65a', '#d9644a', '#a33f45', '#642f3b', '#35293a', '#1a2131', '#0c131e']
    : ['#1d7f8c', '#35a79c', '#8fd0b0', '#f7e2a0', '#ffc27d', '#ff9f80', '#ffd9c7'];
  g.fillStyle = sheets[0];
  g.fillRect(0, 0, w, h);
  sheets.slice(1).forEach((tone, i) => {
    const path = new Path2D(), size = 0.17 + i * 0.092;
    path.rect(-h, -h, w + h * 2, h * 3);
    for (let a = 0; a <= 360; a += 2) {
      const t = a * Math.PI / 180;
      const r = size * (1 + 0.13 * Math.sin(t * 3 + i * 0.55) + 0.07 * Math.sin(t * 5 - i * 0.8) + 0.03 * Math.sin(t * 8 + i));
      const x = w * (0.6 - i * 0.012) + Math.cos(t) * r * w * 0.92, y = h * (0.45 + i * 0.01) + Math.sin(t) * r * h * 1.08;
      if (a) path.lineTo(x, y);
      else path.moveTo(x, y);
    }
    path.closePath();
    g.save();
    g.shadowColor = dark ? 'rgb(0 0 0 / 60%)' : 'rgb(94 40 24 / 38%)';
    g.shadowBlur = h * 0.045;
    g.shadowOffsetY = h * 0.016;
    g.fillStyle = tone;
    g.fill(path, 'evenodd');
    g.restore();
  });
};

/** A poster of plain shapes on a grid. */
export const shapes: Draw = (g, w, h, dark) => {
  const size = h / 3, tones = dark
    ? { page: '#10161d', a: '#c8553d', b: '#e0a33e', c: '#1f6f78', d: '#274353', e: '#e9dcc3' }
    : { page: '#f6ecd9', a: '#e8694a', b: '#f4b942', c: '#2a9d8f', d: '#a9d6c9', e: '#264653' };
  g.fillStyle = tones.page;
  g.fillRect(0, 0, w, h);
  type Tone = keyof typeof tones;
  // The cell, its back, its shape and the corner or side where the shape starts.
  const cells: [Tone, Tone, 'quarter' | 'half' | 'disc' | 'rings' | 'leaf', number][][] = [
    [['page', 'd', 'quarter', 2], ['page', 'a', 'disc', 0], ['d', 'c', 'half', 0], ['b', 'page', 'quarter', 1], ['page', 'e', 'leaf', 0], ['a', 'b', 'half', 2]],
    [['b', 'a', 'half', 1], ['c', 'd', 'leaf', 1], ['page', 'b', 'rings', 3], ['page', 'c', 'quarter', 3], ['a', 'page', 'disc', 0], ['page', 'd', 'quarter', 0]],
    [['page', 'c', 'leaf', 0], ['page', 'b', 'quarter', 0], ['e', 'a', 'quarter', 2], ['d', 'page', 'half', 2], ['page', 'a', 'rings', 1], ['c', 'b', 'disc', 0]],
  ];
  for (let row = 0; row < 3; row++) for (let col = 0; col * size < w; col++) {
    const [back, tone, kind, turn] = cells[row][col % 6];
    g.save();
    g.translate((col + 0.5) * size, (row + 0.5) * size);
    g.fillStyle = tones[back];
    g.fillRect(-size / 2 - 0.5, -size / 2 - 0.5, size + 1, size + 1);
    // A little over its cell, or seams would show.
    g.scale(1.004, 1.004);
    g.rotate(turn * Math.PI / 2);
    g.beginPath();
    g.rect(-size / 2, -size / 2, size, size);
    g.clip();
    g.fillStyle = tones[tone];
    const half = size / 2;
    if (kind === 'disc') disc(g, 0, 0, half * 0.72);
    if (kind === 'quarter') disc(g, -half, -half, size);
    if (kind === 'half') disc(g, -half, 0, half);
    if (kind === 'rings') [1, 0.75, 0.5, 0.25].forEach((part, i) => {
      g.fillStyle = tones[i % 2 ? back : tone];
      disc(g, -half, -half, size * part);
    });
    if (kind === 'leaf') {
      g.beginPath();
      g.arc(-half, half, size, -Math.PI / 2, 0);
      g.arc(half, -half, size, Math.PI / 2, Math.PI);
      g.fill();
    }
    g.restore();
  }
};
