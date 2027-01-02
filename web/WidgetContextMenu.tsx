import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import type { LucideIcon } from 'lucide-react';
import { ice } from './ice/ice';

export type MenuAction = { label: string; icon: LucideIcon; run: () => void; danger?: boolean };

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

  useLayoutEffect(() => ice(menu.current), []);
  useLayoutEffect(() => {
    const panel = menu.current;
    if (!panel) return;
    const margin = 8;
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
    const dismiss = () => close(false);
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
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') event.preventDefault();
      close(true);
      return;
    }
    const buttons = Array.from(event.currentTarget.querySelectorAll('button'));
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
    <div className="widget-context-menu" data-ice="menu" data-solid="" role="menu" aria-label={title} ref={menu} onKeyDown={navigate}>
      {actions.map(({ label, icon: Icon, run, danger }) => (
        <button type="button" role="menuitem" tabIndex={-1} key={label} className="ice-cell" data-danger={danger || undefined}
          onClick={() => close(true, run)}>
          <Icon size={16} aria-hidden="true" /> {label}
        </button>
      ))}
    </div>
  );
}
