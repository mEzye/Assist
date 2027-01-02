// The sizes and places of items: how a picture sits in its cell and where a moved item goes.

/** The sides of a copy no longer than `max`, never larger than the original. */
export function fitWithin(width: number, height: number, max: number) {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/**
 * Covers stand on a common line, like books on a shelf. One close to the shape of its cell fills it;
 * any other is shown whole, with the share of the cell it takes in percent.
 */
export function coverBox(width: number, height: number, cell: number) {
  const shape = width / height / cell;
  if (shape > 0.88 && shape < 1.14) return { width: 100, height: 100 };
  return shape > 1 ? { width: 100, height: 100 / shape } : { width: 100 * shape, height: 100 };
}

/** An order between two neighbours, so that moving one item writes only that item. */
export function orderBetween(before: number | undefined, after: number | undefined) {
  if (before === undefined) return after === undefined ? 1 : after - 1;
  return after === undefined ? before + 1 : (before + after) / 2;
}
