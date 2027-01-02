// The shelves of a picture widget: measures the widget and stands the cards where `shelfLayout.ts` says.
import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { useT } from '../i18n';
import { layBooks, layFilms } from './shelfLayout';
import type { Place, ShelfEntry } from './shelfLayout';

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
  const watched = entries.filter((entry) => entry.done).length;

  return (
    // An empty one keeps room for what is said about it.
    <ul ref={list} className="shelf" style={{ height: entries.length || !column ? shelves.height : 120 }}>
      {shelves.lines.map((y, index) => <li key={'line' + index} className="shelf-line" style={{ top: Math.round(y) }} aria-hidden />)}
      {shelves.label && (
        <li className="shelf-label" style={{ translate: `${shelves.label.x}px ${shelves.label.y}px` }}>
          {t('items.watched', { count: watched })}
        </li>
      )}
      {entries.map((entry) => {
        const place = shelves.places.get(entry.key);
        return place && children(entry.key, place, () => {
          if (!dragging && front[0] !== entry.key) setFront((old) => [entry.key, ...old.filter((key) => key !== entry.key)]);
        });
      })}
    </ul>
  );
}
