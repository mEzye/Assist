// The picture behind the widgets. It is drawn once for each theme, with a soft copy that shines through the widgets
// and a bright one for their edges: the page itself never blurs anything for it.
import { whenIdle } from './idle';
import { rootChoice, rootSetting } from './rootSetting';
import { canFilter, hills, paper, sea, shapes, silk } from './scenes';
import type { Draw } from './scenes';

const scenes = { hills, sea, silk, paper, shapes };
type Scene = keyof typeof scenes;
/** Photos that come with the app, each one by day and at night, see `backdrops/SOURCES.md`. */
const shipped = ['mountains', 'coast'] as const;
export type Backdrop = 'none' | 'assist' | Scene | typeof shipped[number] | 'own';
export const backdrops: Backdrop[] = ['none', 'assist', ...Object.keys(scenes) as Scene[], ...shipped, 'own'];
const isShipped = (kind: Backdrop) => (shipped as readonly string[]).includes(kind);
const fileOf = (kind: Backdrop, dark: boolean, size = '') =>
  new URL(`./backdrops/${kind}-${dark ? 'night' : 'day'}${size}.webp`, import.meta.url).href;
/** What is behind the widgets. */
export const backdrop = rootChoice<Backdrop>('backdrop', 'assist', backdrops);
/** The edges of the widgets catch the light of the picture. */
export const glint = rootSetting('glint', 'on');
export const setGlint = (on: boolean) => void fade(() => glint.set(on));

const root = document.documentElement;
/** Everything but a photo is soft, and small pixels are enough for it. */
const small = 1 / 3;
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

/** Safari knows no `filter` on a canvas: what is drawn tiny and then made large is soft as well. */
function shrunk(g: CanvasRenderingContext2D, w: number, h: number, by: number, paint: (g: CanvasRenderingContext2D) => void) {
  g.imageSmoothingQuality = 'high';
  g.drawImage(sheet(Math.max(2, w / by), Math.max(2, h / by), (tiny) => {
    tiny.scale(tiny.canvas.width / w, tiny.canvas.height / h);
    paint(tiny);
  }), 0, 0, w, h);
}

/** The sign of Assist as a light without edges: pastel by day, deep and quiet at night. */
const sign = (images: HTMLImageElement[]): Draw => (g, w, h, dark) => {
  const size = Math.max(w * 1.15, h * 1.5);
  g.fillStyle = dark ? '#04060b' : '#eef0f4';
  g.fillRect(0, 0, w, h);
  const by = size * (dark ? 0.042 : 0.028) * small;
  const put = (to: CanvasRenderingContext2D) => to.drawImage(images[dark ? 1 : 0], w * 0.47 - size * 0.55, size * -0.085, size, size * 0.9);
  g.filter = `blur(${by}px)` + (dark ? ' saturate(.74) brightness(1.2)' : '');
  g.globalAlpha = dark ? 0.95 : 1;
  if (canFilter) put(g);
  else shrunk(g, w, h, by, put);
  g.globalAlpha = 1;
  g.filter = 'none';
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
  if (canFilter) g.drawImage(from, -out, -out, w + out * 2, h + out * 2);
  else shrunk(g, w, h, by * small, (tiny) => tiny.drawImage(from, 0, 0));
  g.filter = 'none';
  g.fillStyle = over || 'transparent';
  g.fillRect(0, 0, w, h);
});

let photo: { url: string; image: HTMLImageElement } | undefined;
/** The address of the last photo, freed once the next one is on the page. */
let old: string | undefined;
let turn = 0;

