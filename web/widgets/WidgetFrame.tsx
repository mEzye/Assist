// The one container of every widget: its tile, the collapse strip, the head and the body.
import { useEffect, useRef } from 'react';
import type { HTMLAttributes, ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { ColumnContext, useColumn } from '../boardColumn';
import { WidgetCollapseStrip } from '../WidgetCollapseStrip';
import type { TileRect } from '../tiles';
import { ErrorBoundary } from './ErrorBoundary';
import './widgets.css';

export function WidgetFrame({
  id, title, subtitle, heading, actions, collapseLabel, onCollapse, tile, className, children, ...attributes
}: Omit<HTMLAttributes<HTMLElement>, 'title' | 'id'> & {
  id: string;
  title: ReactNode;
  subtitle?: ReactNode;
  /** Takes the place of the title and subtitle, for example a way back. */
  heading?: ReactNode;
  actions?: ReactNode;
  collapseLabel?: string;
  /** Without it there is no collapse strip, as in a preview. */
  onCollapse?: () => void;
  tile?: TileRect;
}) {
  // Each placed widget moves on its own when the layout changes; the timeline and notes are named in style.css.
  const own = id !== 'timeline' && id !== 'notes';
  const column = useColumn();
  const section = useRef<HTMLElement>(null);
  const wasFolded = useRef(column?.folded);
  useEffect(() => {
    const unfolded = wasFolded.current && column && !column.folded;
    wasFolded.current = column?.folded;
    if (!unfolded || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    for (const child of section.current?.querySelectorAll(':scope > :not(.panel-head)') ?? []) {
      child.animate([{ opacity: 0, translate: '0 -6px' }, { opacity: 1, translate: '0 0' }],
        { duration: 190, easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)' });
      child.animate([{ filter: 'blur(var(--motion-blur))' }, { filter: 'blur(0)', offset: 0.7 }, { filter: 'blur(0)' }], 190);
    }
  }, [column?.folded]);
  return (
    <section
      {...attributes}
      ref={section}
      data-folded={column?.folded || undefined}
      className={'panel' + (className ? ' ' + className : '')}
      data-widget={id}
      data-placed={own || undefined}
      style={own && tile ? { ...tile, ['--widget-transition' as string]: `assist-widget-${id}` } : tile}
    >
      {onCollapse && !column && <WidgetCollapseStrip label={collapseLabel!} onCollapse={onCollapse} />}
      <div className="panel-head">
        {heading ?? (
          <div className="panel-title">
            <div>
              <h2>{title}</h2>
              {subtitle != null && <p>{subtitle}</p>}
            </div>
          </div>
        )}
        {actions}
        {column && (
          <button type="button" className="icon-button quiet column-fold" aria-label={column.label}
            aria-expanded={!column.folded} onClick={column.toggle}>
            <ChevronDown size={18} />
          </button>
        )}
      </div>
      {/* What is drawn inside a widget, like a timeline in a note, is not a widget of the column. */}
      <ColumnContext.Provider value={null}>
        <ErrorBoundary>{children}</ErrorBoundary>
      </ColumnContext.Provider>
    </section>
  );
}
