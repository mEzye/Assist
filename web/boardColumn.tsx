// A narrow board is one column that scrolls as a page, not a mosaic. Widgets learn it from the context here.
import { createContext, useContext, useEffect, useState } from 'react';
import { useT } from './i18n';
import './boardColumn.css';

/** A widget grid narrower than this is a column: a phone, or a narrow window. */
const columnBelow = 600;
export const isColumn = (width: number) => width > 0 && width < columnBelow;

export type ColumnPlace = {
  /** Of the widget grid. */
  width: number;
  folded: boolean;
  /** What the fold button does now. */
  label: string;
  toggle: () => void;
};

/** Null in the mosaic, in previews and inside another widget. */
export const ColumnContext = createContext<ColumnPlace | null>(null);
export const useColumn = () => useContext(ColumnContext);

const smallestCell = { portrait: 96, square: 96, landscape: 150 };
export const columnGap = 12;

/** How many covers stand side by side in a widget of a column. */
export function gridColumns(width: number, ratio: keyof typeof smallestCell) {
  // The widget's side insets and borders.
  const inner = width - 28;
  return Math.max(2, Math.floor((inner + columnGap) / (smallestCell[ratio] + columnGap)));
}

/** In a column a long collection shows its first `limit` entries until asked for all. */
export function useFirstRows(total: number, limit: number) {
  const column = useColumn();
  const [open, setOpen] = useState(false);
  // Hiding a single one is not worth a button.
  const long = !!column && total > limit + 1;
  return { long, open, setOpen, shown: long && !open ? limit : total };
}

export function ShowAll({ rows, total }: { rows: ReturnType<typeof useFirstRows>; total: number }) {
  const t = useT();
  if (!rows.long) return null;
  return (
    <button type="button" className="column-all" aria-expanded={rows.open} onClick={(event) => {
      const widget = event.currentTarget.closest('[data-widget]');
      rows.setOpen(!rows.open);
      // Folding a long one back must not leave the reader far below it.
      if (rows.open) requestAnimationFrame(() => widget?.scrollIntoView({ block: 'nearest' }));
    }}>
      {rows.open ? t('widgets.showLess') : t('widgets.showAll', { count: total })}
    </button>
  );
}

/** A new board starts at its top; an opened note comes to the top of the screen. */
export function useColumnScroll(column: boolean, boardId: string, noteId: string | undefined) {
  useEffect(() => {
    if (column) document.querySelector('.workspace')?.scrollTo({ top: 0 });
  }, [boardId]);

  useEffect(() => {
    if (!column || !noteId) return;
    const frame = requestAnimationFrame(() => document.querySelector('.widget-grid > .notes-panel')?.scrollIntoView({
      block: 'start',
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    }));
    return () => cancelAnimationFrame(frame);
  }, [noteId]);
}
