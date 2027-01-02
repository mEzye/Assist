// What the board needs to know about a kind of widget: icon, name, smallest size and, for one with its own code, the component.
import { lazy } from 'react';
import type { ComponentType } from 'react';
import { Clock3, CloudSun, FileText, Images, LayoutList, Lightbulb, NotebookText, Sun } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { isSingleWidget, standardTemplate, standardTemplates } from '../../shared/widgets';
import type { PlacedWidget, WidgetTemplate } from '../../shared/widgets';
import { translate } from '../i18n';
import type { StringKey } from '../i18n';
import type { TileRect } from '../tiles';

/** What every placed widget gets, the ones drawn from a template and the ones with their own code. */
export type WidgetProps = {
  widget: PlacedWidget;
  /** Missing when the template was deleted. */
  template?: WidgetTemplate;
  tile?: TileRect;
  /** The small preview at the dock: no controls. */
  compact?: boolean;
  onCollapse: () => void;
  onError: (error: unknown) => void;
};

type WidgetKind = {
  icon: LucideIcon;
  min: { width: number; height: number };
  /** Standard templates are named in the reader's language. */
  name?: StringKey;
  expand?: StringKey;
  collapse?: StringKey;
  /** Draws a standard widget whose view is `builtin`; use `separate`. Without it `TemplateWidget` draws the template. */
  component?: ComponentType<WidgetProps>;
  /** Loads the code, and what it shows, before the widget is on the screen. */
  warm?: (widget: PlacedWidget) => Promise<unknown>;
};

/** The code of a widget in its own file. Loaded ahead, it is drawn at once, without waiting as `lazy` does. */
function separate(
  load: () => Promise<{ default: ComponentType<WidgetProps>; warm?: (widget: PlacedWidget) => Promise<unknown> }>,
): Pick<WidgetKind, 'component' | 'warm'> {
  return {
    component: lazy(load),
    async warm(widget) {
      const module = await load();
      kindOf(widget.template).component = module.default;
      await module.warm?.(widget);
    },
  };
}

const standard: Record<string, WidgetKind> = {
  timeline: {
    icon: Clock3, min: { width: 252, height: 164 }, name: 'widget.timeline',
    expand: 'widget.expandTimeline', collapse: 'timeline.collapse',
  },
  notes: {
    icon: FileText, min: { width: 188, height: 124 }, name: 'widget.notes',
    expand: 'widget.expandNotes', collapse: 'widget.collapseNotes',
  },
  pictures: { icon: Images, min: { width: 188, height: 164 }, name: 'widgets.pictures' },
  ideas: { icon: Lightbulb, min: { width: 188, height: 140 }, name: 'widgets.ideas' },
  today: {
    icon: Sun, min: { width: 220, height: 164 }, name: 'widgets.today',
    ...separate(() => import('./daily/TodayWidget')),
  },
  dayNotes: {
    icon: NotebookText, min: { width: 188, height: 124 }, name: 'widgets.dayNotes',
    ...separate(() => import('./daily/DayNotesWidget')),
  },
  weather: {
    icon: CloudSun, min: { width: 188, height: 124 }, name: 'widgets.weather',
    ...separate(() => import('./daily/WeatherWidget')),
  },
};
const custom: WidgetKind = { icon: LayoutList, min: { width: 188, height: 140 } };

export const kindOf = (template: string) => standard[template] ?? custom;

/** The standard widgets a board can hold any number of. */
export const placeable = standardTemplates.filter((item) => !isSingleWidget(item.id));

export const templateName = (template: WidgetTemplate) => {
  const key = standardTemplate(template.id) && standard[template.id]?.name;
  return key ? translate(key) : template.name;
};

/** One widget of a board, as the grid, the dock and the menus name it. */
export function describeWidget(id: string, placed: PlacedWidget[], templates: WidgetTemplate[]) {
  const widget = isSingleWidget(id) ? undefined : placed.find((item) => item.id === id);
  const templateId = widget?.template ?? id;
  const kind = kindOf(templateId);
  const template = standardTemplate(templateId) ?? templates.find((item) => item.id === templateId);
  const title = widget?.title || (template ? templateName(template) : translate('widgets.unknown'));
  return {
    widget,
    template,
    title,
    icon: kind.icon,
    min: kind.min,
    expandLabel: kind.expand ? translate(kind.expand) : translate('widgets.expandNamed', { name: title }),
    collapseLabel: kind.collapse ? translate(kind.collapse) : translate('widgets.collapseNamed', { name: title }),
  };
}
