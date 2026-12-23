import type { Locator, Page } from 'playwright-core';

type Point = { x: number; y: number };
export type Stage = ReturnType<typeof createStage>;

const ease = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/** Human-paced mouse and keyboard on top of Playwright. */
export function createStage(page: Page) {
  let cursor: Point = { x: 760, y: 560 };
  const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

  /** `spot` is the position inside the element, from 0 to 1. */
  async function moveTo(target: Locator | Point, spot: Partial<Point> = {}) {
    let to: Point;
    if ('x' in target) to = target;
    else {
      await target.waitFor();
      const box = (await target.boundingBox())!;
      to = { x: box.x + box.width * (spot.x ?? 0.5), y: box.y + box.height * (spot.y ?? 0.5) };
    }
    const from = cursor;
    const duration = Math.min(550, 220 + Math.hypot(to.x - from.x, to.y - from.y) * 0.45);
    const started = performance.now();
    for (let t = 0; t < 1; ) {
      t = Math.min(1, (performance.now() - started) / duration);
      const k = ease(t);
      await page.mouse.move(from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k);
      await pause(8);
    }
    cursor = to;
  }
  async function press() {
    await page.mouse.down();
    await pause(60);
    await page.mouse.up();
  }
  async function click(target: Locator | Point, spot?: Partial<Point>) {
    await moveTo(target, spot);
    await pause(90);
    await press();
  }
  async function doubleClick(target: Locator | Point) {
    await click(target);
    await pause(60);
    await press();
  }
  async function type(text: string, delay = 105) {
    for (const char of text) {
      await page.keyboard.type(char);
      await pause(delay);
    }
  }
  return { page, pause, moveTo, click, doubleClick, type, start: () => page.mouse.move(cursor.x, cursor.y) };
}

/** Screenshots have no mouse pointer, so the page draws its own. Runs inside the browser. */
export function drawCursor() {
  if (window !== top) return;
  addEventListener('DOMContentLoaded', () => {
    const style = document.createElement('style');
    // A separate view-transition layer keeps the pointer live while the app animates a snapshot of itself.
    style.textContent = `
      #demo-cursor { position: fixed; left: 0; top: 0; width: 20px; height: 26px; z-index: 2147483647;
        pointer-events: none; view-transition-name: demo-cursor; }
      ::view-transition-group(demo-cursor) { animation: none !important; z-index: 2147483647; }
      ::view-transition-old(demo-cursor) { display: none !important; }
      ::view-transition-new(demo-cursor) { animation: none !important; opacity: 1 !important; }`;
    const cursor = document.createElement('div');
    cursor.id = 'demo-cursor';
    cursor.innerHTML = `<svg width="20" height="26" viewBox="0 0 20 26"><path d="M2 2v18.5l4.6-4.3 3 7.2 3.6-1.5-3-7H17z"
      fill="#fff" stroke="#111" stroke-width="1.5" stroke-linejoin="round"/></svg>`;
    document.head.append(style);
    document.body.append(cursor);
    addEventListener('mousemove', (event) => {
      cursor.style.transform = `translate(${event.clientX - 2}px, ${event.clientY - 2}px)`;
    }, true);
  });
}
