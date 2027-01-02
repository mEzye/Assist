// Dragging an item to a new place inside its widget. A mouse drags at once, a finger after a short hold.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { trail } from '../motionTrail';

type Drag = {
  key: string;
  pointer: number;
  x: number;
  y: number;
  element: HTMLElement;
  hold?: number;
  ghost?: HTMLElement;
  offset?: { x: number; y: number };
  order: string[];
};

const holdTime = 380;
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** `keys` in their current order. Each draggable element has `data-key`. */
export function useReorder(container: RefObject<HTMLElement | null>, keys: string[], move: (key: string, order: string[]) => void) {
  const [dragging, setDragging] = useState<{ key: string; order: string[] }>();
  const drag = useRef<Drag>(undefined);
  /** A drag ends with a click that must not open the item. */
  const dragged = useRef(false);
  const places = useRef(new Map<string, DOMRect>());

  // The others slide to their new places.
  useLayoutEffect(() => {
    const next = new Map<string, DOMRect>();
    for (const element of container.current?.querySelectorAll<HTMLElement>('[data-key]') ?? []) {
      const key = element.dataset.key!;
      const now = element.getBoundingClientRect();
      const old = places.current.get(key);
      next.set(key, now);
      if (old && drag.current?.ghost && !still() && (old.x !== now.x || old.y !== now.y)) {
        element.animate([{ translate: `${old.x - now.x}px ${old.y - now.y}px` }, { translate: '0 0' }],
          { duration: 160, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
        trail(element);
      }
    }
    places.current = next;
  });

  const finish = useRef((_commit: boolean) => {});
  finish.current = (commit) => {
    const active = drag.current;
    if (!active) return;
    drag.current = undefined;
    clearTimeout(active.hold);
    if (!active.ghost) return;
    active.ghost.remove();
    setDragging(undefined);
    setTimeout(() => { dragged.current = false; });
    if (commit && active.order.join() !== keys.join()) move(active.key, active.order);
  };

  function lift(active: Drag, x: number, y: number) {
    const box = active.element.getBoundingClientRect();
    const ghost = active.element.cloneNode(true) as HTMLElement;
    ghost.removeAttribute('data-key');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.classList.add('item-ghost');
    // A card on a shelf is placed by its own transform.
    ghost.style.transform = 'none';
    Object.assign(ghost.style, { width: box.width + 'px', height: box.height + 'px' });
    const inherited = getComputedStyle(active.element);
    for (const name of ['--cell-shape', '--columns']) ghost.style.setProperty(name, inherited.getPropertyValue(name));
    document.body.append(ghost);
    active.ghost = ghost;
    active.offset = { x: active.x - box.left, y: active.y - box.top };
    dragged.current = true;
    follow(active, x, y);
    trail(ghost, () => true);
    setDragging({ key: active.key, order: active.order });
  }

  function follow(active: Drag, x: number, y: number) {
    active.ghost!.style.translate = `${x - active.offset!.x}px ${y - active.offset!.y}px`;
  }

  useEffect(() => {
    const onMove = (event: PointerEvent) => {
      const active = drag.current;
      if (!active || event.pointerId !== active.pointer) return;
      if (!active.ghost) {
        const far = Math.hypot(event.clientX - active.x, event.clientY - active.y) > 6;
        if (!far) return;
        // A finger that moves before the hold is over is scrolling.
        if (event.pointerType === 'touch') finish.current(false);
        else lift(active, event.clientX, event.clientY);
        return;
      }
      follow(active, event.clientX, event.clientY);
      // The widget scrolls in the mosaic, the whole board in a column.
      const own = container.current?.closest<HTMLElement>('.widget-body');
      const scroller = own && own.scrollHeight > own.clientHeight ? own : container.current?.closest<HTMLElement>('.workspace');
      if (scroller) {
        const box = scroller.getBoundingClientRect();
        if (event.clientY < box.top + 28) scroller.scrollTop -= 12;
        else if (event.clientY > box.bottom - 28) scroller.scrollTop += 12;
      }
      const over = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-key]');
      const target = over?.dataset.key;
      if (!over || !target || target === active.key || !container.current?.contains(over) || over.getAnimations().length) return;
      const order = active.order.filter((key) => key !== active.key);
      // Past the target when it was ahead of the dragged one, before it otherwise.
      const forward = active.order.indexOf(active.key) < active.order.indexOf(target);
      order.splice(order.indexOf(target) + (forward ? 1 : 0), 0, active.key);
      active.order = order;
      setDragging({ key: active.key, order });
    };
    const onUp = (event: PointerEvent) => {
      if (event.pointerId === drag.current?.pointer) finish.current(true);
    };
    const onCancel = (event: PointerEvent) => {
      if (event.pointerId === drag.current?.pointer) finish.current(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && drag.current?.ghost) {
        event.preventDefault();
        finish.current(false);
      }
    };
    const holdScroll = (event: TouchEvent) => {
      if (drag.current?.ghost) event.preventDefault();
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('touchmove', holdScroll, { passive: false });
    // A finger that holds a lifted item must not also open the menu of the widget.
    const holdMenu = (event: Event) => {
      if (!drag.current?.ghost) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('contextmenu', holdMenu, true);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('touchmove', holdScroll);
      window.removeEventListener('contextmenu', holdMenu, true);
      finish.current(false);
    };
  }, []);

  return {
    order: dragging?.order ?? keys,
    dragging: dragging?.key,
    /** True right after a drag. */
    wasDragged: () => dragged.current,
    start(key: string, event: ReactPointerEvent<HTMLElement>) {
      if (event.button !== 0 || !event.isPrimary || drag.current) return;
      if ((event.target as Element).closest('input, textarea, a, [data-no-drag]')) return;
      const active: Drag = {
        key, pointer: event.pointerId, x: event.clientX, y: event.clientY, element: event.currentTarget, order: keys,
      };
      drag.current = active;
      if (event.pointerType === 'touch')
        active.hold = window.setTimeout(() => lift(active, active.x, active.y), holdTime);
    },
  };
}
