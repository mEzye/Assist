import { useT } from './i18n';

export function WidgetCollapseStrip({
  label,
  onCollapse,
}: {
  label: string;
  onCollapse: () => void;
}) {
  const t = useT();
  return (
    <button
      type="button"
      className="collapse-widget"
      aria-label={label}
      title={t('widget.collapseHint')}
      onClick={(event) => {
        if (event.detail === 0) onCollapse();
      }}
    />
  );
}
