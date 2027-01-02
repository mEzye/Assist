// The shelves of a picture widget: measures the widget and stands the cards where `shelfLayout.ts` says.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { useT } from '../i18n';
import { layBooks, layFilms, thin } from './shelfLayout';
import type { Place, ShelfEntry } from './shelfLayout';

/** A spine opens when the pointer stays on it, not when it only passes over. */
const DWELL = 70;

/** Fills the scrolling element it stands in. */
export function Shelf({ entries, films, ratio, column, plain, dragging, children }: {
  entries: ShelfEntry[];
  films: boolean;
  ratio: number;
  /** In a column the widget is as tall as its shelves. */
  column: boolean;
  /** All faces out, as while a caption is typed under one. */
  plain: boolean;
  dragging: boolean;
  children: (key: string, place: Place, peek: () => void) => ReactNode;
}) {
  const t = useT();
  const [size, setSize] = useState<{ w: number; h: number }>();
  /** The spines that were under the pointer, the latest first. */
  const [front, setFront] = useState<string[]>([]);

  const list = useRef<HTMLUListElement>(null);
  const latest = useRef((_key: string) => {});
  const next = useRef<{ key?: string; timer?: number }>({});
  useEffect(() => () => clearTimeout(next.current.timer), []);

  useLayoutEffect(() => {
    // The ref of the parent is not set yet, the element is.
    const node = list.current!.parentElement!;
    const measure = () => {
      const style = getComputedStyle(node);
      const w = node.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const h = node.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      setSize((old) => old?.w === w && old.h === h ? old : { w, h });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  if (!size || size.w <= 0) return <ul ref={list} className="shelf" />;
  const height = column ? undefined : size.h;
  const shelves = films && !plain ? layFilms(entries, size.w, height, ratio, front)
    : layBooks(entries, size.w, plain ? undefined : height, ratio, front);
  function open(key: string) {
    if (!dragging && front[0] !== key) setFront((old) => [key, ...old.filter((other) => other !== key)]);
  }
  /** Found by where the spines end up, not by what slides under the pointer meanwhile. The space after a spine is its own. */
  function point(event: PointerEvent<HTMLUListElement>) {
    if (event.pointerType !== 'mouse') return;
    const box = event.currentTarget.getBoundingClientRect(), x = event.clientX - box.left, y = event.clientY - box.top;
    const key = [...shelves.places].find(([, place]) =>
      place.spine && x >= Math.round(place.x) && x < Math.round(place.x + place.w + thin) && y >= place.y && y < place.y + place.h)?.[0];
    if (key === next.current.key) return;
    clearTimeout(next.current.timer);
    next.current = { key, timer: key ? window.setTimeout(() => latest.current(key), DWELL) : undefined };
  }
  latest.current = open;
  const watched = entries.filter((entry) => entry.done).length;

  return (
    // An empty one keeps room for what is said about it.
    <ul ref={list} className="shelf" onPointerMove={point} onPointerLeave={() => {
      clearTimeout(next.current.timer);
      next.current = {};
    }} style={{ height: entries.length || !column ? shelves.height : 120 }}>
      {shelves.lines.map((y, index) => <li key={'line' + index} className="shelf-line" style={{ top: Math.round(y) }} aria-hidden />)}
      {shelves.label && (
        <li className="shelf-label" style={{ translate: `${shelves.label.x}px ${shelves.label.y}px` }}>
          {t('items.watched', { count: watched })}
        </li>
      )}
      {entries.map((entry) => {
        const place = shelves.places.get(entry.key);
        return place && children(entry.key, place, () => open(entry.key));
      })}
    </ul>
  );
}
