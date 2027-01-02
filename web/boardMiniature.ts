// A real picture of a board, the size of a card: its elements and the styles of the page go into an SVG image, and the
// browser draws them small. The strip above the switcher then shows these pixels as dots.
import { cardHeight, cardWidth } from './boardStripSize';
import { whenQuiet } from './idle';

/** The strip is there only for a pointer that can hover. */
export const canHover = () => matchMedia('(hover: hover) and (pointer: fine)').matches;

export const quiet = () => new Promise<void>((resolve) => void whenQuiet(resolve));

/** From the edge of the card to the widgets: the round corners of the card must not cut theirs. */
const inset = 8;

/** The longer side of a picture of a widget on a card, with room for a sharp screen. */
const thumbSide = 240;
const thumbs = new Map<string, string>();

/** An SVG image loads nothing, so the pictures in it are written out. */
async function thumbOf(image: HTMLImageElement) {
  const known = thumbs.get(image.src);
  if (known) return known;
  await image.decode().catch(() => {});
  if (!image.naturalWidth) return '';
  await quiet();
  const scale = Math.min(1, thumbSide / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const thumb = canvas.toDataURL('image/webp', 0.8);
  thumbs.set(image.src, thumb);
  return thumb;
}

/** A board written out, ready to be drawn in any theme. */
export type Miniature = { markup: string; width: number; height: number };

/** `picture` is a still copy of the board on the page, see `boardPictures.ts`. */
export async function writeMiniature(picture: HTMLElement): Promise<Miniature | undefined> {
  const grid = picture.querySelector<HTMLElement>('.widget-grid');
  if (!grid) return;
  // In a document without a window the copies of the pictures are not loaded again.
  const paper = document.implementation.createHTMLDocument('');
  const copy = paper.importNode(picture, true);
  for (const name of ['data-board-copy', 'inert', 'style']) copy.removeAttribute(name);

  // A window of the same area in the proportions of the card: the widgets keep their places and fill it.
  const style = getComputedStyle(picture);
  const gutter = parseFloat(style.paddingLeft) * 2;
  const column = picture.hasAttribute('data-column');
  const area = (grid.offsetWidth + gutter) * (grid.offsetHeight + gutter);
  const width = Math.round(column ? picture.offsetWidth : Math.sqrt(area * cardWidth / cardHeight));
  const height = Math.round(width * cardHeight / cardWidth);
  const around = 2 * inset * width / cardWidth;
  const wider = (width - around) / grid.offsetWidth;
  const higher = (height - around) / grid.offsetHeight;
  if (!column) for (const tile of copy.querySelectorAll<HTMLElement>('.widget-grid > .panel')) {
    for (const side of ['left', 'width'] as const) tile.style[side] = parseFloat(tile.style[side]) * wider + 'px';
    for (const side of ['top', 'height'] as const) tile.style[side] = parseFloat(tile.style[side]) * higher + 'px';
    tile.style.setProperty('--x', tile.style.left);
    tile.style.setProperty('--y', tile.style.top);
  }
  copy.querySelector<HTMLElement>('.widget-grid')!.style.minHeight = '';

  const seen = picture.getBoundingClientRect();
  const images: [HTMLImageElement, HTMLImageElement][] = [];
  const copies = copy.getElementsByTagName('*');
  [...picture.getElementsByTagName('*')].forEach((from, i) => {
    const to = copies[i] as HTMLElement;
    if (from.scrollLeft || from.scrollTop)
      for (const child of to.children) (child as HTMLElement).style.translate = `${-from.scrollLeft}px ${-from.scrollTop}px`;
    if (from instanceof HTMLImageElement) {
      to.removeAttribute('src');
      to.removeAttribute('srcset');
      const box = from.getBoundingClientRect();
      // The window of the card may be higher, and show a little more.
      if (box.bottom > seen.top && box.top < seen.bottom + seen.height / 2) images.push([from, to as HTMLImageElement]);
    } else if (from instanceof HTMLInputElement) {
      if (from.type === 'checkbox') to.toggleAttribute('checked', from.checked);
      else to.setAttribute('value', from.value);
    } else if (from instanceof HTMLTextAreaElement) to.textContent = from.value;
    else if (from instanceof HTMLCanvasElement) to.style.background = `url(${from.toDataURL()}) 0 / 100% 100%`;
  });

  // The styles of a board depend on what it lies in.
  let node: HTMLElement = copy;
  for (let up = picture.parentElement; up && up !== document.documentElement; up = up.parentElement) {
    const parent = paper.importNode(up, false);
    parent.append(node);
    node = parent;
  }
  for (const [from, to] of images) {
    const thumb = await thumbOf(from);
    if (thumb) to.src = thumb;
  }
  const markup = new XMLSerializer().serializeToString(node)
    // Allowed in a text of a page, but not in XML.
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '');
  return { markup, width, height };
}

