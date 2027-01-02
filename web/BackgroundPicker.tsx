// The list of backgrounds to choose from, each with a small picture of it, and the glint that belongs to them.
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ImageUp, Plus } from 'lucide-react';
import { backdrop, backdrops, glint, prepareBackdrops, sampleOf, setGlint, takeOwnBackdrop } from './background';
import type { Backdrop } from './background';
import { useT } from './i18n';
import { whenIdle } from './idle';
import { Switch } from './ice/Button';
import './backgroundPicker.css';

export function useBackdropName() {
  const t = useT();
  return (id: Backdrop) => t(`background.${id}`);
}

const root = document.documentElement;
const watchTheme = (changed: () => void) => {
  const observer = new MutationObserver(changed);
  observer.observe(root, { attributeFilter: ['data-theme'] });
  return () => observer.disconnect();
};

/** The pictures of `ids` for the theme of the page, one after another when the browser is free. A new `photo` asks again. */
export function useSamples(ids: readonly Backdrop[], photo = 0) {
  const dark = useSyncExternalStore(watchTheme, () => root.dataset.theme === 'dark');
  const [samples, setSamples] = useState<{ dark: boolean; of: Partial<Record<Backdrop, string>> }>({ dark, of: {} });
  const known = ids.join();
  useEffect(() => {
    let over = false;
    let cancel = () => {};
    const waiting = [...ids];
    (function next() {
      const id = waiting.shift();
      if (!id || over) return;
      cancel = whenIdle(() => void sampleOf(id, dark).catch(() => undefined).then((picture) => {
        if (over) return;
        setSamples((old) => ({ dark, of: { ...(old.dark === dark ? old.of : {}), [id]: picture } }));
        next();
      }));
    })();
    return () => {
      over = true;
      cancel();
    };
  }, [known, dark, photo]);
  return samples.dark === dark ? samples.of : {};
}

export function BackgroundPicker({ onError }: { onError: (error: unknown) => void }) {
  const t = useT();
  const name = useBackdropName();
  const chosen = backdrop.use();
  const glinting = glint.use();
  const [photo, setPhoto] = useState(0);
  const samples = useSamples(backdrops, photo);
  useEffect(prepareBackdrops, []);
  const file = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);

  // While one background melts into another nothing on the page can be hit: a click on the panel would count as one
  // outside and close it. It ends the fade instead, and then reaches its button.
  useEffect(() => {
    let frame = 0;
    const down = (event: PointerEvent) => {
      const panel = list.current?.closest('.popover')?.getBoundingClientRect();
      const { clientX: x, clientY: y } = event;
      if (event.target !== root || !root.dataset.themeTransition || !panel ||
        x < panel.left || x > panel.right || y < panel.top || y > panel.bottom) return;
      event.stopPropagation();
      cancelAnimationFrame(frame);
      (function retry() {
        if (!root.dataset.themeTransition) return document.elementFromPoint(x, y)?.closest('button')?.click();
        for (const animation of document.getAnimations())
          if ((animation.effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition')) animation.finish();
        frame = requestAnimationFrame(retry);
      })();
    };
    addEventListener('pointerdown', down, true);
    return () => {
      cancelAnimationFrame(frame);
      removeEventListener('pointerdown', down, true);
    };
  }, []);

  // A long list opens where the chosen one is.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const box = list.current;
      const tile = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (box && tile) box.scrollTop = tile.offsetTop - (box.clientHeight - tile.offsetHeight) / 2;
    });
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <div className="backdrop-picker">
      <h2>{t('settings.background')}</h2>
      <div className="backdrop-list" ref={list}>
        {backdrops.map((id) => {
          const picture = samples[id];
          const empty = id === 'own' && !picture;
          return (
            <div className="backdrop-tile" key={id}>
              <button type="button" aria-pressed={chosen === id} data-first={chosen === id || undefined}
                onClick={() => empty ? file.current?.click() : backdrop.set(id)}>
                <span className="backdrop-frame" data-kind={id === 'none' ? 'none' : empty ? 'empty' : undefined}>
                  {picture && <span className="backdrop-sample" style={{ backgroundImage: picture }} />}
                  {empty && <Plus size={20} />}
                </span>
                <span className="backdrop-name">{name(id)}</span>
              </button>
              {id === 'own' && picture && (
                <button type="button" className="ice-glass backdrop-change" aria-label={t('settings.backgroundChange')}
                  title={t('settings.backgroundChange')} onClick={() => file.current?.click()}>
                  <ImageUp size={15} />
                </button>
              )}
            </div>
          );
        })}
      </div>
      <div className="backdrop-glint">
        <div>
          <strong>{t('settings.glint')}</strong>
          <p>{t('settings.glintFor')}</p>
        </div>
        <Switch checked={glinting} label={t('settings.glint')} onChange={() => setGlint(!glinting)} />
      </div>
      <input ref={file} type="file" accept="image/*" hidden onChange={(event) => {
        const taken = event.target.files?.[0];
        event.target.value = '';
        if (taken) void takeOwnBackdrop(taken).then(
          () => setPhoto((count) => count + 1),
          () => onError(new Error(t('settings.backgroundFailed'))),
        );
      }} />
    </div>
  );
}
