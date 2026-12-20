import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { CSSProperties, FormEvent, KeyboardEvent as ReactKeyboardEvent, MouseEvent, ReactNode } from 'react';
import {
  Bell,
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Columns2,
  FileText,
  Layers3,
  LayoutGrid,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Rows2,
  Settings2,
  SquarePen,
  Trash2,
  X,
} from 'lucide-react';
import { Timeline } from './Timeline';
import { animateNoteClose, noteExcerpt } from './notePresentation';
import { useNoteAutosave } from './useNoteAutosave';
import { ThemeToggle } from './ThemeToggle';
import { LangToggle } from './LangToggle';
import { useLang, useT, type StringKey } from './i18n';
import { AuthForm } from './AuthForm';
import { animateBoardSwitch, isBoardSwitching, moveBoardScroll, startBoardScroll } from './boardTransition';
import type { BoardDirection } from './boardTransition';
import { TileDivider, useTileCanvas } from './TileDivider';
import { canSplitSideBySide, isWidgetId, layoutTiles, placeTile, readTiles, resizeTiles } from './tiles';
import type { TileRect, TileResize, WidgetId } from './tiles';
import { useWidgetDrag } from './useWidgetDrag';
import { WidgetCollapseStrip } from './WidgetCollapseStrip';
import { WidgetContextMenu } from './WidgetContextMenu';
import {
  api,
  clockText,
  dateKey,
  timeValue,
} from './model';
import type { Board, Note, Session, Task, TaskDraft, Workspace } from './model';
import { googleAuthMessages, type GoogleAuthResult } from '../shared/googleAuth';
import { Loader } from './Loader';
import './theme.css';
import './style.css';

const boardColors = ['#2865f6', '#8a61e5', '#178668', '#e48749'];
const NoteSheet = lazy(() => import('./NoteSheet').then((module) => ({ default: module.NoteSheet })));
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const widgetTitles = { timeline: 'widget.timeline', notes: 'widget.notes' } as const;
const googleAuthKeys = { expired: 'google.expired', cancelled: 'google.cancelled', failed: 'google.failed' } as const;
type DialogType = 'task' | 'board' | 'settings' | null;
type SettingsSource = 'settings' | 'avatar' | 'other';
type BoardLayout = NonNullable<Board['layout']>;
type WidgetMenu = {
  key: number;
  boardId: string;
  widget: WidgetId;
  anchor: HTMLElement;
  x: number;
  y: number;
  keyboard: boolean;
};

function widgetIdsIn(value: unknown): WidgetId[] {
  return Array.isArray(value) ? [...new Set(value.filter(isWidgetId))] : [];
}

function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  const t = useT();
  return (
    <div className="overlay" onClick={close}>
      <section
        className="modal panel"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === 'Escape') close();
        }}
      >
        <div className="modal-head">
          <h2>{title}</h2>
          <button className="icon-button quiet" aria-label={t('common.close')} onClick={close}>
            <X size={19} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

const popoverGap = 8;
const popoverGutter = 16;

// A dialog anchored under the button that opened it, aligned to the button's edge nearest the viewport
// edge and clamped to the viewport. It scales in from the button; there is no scrim. A click outside,
// Esc or a click on a trigger (the anchor, or `toggle`) dismisses it after the close animation.
function Popover({
  title,
  anchor,
  toggle,
  close,
  onClosing,
  children,
}: {
  title: string;
  anchor: HTMLElement;
  toggle?: HTMLElement | null;
  close: () => void;
  onClosing: () => void;
  children: ReactNode;
}) {
  const panel = useRef<HTMLElement>(null);
  const [place, setPlace] = useState<CSSProperties>();
  const [closing, setClosing] = useState(false);
  const dismiss = useCallback(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) close();
    else {
      setClosing(true);
      onClosing();
    }
  }, [close, onClosing]);

  useLayoutEffect(() => {
    function position() {
      const node = panel.current;
      if (!node) return;
      const rect = anchor.getBoundingClientRect();
      const width = node.offsetWidth;
      const preferred = rect.left + rect.width / 2 > innerWidth / 2 ? rect.right - width : rect.left;
      const left = Math.max(popoverGutter, Math.min(preferred, innerWidth - popoverGutter - width));
      const top = rect.bottom + popoverGap;
      setPlace({
        left,
        top,
        maxHeight: innerHeight - top - popoverGutter,
        transformOrigin: `${rect.left + rect.width / 2 - left}px ${(rect.top + rect.bottom) / 2 - top}px`,
      });
    }
    position();
    addEventListener('resize', position);
    return () => removeEventListener('resize', position);
  }, [anchor]);

  useEffect(() => {
    const node = panel.current;
    node?.focus({ preventScroll: true });
    const triggers = toggle ? [anchor, toggle] : [anchor];
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!node?.contains(target) && !triggers.some((trigger) => trigger.contains(target))) dismiss();
    };
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') dismiss();
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    for (const trigger of triggers) trigger.addEventListener('click', dismiss);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      for (const trigger of triggers) trigger.removeEventListener('click', dismiss);
      const active = document.activeElement;
      if (!active || active === document.body || node?.contains(active)) anchor.focus({ preventScroll: true });
    };
  }, [anchor, toggle, dismiss]);

  return (
    <section
      ref={panel}
      className="modal panel popover"
      role="dialog"
      aria-label={title}
      tabIndex={-1}
      data-closing={closing || undefined}
      style={place ?? { visibility: 'hidden' }}
      onAnimationEnd={(event) => closing && event.target === event.currentTarget && close()}
    >
      <div className="modal-head">
        <h2>{title}</h2>
      </div>
      {children}
    </section>
  );
}

