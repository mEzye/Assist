import { useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { clampTileRatio } from './tiles';
import type { Divider, TileResize } from './tiles';
import { useT } from './i18n';

export function useTileCanvas(boardId: string | undefined) {
  const canvas = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });

  useLayoutEffect(() => {
    const grid = canvas.current;
    const workspace = grid?.parentElement;
    if (!grid || !workspace) return;

    function measure() {
      if (!grid || !workspace) return;
      const style = getComputedStyle(workspace);
      const width = grid.clientWidth;
      const height = workspace.clientHeight - parseFloat(style.paddingTop) - parseFloat(style.paddingBottom);
      setSize((old) => old.width === width && old.height === height ? old : { width, height });
    }

    const observer = new ResizeObserver(measure);
    observer.observe(grid);
    observer.observe(workspace);
    measure();
    return () => observer.disconnect();
  }, [boardId]);

  return { canvas, size };
}

export function TileDivider({ divider, onPreview, onCommit }: {
  divider: Divider;
  onPreview: (resize?: TileResize) => void;
  onCommit: (resize: TileResize) => void;
}) {
  const t = useT();
  const drag = useRef<{ pointer: number; start: number; divider: Divider } | null>(null);
  const across = divider.axis === 'x';

  function measure(event: PointerEvent<HTMLDivElement>) {
    const active = drag.current;
    if (!active || active.pointer !== event.pointerId) return;
    const { axis, path, compact, span, ratio, min, max } = active.divider;
    const coordinate = axis === 'x' ? event.clientX : event.clientY;
    return { path, compact, ratio: clampTileRatio(ratio + (coordinate - active.start) / span, min, max) };
  }

  function cancel() {
    if (!drag.current) return;
    drag.current = null;
    onPreview();
  }

  return (
    <div
      role="separator"
      aria-label={t('tile.resize')}
      aria-orientation={across ? 'vertical' : 'horizontal'}
      aria-valuemin={Math.round(divider.min * 100)}
      aria-valuemax={Math.round(divider.max * 100)}
      aria-valuenow={Math.round(divider.ratio * 100)}
      tabIndex={0}
      className="tile-divider"
      data-axis={divider.axis}
      style={divider.rect}
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0 || divider.min === divider.max) return;
        drag.current = { pointer: event.pointerId, start: across ? event.clientX : event.clientY, divider };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const next = measure(event);
        if (next) onPreview(next);
      }}
      onPointerUp={(event) => {
        const next = measure(event);
        if (!next) return;
        const initial = drag.current?.divider.ratio;
        drag.current = null;
        if (next.ratio === initial) onPreview();
        else onCommit(next);
      }}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          const pointer = drag.current?.pointer;
          cancel();
          if (pointer !== undefined && event.currentTarget.hasPointerCapture(pointer))
            event.currentTarget.releasePointerCapture(pointer);
          return;
        }
        const back = across ? 'ArrowLeft' : 'ArrowUp';
        const forward = across ? 'ArrowRight' : 'ArrowDown';
        if (event.key !== back && event.key !== forward) return;
        event.preventDefault();
        const step = event.shiftKey ? 0.1 : 0.04;
        const ratio = clampTileRatio(divider.ratio + (event.key === forward ? step : -step), divider.min, divider.max);
        if (ratio !== divider.ratio) onCommit({ path: divider.path, compact: divider.compact, ratio });
      }}
    />
  );
}
