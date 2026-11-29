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
      title="Тягни за смужку. Кидок уліво або подвійне натискання згортає віджет"
      onClick={(event) => {
        if (event.detail === 0) onCollapse();
      }}
    />
  );
}
