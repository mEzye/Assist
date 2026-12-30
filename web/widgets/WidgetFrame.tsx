// The one container of every widget: its tile, the collapse strip, the head and the body.
import type { HTMLAttributes, ReactNode } from 'react';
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
  return (
    <section
      {...attributes}
      className={'panel' + (className ? ' ' + className : '')}
      data-widget={id}
      data-placed={own || undefined}
      style={own && tile ? { ...tile, ['--widget-transition' as string]: `assist-widget-${id}` } : tile}
    >
      {onCollapse && <WidgetCollapseStrip label={collapseLabel!} onCollapse={onCollapse} />}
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
      </div>
      <ErrorBoundary>{children}</ErrorBoundary>
    </section>
  );
}
