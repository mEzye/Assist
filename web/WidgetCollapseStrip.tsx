import { useRef } from 'react';

export function WidgetCollapseStrip({
  label,
  onCollapse,
}: {
  label: string;
  onCollapse: () => void;
}) {
  const lastTap = useRef<number | undefined>(undefined);

  return (
    <button
      type="button"
      className="collapse-widget"
      aria-label={label}
      title="Натисни двічі, щоб згорнути"
      onClick={(event) => {
        if (event.detail === 0 || event.detail === 2) {
          lastTap.current = undefined;
          onCollapse();
        } else if (
          event.nativeEvent instanceof PointerEvent &&
          event.nativeEvent.pointerType === 'touch'
        ) {
          const now = performance.now();
          if (lastTap.current !== undefined && now - lastTap.current <= 350) {
            lastTap.current = undefined;
            onCollapse();
          } else {
            lastTap.current = now;
          }
        }
      }}
    />
  );
}
