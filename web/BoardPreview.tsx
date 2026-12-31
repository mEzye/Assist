// A board as the switcher shows it: the tiles of its mosaic in their real proportions, each with the icon of its
// widget, and the first covers of its pictures.
import { useEffect, useState } from 'react';
import { isSingleWidget, singleWidgets } from '../shared/widgets';
import type { PlacedWidget, WidgetTemplate } from '../shared/widgets';
import './boardPreview.css';
import { api } from './model';
import type { Board } from './model';
import { layoutTiles, readTiles } from './tiles';
import { mediaUrl } from './widgets/images';
import { describeWidget } from './widgets/registry';
import { idList } from './widgets/useBoardWidgets';

/** The small picture ids of each picture widget, by widget id. */
export type BoardCovers = Record<string, string[]>;

/** Asked when the switcher first opens and again each time it opens. */
export function useBoardCovers(open: boolean) {
  const [covers, setCovers] = useState<BoardCovers>({});
  useEffect(() => {
    if (!open) return;
    // Without covers the preview still shows the icons.
    api<{ covers: BoardCovers }>('/board-covers').then((answer) => setCovers(answer.covers)).catch(() => {});
  }, [open]);
  return covers;
}

/** A board of a usual desktop shape; the preview is this, scaled down. */
const size = { width: 1200, height: 720 };

export function BoardPreview({ board, widgets, templates, covers }: {
  board: Board;
  /** All placed widgets of the user. */
  widgets: PlacedWidget[];
  templates: WidgetTemplate[];
  covers: BoardCovers;
}) {
  const placed = widgets.filter((item) => item.boardId === board.id);
  const ids = [...singleWidgets, ...placed.map((item) => item.id)];
  const hidden = [
    ...idList(board.layout?.removedWidgets).filter(isSingleWidget),
    ...idList(board.layout?.collapsed),
  ];
  const describe = (id: string) => describeWidget(id, placed, templates);
  const { tiles, minHeight } = layoutTiles(readTiles(board.layout, ids), hidden, size, (id) => describe(id).min);
  const height = Math.max(size.height, minHeight);
  const percent = (value: number, of: number) => (value / of) * 100 + '%';

  return (
    <span className="board-preview" aria-hidden="true">
      {Array.from(tiles, ([id, tile]) => {
        const Icon = describe(id).icon;
        const pictures = covers[id];
        return (
          <i key={id} className="board-preview-tile" data-covers={pictures?.length ? true : undefined} style={{
            left: percent(tile.left, size.width),
            top: percent(tile.top, height),
            width: percent(tile.width, size.width),
            height: percent(tile.height, height),
          }}>
            {pictures?.map((file) => <img key={file} src={mediaUrl(file)} alt="" draggable={false} decoding="async" />)}
            <Icon size={12} />
          </i>
        );
      })}
    </span>
  );
}
