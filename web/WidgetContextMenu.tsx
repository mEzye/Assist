import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, ReactNode } from 'react';
import { ChevronRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { flushSync } from 'react-dom';
import { ice } from './ice/ice';

/** `sub` opens beside its row, and the menu stays. */
export type MenuAction = { label: string; icon: LucideIcon; danger?: boolean } & (
  { run: () => void; sub?: undefined } | { run?: undefined; sub: ReactNode });

const margin = 8;

export function WidgetContextMenu({ title, x, y, anchor, actions, onClose }: {
  title: string;
  x: number;
  y: number;
  anchor: HTMLElement;
  actions: MenuAction[];
  onClose: () => void;
}) {
  const menu = useRef<HTMLDivElement>(null);
  const closing = useRef(false);
  const exit = useRef<Animation>(undefined);

  const side = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState<string>();
  const timer = useRef(0);
  /** What is typed in the second menu must not go away by itself. */
  const typing = () => side.current?.querySelector('textarea');
  const sub = actions.find((action) => action.label === open)?.sub;
  /** Not at once: the pointer crosses other rows on its way to the second menu. */
  const soon = (label?: string) => {
    if (typing()) return;
    clearTimeout(timer.current);
    timer.current = window.setTimeout(setOpen, 180, label);
  };
  useEffect(() => () => clearTimeout(timer.current), []);

  useLayoutEffect(() => {
    const panel = side.current, main = menu.current;
    if (!panel || !main) return;
    const place = () => {
      const row = main.querySelector<HTMLElement>('[aria-expanded="true"]')!;
      const right = main.offsetLeft + main.offsetWidth + 5, width = panel.offsetWidth;
      const fits = right + width <= innerWidth - margin;
      // With no room on either side it lies over the menu.
      const left = fits ? right : Math.max(margin, main.offsetLeft - 5 - width);
      const top = Math.min(main.offsetTop + row.offsetTop, innerHeight - margin - panel.offsetHeight);
      panel.style.left = `${left - main.offsetLeft}px`;
      panel.style.top = `${Math.max(margin, top) - main.offsetTop}px`;
      panel.style.transformOrigin = fits ? 'left top' : 'right top';
    };
    place();
    const resized = new ResizeObserver(place);
    resized.observe(panel);
    return () => resized.disconnect();
  }, [sub && open]);
  useLayoutEffect(() => {
    const panel = menu.current;
    if (!panel) return;
    const width = panel.offsetWidth;
    const height = panel.offsetHeight;
    const right = x + width > innerWidth - margin;
    const up = y + height > innerHeight - margin;
    const left = Math.max(margin, Math.min(right ? x - width : x, innerWidth - width - margin));
    const top = Math.max(margin, Math.min(up ? y - height : y, innerHeight - height - margin));
    panel.style.left = `${left}px`;
    panel.style.top = `${top}px`;
    panel.style.transformOrigin = `${right ? 'right' : 'left'} ${up ? 'bottom' : 'top'}`;
    panel.querySelector('button')?.focus({ preventScroll: true });
  }, [x, y]);

  const close = useCallback((restoreFocus: boolean, action?: () => void) => {
    const panel = menu.current;
    if (!panel || closing.current) return;
    closing.current = true;
    if (restoreFocus && anchor.isConnected) anchor.focus({ preventScroll: true });
    panel.inert = true;

    function finish() {
      onClose();
      action?.();
    }

    if (matchMedia('(prefers-reduced-motion: reduce)').matches || !panel.animate) {
      finish();
      return;
    }
    const style = getComputedStyle(panel);
    const animation = panel.animate(
      [{ opacity: style.opacity, transform: style.transform, filter: 'blur(0)' },
        { opacity: 0, transform: 'scale(.97)', filter: 'blur(var(--motion-blur))' }],
      { duration: 95, easing: 'ease-in', fill: 'forwards' },
    );
    exit.current = animation;
    void animation.finished.then(finish, () => {});
  }, [anchor, onClose]);

  useEffect(() => {
    function outside(event: Event) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) close(false);
    }
    const dismiss = () => typing() || close(false);
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('wheel', outside, { passive: true, capture: true });
    window.addEventListener('blur', dismiss);
    window.addEventListener('resize', dismiss);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('wheel', outside, true);
      window.removeEventListener('blur', dismiss);
      window.removeEventListener('resize', dismiss);
    };
  }, [close]);

  useEffect(() => () => exit.current?.cancel(), []);

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    const inside = side.current?.contains(event.target as Node);
    if (inside && (event.key === 'Escape' || event.key === 'ArrowLeft' && !(event.target instanceof HTMLTextAreaElement))) {
      event.preventDefault();
      event.stopPropagation();
      setOpen(undefined);
      menu.current!.querySelector<HTMLElement>('[aria-expanded="true"]')!.focus();
      return;
    }
    if (event.target instanceof HTMLTextAreaElement) return;
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      close(true);
      return;
    }
    if (event.key === 'ArrowRight' && (event.target as Element).ariaHasPopup) {
      event.preventDefault();
      flushSync(() => setOpen((event.target as HTMLElement).textContent!.trim()));
      side.current?.querySelector<HTMLElement>('button:not([aria-label])')?.focus();
      return;
    }
    const buttons = Array.from((inside ? side.current! : event.currentTarget.firstElementChild!).querySelectorAll('button'));
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next: number;
    switch (event.key) {
      case 'ArrowDown': next = (current + 1) % buttons.length; break;
      case 'ArrowUp': next = (current - 1 + buttons.length) % buttons.length; break;
      case 'Home': next = 0; break;
      case 'End': next = buttons.length - 1; break;
      default: return;
    }
    event.preventDefault();
    buttons[next]?.focus({ preventScroll: true });
  }

  return (
    <div className="widget-context-menu" ref={menu} onKeyDown={navigate}>
      <div data-ice="menu" data-solid="" role="menu" aria-label={title} ref={ice}>
        {actions.map(({ label, icon: Icon, run, danger, sub: more }) => (
          <button type="button" role="menuitem" tabIndex={-1} key={label} className="ice-cell" data-danger={danger || undefined}
            aria-haspopup={more ? 'menu' : undefined} aria-expanded={more ? open === label : undefined}
            onPointerEnter={(event) => event.pointerType === 'mouse' && soon(more ? label : undefined)}
            onClick={run ? () => close(true, run) : () => {
              clearTimeout(timer.current);
              setOpen(label);
            }}>
            <Icon size={16} aria-hidden="true" /> {label} {more && <ChevronRight size={14} aria-hidden="true" />}
          </button>
        ))}
      </div>
      {sub && <div key={open} ref={side} className="sub-menu" onPointerEnter={() => clearTimeout(timer.current)}>{sub}</div>}
    </div>
  );
}
