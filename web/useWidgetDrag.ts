import { useEffect, useRef } from 'react';
import type { PointerEvent } from 'react';
import { trail } from './motionTrail';
import { canSplitSideBySide } from './tiles';
import type { MinimumOf, TileEdge, WidgetId } from './tiles';

type WidgetDrop = 'dock' | { target: WidgetId; edge: TileEdge };
type GridPointer = PointerEvent<HTMLDivElement>;
type Point = { x: number; y: number; time: number };
type Tap = Point & { widget: WidgetId; pointerType: string };

const MOTION_WINDOW_MS = 100;
const MAX_RELEASE_PAUSE_MS = 65;
const MIN_THROW_DISTANCE = 38;
const MIN_THROW_SPEED = 650;

type Drag = {
  grid: HTMLDivElement;
  panel: HTMLElement;
  handle: HTMLButtonElement;
  target: HTMLElement | null;
  widget: WidgetId;
  pointer: number;
  x: number;
  y: number;
  moved: boolean;
  /** Ends the blur of the dragged widget. */
  stopTrail?: () => void;
  samples: Point[];
};

function point(event: Pick<GridPointer, 'clientX' | 'clientY' | 'timeStamp'>): Point {
  return { x: event.clientX, y: event.clientY, time: event.timeStamp };
}

function recordMotion(drag: Drag, event: GridPointer) {
  const recent = event.nativeEvent.getCoalescedEvents?.() ?? [];
  drag.samples.push(...recent.map(point), point(event));
  drag.samples = drag.samples.filter((sample) => event.timeStamp - sample.time <= MOTION_WINDOW_MS);
}

function isLeftThrow(samples: Point[], release: Point) {
  const last = samples.at(-1);
  if (!last || release.time - last.time > MAX_RELEASE_PAUSE_MS) return false;
  const recent = samples.filter((sample) => release.time - sample.time <= MOTION_WINDOW_MS);
  const start = recent[0];
  if (!start) return false;
  const elapsed = Math.max(release.time - start.time, 12);
  const distance = start.x - release.x;
  const drift = Math.abs(release.y - start.y);
  const tail = recent.find((sample) => release.time - sample.time <= 45 && sample.time < last.time);
  return distance >= MIN_THROW_DISTANCE &&
    distance * 1000 >= MIN_THROW_SPEED * elapsed &&
    distance >= drift * 1.4 &&
    (!tail || tail.x - release.x >= 6);
}

function includesPoint(bounds: DOMRect, x: number, y: number) {
  return (
    x >= bounds.left && x <= bounds.right && y >= bounds.top && y <= bounds.bottom
  );
}

function dropEdge(bounds: DOMRect, x: number, y: number, sides: boolean): TileEdge {
  const horizontal = (x - bounds.left) / bounds.width;
  const vertical = (y - bounds.top) / bounds.height;
  const edges: [TileEdge, number][] = [['top', vertical], ['bottom', 1 - vertical]];
  if (sides) edges.push(['left', horizontal], ['right', 1 - horizontal]);
  const [edge, distance] = edges.reduce((nearest, item) => item[1] < nearest[1] ? item : nearest);
  return distance <= 0.25 ? edge : 'center';
}

function clearDrag(drag: Drag, returnToSlot = false) {
  if (!drag.moved) return;
  drag.stopTrail?.();
  const animateReturn = returnToSlot && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const offset = animateReturn ? getComputedStyle(drag.panel).translate : 'none';
  drag.panel.style.removeProperty('--drag-x');
  drag.panel.style.removeProperty('--drag-y');
  drag.panel.removeAttribute('data-dragging');
  drag.target?.removeAttribute('data-drop-target');
  if (animateReturn)
    drag.panel.animate([{ translate: offset }, { translate: '0px 0px' }], {
      duration: 160,
      easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
    });
  if (animateReturn) {
    // The picture behind the widget stays in place while the widget returns over it.
    const [veil, soft] = getComputedStyle(drag.panel).backgroundPosition.split(', ');
    const [x, y] = (soft ?? '').split(' ').map(parseFloat);
    const [fromX, fromY = 0] = offset.split(' ').map(parseFloat);
    if (Number.isFinite(x + y + fromX))
      drag.panel.animate([{ backgroundPosition: `${veil}, ${x - fromX}px ${y - fromY}px` }, { backgroundPosition: `${veil}, ${x}px ${y}px` }], {
        duration: 160,
        easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
      });
    trail(drag.panel);
  }
}

