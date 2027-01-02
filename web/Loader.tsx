import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import './loader.css';
import { useT } from './i18n';
import type { LoaderCall } from './loader.worker';
import { fallMs, shownAtLeast } from './loaderTimes';

type Phase = 'hidden' | 'in' | 'out';

// Started with the page, so that the dots are ready when the loading screen appears.
const worker = new Worker(new URL('./loader.worker.ts', import.meta.url), { type: 'module' });
const tell = (call: LoaderCall, transfer: Transferable[] = []) => worker.postMessage(call, transfer);

/** Full-screen loading overlay. Shown as soon as `active`, then kept until the mark has formed. */
export function Loader({ active }: { active: boolean }) {
  const t = useT();
  const [phase, setPhase] = useState<Phase>(active ? 'in' : 'hidden');
  const host = useRef<HTMLDivElement>(null);
  const since = useRef(0);
  if (active && phase === 'hidden') setPhase('in');
  const visible = phase !== 'hidden';

  // Before the first paint: the work that follows would hold the dots back.
  useLayoutEffect(() => {
    // An old browser shows the screen without the dots.
    if (!visible || !('OffscreenCanvas' in window)) return;
    // A canvas can be given away only once, so each showing has its own.
    const canvas = document.createElement('canvas');
    canvas.className = 'loader-canvas';
    host.current!.append(canvas);
    const style = getComputedStyle(canvas);
    const surface = canvas.transferControlToOffscreen();
    tell({
      canvas: surface, ratio: devicePixelRatio || 1, still: matchMedia('(prefers-reduced-motion: reduce)').matches,
      dot: style.getPropertyValue('--loader-dot').trim(), light: style.getPropertyValue('--loader-dot-hi').trim(),
    }, [surface]);
    return () => {
      tell({ stop: true });
      canvas.remove();
    };
  }, [visible]);

  useEffect(() => {
    if (phase === 'hidden') return;
    if (phase === 'in') since.current = performance.now();
    tell({ phase });
  }, [phase]);

  useEffect(() => {
    if (active && phase === 'out') setPhase('in');
    if (!active && phase === 'in') {
      const timer = window.setTimeout(() => setPhase('out'), Math.max(0, shownAtLeast - (performance.now() - since.current)));
      return () => clearTimeout(timer);
    }
    if (phase === 'out') {
      const timer = window.setTimeout(() => setPhase('hidden'), fallMs);
      return () => clearTimeout(timer);
    }
  }, [active, phase]);

  if (!visible) return null;
  return <div className="loader" ref={host} data-phase={phase} role="status" aria-label={t('loader.label')} />;
}
