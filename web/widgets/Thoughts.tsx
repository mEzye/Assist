// Cards of words in columns, their letters as large as the widget has room for. From `design/parts/5-widgets.js`.
import { useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';

const gap = 9;

/** Puts every card into the shortest column and returns the height of the tallest one. */
function stack(list: HTMLElement, columns: number) {
  const width = (list.clientWidth - gap * (columns - 1)) / columns;
  const cards = [...list.children] as HTMLElement[];
  const heights = Array<number>(columns).fill(0);
  for (const card of cards) card.style.width = width + 'px';
  for (const card of cards) {
    const at = heights.indexOf(Math.min(...heights));
    card.style.left = at * (width + gap) + 'px';
    card.style.top = heights[at] + 'px';
    heights[at] += card.offsetHeight + gap;
  }
  const height = Math.max(0, ...heights);
  list.style.height = height + 'px';
  return height;
}

export function Thoughts({ children }: { children: ReactNode }) {
  const list = useRef<HTMLUListElement>(null);
  const [size, setSize] = useState('');

  useLayoutEffect(() => {
    // The ref of the parent is not set yet, the element is.
    const node = list.current!.parentElement!;
    const watch = new ResizeObserver(() => setSize(node.clientWidth + 'x' + node.clientHeight));
    watch.observe(node);
    return () => watch.disconnect();
  }, []);

  useLayoutEffect(() => {
    const node = list.current!;
    const width = node.clientWidth, room = node.parentElement!.clientHeight - 12;
    if (!width) return;
    const fewest = Math.ceil((width + gap) / 380), most = Math.max(1, Math.floor((width + gap) / 158));
    for (const roomy of [true, false])
      for (let columns = fewest; columns <= most; columns++) {
        node.dataset.fit = roomy ? 'roomy' : '';
        if (roomy && (width - gap * (columns - 1)) / columns < 215) continue;
        if (stack(node, columns) <= room) return;
      }
    node.dataset.fit = 'slim';
    stack(node, most);
  }, [children, size]);

  return <ul ref={list} className="thoughts">{children}</ul>;
}
