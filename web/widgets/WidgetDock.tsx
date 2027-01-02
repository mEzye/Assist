// The tabs of collapsed widgets at the left edge, with a preview on hover.
import type { CSSProperties, HTMLAttributes, ReactNode } from 'react';
import { ice } from '../ice/ice';
import { useT } from '../i18n';
import type { WidgetId } from '../tiles';
import type { describeWidget } from './registry';

export function WidgetDock({ collapsed, describe, preview, setPreview, renderPreview, onExpand, menuOpen, inert, events }: {
  collapsed: WidgetId[];
  describe: (id: WidgetId) => ReturnType<typeof describeWidget>;
  preview: WidgetId | undefined;
  setPreview: (id: WidgetId | undefined) => void;
  renderPreview: (id: WidgetId) => ReactNode;
  onExpand: (id: WidgetId) => void;
  menuOpen: boolean;
  inert: boolean;
  events: HTMLAttributes<HTMLDivElement>;
}) {
  const t = useT();
  return (
    <div className="widget-dock-zone" onPointerLeave={() => setPreview(undefined)}>
      <div className="dock-grip" />
      <div
        className="widget-dock"
        data-ice="menu"
        data-solid=""
        ref={ice}
        role="group"
        inert={inert}
        aria-label={t('widget.dockLabel')}
        {...events}
      >
        {collapsed.map((id) => {
          const { icon: Icon, title, expandLabel } = describe(id);
          return (
            <button
              key={id}
              className="ice-cell dock-item"
              data-widget={id}
              aria-label={expandLabel}
              onPointerEnter={(event) => {
                if (event.pointerType === 'mouse' && !menuOpen) setPreview(id);
              }}
              onFocus={(event) => {
                if (!menuOpen && event.currentTarget.matches(':focus-visible')) setPreview(id);
              }}
              onBlur={() => setPreview(undefined)}
              onClick={() => onExpand(id)}
            >
              <Icon size={16} />
              <span>{title}</span>
            </button>
          );
        })}
      </div>
      {preview && collapsed.includes(preview) && (
        <div
          key={preview}
          className="widget-preview"
          style={{ '--item-index': collapsed.indexOf(preview) } as CSSProperties}
          inert
        >
          {renderPreview(preview)}
        </div>
      )}
    </div>
  );
}
