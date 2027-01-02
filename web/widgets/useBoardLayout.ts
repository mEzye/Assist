// Saving the layout of a board: it shows at once, and the writes of one board go in order.
import { useRef } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { flushSync } from 'react-dom';
import { api } from '../model';
import { trailViewTransition } from '../motionTrail';
import type { Board, Workspace } from '../model';

export type BoardLayout = NonNullable<Board['layout']>;

export function useBoardLayout({ board, dialogOpen, setWorkspace, clearPreview, refresh, report }: {
  board: () => Board | undefined;
  dialogOpen: boolean;
  setWorkspace: Dispatch<SetStateAction<Workspace | undefined>>;
  clearPreview: () => void;
  refresh: () => Promise<unknown>;
  report: (error: unknown) => void;
}) {
  const layoutWrites = useRef(new Map<string, { layout: BoardLayout; request: Promise<Board> }>());
  const layoutEpoch = useRef(0);

  function changeBoardLayout(
    change: (layout: BoardLayout) => BoardLayout,
    { clearDrag, focusSelector, animate = !dialogOpen, target = board(), apply }: {
      clearDrag?: () => void;
      focusSelector?: string;
      animate?: boolean;
      target?: Board;
      /** More state that changes in the same frame as the layout. */
      apply?: () => void;
    } = {},
  ) {
    if (!target) {
      clearDrag?.();
      return;
    }
    const targetBoardId = target.id;
    const previous = layoutWrites.current.get(targetBoardId);
    const layout = change(previous?.layout ?? target.layout ?? {});
    function update() {
      clearDrag?.();
      flushSync(() => {
        apply?.();
        setWorkspace(
          (old) => old && {
            ...old,
            boards: old.boards.map((item) =>
              item.id === targetBoardId ? { ...item, layout } : item,
            ),
          },
        );
        clearPreview();
      });
      if (focusSelector)
        document.querySelector<HTMLButtonElement>(focusSelector)?.focus({ preventScroll: true });
    }

    let applied = Promise.resolve();
    if (
      animate &&
      !document.documentElement.matches('[data-theme-transition], [data-note-transition], [data-board-transition]') &&
      document.startViewTransition &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      // Only meanwhile the tabs of collapsed widgets are a layer of their own, see `style.css`.
      const turn = document.documentElement.dataset.layoutTransition = String(performance.now());
      const transition = document.startViewTransition(update);
      void transition.ready.catch(() => {});
      const finish = () => {
        if (document.documentElement.dataset.layoutTransition === turn) delete document.documentElement.dataset.layoutTransition;
      };
      void transition.finished.then(finish, finish);
      trailViewTransition(transition);
      applied = transition.updateCallbackDone;
    } else {
      update();
    }
    const request = Promise.all([applied, previous?.request.catch(() => {})]).then(() =>
      api<Board>('/boards/' + targetBoardId, 'PATCH', { layout }),
    );
    layoutEpoch.current += 1;
    layoutWrites.current.set(targetBoardId, { layout, request });
    void request.then(
      () => {
        if (layoutWrites.current.get(targetBoardId)?.request === request) {
          layoutWrites.current.delete(targetBoardId);
          layoutEpoch.current += 1;
        }
      },
      (error) => {
        if (layoutWrites.current.get(targetBoardId)?.request !== request) return;
        layoutWrites.current.delete(targetBoardId);
        layoutEpoch.current += 1;
        report(error);
        void refresh().catch(report);
      },
    );
  }

  return { changeBoardLayout, layoutWrites, layoutEpoch };
}
