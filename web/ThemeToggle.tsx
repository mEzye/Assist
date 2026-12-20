import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';
import type { MouseEvent } from 'react';
import { ThemeIcon } from './ThemeIcon';
import { useT } from './i18n';

export function ThemeToggle({ dark, onChange }: { dark: boolean; onChange: (dark: boolean) => void }) {
  const t = useT();
  const root = document.documentElement;
  const [phase, setPhase] = useState(false);
  useEffect(() => setPhase(false), [dark]);
  const label = dark ? t('theme.toLight') : t('theme.toDark');

  function toggle(event: MouseEvent<HTMLButtonElement>) {
    if (root.hasAttribute('data-theme-transition')) return;
    const next = dark ? 'light' : 'dark';

    function apply() {
      root.dataset.theme = next;
      const color = getComputedStyle(root).getPropertyValue('--canvas').trim();
      document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', color);
      onChange(next === 'dark');
      try {
        localStorage.setItem('assist-theme', next);
      } catch {
        // The theme still works when browser storage is unavailable.
      }
    }

    if (
      !document.startViewTransition || !CSS.registerProperty || root.hasAttribute('data-board-transition') ||
      matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      apply();
      return;
    }

    const rect = event.currentTarget.getBoundingClientRect();
    const x = rect.left + rect.width / 2;
    const y = rect.top + rect.height / 2;
    const radius = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y));
    root.style.setProperty('--theme-origin-x', `${x}px`);
    root.style.setProperty('--theme-origin-y', `${y}px`);
    root.style.setProperty('--theme-end-radius', `${radius + 72}px`);
    root.setAttribute('data-theme-transition', '');

    function finish() {
      root.removeAttribute('data-theme-transition');
      for (const property of ['--theme-origin-x', '--theme-origin-y', '--theme-end-radius'])
        root.style.removeProperty(property);
    }

    const transition = document.startViewTransition(() => flushSync(apply));
    void transition.ready.catch(() => {});
    void transition.finished.then(finish, finish);
  }

  return (
    <button
      type="button"
      className="icon-button theme-toggle"
      aria-label={label}
      title={label}
      onClick={toggle}
      onPointerEnter={() => !dark && setPhase(true)}
    >
      <ThemeIcon dark={dark} phase={phase} onPhaseEnd={() => setPhase(false)} />
    </button>
  );
}
