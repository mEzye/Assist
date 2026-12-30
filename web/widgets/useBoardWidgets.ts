// The widgets of the open board: which there are, where their tiles lie, and what can be done with them.
import type { Dispatch, SetStateAction } from 'react';
import { flushSync } from 'react-dom';
import { isSingleWidget, singleWidgets } from '../../shared/widgets';
import type { PlacedWidget, SingleWidget, WidgetTemplate } from '../../shared/widgets';
import { isColumn } from '../boardColumn';
import type { DeleteRequest } from '../ConfirmDelete';
import { translate } from '../i18n';
import { api } from '../model';
import type { Board, Workspace } from '../model';
import { canSplitSideBySide, columnOrder, layoutTiles, neighbourSplit, placeTile, readTiles, swapSides, turnSplit } from '../tiles';
import type { TileResize, WidgetId } from '../tiles';
import { describeWidget, kindOf } from './registry';
import type { BoardLayout, useBoardLayout } from './useBoardLayout';

export function idList(value: unknown): WidgetId[] {
  return Array.isArray(value) ? [...new Set(value.filter((item): item is string => typeof item === 'string'))] : [];
}

export function useBoardWidgets({
  workspace, setWorkspace, board, shown, size, resize, changeBoardLayout, leaveNote, askDelete, report,
}: {
  workspace: Workspace | undefined;
  setWorkspace: Dispatch<SetStateAction<Workspace | undefined>>;
  /** The open board, which changes are made to. */
  board: Board | undefined;
  /** The board on screen: another one while the boards are being scrolled. */
  shown: Board | undefined;
  size: { width: number; height: number };
  resize?: TileResize;
  changeBoardLayout: ReturnType<typeof useBoardLayout>['changeBoardLayout'];
  leaveNote: () => void;
  askDelete: (request: DeleteRequest) => void;
  report: (error: unknown) => void;
}) {
  const placed = workspace?.widgets ?? [];
  const templates = workspace?.templates ?? [];
  const ids: WidgetId[] = [...singleWidgets, ...placed.filter((item) => item.boardId === shown?.id).map((item) => item.id)];
  const removed = idList(shown?.layout?.removedWidgets).filter(isSingleWidget);
  const isRemoved = (id: WidgetId) => removed.some((item) => item === id);
  const collapsed = idList(shown?.layout?.collapsed).filter((id) => ids.includes(id) && !isRemoved(id));
  /** The widgets on the board, collapsed ones too. */
  const present = ids.filter((id) => !isRemoved(id));
  const describe = (id: WidgetId) => describeWidget(id, placed, templates);
  const min = (id: WidgetId) => describe(id).min;
  const read = (layout: BoardLayout | undefined) => readTiles(layout, ids);
  const tree = read(shown?.layout);
  const tiling = layoutTiles(tree, [...collapsed, ...removed], size, min, resize);
  const column = isColumn(size.width);
  /** In a column collapsed widgets keep their place. */
  const order = column ? columnOrder(tree, removed) : [];

  /** Folding in a column: nothing else moves, so there is nothing to animate across the board. */
  function fold(id: WidgetId, hide: boolean) {
    changeBoardLayout((layout) => {
      const hidden = idList(layout.collapsed);
      return { ...layout, collapsed: hide ? [...new Set([...hidden, id])] : hidden.filter((item) => item !== id) };
    }, { animate: false });
  }

  function setCollapsed(id: WidgetId, hide: boolean, clearDrag?: () => void, focusWidget = false) {
    const keyboard = focusWidget || !clearDrag && document.activeElement?.matches(
      '.collapse-widget:focus-visible, .dock-item:focus-visible',
    );
    const focusSelector = !keyboard ? undefined : hide
      ? `.dock-item[data-widget="${id}"]`
      : `.widget-grid [data-widget="${id}"] .collapse-widget`;
    changeBoardLayout((layout) => {
      const hidden = idList(layout.collapsed);
      return {
        ...layout,
        collapsed: hide ? [...new Set([...hidden, id])] : hidden.filter((item) => item !== id),
      };
    }, { clearDrag, focusSelector });
  }

  /** The timeline and notes are only hidden, and come back where they were. */
  function setRemoved(kind: SingleWidget, remove: boolean, moveFocus: boolean) {
    const focusSelector = moveFocus
      ? remove ? '.top-settings' : `.widget-grid [data-widget="${kind}"] .collapse-widget`
      : undefined;
    changeBoardLayout((layout) => {
      const others = idList(layout.removedWidgets).filter((id) => id !== kind);
      return {
        ...layout,
        removedWidgets: remove ? [...others, kind] : others,
        collapsed: idList(layout.collapsed).filter((id) => id !== kind),
      };
    }, { clearDrag: remove && kind === 'notes' ? leaveNote : undefined, focusSelector, animate: true });
  }

  /** The split that `widget` shares with its neighbour, and whether it can change direction. */
  function beside(widget: WidgetId, hidden: WidgetId[] = [...collapsed, ...removed]) {
    const split = neighbourSplit(tree, hidden, widget);
    if (!split) return;
    const divider = tiling.dividers.find((item) => item.path === split.path);
    const width = !divider ? size.width : divider.axis === 'x' ? divider.span + divider.rect.width : divider.rect.width;
    const turnable = canSplitSideBySide(split.first, split.second, width, min, hidden);
    const change = (edit: typeof swapSides) => changeBoardLayout((layout) => {
      const saved = read(layout);
      const found = neighbourSplit(saved, hidden, widget);
      return found ? { ...layout, tiles: edit(saved, found.path) } : layout;
    });
    return { vertical: split.axis === 'y', turnable, swap: () => change(swapSides), turn: () => change(turnSplit) };
  }

  /** Creates a widget on the open board; it splits the largest tile on its longer side. */
  async function add(template: string, close: () => void) {
    if (!board) return;
    const made = await api<PlacedWidget>('/widgets', 'POST', { boardId: board.id, template });
    flushSync(close);
    const [largest] = [...tiling.tiles].sort(([, a], [, b]) => b.width * b.height - a.width * a.height);
    changeBoardLayout((layout) => {
      // In a column the new one comes last.
      if (column && order.length)
        return { ...layout, tiles: placeTile(read(layout), made.id, order.at(-1)!, 'bottom') };
      const target = largest?.[0] ?? ids[0];
      const rect = largest?.[1];
      const beside = rect && rect.width >= rect.height &&
        canSplitSideBySide(target, made.id, rect.width, (id) => id === made.id ? kindOf(template).min : min(id));
      return { ...layout, tiles: placeTile(read(layout), made.id, target, beside ? 'right' : 'bottom') };
    }, {
      animate: true,
      apply: () => setWorkspace((current) => current && { ...current, widgets: [...current.widgets ?? [], made] }),
    });
    if (column) setTimeout(() => document.querySelector(`.widget-grid > [data-widget="${made.id}"]`)
      ?.scrollIntoView({ block: 'nearest' }), 300);
  }

  async function rename(id: string, title: string) {
    const saved = await api<PlacedWidget>('/widgets/' + id, 'PATCH', { title });
    setWorkspace((current) => current && {
      ...current, widgets: current.widgets?.map((item) => item.id === id ? saved : item),
    });
  }

  /** A placed widget is deleted for good, so it asks first. */
  function askRemove(id: string) {
    askDelete({
      title: translate('widgets.askRemove', { name: describe(id).title }),
      detail: translate('widgets.itemsToo'),
      fallback: '.top-settings',
      run: async () => {
        try {
          await api('/widgets/' + id, 'DELETE');
        } catch (error) {
          return report(error);
        }
        changeBoardLayout((layout) => ({
          ...layout,
          tiles: readTiles(layout, ids.filter((item) => item !== id)),
          collapsed: idList(layout.collapsed).filter((item) => item !== id),
        }), {
          animate: true,
          apply: () => setWorkspace((current) => current && {
            ...current, widgets: current.widgets?.filter((item) => item.id !== id),
          }),
        });
      },
    });
  }

  function addTemplate(template: WidgetTemplate) {
    setWorkspace((current) => current && { ...current, templates: [...current.templates ?? [], template] });
  }
  async function removeTemplate(id: string) {
    await api('/templates/' + id, 'DELETE');
    setWorkspace((current) => current && { ...current, templates: current.templates?.filter((item) => item.id !== id) });
  }

  return {
    templates, ids, removed, collapsed, present, describe, min, read, tiling,
    column, order, fold, setCollapsed, setRemoved, beside, add, rename, askRemove, addTemplate, removeTemplate,
  };
}
