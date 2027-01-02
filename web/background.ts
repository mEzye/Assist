// The picture behind the widgets. It is drawn once for each theme, with a soft copy that shines through the widgets
// and a bright one for their edges: the page itself never blurs anything for it.
import { rootChoice, rootSetting } from './rootSetting';

export type Backdrop = 'assist' | 'none' | 'hills' | 'own';
export const backdrops: Backdrop[] = ['none', 'assist', 'hills', 'own'];
/** What is behind the widgets. */
export const backdrop = rootChoice<Backdrop>('backdrop', 'assist', backdrops);
/** The edges of the widgets catch the light of the picture. */
export const glint = rootSetting('glint', 'on');

const root = document.documentElement;
/** Everything but a photo is soft, and small pixels are enough for it. */
const small = 1 / 3;
type Draw = (g: CanvasRenderingContext2D, w: number, h: number, dark: boolean) => void;
/** The values of the style sheet: the picture, what shines through a widget, and the light on the edges. */
type Look = Record<'--backdrop' | '--backdrop-soft' | '--backdrop-glint', string>;

function picture(source: string) {
  const image = new Image();
  image.src = source;
  return image.decode().then(() => image);
}
const signs = Promise.all([
  picture(new URL('./assets/entry-mark-light.svg', import.meta.url).href),
  picture(new URL('./assets/entry-mark-dark.svg', import.meta.url).href),
]);

const cover = (image: HTMLImageElement): Draw => (g, w, h) => {
  const scale = Math.max(w / image.naturalWidth, h / image.naturalHeight);
  const width = image.naturalWidth * scale, height = image.naturalHeight * scale;
  g.drawImage(image, (w - width) / 2, (h - height) / 2, width, height);
};

/** The sign of Assist as a light without edges: pastel by day, deep and quiet at night. */
const sign = (images: HTMLImageElement[]): Draw => (g, w, h, dark) => {
  const size = Math.max(w * 1.15, h * 1.5);
  g.fillStyle = dark ? '#04060b' : '#eef0f4';
  g.fillRect(0, 0, w, h);
  g.filter = `blur(${size * (dark ? 0.042 : 0.028) * small}px)` + (dark ? ' saturate(.74) brightness(1.2)' : '');
  g.globalAlpha = dark ? 0.95 : 1;
  g.drawImage(images[dark ? 1 : 0], w * 0.47 - size * 0.55, size * -0.085, size, size * 0.9);
  g.globalAlpha = 1;
  g.filter = 'none';
};

const hills: Draw = (g, w, h, dark) => {
  const sky = g.createLinearGradient(0, 0, 0, h);
  (dark ? ['#0b1524', '#21374a', '#b4694a'] : ['#b9d2df', '#e4e3d8', '#f4c79b']).forEach((tone, i) => sky.addColorStop([0, 0.45, 0.85][i], tone));
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  g.fillStyle = dark ? '#f0c08a' : '#fff6e2';
  g.beginPath();
  g.arc(w * 0.68, h * 0.3, h * 0.05, 0, 7);
  g.fill();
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

function sheet(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w);
  canvas.height = Math.round(h);
  draw(canvas.getContext('2d')!);
  return canvas;
}
const css = (canvas: HTMLCanvasElement) => `url("${canvas.toDataURL('image/webp', 0.96)}")`;

/** Blurred beyond its own edges, or they would fade. */
const blurred = (from: HTMLCanvasElement, by: number, colours: string, over = '') => sheet(from.width, from.height, (g) => {
  const w = from.width, h = from.height, out = by * small * 2;
  g.filter = `blur(${by * small}px) ${colours}`;
  g.drawImage(from, -out, -out, w + out * 2, h + out * 2);
  g.filter = 'none';
  g.fillStyle = over || 'transparent';
  g.fillRect(0, 0, w, h);
});

let looks: Look[] = [];
let photo: { url: string; image: HTMLImageElement } | undefined;
/** The photo before this one, let go once it is off the screen. */
let old: string | undefined;
let turn = 0;

/** Puts the pictures of the theme on the page. They are drawn already, so a change of the theme has them at once. */
function show() {
  const look = looks[root.dataset.theme === 'dark' ? 1 : 0];
  if (look) for (const [name, value] of Object.entries(look)) root.style.setProperty(name, value);
}

