import { useEffect, useRef } from 'react';
import type { PointerEvent } from 'react';
import { LAST_MINUTE as LAST, TIMELINE_SCALE as SCALE } from './model';
import './taskEditor.css';

/** The two edges of a task card that change its start and its end, by a quarter hour. */
export function TaskGrips({ start, end, onSize, onDone }: {
  start: number;
  end: number;
  onSize: (start: number, end: number) => void;
  /** The edge was let go; `kept` is false when the browser took the pointer away. */
  onDone?: (start: number, end: number, kept: boolean) => void;
}) {
  const drop = useRef<() => void>(undefined);
  // They may go away in the middle of a pull, as with Escape, and then no pointer event comes.
  useEffect(() => () => drop.current?.(), []);
  function drag(down: PointerEvent<HTMLSpanElement>, edge: 'start' | 'end') {
    if (down.button !== 0) return;
    // The card under the edge is neither moved nor clicked.
    down.stopPropagation();
    down.preventDefault();
    const grip = down.currentTarget, x = down.clientX;
    let size: [number, number] = [start, end];
    grip.setPointerCapture(down.pointerId);
    grip.onpointermove = (move) => {
      if (Math.abs(move.clientX - x) < 3 && size[0] === start && size[1] === end) return;
      const at = Math.round(((edge === 'start' ? start : end) + (move.clientX - x) / SCALE) / 15) * 15;
      size = edge === 'start' ? [Math.max(0, Math.min(end - 15, at)), end] : [start, Math.min(LAST, Math.max(start + 15, at))];
      onSize(...size);
    };
    drop.current = () => onDone?.(start, end, false);
    grip.onpointerup = grip.onpointercancel = (up) => {
      grip.onpointermove = grip.onpointerup = grip.onpointercancel = null;
      drop.current = undefined;
      onDone?.(...size, up.type === 'pointerup');
    };
  }
  return (['start', 'end'] as const).map((edge) => (
    <span key={edge} className="task-grip" data-edge={edge} onPointerDown={(down) => drag(down, edge)}
      onClick={(event) => event.stopPropagation()} />
  ));
}