let styles = '';
let sheets = 0;

/** The styles of the page. More of them come with the parts that are loaded later. */
function pageStyles() {
  if (sheets === document.styleSheets.length) return styles;
  sheets = document.styleSheets.length;
  styles = [...document.styleSheets].flatMap((sheet) => {
    try {
      return [...sheet.cssRules].filter((rule) => !(rule instanceof CSSImportRule)).map((rule) => rule.cssText);
    } catch {
      // The fonts come from another site, which keeps its rules to itself.
      return [];
    }
  }).join('\n')
    // An image has no pointer and would get the looks of a phone.
    .replace(/\((?:hover: hover|pointer: fine)\)/g, '(min-width: 0px)')
    .replace(/\((?:hover: none|pointer: coarse)\)/g, '(max-width: 0px)')
    .replaceAll(']]>', '');
  return styles;
}

const escaped = (text: string) => text.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** The card itself, opaque: the neighbouring boards and the page never show through it. */
function card(ratio: number, draw?: (context: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(cardWidth * ratio);
  canvas.height = Math.round(cardHeight * ratio);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  const theme = getComputedStyle(document.documentElement);
  context.scale(ratio, ratio);
  context.beginPath();
  context.roundRect(0, 0, cardWidth, cardHeight, 13);
  context.clip();
  context.fillStyle = theme.getPropertyValue('--paper').trim();
  context.fillRect(0, 0, cardWidth, cardHeight);
  draw?.(context);
  context.globalAlpha = 0.16;
  context.strokeStyle = theme.getPropertyValue('--ink').trim();
  context.beginPath();
  context.roundRect(0.5, 0.5, cardWidth - 1, cardHeight - 1, 12.5);
  context.stroke();
  return context.getImageData(0, 0, canvas.width, canvas.height).data;
}

/** A board nobody has seen yet. */
export const blankCard = (ratio: number) => card(ratio);

/** The pixels of the card in the theme of the page, `ratio` device pixels to a pixel of CSS. */
export async function drawMiniature({ markup, width, height }: Miniature, ratio: number) {
  const root = document.documentElement;
  // A photo is a blob, which an image cannot load: its soft copy stands in for it.
  const soft = root.style.getPropertyValue('--backdrop-soft');
  const look = ['data-theme', 'data-backdrop-drawn', 'data-glint', 'class', 'style'].filter((name) => root.hasAttribute(name)).map((name) => {
    let value = root.getAttribute(name)!;
    if (name === 'style') value = value.replace(/url\("blob:[^"]*"\)/g, () => soft);
    return `${name}="${escaped(value)}"`;
  }).join(' ');
  const image = new Image();
  image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" ${look}><style><![CDATA[${pageStyles()}
*, *::before, *::after { animation: none !important; transition: none !important; scrollbar-width: none !important; }
.app { height: ${height}px !important; --edge: ${inset * width / cardWidth}px !important; --work-top: var(--edge) !important; --board-edge-height: var(--edge) !important; }
]]></style><foreignObject width="100%" height="100%">${markup}</foreignObject></svg>`);
  await image.decode();
  // Drawn larger first: letters of two pixels are smooth only when a larger picture is made smaller.
  const large = document.createElement('canvas');
  const scale = Math.ceil(4 / ratio) * ratio;
  large.width = Math.round(cardWidth * scale);
  large.height = Math.round(cardHeight * scale);
  large.getContext('2d', { willReadFrequently: true })!.drawImage(image, 0, 0, large.width, large.height);
  return card(ratio, (context) => {
    context.imageSmoothingQuality = 'high';
    context.drawImage(large, 0, 0, cardWidth, cardHeight);
  });
}