/** Every picture is made once for a size of the window: the next choice of it is there at once. */
const made = new Map<string, Promise<Look>>();
function lookOf(kind: Backdrop, dark: boolean) {
  const key = [kind, dark, innerWidth, innerHeight, kind === 'own' && photo?.url].join();
  let look = made.get(key);
  if (!look) {
    made.set(key, look = make(kind, dark));
    // A photo that did not load is asked for again next time.
    look.catch(() => made.delete(key));
  }
  return look;
}
async function painter(kind: Backdrop, dark: boolean): Promise<Draw> {
  if (kind in scenes) return scenes[kind as Scene];
  if (isShipped(kind)) return cover(await picture(fileOf(kind, dark, '-small')));
  return kind === 'own' && photo ? cover(photo.image) : sign(await signs);
}
async function make(kind: Backdrop, dark: boolean): Promise<Look> {
  const w = innerWidth * small, h = innerHeight * small, own = kind === 'own' && photo;
  const paint = await painter(kind, dark);
  const from = sheet(w, h, (g) => paint(g, w, h, dark));
  // A scene is drawn sharp, a photo stays as it is, the sign is small.
  const sharp = own ? `url("${own.url}")` : kind === 'none' ? 'none'
    : isShipped(kind) ? `url("${fileOf(kind, dark)}")`
    : kind in scenes ? css(sheet(innerWidth, innerHeight, (g) => paint(g, innerWidth, innerHeight, dark))) : css(from);
  const blue = kind === 'assist' || kind === 'none';
  const look: Look = {
    '--backdrop': sharp,
    // A veil of the page keeps the text readable on strong colours. An own photo may be as dark as night by day.
    '--backdrop-soft': kind === 'none' ? 'none'
      : css(blurred(from, 30,
        // The dark places of a photo would make the widgets grey by day.
        dark ? 'saturate(1.05)' : isShipped(kind) ? 'brightness(1.22) saturate(1.4)' : 'saturate(1.3)',
        own ? dark ? 'rgb(4 6 11 / 45%)' : 'rgb(238 240 244 / 55%)'
          : blue || kind === 'hills' ? '' : dark ? 'rgb(4 6 11 / 20%)' : 'rgb(255 255 255 / 28%)')),
    '--backdrop-glint': css(dark ? blurred(from, 16, 'saturate(1.1) brightness(1.9)')
      : blurred(from, 12, 'saturate(1.6) brightness(1.12)', blue ? 'rgb(150 180 255 / 42%)' : 'rgb(255 255 255 / 20%)')),
  };
  // Decoded before they are used, so that nothing blinks.
  await Promise.all(Object.values(look).filter((value) => value.startsWith('url'))
    .map((value) => picture(value.slice(5, -2))));
  return look;
}
const isDark = () => root.dataset.theme === 'dark';

/** While the list is open: the pictures to choose from, one at a time when the browser is free. */
export function prepareBackdrops() {
  const waiting = backdrops.filter((kind) => kind !== 'own');
  let cancel = () => {};
  (function next() {
    const kind = waiting.shift();
    if (kind) cancel = whenIdle(() => void lookOf(kind, isDark()).then(next, next));
  })();
  return () => { waiting.length = 0; cancel(); };
}

let fading: Promise<unknown> | undefined;
/** The page before the change melts into the page after it, see `theme.css`. */
function fade(change: () => void) {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches ||
    root.matches('[data-theme-transition], [data-note-transition], [data-board-transition]')) return change();
  root.dataset.themeTransition = 'fade';
  const transition = document.startViewTransition(change);
  const finish = () => { delete root.dataset.themeTransition; };
  transition.ready.catch(() => {});
  fading = transition.finished.then(finish, finish);
}

/** What is on the page, by day and at night. */
let drawn: Look[] = [];
function show() {
  for (const [name, value] of Object.entries(drawn[isDark() ? 1 : 0] ?? {})) root.style.setProperty(name, value);
}

/** `softly` for a choice of the user, which must not jump. */
async function draw(softly = false) {
  const mine = ++turn;
  const kind = backdrop.get();
  if (kind === 'own' && !photo) {
    // The choice is kept, the photo is not: back to the default.
    if (!await hasOwnBackdrop()) return backdrop.set('assist');
  }
  // Without the photo the page stays plain.
  const look = (dark: boolean) => lookOf(kind, dark).catch(() => lookOf('none', dark));
  const dark = isDark(), looks: Look[] = [];
  looks[dark ? 1 : 0] = await look(dark);
  // Quick clicks: the page fades once more, straight to the last choice.
  if (softly) await fading;
  // The other theme is made meanwhile, or it would hold this one back.
  else looks[dark ? 0 : 1] = await look(!dark);
  if (mine !== turn) return;
  const put = () => {
    drawn = looks;
    show();
    // Style sheets read the kind here and not in the setting: it changes together with the pictures.
    // The number is for what copies them, like the boards above the switcher.
    root.dataset.backdropDrawn = `${kind} ${mine}`;
  };
  if (softly) fade(put);
  else put();
  if (old) URL.revokeObjectURL(old);
  old = undefined;
  await fading;
  looks[dark ? 0 : 1] = await look(!dark);
  // The theme may have changed before its look was ready.
  if (mine === turn) show();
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
  if (backdrop.get() === 'own') void draw(true);
  else backdrop.set('own');
}

/** Whether there is a photo to go back to. */
async function hasOwnBackdrop() {
  const blob = photo ? undefined : await saved().catch(() => undefined);
  if (blob && !photo) await hold(blob).catch(() => {});
  return Boolean(photo);
}

/** A small picture of a background for the list to choose from, as a value of `background-image`. None for an own photo not taken yet. */
export async function sampleOf(kind: Backdrop, dark: boolean): Promise<string | undefined> {
  if (kind === 'none' || kind === 'own' && !await hasOwnBackdrop()) return undefined;
  const paint = await painter(kind, dark);
  return css(sheet(320, 200, (g) => paint(g, 320, 200, dark)));
}

export function startBackdrop() {
  void draw();
  backdrop.listen(() => void draw(true));
  new MutationObserver(show).observe(root, { attributeFilter: ['data-theme'] });
  let timer = 0;
  addEventListener('resize', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      made.clear();
      void draw();
    }, 200);
  });
}