function TaskForm({
  boardId,
  date,
  task,
  remindersAvailable,
  save,
  remove,
}: {
  boardId: string;
  date: string;
  task: Task | null;
  remindersAvailable: boolean;
  save: (draft: TaskDraft) => void;
  remove: () => void;
}) {
  const t = useT();
  const [kind, setKind] = useState(
    task?.start == null ? 'day' : task.end === null ? 'point' : 'range',
  );
  const [error, setError] = useState<StringKey | ''>('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const day = String(values.get('date') || '') || null;
    const start =
      kind === 'day' ? null : timeValue(String(values.get('start')));
    const end = kind === 'range' ? timeValue(String(values.get('end'))) : null;
    if (!day && start !== null)
      return setError('task.errorDateRequired');
    if (start !== null && end !== null && end <= start)
      return setError('task.errorEndBeforeStart');
    const title = String(values.get('title')).trim();
    if (!title) return setError('task.errorTitleRequired');
    save({
      boardId,
      title,
      date: day,
      start,
      end,
      done: values.has('done'),
      remind: Boolean(
        start !== null && (remindersAvailable ? values.has('remind') : task?.remind),
      ),
    });
  }
  return (
    <form className="form" onSubmit={submit}>
      <label>
        {t('task.name')}
        <input
          name="title"
          defaultValue={task?.title}
          maxLength={200}
          required
          autoFocus
        />
      </label>
      <div className="form-row">
        <label>
          {t('task.date')}
          <input
            name="date"
            type="date"
            defaultValue={task ? task.date || '' : date}
          />
        </label>
        <label>
          {t('task.time')}
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="day">{task?.googleId ? t('task.noTime') : t('task.allDay')}</option>
            <option value="range">{t('task.range')}</option>
            <option value="point">{t('task.point')}</option>
          </select>
        </label>
      </div>
      {kind !== 'day' && (
        <div className="form-row">
          <label>
            {kind === 'point' ? t('task.time') : t('task.start')}
            <input
              name="start"
              type="time"
              required
              defaultValue={clockText(task?.start ?? 540)}
            />
          </label>
          {kind === 'range' && (
            <label>
              {t('task.end')}
              <input
                name="end"
                type="time"
                required
                defaultValue={clockText(task?.end ?? 600)}
              />
            </label>
          )}
        </div>
      )}
      {kind !== 'day' && remindersAvailable && (
        <label className="check-label">
          <input
            name="remind"
            type="checkbox"
            defaultChecked={task?.remind ?? kind === 'point'}
          />{' '}
          {t('task.reminder')}
        </label>
      )}
      {task && (
        <label className="check-label">
          <input type="checkbox" name="done" defaultChecked={task.done} />{' '}
          {t('task.done')}
        </label>
      )}
      {error && <p className="form-error">{t(error)}</p>}
      <div className="modal-actions">
        {task && (
          <button type="button" className="button danger" onClick={remove}>
            {t('common.delete')}
          </button>
        )}
        <button className="button primary" type="submit">
          {task ? t('common.save') : t('task.add')}
        </button>
      </div>
    </form>
  );
}