async function draw() {
  const mine = ++turn, images = await signs;
  let kind = backdrop.get();
  if (kind === 'own' && !photo) {
    const blob = await saved().catch(() => undefined);
    if (blob) await hold(blob).catch(() => {});
    // The choice is kept, the photo is not: back to the default.
    if (!photo) return backdrop.set('assist');
  }
  if (mine !== turn) return;
  const w = innerWidth * small, h = innerHeight * small, own = kind === 'own' && photo;
  // A sharp picture of the hills, a photo as it is, everything else small.
  const made = [false, true].map((dark): Look => {
    const paint = own ? cover(own.image) : kind === 'hills' ? hills : sign(images);
    const from = sheet(w, h, (g) => paint(g, w, h, dark));
    const sharp = own ? `url("${own.url}")` : kind === 'none' ? 'none'
      : kind === 'hills' ? css(sheet(innerWidth, innerHeight, (g) => hills(g, innerWidth, innerHeight, dark))) : css(from);
    const blue = kind === 'assist' || kind === 'none';
    return {
      '--backdrop': sharp,
      // A photo may be as dark as night by day: a veil of the page keeps the text readable.
      '--backdrop-soft': kind === 'none' ? 'none'
        : css(blurred(from, 30, dark ? 'saturate(1.05)' : 'saturate(1.3)', own ? dark ? 'rgb(4 6 11 / 45%)' : 'rgb(238 240 244 / 55%)' : '')),
      '--backdrop-glint': css(dark ? blurred(from, 16, 'saturate(1.1) brightness(1.9)')
        : blurred(from, 12, 'saturate(1.6) brightness(1.12)', blue ? 'rgb(150 180 255 / 42%)' : 'rgb(255 255 255 / 20%)')),
    };
  });
  // Decoded before they are used, so that nothing blinks.
  await Promise.all(made.flatMap((look) => Object.values(look)).filter((value) => value.startsWith('url'))
    .map((value) => picture(value.slice(5, -2)).catch(() => {})));
  if (mine !== turn) return;
  looks = made;
  show();
  if (old) URL.revokeObjectURL(old);
  old = undefined;
  // For what copies the pictures, like the boards above the switcher.
  root.dataset.backdropDrawn = String(mine);
}

/** The photo stays in this browser. It is too large for the plain storage. */
function store<T>(mode: IDBTransactionMode, use: (files: IDBObjectStore) => IDBRequest<T>) {
  return new Promise<T>((resolve, reject) => {
    const open = indexedDB.open('assist', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('files');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const request = use(open.result.transaction('files', mode).objectStore('files'));
      request.onerror = () => reject(request.error);
      request.onsuccess = () => resolve(request.result);
    };
  });
}
const saved = () => store<Blob | undefined>('readonly', (files) => files.get('backdrop'));

async function hold(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const image = await picture(url);
  old = photo?.url;
  photo = { url, image };
}

/** Takes a picture of the user as the background. */
export async function takeOwnBackdrop(file: File) {
  const image = await createImageBitmap(file);
  // No larger than the screen can show.
  const scale = Math.min(1, Math.max(screen.width, screen.height) * devicePixelRatio / Math.max(image.width, image.height));
  const canvas = sheet(image.width * scale, image.height * scale, (g) => g.drawImage(image, 0, 0, image.width * scale, image.height * scale));
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', 0.88));
  if (!blob) throw new Error('No picture');
  await hold(blob);
  // Without the storage it holds until the page is closed.
  await store('readwrite', (files) => files.put(blob, 'backdrop')).catch(() => {});
  if (backdrop.get() === 'own') void draw();
  else backdrop.set('own');
}

/** Whether there is a photo to go back to. */
export const hasOwnBackdrop = async () => Boolean(photo || await saved().catch(() => undefined));

export function startBackdrop() {
  void draw();
  backdrop.listen(() => void draw());
  new MutationObserver(show).observe(root, { attributeFilter: ['data-theme'] });
  let timer = 0;
  addEventListener('resize', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => void draw(), 200);
  });
}
