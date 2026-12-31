// While the loading screen is up: everything the boards will ask for, so that the first visit to each is as quick as
// the next ones.
import type { PlacedWidget } from '../../shared/widgets';
import { mediaUrl } from './images';
import { kindOf } from './registry';
import { loadItems } from './useItems';

/** The loading screen does not wait longer than this; the rest arrives behind the open board. */
const patience = 700;
/** About as many pictures as a widget shows without scrolling. */
const firstPictures = 12;

/** Held while the page lives: the browser may drop a picture nothing points to. */
const pictures = new Map<string, HTMLImageElement>();

async function warmPicture(id: string) {
  if (pictures.has(id)) return;
  const image = new Image();
  pictures.set(id, image);
  image.src = mediaUrl(id);
  await image.decode();
}

async function warmWidget(widget: PlacedWidget) {
  const { warm } = kindOf(widget.template);
  if (warm) return warm(widget);
  const small = (await loadItems(widget.id) ?? [])
    .flatMap((item) => Object.values(item.data))
    .flatMap((value) => value && typeof value === 'object' && 'small' in value ? [value.small] : []);
  await Promise.allSettled(small.slice(0, firstPictures).map(warmPicture));
}

/** Never fails: a board that could not be warmed loads as usual when it is opened. */
export async function warmBoards(widgets: PlacedWidget[], others: Promise<unknown>[]) {
  await Promise.race([
    Promise.allSettled([...widgets.map(warmWidget), ...others]),
    new Promise((resolve) => setTimeout(resolve, patience)),
  ]);
}
