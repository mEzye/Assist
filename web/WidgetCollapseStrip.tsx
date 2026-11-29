export function WidgetCollapseStrip({
  label,
  onCollapse,
}: {
  label: string;
  onCollapse: () => void;
}) {
  return (
    <button
      type="button"
      className="collapse-widget"
      aria-label={label}
      title="Подвійне натискання або кидок уліво згортає віджет"
      onClick={(event) => {
        if (event.detail === 0) onCollapse();
      }}
    />
  );
}
