import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

const popoverGap = 8;
const popoverGutter = 16;

// A dialog anchored under the button that opened it, aligned to the button's edge nearest the viewport
// edge and clamped to the viewport. It scales in from the button; there is no scrim. A click outside,
// Esc or a click on a trigger (the anchor, or `toggle`) dismisses it after the close animation.
export function Popover({
  title,
  anchor,
  toggle,
  close,
  onClosing,
  children,
}: {
  title: string;
  anchor: HTMLElement;
  toggle?: HTMLElement | null;
  close: () => void;
  onClosing: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const [place, setPlace] = useState<CSSProperties>();
  const [closing, setClosing] = useState(false);
  const dismiss = useCallback(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) close();
    else {
      setClosing(true);
      onClosing();
    }
  }, [close, onClosing]);

  useLayoutEffect(() => {
    function position() {
      const node = panel.current;
      if (!node) return;
      const rect = anchor.getBoundingClientRect();
      const width = node.offsetWidth;
      const preferred = rect.left + rect.width / 2 > innerWidth / 2 ? rect.right - width : rect.left;
      const left = Math.max(popoverGutter, Math.min(preferred, innerWidth - popoverGutter - width));
      const top = rect.bottom + popoverGap;
      setPlace({
        left,
        top,
        maxHeight: innerHeight - top - popoverGutter,
        transformOrigin: `${rect.left + rect.width / 2 - left}px ${(rect.top + rect.bottom) / 2 - top}px`,
      });
    }
    position();
    addEventListener('resize', position);
    return () => removeEventListener('resize', position);
  }, [anchor]);

  // The panel is hidden until it is placed, and a hidden element cannot take the focus.
  const placed = Boolean(place);
  useEffect(() => {
    if (placed) panel.current?.focus({ preventScroll: true });
  }, [placed]);
  // Only when it goes away: the listeners below are renewed on every render of the app.
  useEffect(() => () => {
    if (!document.activeElement || document.activeElement === document.body) anchor.focus({ preventScroll: true });
  }, [anchor]);

  useEffect(() => {
    const node = panel.current;
    const triggers = toggle ? [anchor, toggle] : [anchor];
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!node?.contains(target) && !triggers.some((trigger) => trigger.contains(target))) dismiss();
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    for (const trigger of triggers) trigger.addEventListener('click', dismiss);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      for (const trigger of triggers) trigger.removeEventListener('click', dismiss);
    };
  }, [anchor, toggle, dismiss]);

  return (
    <section
      ref={panel}
      className="modal panel popover"
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      data-closing={closing || undefined}
      style={place ?? { visibility: 'hidden' }}
      onAnimationEnd={(event) => closing && event.target === event.currentTarget && close()}
    >
      <div className="modal-head">
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}