export function useWidgetDrag(
  boardId: string,
  min: MinimumOf,
  onDrop: (widget: WidgetId, drop: WidgetDrop, clear?: () => void) => void,
) {
  const gesture = useRef<Drag | null>(null);
  const settling = useRef(false);
  const lastTap = useRef<Tap | null>(null);

  function cancel(pointer?: number) {
    const active = gesture.current;
    if (!active || (pointer !== undefined && pointer !== active.pointer)) return;
    gesture.current = null;
    lastTap.current = null;
    if (active.handle.hasPointerCapture(active.pointer))
      active.handle.releasePointerCapture(active.pointer);
    clearDrag(active, true);
  }

  useEffect(() => {
    const blur = () => cancel();
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') cancel();
    };
    window.addEventListener('blur', blur);
    window.addEventListener('keydown', escape);
    return () => {
      window.removeEventListener('blur', blur);
      window.removeEventListener('keydown', escape);
      cancel();
      lastTap.current = null;
    };
  }, [boardId]);

  function locate(active: Drag, event: GridPointer) {
    const x = event.clientX;
    const y = event.clientY;
    let target: HTMLElement | null = null;
    let drop: Exclude<WidgetDrop, 'dock'> | undefined;
    const panels = active.grid.querySelectorAll<HTMLElement>(':scope > [data-widget]');
    for (const panel of panels) {
      const targetId = panel.dataset.widget;
      if (panel === active.panel || !targetId) continue;
      const bounds = panel.getBoundingClientRect();
      if (!includesPoint(bounds, x, y)) continue;
      // With two widgets the target gets the whole width once the dragged one has left.
      const room = panels.length === 2 ? active.grid.clientWidth : bounds.width;
      const sides = canSplitSideBySide(active.widget, targetId, room, min);
      drop = { target: targetId, edge: dropEdge(bounds, x, y, sides) };
      target = panel;
      break;
    }
    active.panel.style.setProperty('--drag-x', `${x - active.x}px`);
    active.panel.style.setProperty('--drag-y', `${y - active.y}px`);
    if (active.target !== target) active.target?.removeAttribute('data-drop-target');
    if (target && drop && target.dataset.dropTarget !== drop.edge) target.dataset.dropTarget = drop.edge;
    active.target = target;
    return drop;
  }

  return {
    onPointerDown(event: GridPointer) {
      if (event.button !== 0 || !event.isPrimary || gesture.current || settling.current) return;
      if (!(event.target instanceof HTMLButtonElement) || !event.target.matches('.collapse-widget')) return;
      const handle = event.target;
      const panel = handle.parentElement;
      const grid = event.currentTarget;
      const widget = panel?.dataset.widget;
      if (panel?.parentElement !== grid || !widget) return;
      gesture.current = {
        grid,
        panel,
        handle,
        widget,
        target: null,
        pointer: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        moved: false,
        samples: [point(event)],
      };
      handle.setPointerCapture(event.pointerId);
    },
    onPointerMove(event: GridPointer) {
      const active = gesture.current;
      if (!active || active.pointer !== event.pointerId) return;
      recordMotion(active, event);
      if (!active.moved) {
        if (Math.hypot(event.clientX - active.x, event.clientY - active.y) < 7) return;
        active.moved = true;
        active.panel.dataset.dragging = '';
        active.stopTrail = trail(active.panel, () => 'dragging' in active.panel.dataset);
      }
      locate(active, event);
    },
    onPointerUp(event: GridPointer) {
      const active = gesture.current;
      if (!active || active.pointer !== event.pointerId) return;
      gesture.current = null;
      const release = point(event);
      if (!active.moved) {
        const previous = lastTap.current;
        const doubleTap = previous?.widget === active.widget &&
          previous.pointerType === event.pointerType && release.time - previous.time <= 350 &&
          Math.hypot(release.x - previous.x, release.y - previous.y) <= 20;
        lastTap.current = doubleTap ? null : { ...release, widget: active.widget, pointerType: event.pointerType };
        if (doubleTap) onDrop(active.widget, 'dock');
        return;
      }
      lastTap.current = null;
      active.stopTrail?.();
      const slot = locate(active, event);
      const drop = isLeftThrow(active.samples, release) ? 'dock' : slot;
      if (!drop) {
        clearDrag(active, true);
      } else {
        settling.current = true;
        onDrop(active.widget, drop, () => {
          clearDrag(active);
          settling.current = false;
        });
      }
    },
    onPointerCancel: (event: GridPointer) => cancel(event.pointerId),
    onLostPointerCapture: (event: GridPointer) => cancel(event.pointerId),
  };
}
