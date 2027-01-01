import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';

const popoverGap = 8;
const popoverGutter = 16;
/** Above a button of the capsule it must clear the capsule too. */
const popoverLift = 14;

// A dialog anchored under the button that opened it, aligned to the button's edge nearest the viewport
// edge and clamped to the viewport; above the button where there is no room under it. It scales in from the button; there is no scrim. A click outside,
// Esc or a click on a trigger (the anchor, or `toggle`) dismisses it after the close animation.
export function Popover({
  title,
  anchor,
  toggle,
  compact,
  close,
  onClosing,
  children,
}: {
  title: string;
  anchor: HTMLElement;
  toggle?: HTMLElement | null;
  /** A small panel without a heading. The focus goes to its first field. */
  compact?: boolean;
  close: () => void;
  onClosing: () => void;
  children: ReactNode | ((dismiss: () => void) => ReactNode);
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
      const middle = rect.left + rect.width / 2;
      const preferred = compact ? middle - width / 2 : rect.left + rect.width / 2 > innerWidth / 2 ? rect.right - width : rect.left;
      const left = Math.max(popoverGutter, Math.min(preferred, innerWidth - popoverGutter - width));
      const up = compact && rect.bottom + popoverGap + node.offsetHeight > innerHeight - popoverGutter;
      const top = up ? rect.top - popoverLift - node.offsetHeight : rect.bottom + popoverGap;
      setPlace({
        left,
        top,
        // A small panel always fits, and a limit of whole pixels would give it scrollbars.
        maxHeight: compact ? undefined : innerHeight - top - popoverGutter,
        transformOrigin: `${middle - left}px ${(rect.top + rect.bottom) / 2 - top}px`,
      });
    }
    position();
    addEventListener('resize', position);
    return () => removeEventListener('resize', position);
  }, [anchor, compact]);

  // The panel is hidden until it is placed, and a hidden element cannot take the focus.
  const placed = Boolean(place);
  useEffect(() => {
    if (!placed) return;
    const field = compact ? panel.current?.querySelector('input') : undefined;
    (field ?? panel.current)?.focus({ preventScroll: true });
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
      data-compact={compact || undefined}
      data-closing={closing || undefined}
      style={place ?? { visibility: 'hidden' }}
      onAnimationEnd={(event) => closing && event.target === event.currentTarget && close()}
    >
      {!compact && (
        <div className="modal-head">
          <h2>{title}</h2>
        </div>
      )}
      {typeof children === 'function' ? children(dismiss) : children}
    </section>
  );
}