function App() {
  const lang = useLang();
  const t = useT();
  const [darkTheme, setDarkTheme] = useState(() => document.documentElement.dataset.theme === 'dark');
  const [session, setSession] = useState<Session>();
  const [booted, setBooted] = useState(false);
  const [workspace, setWorkspace] = useState<Workspace>();
  const [boardId, setBoardId] = useState('');
  const [boardPreviewId, setBoardPreviewId] = useState<string>();
  const visibleBoardId = boardPreviewId ?? boardId;
  const [date, setDate] = useState(dateKey);
  const [selectedNote, setSelectedNote] = useState<Note>();
  const [noteBusy, setNoteBusy] = useState(false);
  const noteAutosave = useNoteAutosave((saved) => {
    setWorkspace((current) => {
      if (!current) return current;
      const previous = current.notes.find((item) => item.id === saved.id);
      const notes = previous
        ? current.notes.map((item) => item.id === saved.id && (item.revision ?? 0) <= (saved.revision ?? 0) ? saved : item)
        : [...current.notes, saved];
      return { ...current, notes };
    });
  });
  const noteSelection = useRef(0);
  const noteRequest = useRef<number | undefined>(undefined);
  const notesList = useRef<HTMLDivElement>(null);
  const returnNoteFocus = useRef<string | undefined>(undefined);
  const [allNotes, setAllNotes] = useState(false);
  const [dialog, setDialog] = useState<DialogType>(null);
  const [settingsAnchor, setSettingsAnchor] = useState<{ element: HTMLElement; key: number; from: SettingsSource }>();
  const [settingsClosing, setSettingsClosing] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const settingsOpen = dialog === 'settings' && !settingsClosing ? settingsAnchor?.from : undefined;
  // The gear also reads as open (an x) when the popover was opened from the empty-board button.
  const gearOpen = settingsOpen !== undefined && settingsOpen !== 'avatar';
  const [task, setTask] = useState<Task | null>(null);
  const [message, setMessage] = useState('');
  const [preview, setPreview] = useState<WidgetId>();
  const [boardsOpen, setBoardsOpen] = useState<'edge' | 'manual'>();
  const [widgetMenu, setWidgetMenu] = useState<WidgetMenu>();
  const widgetMenuKey = useRef(0);
  const boardSurface = useRef<HTMLDivElement>(null);
  const boardTrigger = useRef<HTMLButtonElement>(null);
  const boardSwitcher = useRef<HTMLElement>(null);
  const boardWheelTime = useRef(-Infinity);
  const boardWheelDelta = useRef(0);
  // The indicator pill is positioned with CSS variables (no React state per frame); a scrub drives it by progress.
  function boardTab(index: number) {
    return boardSwitcher.current?.querySelectorAll<HTMLElement>('.board-scroll > button')[index];
  }
  function placeIndicator(x: number, width: number, scrubbing = false) {
    const scroller = boardSwitcher.current?.querySelector<HTMLElement>('.board-scroll');
    if (!scroller) return;
    scroller.toggleAttribute('data-scrub', scrubbing);
    scroller.style.setProperty('--indicator-x', `${x}px`);
    scroller.style.setProperty('--indicator-w', `${width}px`);
  }
  function restIndicator() {
    const tab = boardTab(workspace?.boards.findIndex((item) => item.id === boardId) ?? -1);
    if (tab) placeIndicator(tab.offsetLeft, tab.offsetWidth);
  }
  useLayoutEffect(() => {
    if (!boardsOpen) return;
    const options = boardSwitcher.current?.querySelector<HTMLElement>('.board-scroll');
    if (!options) return;
    options.toggleAttribute('data-overflow', options.scrollWidth > options.clientWidth);
    restIndicator();
    const selected = options.querySelector('button[aria-current="true"]');
    if (!selected) return;

    const start = options.getBoundingClientRect().left + options.clientLeft;
    const end = start + options.clientWidth;
    const tab = selected.getBoundingClientRect();
    if (tab.left < start) options.scrollLeft += tab.left - start;
    else if (tab.right > end) options.scrollLeft += tab.right - end;
  }, [boardsOpen, boardId, workspace?.boards]);
  // Every open replays the pill: it appears on the first tab, then slides to the active one.
  const switcherOpen = Boolean(boardsOpen);
  useLayoutEffect(() => {
    if (!switcherOpen || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const first = boardTab(0);
    if (!first) return;
    // On the first board there is nowhere to slide, so the pill starts as a circle and stretches to the tab's width.
    const activeIsFirst = workspace?.boards[0]?.id === boardId;
    placeIndicator(
      first.offsetLeft,
      activeIsFirst ? Math.min(first.offsetHeight, first.offsetWidth) : first.offsetWidth,
      true,
    );
    void first.offsetWidth; // commit the scrubbed start state so the rAF below animates from it
    const frame = requestAnimationFrame(restIndicator);
    return () => cancelAnimationFrame(frame);
  }, [switcherOpen]);
  const [pairCode, setPairCode] = useState('');
  const [pushActive, setPushActive] = useState(false);
  const canUsePush = Boolean(session?.pushKey &&
    'serviceWorker' in navigator && 'Notification' in window && 'PushManager' in window);
  const [focusMinute, setFocusMinute] = useState<{ minute: number }>();
  const layoutWrites = useRef(new Map<string, { layout: BoardLayout; request: Promise<Board> }>());
  const layoutEpoch = useRef(0);
  const [tileResize, setTileResize] = useState<TileResize>();
  const { canvas, size: canvasSize } = useTileCanvas(visibleBoardId);
  const widgetDrag = useWidgetDrag(boardId, (widget, drop, clear) => {
    if (drop === 'dock') setCollapsed(widget, true, clear);
    else changeBoardLayout((layout) => ({
      ...layout, tiles: placeTile(readTiles(layout), widget, drop.target, drop.edge),
    }), clear);
  });

  const report = useCallback(
    (error: unknown) =>
      setMessage(error instanceof Error ? error.message : String(error)),
    [],
  );
  const refresh = useCallback(async () => {
    const requestedEpoch = layoutEpoch.current;
    const result = await api<Workspace>('/workspace');
    setWorkspace((current) => ({
      ...result,
      notes: result.notes.map((note) => {
        const previous = current?.notes.find((item) => item.id === note.id);
        return previous && (previous.revision ?? 0) > (note.revision ?? 0) ? previous : note;
      }),
      boards: result.boards.map((item) => {
        const pending = layoutWrites.current.get(item.id);
        if (pending) return { ...item, layout: pending.layout };
        if (requestedEpoch === layoutEpoch.current) return item;
        const local = current?.boards.find((board) => board.id === item.id);
        return local ? { ...item, layout: local.layout } : item;
      }),
    }));
    setBoardId((current) =>
      result.boards.some((board) => board.id === current)
        ? current
        : result.boards[0]?.id || '',
    );
    return result;
  }, []);

  useEffect(() => {
    api<Session>('/session').then(setSession).catch(report);
    if ('serviceWorker' in navigator) {
      void navigator.serviceWorker
        .getRegistration('/')
        .then((registration) => registration?.pushManager.getSubscription())
        .then((subscription) => setPushActive(Boolean(subscription)))
        .catch(() => {});
    }
  }, [report]);

  useEffect(() => {
    const url = new URL(location.href);
    const result = url.searchParams.get('google-auth') as GoogleAuthResult | null;
    if (!result || !Object.hasOwn(googleAuthMessages, result)) return;
    url.searchParams.delete('google-auth');
    history.replaceState(history.state, '', url);
    setMessage(t(googleAuthKeys[result]));
  }, [t]);
  const signedIn = Boolean(session?.user);
  useEffect(() => {
    if (signedIn) api('/preferences', 'PATCH', { timeZone: zone, lang }).catch(() => {});
  }, [signedIn, lang]);
  useEffect(() => {
    if (!session?.user) {
      setBooted(false);
      return;
    }
    refresh()
      .catch(report)
      .finally(() => setBooted(true));
    const poll = window.setInterval(() => {
      if (!document.hidden) refresh().catch(report);
    }, 30000);
    return () => window.clearInterval(poll);
  }, [session, refresh, report]);
  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(''), 6500);
    return () => clearTimeout(timer);
  }, [message]);

  useEffect(() => {
    if (!selectedNote && returnNoteFocus.current) {
      const id = returnNoteFocus.current;
      returnNoteFocus.current = undefined;
      const target = notesList.current?.querySelector<HTMLButtonElement>(`[data-note-id="${CSS.escape(id)}"]`)
        ?? notesList.current?.querySelector('button');
      target?.focus();
    }
  }, [selectedNote?.id]);

  useEffect(() => {
    if (!boardsOpen) return;
    const nav = boardSwitcher.current;
    const trigger = boardTrigger.current;
    if (boardsOpen === 'manual')
      (nav?.querySelector<HTMLButtonElement>('[aria-current="true"]') ??
        nav?.querySelector('button'))?.focus();

    function closeOutside(event: globalThis.PointerEvent) {
      if (
        event.target instanceof Node &&
        !nav?.contains(event.target) &&
        !trigger?.contains(event.target)
      )
        setBoardsOpen(undefined);
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return;
      setBoardsOpen(undefined);
      if (nav?.contains(document.activeElement)) trigger?.focus();
    }
    window.addEventListener('pointerdown', closeOutside);
    window.addEventListener('keydown', closeOnEscape);
    return () => {
      window.removeEventListener('pointerdown', closeOutside);
      window.removeEventListener('keydown', closeOnEscape);
    };
  }, [boardsOpen]);

  async function act(operation: () => Promise<unknown>) {
    try {
      await operation();
      await refresh();
      return true;
    } catch (error) {
      report(error);
      return false;
    }
  }

  const board = workspace?.boards.find((item) => item.id === boardId);
  const visibleBoard = boardPreviewId
    ? workspace?.boards.find((item) => item.id === boardPreviewId)
    : board;
  const notes =
    workspace?.notes.filter((item) => allNotes || item.boardId === visibleBoardId) ??
    [];
  const syncedNote = workspace?.notes.find((item) => item.id === selectedNote?.id);
  const activeDraft = selectedNote && noteAutosave.drafts.get(selectedNote.id);
  const activeNote = activeDraft?.note ?? syncedNote ?? selectedNote;
  const removedWidgets = widgetIdsIn(visibleBoard?.layout?.removedWidgets);
  const collapsed = widgetIdsIn(visibleBoard?.layout?.collapsed).filter((id) => !removedWidgets.includes(id));
  const tileTree = readTiles(visibleBoard?.layout);
  const tiling = layoutTiles(tileTree, [...collapsed, ...removedWidgets], canvasSize, boardPreviewId ? undefined : tileResize);
  const verticalTiles = typeof tileTree !== 'string' && tileTree.axis === 'y';

  function commitBoard(id: string) {
    if (id === boardId) return;
    leaveNote();
    setBoardId(id);
    setPreview(undefined);
    setTileResize(undefined);
    setWidgetMenu(undefined);
  }

  function selectBoard(id: string, direction?: BoardDirection) {
    animateBoardSwitch(boardSurface.current, id === boardId ? undefined : direction, () => commitBoard(id));
  }
  function editTask(value: Task | null) {
    setTask(value);
    setDialog('task');
  }
  function toggleTask(value: Task) {
    void act(() => api('/tasks/' + value.id, 'PATCH', { done: !value.done }));
  }
  function changeBoardLayout(
    change: (layout: BoardLayout) => BoardLayout,
    clearDrag?: () => void,
    focusSelector?: string,
    animate = !dialog,
    target = board,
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
        setWorkspace(
          (old) => old && {
            ...old,
            boards: old.boards.map((item) =>
              item.id === targetBoardId ? { ...item, layout } : item,
            ),
          },
        );
        setPreview(undefined);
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
      const transition = document.startViewTransition(update);
      void transition.ready.catch(() => {});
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
  function setCollapsed(kind: WidgetId, hide: boolean, clearDrag?: () => void, focusWidget = false) {
    const keyboard = focusWidget || !clearDrag && document.activeElement?.matches(
      '.collapse-widget:focus-visible, .dock-item:focus-visible',
    );
    const focusSelector = !keyboard ? undefined : hide
      ? `.dock-item[data-widget="${kind}"]`
      : `.widget-grid [data-widget="${kind}"] .collapse-widget`;
    changeBoardLayout((layout) => {
      const hidden = widgetIdsIn(layout.collapsed);
      return {
        ...layout,
        collapsed: hide ? [...new Set([...hidden, kind])] : hidden.filter((item) => item !== kind),
      };
    }, clearDrag, focusSelector);
  }
  // The anchor's own click is handled by the open popover (it dismisses itself).
  function openSettings(event: MouseEvent<HTMLElement>, from: SettingsSource) {
    const element = event.currentTarget;
    if (dialog === 'settings' && (settingsAnchor?.element === element || (settingsAnchor?.from === 'other' && from === 'settings'))) return;
    setSettingsAnchor({ element, key: (settingsAnchor?.key ?? 0) + 1, from });
    setSettingsClosing(false);
    setDialog('settings');
  }
  function setWidgetRemoved(kind: WidgetId, remove: boolean, moveFocus: boolean) {
    if (!remove) flushSync(() => setDialog(null));
    const focusSelector = moveFocus
      ? remove ? '.top-settings' : `.widget-grid [data-widget="${kind}"] .collapse-widget`
      : undefined;
    changeBoardLayout((layout) => {
      const removed = widgetIdsIn(layout.removedWidgets).filter((id) => id !== kind);
      return {
        ...layout,
        removedWidgets: remove ? [...removed, kind] : removed,
        collapsed: widgetIdsIn(layout.collapsed).filter((id) => id !== kind),
      };
    }, remove && kind === 'notes' ? () => leaveNote() : undefined, focusSelector, true);
  }
  function swapWidgets() {
    changeBoardLayout((layout) => ({
      ...layout, tiles: placeTile(readTiles(layout), 'timeline', 'notes', 'center'),
    }));
  }
  function changeTileAxis() {
    changeBoardLayout((layout) => {
      const tree = readTiles(layout);
      return typeof tree === 'string' ? layout : {
        ...layout, tiles: { ...tree, axis: tree.axis === 'x' ? 'y' : 'x', ratio: 0.5 },
      };
    });
  }
  function openWidgetMenu(event: MouseEvent<HTMLElement> | ReactKeyboardEvent<HTMLElement>, keyboard: boolean) {
    const target = event.target;
    if (!(target instanceof HTMLElement || target instanceof SVGElement) ||
      target.closest('input, textarea, select, a[href], [contenteditable="true"]')) return;
    const widget = target.closest<HTMLElement>('.widget-grid > [data-widget], .widget-dock > [data-widget]');
    if (widget?.parentElement !== event.currentTarget || !isWidgetId(widget.dataset.widget)) return;
    const selection = window.getSelection();
    if (!keyboard && selection && !selection.isCollapsed && widget.contains(selection.anchorNode)) return;

    event.preventDefault();
    const anchor = target instanceof HTMLElement && target.matches('button, [tabindex]')
      ? target
      : widget.querySelector('.collapse-widget') ?? widget;
    if (!(anchor instanceof HTMLElement)) return;
    const bounds = anchor.getBoundingClientRect();
    setPreview(undefined);
    setBoardsOpen(undefined);
    setWidgetMenu({
      key: ++widgetMenuKey.current,
      boardId,
      widget: widget.dataset.widget,
      anchor,
      x: 'clientX' in event ? event.clientX : bounds.left,
      y: 'clientY' in event ? event.clientY : bounds.bottom,
      keyboard,
    });
  }
  const widgetMenuEvents = {
    onContextMenu: (event: MouseEvent<HTMLElement>) => openWidgetMenu(event, false),
    onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.key === 'ContextMenu' || event.key === 'F10' && event.shiftKey)
        openWidgetMenu(event, true);
    },
  };
  function finishTileResize(resize: TileResize) {
    changeBoardLayout((layout) => ({ ...layout, tiles: resizeTiles(readTiles(layout), resize) }),
      () => setTileResize(undefined), undefined, false);
  }
  function showNote(note: Note) {
    noteSelection.current += 1;
    setSelectedNote(note);
    setNoteBusy(false);
  }
  function leaveNote(restoreFocus = false, skipSave = false) {
    if (!skipSave && selectedNote && !noteBusy) void noteAutosave.save(selectedNote.id);
    const id = ++noteSelection.current;
    function update() {
      if (id !== noteSelection.current) return;
      returnNoteFocus.current = restoreFocus ? selectedNote?.id : undefined;
      setSelectedNote(undefined);
      setNoteBusy(false);
    }
    if (restoreFocus && selectedNote) animateNoteClose(update);
    else update();
  }
  function beginNoteRequest() {
    const id = noteSelection.current;
    if (noteRequest.current === id) return;
    noteRequest.current = id;
    setNoteBusy(true);
    return id;
  }
  function endNoteRequest(id: number) {
    if (noteRequest.current === id) noteRequest.current = undefined;
    if (noteSelection.current === id) setNoteBusy(false);
  }
  async function newNote() {
    const id = beginNoteRequest();
    if (id === undefined) return;
    try {
      const note = await api<Note>('/notes', 'POST', {
        boardId,
        title: t('notes.newTitle'),
        body: '',
      });
      if (id === noteSelection.current) showNote(note);
      await refresh();
    } catch (error) {
      report(error);
    } finally {
      endNoteRequest(id);
    }
  }
  async function writeNote(action: 'copy' | 'delete') {
    const note = activeNote;
    if (!note || activeDraft?.writing || (action === 'delete' && !confirm(t('notes.confirmDelete')))) return;
    const id = beginNoteRequest();
    if (id === undefined) return;
    try {
      if (action === 'delete') {
        if (!noteAutosave.pause(note.id)) return;
        await api('/notes/' + note.id, 'DELETE');
        noteAutosave.discard(note.id);
        setWorkspace((current) => current && { ...current, notes: current.notes.filter((item) => item.id !== note.id) });
        if (id === noteSelection.current) leaveNote(true, true);
      } else {
        const saved = await api<Note>('/notes', 'POST', {
          body: note.body, boardId: note.boardId, title: note.title.slice(0, 492) + t('notes.copySuffix'),
        });
        noteAutosave.discard(note.id);
        if (id === noteSelection.current) showNote(saved);
      }
      await refresh();
    } catch (error) {
      report(error);
      if (action === 'delete') void noteAutosave.save(note.id);
    } finally {
      endNoteRequest(id);
    }
  }
  function focusTask(linked: Task) {
    const target = workspace?.boards.find((item) => item.id === linked.boardId);
    if (!target) return;
    selectBoard(linked.boardId);
    if (widgetIdsIn(target.layout?.removedWidgets).includes('timeline')) {
      editTask(linked);
      return;
    }
    if (linked.date) setDate(linked.date);
    if (linked.start !== null) setFocusMinute({ minute: linked.start });
    if (Array.isArray(target.layout?.collapsed) && target.layout.collapsed.includes('timeline'))
      changeBoardLayout((layout) => ({
        ...layout,
        collapsed: Array.isArray(layout.collapsed) ? layout.collapsed.filter((item) => item !== 'timeline') : [],
      }), undefined, undefined, false, target);
  }
  async function enablePush() {
    if (!canUsePush || !session?.pushKey)
      return report(t('notifications.unavailable'));
    try {
      if ((await Notification.requestPermission()) !== 'granted')
        return report(t('notifications.notGranted'));
      await navigator.serviceWorker.register('/sw.js');
      const registration = await navigator.serviceWorker.ready;
      const key = session.pushKey.replace(/-/g, '+').replace(/_/g, '/');
      const applicationServerKey = Uint8Array.from(atob(key), (char) =>
        char.charCodeAt(0),
      );
      const subscription =
        (await registration.pushManager.getSubscription()) ||
        (await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey,
        }));
      await api('/push', 'POST', subscription.toJSON());
      setPushActive(true);
    } catch (error) {
      report(error);
    }
  }

  function timeline(day = date, compact = false, widgetBoardId = boardId, tile?: TileRect) {
    return (
      <Timeline
        key="timeline"
        date={day}
        setDate={setDate}
        tasks={
          workspace?.tasks.filter((item) => item.boardId === widgetBoardId) ||
          []
        }
        focusMinute={compact ? undefined : focusMinute}
        onAdd={() => editTask(null)}
        onEdit={editTask}
        onToggle={toggleTask}
        onMove={(item, day, start, end) => {
          void api<Task>('/tasks/' + item.id, 'PATCH', {
            ...(item.date === day ? {} : { date: day }), start, end,
          }).then((saved) => {
            setWorkspace((current) => current && {
              ...current,
              tasks: current.tasks.map((task) => task.id === saved.id ? saved : task),
            });
          }).catch(report);
        }}
        onCollapse={compact ? undefined : () => setCollapsed('timeline', true)}
        compact={compact}
        tile={tile}
      />
    );
  }
  function notesPanel(compact = false, tile?: TileRect) {
    const note = compact || boardPreviewId ? undefined : activeNote;
    return (
      <section key="notes" className="panel notes-panel" data-widget="notes" aria-label={t('widget.notes')} style={tile}>
        {!compact && (
          <WidgetCollapseStrip
            label={t('widget.collapseNotes')}
            onCollapse={() => setCollapsed('notes', true)}
          />
        )}
        <div className="panel-head">
          {note ? (
            <button type="button" className="notes-back" onClick={() => leaveNote(true)} aria-label={t('notes.backToList')}>
              <ChevronLeft size={17} /> {t('widget.notes')}
            </button>
          ) : (
            <div className="panel-title">
              <div>
                <h2>{t('widget.notes')}</h2>
                <p>{allNotes ? t('notes.allBoards') : t('notes.currentBoard')}</p>
              </div>
            </div>
          )}
          {note ? (
            <span className="note-status" role="status">
              {activeDraft?.error ? t('note.notSaved') : activeDraft ? t('note.saving') : t('note.saved')}
            </span>
          ) : !compact && notes.length > 0 ? (
            <div className="actions">
              <button
                className="icon-button"
                onClick={newNote}
                aria-label={t('notes.create')}
                disabled={noteBusy}
              >
                <Plus size={19} />
              </button>
            </div>
          ) : null}
        </div>
        <div className="notes-content">
          {note ? (
            <Suspense fallback={<p className="note-load" role="status">{t('note.loading')}</p>}>
            <NoteSheet
              key={note.id}
              note={note}
              tasks={workspace?.tasks ?? []}
              saving={Boolean(activeDraft?.writing)}
              error={activeDraft?.error}
              busy={noteBusy}
              onChange={(next) => noteAutosave.edit(syncedNote ?? note, next)}
              onRetry={() => void noteAutosave.save(note.id)}
              onCopy={() => void writeNote('copy')}
              onDelete={() => void writeNote('delete')}
              onTask={focusTask}
              renderTimeline={(day, id) => timeline(day === 'today' ? dateKey() : day, true, id)}
            />
            </Suspense>
          ) : (
            <div className="note-list" ref={compact ? undefined : notesList}>
              {notes.map((item) => {
                const draft = noteAutosave.drafts.get(item.id)?.note;
                const excerpt = noteExcerpt(draft ?? item);
                return (
                  <button type="button" className="note-row" data-note-id={item.id} key={item.id} onClick={() => showNote(item)}>
                    <span className="note-file"><FileText size={16} /></span>
                    <span className="note-row-text">
                    <strong>{draft?.title || item.title}</strong>
                      {excerpt && <small>{excerpt}</small>}
                    </span>
                    <ChevronRight size={15} className="note-row-arrow" />
                  </button>
                );
              })}
              {!notes.length && (compact ? (
                <p className="note-empty">{t('notes.empty')}</p>
              ) : (
                <button type="button" className="note-empty" onClick={newNote} disabled={noteBusy}>
                  <SquarePen size={18} /> {t('notes.create')}
                </button>
              ))}
            </div>
          )}
          {!compact && !note && (
            <button
              className="notes-footer"
              onClick={() => setAllNotes(!allNotes)}
            >
              <Layers3 size={15} />
              {allNotes ? t('notes.thisBoard') : t('notes.all')}
            </button>
          )}
        </div>
      </section>
    );
  }

  const loading = Boolean(session?.user) && !booted;

  // Session still unknown: a blank canvas (no login form) for the instant /session takes.
  let screen: ReactNode = null;
  if (session && !session.user)
    screen = (
      <main className="entry">
        <header className="entry-header">
          <LangToggle />
          <ThemeToggle dark={darkTheme} onChange={setDarkTheme} />
        </header>
        <div className="entry-stage">
          <div className="entry-mark" aria-hidden="true" />
          <div className="login panel">
            <AuthForm googleEnabled={Boolean(session?.googleEnabled)} onLogin={setSession} />
            {message && <p role="alert">{message}</p>}
          </div>
        </div>
      </main>
    );
  else if (session?.user)
    screen = (
    <div className="app">
      <div className="board-surface" ref={boardSurface}>
        <header className="workspace-controls">
          <h1 className="board-title">
            <button
              ref={boardTrigger}
              className="board-trigger"
              aria-controls="board-options"
              aria-expanded={Boolean(boardsOpen)}
              aria-label={board ? t('board.current', { name: board.title }) : t('board.boards')}
              onClick={() => setBoardsOpen(boardsOpen ? undefined : 'manual')}
            >
              <LayoutGrid size={14} />
              <span>{visibleBoard?.title ?? t('board.workspace')}</span>
            </button>
          </h1>
          <div className="workspace-actions">
            <LangToggle />
            <ThemeToggle dark={darkTheme} onChange={setDarkTheme} />
            <button
              ref={settingsButton}
              className="icon-button top-settings"
              data-open={gearOpen || undefined}
              onClick={(event) => {
                openSettings(event, 'settings');
                setPairCode('');
              }}
              aria-label={gearOpen ? t('common.close') : t('settings.title')}
              aria-expanded={gearOpen}
            >
              <span className="swap-icon">
                <Settings2 size={19} />
                <X size={19} />
              </span>
            </button>
            <button
              className="avatar"
              data-open={settingsOpen === 'avatar' || undefined}
              onClick={(event) => openSettings(event, 'avatar')}
              aria-label={settingsOpen === 'avatar' ? t('common.close') : t('settings.account')}
              aria-expanded={settingsOpen === 'avatar'}
            >
              <span className="swap-icon">
                <span>{session.user.name.slice(0, 2).toUpperCase()}</span>
                <X size={17} />
              </span>
            </button>
          </div>
        </header>

        <main className="workspace" inert={Boolean(boardPreviewId)}>
          {visibleBoard && (
            <div
              className="widget-grid"
              ref={canvas}
              style={{ minHeight: tiling.minHeight }}
              {...widgetDrag}
              {...widgetMenuEvents}
            >
              {Array.from(tiling.tiles, ([widget, tile]) =>
                widget === 'timeline' ? timeline(date, false, visibleBoardId, tile) : notesPanel(false, tile),
              )}
              {tiling.dividers.map((divider) => (
                <TileDivider
                  key={divider.path}
                  divider={divider}
                  onPreview={setTileResize}
                  onCommit={finishTileResize}
                />
              ))}
              {removedWidgets.length === Object.keys(widgetTitles).length && (
                <div className="empty-widget-grid">
                  <button type="button" className="button subtle" onClick={(event) => openSettings(event, 'other')}>
                    <Plus size={16} /> {t('widget.add')}
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
        <div className="board-glass" aria-hidden="true">
          <span data-glass="plate-out" />
          <span data-glass="grain-out" />
          <span data-glass="plate-in" />
          <span data-glass="grain-in" />
        </div>
      </div>

      {collapsed.length > 0 && (
        <div className="widget-dock-zone" onPointerLeave={() => setPreview(undefined)}>
          <div
            className="widget-dock"
            role="group"
            inert={Boolean(boardPreviewId)}
            aria-label={t('widget.dockLabel')}
            {...widgetMenuEvents}
          >
            {collapsed.map((id) => (
              <button
                key={id}
                className="dock-item"
                data-widget={id}
                aria-label={id === 'timeline' ? t('widget.expandTimeline') : t('widget.expandNotes')}
                onPointerEnter={(event) => {
                  if (event.pointerType === 'mouse' && !widgetMenu) setPreview(id);
                }}
                onFocus={(event) => {
                  if (!widgetMenu && event.currentTarget.matches(':focus-visible')) setPreview(id);
                }}
                onBlur={() => setPreview(undefined)}
                onClick={() => setCollapsed(id, false)}
              >
                {id === 'timeline' ? <Clock3 size={17} /> : <FileText size={17} />}
                <span>{t(widgetTitles[id])}</span>
              </button>
            ))}
          </div>
          {preview && (
            <div
              key={preview}
              className="widget-preview"
              style={{ '--item-index': collapsed.indexOf(preview) } as CSSProperties}
              inert
            >
              {preview === 'timeline' ? timeline(date, true) : notesPanel(true)}
            </div>
          )}
        </div>
      )}

      {widgetMenu && widgetMenu.boardId === boardId && !boardPreviewId && !dialog && (
        <WidgetContextMenu
          key={widgetMenu.key}
          title={t('widget.actionsFor', { name: t(widgetTitles[widgetMenu.widget]) })}
          x={widgetMenu.x}
          y={widgetMenu.y}
          anchor={widgetMenu.anchor}
          onClose={() => setWidgetMenu((current) => current === widgetMenu ? undefined : current)}
          actions={[...(collapsed.includes(widgetMenu.widget) ? [{
            label: t('widget.expand'),
            icon: PanelLeftOpen,
            run: () => setCollapsed(widgetMenu.widget, false, undefined, widgetMenu.keyboard),
          }] : [{
            label: t('widget.collapse'),
            icon: PanelLeftClose,
            run: () => setCollapsed(widgetMenu.widget, true, undefined, widgetMenu.keyboard),
          }, ...(tiling.tiles.size > 1 ? [
            {
              label: t('widget.swap'),
              icon: ArrowLeftRight,
              run: swapWidgets,
            },
            ...(canSplitSideBySide('timeline', 'notes', canvasSize.width) ? [{
              label: verticalTiles ? t('widget.placeSideBySide') : t('widget.stackVertically'),
              icon: verticalTiles ? Columns2 : Rows2,
              run: changeTileAxis,
            }] : []),
          ] : [])]), {
            label: t('widget.remove'),
            icon: Trash2,
            danger: true,
            run: () => setWidgetRemoved(widgetMenu.widget, true, widgetMenu.keyboard),
          }]}
        />
      )}

      <nav
        ref={boardSwitcher}
        className="board-switcher"
        aria-label={t('board.boards')}
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse' && !boardsOpen) {
            boardWheelDelta.current = 0;
            setBoardsOpen('edge');
          }
        }}
        onPointerLeave={() => {
          if (
            boardsOpen === 'edge' &&
            !boardSwitcher.current?.contains(document.activeElement)
          )
            setBoardsOpen(undefined);
        }}
        onBlur={(event) => {
          if (
            event.relatedTarget !== boardTrigger.current &&
            !event.currentTarget.contains(event.relatedTarget)
          )
            setBoardsOpen(undefined);
        }}
        onWheel={(event) => {
          if (!boardsOpen || !workspace || workspace.boards.length < 2) return;
          const unit = event.deltaMode === 1 ? 32 : event.deltaMode === 2 ? 180 : 1;
          const delta = (event.deltaY || event.deltaX) * unit;
          if (!delta || moveBoardScroll(delta) || isBoardSwitching()) return;
          const now = performance.now();
          if (now - boardWheelTime.current < 160) return;
          boardWheelDelta.current += delta;
          const distance = boardWheelDelta.current;
          if (Math.abs(distance) < 6) return;
          const direction = Math.sign(distance);
          const index = workspace.boards.findIndex(
            (item) => item.id === boardId,
          );
          const next = index + direction;
          if (index < 0 || next < 0 || next >= workspace.boards.length) {
            boardWheelDelta.current = 0;
            return;
          }
          const id = workspace.boards[next].id;
          const motion = direction > 0 ? 'next' : 'previous';
          const from = boardTab(index);
          const to = boardTab(next);
          const track = from && to
            ? (progress: number) => placeIndicator(
                from.offsetLeft + (to.offsetLeft - from.offsetLeft) * progress,
                from.offsetWidth + (to.offsetWidth - from.offsetWidth) * progress,
                true,
              )
            : undefined;
          if (startBoardScroll(boardSurface.current, motion, distance, () => setBoardPreviewId(id), (selected) => {
            setBoardPreviewId(undefined);
            if (selected) commitBoard(id);
            else restIndicator();
          }, track)) {
            boardWheelDelta.current = 0;
            return;
          }
          if (Math.abs(distance) < 32) return;
          boardWheelDelta.current = 0;
          boardWheelTime.current = now;
          selectBoard(id, motion);
        }}
      >
        <div className="board-options" id="board-options" hidden={!boardsOpen}>
          <div className="board-scroll">
            <span className="board-indicator" aria-hidden="true" />
            {workspace?.boards.map((item, index) => (
              <button
                key={item.id}
                aria-current={item.id === boardId || undefined}
                onClick={() => {
                  const current = workspace.boards.findIndex((candidate) => candidate.id === boardId);
                  selectBoard(item.id, index > current ? 'next' : 'previous');
                  setBoardsOpen(undefined);
                  if (boardsOpen === 'manual') boardTrigger.current?.focus();
                }}
              >
                <span style={{ background: item.color, '--dot': item.color } as CSSProperties} /> {item.title}
              </button>
            ))}
          </div>
          <button
            className="board-add"
            aria-label={t('board.new')}
            onClick={() => {
              setBoardsOpen(undefined);
              setDialog('board');
            }}
          >
            <Plus size={18} />
          </button>
        </div>
      </nav>

      {dialog === 'task' && (
        <Modal
          title={task ? t('task.edit') : t('task.new')}
          close={() => setDialog(null)}
        >
          <TaskForm
            key={task?.id ?? 'new'}
            task={task}
            date={date}
            boardId={task?.boardId ?? boardId}
            remindersAvailable={canUsePush && pushActive}
            save={(draft) => {
              void act(() =>
                api(
                  task ? '/tasks/' + task.id : '/tasks',
                  task ? 'PATCH' : 'POST',
                  draft,
                ),
              ).then((ok) => {
                if (ok) setDialog(null);
              });
            }}
            remove={() => {
              if (task && confirm(t('task.confirmDelete')))
                void act(() => api('/tasks/' + task.id, 'DELETE')).then(
                  (ok) => {
                    if (ok) setDialog(null);
                  },
                );
            }}
          />
        </Modal>
      )}
      {dialog === 'board' && (
        <Modal title={t('board.new')} close={() => setDialog(null)}>
          <form
            className="form"
            onSubmit={(event) => {
              event.preventDefault();
              const values = new FormData(event.currentTarget);
              void act(async () => {
                const created = await api<Board>('/boards', 'POST', {
                  title: String(values.get('title')).trim(),
                  color:
                    boardColors[
                      (workspace?.boards.length ?? 0) % boardColors.length
                    ],
                });
                selectBoard(created.id);
              }).then((ok) => {
                if (ok) setDialog(null);
              });
            }}
          >
            <label>
              {t('board.name')}
              <input name="title" maxLength={100} required autoFocus />
            </label>
            <div className="modal-actions">
              <button className="button primary">{t('common.create')}</button>
            </div>
          </form>
        </Modal>
      )}
      {dialog === 'settings' && settingsAnchor && (
        <Popover
          key={settingsAnchor.key}
          title={t('settings.title')}
          anchor={settingsAnchor.element}
          toggle={settingsAnchor.from === 'other' ? settingsButton.current : undefined}
          onClosing={() => setSettingsClosing(true)}
          close={() => setDialog(null)}
        >
          <div className="integration">
            <span className="tile-icon lavender">
              <FileText size={17} />
            </span>
            <div>
              <strong>Obsidian</strong>
              <p>{t('settings.obsidianSync')}</p>
            </div>
            <button
              className="button primary"
              disabled={!board}
              onClick={() => {
                void api<{ code: string }>('/obsidian/pair', 'POST', {
                  boardId,
                })
                  .then((result) => setPairCode(result.code))
                  .catch(report);
              }}
            >
              {t('settings.getCode')}
            </button>
          </div>
          {pairCode && (
            <p className="pair-code">
              {t('settings.address')} <code>{location.origin}</code>
              <br />
              {t('settings.code')} <code>{pairCode}</code>
            </p>
          )}
          {canUsePush && (
            <div className="integration">
              <span className="tile-icon mint">
                <Bell size={17} />
              </span>
              <div>
                <strong>{t('settings.notifications')}</strong>
                <p>{t('settings.notificationsFor')}</p>
              </div>
              <button
                className="button subtle"
                disabled={pushActive}
                onClick={enablePush}
              >
                {pushActive ? t('settings.enabled') : t('settings.enable')}
              </button>
            </div>
          )}
          {removedWidgets.length > 0 && (
            <div className="integration">
              <span className="tile-icon lavender">
                <LayoutGrid size={17} />
              </span>
              <div><strong>{t('widget.add')}</strong></div>
              <div className="tile-settings-actions">
                {removedWidgets.map((id) => (
                  <button type="button" className="button subtle" key={id}
                    onClick={() => setWidgetRemoved(id, false, true)}>
                    <Plus size={15} /> {t(widgetTitles[id])}
                  </button>
                ))}
              </div>
            </div>
          )}
          {removedWidgets.length === 0 && <div className="integration">
            <span className="tile-icon lavender">
              <LayoutGrid size={17} />
            </span>
            <div>
              <strong>{t('settings.layout')}</strong>
              <p>
                {verticalTiles ? t('settings.vertical') : t('settings.horizontal')}
              </p>
            </div>
            <div className="tile-settings-actions">
              <button className="button subtle" disabled={!board} onClick={changeTileAxis}>
                {t('settings.changeDirection')}
              </button>
              <button className="button subtle" disabled={!board} onClick={swapWidgets}>
                {t('widget.swap')}
              </button>
            </div>
          </div>}
          <div className="integration">
            <span className="tile-icon blue">
              <CircleHelp size={17} />
            </span>
            <div>
              <strong>{session.user.name}</strong>
              <p>{session.user.email}</p>
            </div>
            <button
              className="button subtle"
              onClick={async () => {
                try {
                  await fetch('/auth/logout', { method: 'POST' });
                  location.reload();
                } catch (error) {
                  report(error);
                }
              }}
            >
              <LogOut size={15} /> {t('settings.signOut')}
            </button>
          </div>
        </Popover>
      )}
      {message && (
        <div className="toast" role="status">
          {message}
          <button
            className="icon-button quiet"
            aria-label={t('toast.close')}
            onClick={() => setMessage('')}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </div>
    );

  return (
    <>
      {screen}
      <Loader active={loading} />
    </>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
