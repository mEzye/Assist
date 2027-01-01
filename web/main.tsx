import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { createRoot } from 'react-dom/client';
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, MouseEvent, ReactNode } from 'react';
import {
  ArrowLeftRight,
  CalendarArrowUp,
  CalendarCheck,
  ChevronDown,
  ChevronUp,
  CircleCheck,
  Columns2,
  House,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  Paperclip,
  PencilLine,
  Plus,
  Rows2,
  Search,
  Settings2,
  SquarePen,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { BoardPreviews } from './BoardPreview';
import { itemsVersion } from './widgets/useItems';
import { warmBoards } from './widgets/warmBoards';
import { warmEffects } from './warmEffects';
import type { BoardPreviewsHandle } from './BoardPreview';
import { TaskForm } from './TaskForm';
import { Modal } from './Modal';
import { Popover } from './Popover';
import { SettingsContent } from './SettingsContent';
import { useShortcuts } from './useShortcuts';
import { deleteTask, saveTask } from './taskRequests';
import { expandTasks, nextOccurrence } from '../shared/recurrence';
import { linkedNotes, shownTasks, taskKey } from './selection';
import { useSelection } from './useSelection';
import type { Selection } from './useSelection';
import { SelectionBar } from './SelectionBar';
import { usePush } from './usePush';
import { useHomeDoubleClick } from './useHomeDoubleClick';
import { ConfirmDelete } from './ConfirmDelete';
import type { DeleteRequest } from './ConfirmDelete';
import { Timeline } from './Timeline';
import { animateNoteClose } from './notePresentation';
import { useNoteAutosave } from './useNoteAutosave';
import { ThemeToggle } from './ThemeToggle';
import { LangToggle } from './LangToggle';
import { useLang, useT } from './i18n';
import { AuthForm } from './AuthForm';
import { animateBoardSwitch, boardAhead, isBoardSwitching, moveBoardScroll, startBoardScroll } from './boardTransition';
import { liveBoard, useBoardPictures } from './boardPictures';
import type { BoardDirection } from './boardTransition';
import { TileDivider, useTileCanvas } from './TileDivider';
import { placeTile, resizeTiles } from './tiles';
import type { TileRect, TileResize, WidgetId } from './tiles';
import { useWidgetDrag } from './useWidgetDrag';
import { isSingleWidget } from '../shared/widgets';
import { AddWidget } from './widgets/AddWidget';
import { boardColors, EditBoardForm, NewBoardForm, RenameForm } from './widgets/BoardForms';
import { ErrorBoundary } from './widgets/ErrorBoundary';
import { NotesPanel } from './widgets/NotesPanel';
import { kindOf, templateName } from './widgets/registry';
import { TemplateWidget } from './widgets/TemplateWidget';
import { useBoardLayout } from './widgets/useBoardLayout';
import { idList, useBoardWidgets } from './widgets/useBoardWidgets';
import { addFirst } from './widgets/useItems';
import type { PlacedWidget } from '../shared/widgets';
import { WidgetDock } from './widgets/WidgetDock';
import { DailyContext } from './widgets/daily/context';
import { WidgetFrame } from './widgets/WidgetFrame';
import { WidgetContextMenu } from './WidgetContextMenu';
import type { MenuAction } from './WidgetContextMenu';
import {
  api,
  clockText,
  dateKey,
  localDate,
  moveDay,
} from './model';
import type { Board, Note, Session, Task, Workspace } from './model';
import { googleAuthMessages, type GoogleAuthResult } from '../shared/googleAuth';
import { Loader } from './Loader';
import { isOverdue } from '../shared/overdue';
import { defaultLead } from '../shared/reminders';
import { withDateHeading } from './eventNote';
import './theme.css';
import './style.css';
import './overlaps.css';
import './eventNote.css';
import './overdue.css';
import { ColumnContext, useColumnScroll } from './boardColumn';
import './ties.css';
import './palette.css';
import './selection.css';
import { CommandPalette, paletteKey } from './CommandPalette';
import { dateLabel } from './dateLabel';
import type { QuickTask } from '../shared/quickAdd';
import { overlapItem } from './overlapText';
import { withoutMarks } from '../shared/plainText';
import { newOverlaps } from '../shared/overlaps';
import { HOME_BOARD } from '../shared/homeBoard';

type NoteSheetModule = { default: typeof import('./NoteSheet').NoteSheet };
let noteSheet: NoteSheetModule | undefined;
const loadNoteSheet = () => import('./NoteSheet').then((module) => noteSheet = { default: module.NoteSheet });
// A promise always shows the loading line first, even when the code is here: then this answers at once.
const NoteSheet = lazy(() => noteSheet
  ? { then: (done: (module: NoteSheetModule) => void) => done(noteSheet!) } as Promise<NoteSheetModule>
  : loadNoteSheet());
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const googleAuthKeys = { expired: 'google.expired', cancelled: 'google.cancelled', failed: 'google.failed' } as const;
type DialogType = 'task' | 'board' | 'settings' | 'widget' | 'rename' | 'editBoard' | null;
type SettingsSource = 'settings' | 'avatar' | 'other';
type WidgetMenu = {
  key: number;
  boardId: string;
  widget: WidgetId;
  anchor: HTMLElement;
  x: number;
  y: number;
  keyboard: boolean;
  /** What was under the pointer: the menu is about it, not the widget. */
  tasks?: Task[];
  notes?: Note[];
};

function App() {
  const lang = useLang();
  const t = useT();
  const [darkTheme, setDarkTheme] = useState(() => document.documentElement.dataset.theme === 'dark');
  const [session, setSession] = useState<Session>();
  const [booted, setBooted] = useState(false);
  const [workspace, setWorkspace] = useState<Workspace>();
  const [boardId, setBoardId] = useState('');
  const [boardBehind, setBoardBehind] = useState<string>();
  const [boardPreviewId, setBoardPreviewId] = useState<string>();
  const visibleBoardId = boardPreviewId ?? boardId;
  const [date, setDate] = useState(dateKey);
  const [selectedNote, setSelectedNote] = useState<Note>();
  const [noteBusy, setNoteBusy] = useState(false);
  const noteAutosave = useNoteAutosave((saved, previous) => {
    // Checkbox lines are tasks: show what the save changed without waiting for the poll.
    if (/\^t-/.test(saved.body + previous.body)) refresh().catch(report);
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
  /** The note just created: its editor takes the cursor once, when it first opens. */
  const writeNoteId = useRef<string>(undefined);
  /** Tasks whose note is being created. */
  const creatingEventNotes = useRef(new Set<string>());
  const [allNotes, setAllNotes] = useState(false);
  const [dialog, setDialog] = useState<DialogType>(null);
  const [settingsAnchor, setSettingsAnchor] = useState<{ element: HTMLElement; key: number; from: SettingsSource }>();
  const [settingsClosing, setSettingsClosing] = useState(false);
  const settingsButton = useRef<HTMLButtonElement>(null);
  const settingsOpen = dialog === 'settings' && !settingsClosing ? settingsAnchor?.from : undefined;
  // The gear also reads as open (an x) when the popover was opened from the empty-board button.
  const gearOpen = settingsOpen !== undefined && settingsOpen !== 'avatar';
  const [task, setTask] = useState<Task | null>(null);
  const { selection, setSelection, here, pick, clear: clearPicked } = useSelection(visibleBoardId);
  const [deleting, setDeleting] = useState<DeleteRequest>();
  const [slot, setSlot] = useState<{ start: number; end: number }>();
  // The "Show" button of the toast with this text goes to that overlap.
  const [overlapAt, setOverlapAt] = useState<{
    text: string; date: string; id: string; start: number; boardIds: string[];
  }>();
  const [reveal, setReveal] = useState<{ date: string; id: string }>();
  const latestTasks = useRef<Task[]>([]);
  latestTasks.current = workspace?.tasks ?? [];
  // Tasks dropped in a new place that the server has not confirmed yet.
  const taskMoves = useRef(new Map<string, Task>());
  const [message, setMessage] = useState('');
  const [palette, setPalette] = useState<{ help: boolean; idea?: boolean }>();
  const paletteReturn = useRef<HTMLElement | null>(null);
  const [preview, setPreview] = useState<WidgetId>();
  const [boardsOpen, setBoardsOpen] = useState<'edge' | 'manual'>();
  // The capsule stays a moment after the switcher closes: the previews flow back under it first.
  const [capsuleUp, setCapsuleUp] = useState(false);
  if (boardsOpen && !capsuleUp) setCapsuleUp(true);
  const boardPreviews = useRef<BoardPreviewsHandle>(null);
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
  const [focusMinute, setFocusMinute] = useState<{ minute: number }>();
  const [renaming, setRenaming] = useState('');
  const [editedBoard, setEditedBoard] = useState<{ id: string; anchor: HTMLElement }>();
  const [tileResize, setTileResize] = useState<TileResize>();
  const { canvas, size: canvasSize } = useTileCanvas(visibleBoardId);
  const report = useCallback(
    (error: unknown) =>
      setMessage(error instanceof Error ? error.message : String(error)),
    [],
  );
  const push = usePush(session?.pushKey, report);
  const { changeBoardLayout, layoutWrites, layoutEpoch } = useBoardLayout({
    board: () => board, dialogOpen: Boolean(dialog), setWorkspace,
    clearPreview: () => setPreview(undefined), refresh: () => refresh(), report,
  });
  const refresh = useCallback(async () => {
    const requestedEpoch = layoutEpoch.current;
    const result = await api<Workspace>('/workspace');
    setWorkspace((current) => ({
      ...result,
      tasks: result.tasks.map((task) => taskMoves.current.get(task.id) ?? task),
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
  const boardPictures = useBoardPictures({
    surface: boardSurface,
    boardId: signedIn ? boardId : '',
    boardIds: workspace?.boards.map((item) => item.id) ?? [],
    plain: booted && !selectedNote && !here && !tileResize && !preview && !boardPreviewId,
    describe(id) {
      const { boards: all = [], widgets: placed = [], templates, tasks = [], notes: written = [] } = workspace ?? {};
      const own = (item: { boardId: string }) => id === HOME_BOARD || item.boardId === id;
      return JSON.stringify([
        lang, date, allNotes, innerWidth, innerHeight, all.find((item) => item.id === id), templates, tasks.filter(own),
        written.filter(own).map((item) => [item.id, item.title, item.revision]),
        placed.filter((item) => item.boardId === id).map((item) => [item, itemsVersion(item.id)]),
      ]);
    },
    onTaken: (id, picture) => void boardPreviews.current?.setPicture(id, picture),
    behind: boardBehind,
    showBehind: setBoardBehind,
    changes: [workspace, lang, date, allNotes, canvasSize],
  });
  useEffect(() => {
    if (!session?.user) {
      setBooted(false);
      return;
    }
    refresh()
      .then(async (result) => {
        // The loading screen is up only the first time.
        if (booted) return;
        await warmBoards(result.widgets ?? [], [loadNoteSheet(), warmEffects()]);
        await boardPictures.takeAll(setBoardPreviewId);
      })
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

  // A file dropped past a widget must not open in place of the app.
  useEffect(() => {
    function ignoreFiles(event: globalThis.DragEvent) {
      if (event.defaultPrevented || !event.dataTransfer?.types.includes('Files')) return;
      if (event.target instanceof Element && event.target.closest('.cm-editor')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'none';
    }
    window.addEventListener('dragover', ignoreFiles);
    window.addEventListener('drop', ignoreFiles);
    return () => {
      window.removeEventListener('dragover', ignoreFiles);
      window.removeEventListener('drop', ignoreFiles);
    };
  }, []);

  useEffect(() => {
    if (!selectedNote && returnNoteFocus.current) {
      const id = returnNoteFocus.current;
      returnNoteFocus.current = undefined;
      const target = notesList.current?.querySelector<HTMLButtonElement>(`[data-note-id="${CSS.escape(id)}"]`)
        ?? notesList.current?.querySelector('button');
      target?.focus();
    }
  }, [selectedNote?.id]);

  // Brings the first linked note into view by scrolling the list only.
  useEffect(() => {
    const list = notesList.current;
    const row = list?.querySelector('.note-row.linked');
    if (!list || !row) return;
    const box = list.getBoundingClientRect();
    const { top, bottom } = row.getBoundingClientRect();
    if (top < box.top) list.scrollTop += top - box.top - 6;
    else if (bottom > box.bottom) list.scrollTop += bottom - box.bottom + 6;
  }, [selection, selectedNote?.id]);

  useEffect(() => {
    if (!boardsOpen) return;
    const nav = boardSwitcher.current;
    const trigger = boardTrigger.current;
    if (boardsOpen === 'manual')
      (nav?.querySelector<HTMLButtonElement>('[aria-current="true"]') ??
        nav?.querySelector('button'))?.focus();

    function closeOutside(event: globalThis.PointerEvent) {
      if (
        event.target instanceof Element &&
        // The panel of a board stands above the capsule.
        !event.target.closest('.popover') &&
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

  // Home is named in the reader's language, not by its stored title.
  const boards = useMemo(() => workspace?.boards.map((item) =>
    item.id === HOME_BOARD ? { ...item, title: t('home.name') } : item) ?? [], [workspace?.boards, lang]);
  const board = boards.find((item) => item.id === boardId);
  const visibleBoard = boardPreviewId
    ? boards.find((item) => item.id === boardPreviewId)
    : board;
  const syncedNote = workspace?.notes.find((item) => item.id === selectedNote?.id);
  const activeDraft = selectedNote && noteAutosave.drafts.get(selectedNote.id);
  const activeNote = activeDraft?.note ?? syncedNote ?? selectedNote;
  /** All notes, with what is typed and not saved yet. */
  const draftedNotes = () => workspace?.notes.map((item) => noteAutosave.drafts.get(item.id)?.note ?? item) ?? [];
  const widgets = useBoardWidgets({
    workspace, setWorkspace, board, shown: visibleBoard, size: canvasSize,
    resize: boardPreviewId ? undefined : tileResize,
    changeBoardLayout, leaveNote: () => leaveNote(), askDelete: setDeleting, report,
  });
  const behindBoard = boardBehind === visibleBoardId ? undefined : boards.find((item) => item.id === boardBehind);
  const behindWidgets = useBoardWidgets({
    workspace, setWorkspace, board: undefined, shown: behindBoard, size: canvasSize,
    changeBoardLayout, leaveNote: () => {}, askDelete: setDeleting, report,
  });
  useColumnScroll(widgets.column, boardId, activeNote?.id);
  const { collapsed, removed, tiling, setCollapsed } = widgets;
  const widgetDrag = useWidgetDrag(boardId, widgets.min, (widget, drop, clear) => {
    if (drop === 'dock') setCollapsed(widget, true, clear);
    else changeBoardLayout((layout) => ({
      ...layout, tiles: placeTile(widgets.read(layout), widget, drop.target, drop.edge),
    }), { clearDrag: clear });
  });
  // Only what is on the screen counts as selected, so Delete never reaches a hidden item.
  const tasksShown = here?.kind === 'tasks' && (here.noteId
    ? here.noteId === activeNote?.id && tiling.tiles.has('notes')
    : here.day === date && tiling.tiles.has('timeline'));
  const pickedTasks = !tasksShown ? []
    : shownTasks(workspace?.tasks ?? [], here.noteId ? activeNote!.boardId : visibleBoardId, here.day!)
      .filter((item) => here.keys.includes(taskKey(item)));
  const linked = linkedNotes(
    pickedTasks.length ? draftedNotes() : [],
    pickedTasks,
  );
  // A linked note of another board joins the list while its task is selected, and stays while it is selected itself.
  const notesOf = (id: string) => workspace?.notes.filter((item) => allNotes || id === HOME_BOARD || item.boardId === id) ?? [];
  const notes = workspace?.notes.filter((item) =>
    allNotes || visibleBoardId === HOME_BOARD || item.boardId === visibleBoardId || linked.has(item.id) ||
    (here?.kind === 'notes' && here.keys.includes(item.id))) ?? [];
  const pickedNotes = here?.kind !== 'notes' || activeNote || !tiling.tiles.has('notes') ? []
    : notes.filter((item) => here.keys.includes(item.id));
  const pair = widgets.present.length === 2 ? widgets.beside(widgets.present[0], removed) : undefined;

  /** Runs `action` for every item, also after one of them fails. Returns the last error. */
  async function forEachItem<T>(items: T[], action: (item: T) => Promise<unknown>) {
    let failure: unknown;
    for (const item of items) await action(item).catch((error) => { failure = error; });
    return failure;
  }
  /** Asks, then deletes the selected tasks or notes. */
  function deletePicked() {
    if (deleting) return;
    if (pickedTasks.length) askDeleteTasks(pickedTasks);
    else if (pickedNotes.length) askDeleteNotes(pickedNotes);
  }
  function askDeleteTasks(items: Task[]) {
    const single = items.length === 1;
    const fromNotes = items.some((item) => item.noteId);
    setDeleting({
      title: single ? t('remove.askTask', { name: withoutMarks(items[0].title) }) : t('remove.askTasks', { count: items.length }),
      detail: fromNotes ? t(single ? 'remove.lineToo' : 'remove.linesToo') : undefined,
      repeating: items.some((item) => item.occurrence),
      fallback: '.widget-grid .timeline-view',
      run: async (scope) => {
        const whole = new Set<string>();
        const failure = await forEachItem(items, async (item) => {
          if (item.occurrence && scope === 'one') await deleteTask(item, 'one');
          else if (!whole.has(item.id)) {
            whole.add(item.id);
            await deleteTask(item, item.occurrence ? 'all' : undefined);
          }
        });
        if (failure) report(failure);
        else setSelection(undefined);
        await refresh().catch(report);
      },
    });
  }
  function askDeleteNotes(items: Note[]) {
    const single = items.length === 1;
    if (items.some((item) => noteAutosave.drafts.get(item.id)?.writing)) return setMessage(t('remove.saving'));
    const name = noteAutosave.drafts.get(items[0].id)?.note.title ?? items[0].title;
    setDeleting({
      title: single ? t('remove.askNote', { name }) : t('remove.askNotes', { count: items.length }),
      detail: workspace?.tasks.some((task) => items.some((item) => item.id === task.noteId))
        ? t('remove.noteTasksToo') : undefined,
      fallback: '.widget-grid .note-list button',
      run: () => removeNotes(items),
    });
  }
  async function removeNotes(items: Note[]) {
    const open = activeNote && items.some((item) => item.id === activeNote.id) ? activeNote.id : undefined;
    // The open note takes no other action meanwhile.
    const request = open ? beginNoteRequest() : undefined;
    if (open && request === undefined) return setMessage(t('remove.saving'));
    try {
      for (const note of items) {
        if (!noteAutosave.pause(note.id)) {
          setMessage(t('remove.saving'));
          continue;
        }
        try {
          await api('/notes/' + note.id, 'DELETE');
        } catch (error) {
          report(error);
          void noteAutosave.save(note.id);
          continue;
        }
        noteAutosave.discard(note.id);
        setWorkspace((current) => current && { ...current, notes: current.notes.filter((item) => item.id !== note.id) });
        if (note.id === open && request === noteSelection.current) leaveNote(true, true);
      }
      await refresh().catch(report);
    } finally {
      if (request !== undefined) endNoteRequest(request);
    }
  }
  /** Moves the selected notes or tasks to another board. */
  async function movePicked(kind: Selection['kind'], target: string) {
    let moved = 0;
    let unsaved = 0;
    let fromNotes = 0;
    const saved: [Task, Task][] = [];
    let failure: unknown;
    if (kind === 'notes') {
      failure = await forEachItem(pickedNotes.filter((item) => item.boardId !== target), async (note) => {
        await noteAutosave.save(note.id);
        if (noteAutosave.drafts.has(note.id)) {
          unsaved += 1;
          return;
        }
        await api('/notes/' + note.id, 'PATCH', { boardId: target });
        moved += 1;
      });
    } else {
      // A task from a note follows its note. A repeating task moves as a whole, once.
      fromNotes = pickedTasks.filter((item) => item.noteId).length;
      const ids = new Set(pickedTasks.filter((item) => !item.noteId && item.boardId !== target).map((item) => item.id));
      failure = await forEachItem(latestTasks.current.filter((task) => ids.has(task.id)), async (item) => {
        saved.push([await api<Task>('/tasks/' + item.id, 'PATCH', { boardId: target }), item]);
        moved += 1;
      });
    }
    // Outside Home the moved items leave the view. After an error the selection stays for another try.
    if (!failure && visibleBoardId !== HOME_BOARD && target !== visibleBoardId) setSelection(undefined);
    await refresh().catch(report);
    // All moved tasks are on their new board before any of them is checked.
    latestTasks.current = latestTasks.current.map((task) => saved.find(([next]) => next.id === task.id)?.[0] ?? task);
    if (!failure && saved.filter(([next, previous]) => announceOverlaps(next, previous)).length) return;
    setMessage([
      t('bulk.moved', { count: moved }),
      fromNotes ? t('bulk.skippedNoteTasks', { count: fromNotes }) : '',
      unsaved ? t('bulk.skippedUnsaved', { count: unsaved }) : '',
      failure instanceof Error ? failure.message : failure ? String(failure) : '',
    ].filter(Boolean).join(' '));
  }
  /** The bar of a selection, for the head of its widget. */
  function selectionBar(kind: Selection['kind']): ReactNode {
    const count = kind === 'tasks' ? pickedTasks.length : pickedNotes.length;
    if (count < (kind === 'tasks' ? 2 : 1)) return null;
    return (
      <SelectionBar count={count} boards={boards} stuck={kind === 'tasks' && pickedTasks.every((item) => item.noteId)}
        onMove={(target) => void movePicked(kind, target)} onDelete={deletePicked} onClear={clearPicked} />
    );
  }
  function commitBoard(id: string) {
    if (id === boardId) return;
    leaveNote();
    setBoardId(id);
    setPreview(undefined);
    setTileResize(undefined);
    setWidgetMenu(undefined);
  }

  /** The way to a board and its picture, if there is a good one. */
  function boardTarget(id: string, direction: BoardDirection) {
    const picture = id === boardId ? liveBoard(boardSurface.current!) ?? undefined : boardPictures.pictureOf(id);
    return { id, direction, picture, title: boards.find((item) => item.id === id)?.title ?? '' };
  }
  function selectBoard(id: string, direction?: BoardDirection) {
    if (id === (boardAhead() ?? boardId)) return;
    animateBoardSwitch(boardSurface.current, direction && boardTarget(id, direction), () => commitBoard(id));
    // React draws the new board when the movement is over; its tab in the switcher answers at once.
    boards.forEach((item, index) => {
      const tab = boardTab(index);
      if (item.id !== id) return tab?.removeAttribute('aria-current');
      tab?.setAttribute('aria-current', 'true');
      if (tab) placeIndicator(tab.offsetLeft, tab.offsetWidth);
    });
  }
  /**
   * Call after a task was created or moved: says what it now overlaps.
   * `previous` is the stored task before the change, `day` the day a repeating task is checked first.
   */
  function announceOverlaps(saved: Task, previous: Task | null = null, day = date) {
    const tasks = [...latestTasks.current.filter((item) => item.id !== saved.id), saved];
    const found = newOverlaps(saved, previous, tasks, day);
    if (!found.length) return false;
    const shown = found.find((overlap) => overlap.date === date) ?? found[0];
    const text = [
      t('overlap.notice', { title: withoutMarks(shown.other.title) }),
      found.length > 1 ? ` +${found.length - 1}` : '',
      shown.date === date ? '' : `, ${dateLabel(shown.date)}`,
    ].join('');
    setOverlapAt({
      text, date: shown.date, id: saved.id, start: shown.task.start!, boardIds: [saved.boardId, shown.other.boardId],
    });
    setMessage(text);
    return true;
  }
  function showOverlap() {
    if (!overlapAt) return;
    setMessage('');
    setDate(overlapAt.date);
    setFocusMinute({ minute: overlapAt.start });
    setReveal({ date: overlapAt.date, id: overlapAt.id });
    // A board with neither of the two tasks has nothing to show, one without a timeline neither.
    let target = boardId === HOME_BOARD || overlapAt.boardIds.includes(boardId) ? boardId : overlapAt.boardIds[0];
    if (!hasTimeline(target)) target = HOME_BOARD;
    if (target !== boardId) commitBoard(target);
    else if (collapsed.includes('timeline')) setCollapsed('timeline', false);
  }
  const hasTimeline = (id: string) =>
    !idList(boards.find((item) => item.id === id)?.layout?.removedWidgets).includes('timeline');
  /** Shows the task in its new place at once, so it does not jump back while the server saves it. */
  function moveTask(item: Task, day: string, start: number | null, end: number | null) {
    const previous = workspace?.tasks.find((task) => task.id === item.id) ?? item;
    const key = item.occurrence;
    const change = { ...(item.date === day ? {} : { date: day }), start, end };
    const moved: Task = key
      ? { ...previous, changes: { ...previous.changes, [key]: { ...previous.changes?.[key], ...change } } }
      : { ...previous, ...change };
    const show = (next: Task) => setWorkspace((current) => current && {
      ...current,
      tasks: current.tasks.map((task) => task.id === next.id ? next : task),
    });
    // The answer to an older move must not undo a newer one.
    const settle = (next: Task) => {
      if (taskMoves.current.get(item.id) !== moved) return;
      taskMoves.current.delete(item.id);
      show(next);
    };
    taskMoves.current.set(item.id, moved);
    show(moved);
    api<Task>('/tasks/' + item.id, 'PATCH', { ...change, occurrence: key }).then((saved) => {
      settle(saved);
      announceOverlaps(saved, previous, day);
      // Tasks tied to the moved one have moved on the server.
      if (saved.noteId || latestTasks.current.some((task) => task.tie?.taskId === item.id)) return refresh();
    }).catch((error) => {
      settle(previous);
      report(error);
    });
  }
  function createAt(start: number, end: number) {
    if (dialog || boardsOpen || widgetMenu) return;
    editTask(null);
    setSlot({ start, end });
  }
  function editTask(value: Task | null) {
    setSlot(undefined);
    setTask(value);
    setDialog('task');
  }
  function toggleTask(value: Task) {
    void act(() => api('/tasks/' + value.id, 'PATCH', { done: !value.done, occurrence: value.occurrence }));
  }
  // The anchor's own click is handled by the open popover (it dismisses itself).
  function openSettings(event: MouseEvent<HTMLElement>, from: SettingsSource) {
    const element = event.currentTarget;
    if (dialog === 'settings' && (settingsAnchor?.element === element || (settingsAnchor?.from === 'other' && from === 'settings'))) return;
    setSettingsAnchor({ element, key: (settingsAnchor?.key ?? 0) + 1, from });
    setSettingsClosing(false);
    setDialog('settings');
  }
  /** The task or note of a row or card, or the whole selection when it is a part of it. */
  function itemsAt(row: HTMLElement): Pick<WidgetMenu, 'tasks' | 'notes'> | undefined {
    const noteId = row.dataset.noteId;
    if (noteId) {
      const note = notes.find((item) => item.id === noteId);
      return note && { notes: pickedNotes.includes(note) ? pickedNotes : [note] };
    }
    const key = row.dataset.item;
    if (pickedTasks.some((item) => taskKey(item) === key)) return { tasks: pickedTasks };
    const day = row.closest<HTMLElement>('[data-day]')?.dataset.day ?? date;
    const found = expandTasks(workspace?.tasks ?? [], day).find((item) => taskKey(item) === key);
    if (!found || !key) return;
    const inside = row.closest('.note-sheet') ? activeNote?.id : undefined;
    pick('tasks', key, [key], { toggle: false, range: false }, [], inside ? { day, noteId: inside } : { day });
    return { tasks: [found] };
  }
  function taskActions(items: Task[]): MenuAction[] {
    const [first] = items;
    const single = items.length === 1;
    const done = items.every((item) => item.done);
    const today = dateKey();
    const toDay = (day: string, label: string, icon: MenuAction['icon']): MenuAction[] =>
      items.every((item) => item.date === day) ? [] : [{
        label, icon, run: () => {
          for (const item of items) {
            // The time of an overdue task may have passed today: it gets the whole day, as in the "Not done" list.
            const late = day === today && isOverdue(item, today);
            moveTask(item, day, late ? null : item.start, late ? null : item.end);
          }
        },
      }];
    return [
      ...(single ? [{ label: t('menu.open'), icon: SquarePen, run: () => editTask(first) }] : []),
      {
        label: t(done ? 'timeline.markUndone' : 'timeline.markDone'), icon: done ? Undo2 : CircleCheck,
        run: () => void act(async () => {
          const failure = await forEachItem(items.filter((item) => item.done === done), (item) =>
            api('/tasks/' + item.id, 'PATCH', { done: !done, occurrence: item.occurrence }));
          if (failure) report(failure);
        }),
      },
      ...toDay(today, t('timeline.toToday'), CalendarCheck),
      ...toDay(moveDay(today, 1), t('menu.toTomorrow'), CalendarArrowUp),
      ...(single ? [{ label: t('eventNote.button'), icon: Paperclip, run: () => openEventNote(first) }] : []),
      { label: t('common.delete'), icon: Trash2, danger: true, run: () => askDeleteTasks(items) },
    ];
  }
  const noteActions = (items: Note[]): MenuAction[] => [
    ...(items.length === 1 ? [{ label: t('menu.open'), icon: SquarePen, run: () => showNote(items[0]) }] : []),
    { label: t('common.delete'), icon: Trash2, danger: true, run: () => askDeleteNotes(items) },
  ];
  function openWidgetMenu(event: MouseEvent<HTMLElement> | ReactKeyboardEvent<HTMLElement>, keyboard: boolean) {
    const target = event.target;
    if (!(target instanceof HTMLElement || target instanceof SVGElement)) return;
    const row = target.closest<HTMLElement>('[data-item], [data-note-id]');
    const items = row && itemsAt(row);
    // A timeline inside a note is a part of its text.
    if (!items && target.closest('input, textarea, select, a[href], [contenteditable="true"]')) return;
    const widget = target.closest<HTMLElement>('.widget-grid > [data-widget], .widget-dock > [data-widget]');
    if (widget?.parentElement !== event.currentTarget || !widget.dataset.widget) return;
    const selection = window.getSelection();
    if (!items && !keyboard && selection && !selection.isCollapsed && widget.contains(selection.anchorNode)) return;

    event.preventDefault();
    const anchor = items ? (row.matches('button') ? row : row.querySelector('[data-task]'))
      : target instanceof HTMLElement && target.matches('button, [tabindex]')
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
      ...items,
    });
  }
  function widgetActions({ widget, keyboard }: WidgetMenu): MenuAction[] {
    // A column has no sides to swap or turn.
    const beside = widgets.column || collapsed.includes(widget) ? undefined : widgets.beside(widget);
    const folded = collapsed.includes(widget);
    const toggle = () => widgets.column ? widgets.fold(widget, !folded) : setCollapsed(widget, !folded, undefined, keyboard);
    return [
      folded
        ? { label: t('widget.expand'), icon: widgets.column ? ChevronDown : PanelLeftOpen, run: toggle }
        : { label: t('widget.collapse'), icon: widgets.column ? ChevronUp : PanelLeftClose, run: toggle },
      ...(beside ? [{ label: t('widget.swap'), icon: ArrowLeftRight, run: beside.swap }] : []),
      ...(beside?.turnable ? [{
        label: beside.vertical ? t('widget.placeSideBySide') : t('widget.stackVertically'),
        icon: beside.vertical ? Columns2 : Rows2,
        run: beside.turn,
      }] : []),
      { label: t('widget.add'), icon: Plus, run: () => setDialog('widget') },
      ...(isSingleWidget(widget) ? [] : [{
        label: t('widgets.rename'), icon: PencilLine, run: () => {
          setRenaming(widget);
          setDialog('rename');
        },
      }]),
      {
        label: t('widget.remove'), icon: Trash2, danger: true,
        run: () => isSingleWidget(widget) ? widgets.setRemoved(widget, true, keyboard) : widgets.askRemove(widget),
      },
    ];
  }
  const menuItems = widgetMenu?.tasks ?? widgetMenu?.notes;
  const widgetMenuEvents = {
    onContextMenu: (event: MouseEvent<HTMLElement>) => openWidgetMenu(event, false),
    onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => {
      if (event.key === 'ContextMenu' || event.key === 'F10' && event.shiftKey)
        openWidgetMenu(event, true);
    },
  };
  function finishTileResize(resize: TileResize) {
    changeBoardLayout((layout) => ({ ...layout, tiles: resizeTiles(widgets.read(layout), resize) }),
      { clearDrag: () => setTileResize(undefined), animate: false });
  }
  function showNote(note: Note, write = false) {
    noteSelection.current += 1;
    writeNoteId.current = write ? note.id : undefined;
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
  /** `link` runs before the note opens. */
  async function createNote(title: string, target: string, body = '', link?: (note: Note) => Promise<unknown>) {
    const id = beginNoteRequest();
    if (id === undefined) return false;
    try {
      const note = await api<Note>('/notes', 'POST', { boardId: target, title, body });
      setWorkspace((current) => current && { ...current, notes: [...current.notes, note] });
      await link?.(note);
      if (id === noteSelection.current) openNote(note, true);
      await refresh();
      return true;
    } catch (error) {
      report(error);
      return false;
    } finally {
      endNoteRequest(id);
    }
  }
  const newNote = () => void createNote(t('notes.newTitle'), boardId);
  /** Shows a note of any board: goes to its board and brings the notes tile back. `write` puts the cursor in its text. */
  function openNote(note: Note, write = false) {
    // Home already shows every note, so opening one does not leave it.
    const targetId = boardId === HOME_BOARD ? HOME_BOARD : note.boardId;
    const target = workspace?.boards.find((item) => item.id === targetId);
    if (!target) return;
    if (targetId !== boardId) selectBoard(targetId);
    else if (selectedNote && selectedNote.id !== note.id) leaveNote();
    showNote(note, write);
    const hidden = [target.layout?.collapsed, target.layout?.removedWidgets];
    if (hidden.some((value) => idList(value).includes('notes')))
      changeBoardLayout((layout) => ({
        ...layout,
        collapsed: idList(layout.collapsed).filter((item) => item !== 'notes'),
        removedWidgets: idList(layout.removedWidgets).filter((item) => item !== 'notes'),
      }), { animate: false, target });
    if (!write) requestAnimationFrame(() => document.querySelector<HTMLElement>('.widget-grid .notes-back')?.focus());
  }
  /** Adds the heading of this date to the note of a repeating event. */
  function addDateHeading(note: Note, day: string) {
    const draft = noteAutosave.drafts.get(note.id);
    if (draft?.error === 'conflict') return;
    const current = draft?.note ?? note;
    const body = withDateHeading(current.body, day);
    if (body !== current.body) noteAutosave.edit(note, { ...current, body });
  }
  /** Opens the note of an event, creating it first if there is none. */
  function openEventNote(event: Task) {
    // The stored task holds the link, for the whole series.
    const stored = latestTasks.current.find((item) => item.id === event.id) ?? event;
    const note = workspace?.notes.find((item) => item.id === (stored.noteId ?? stored.eventNoteId));
    const day = stored.repeat && !stored.noteId ? event.date : null;
    if (note) {
      openNote(note);
      if (day) addDateHeading(note, day);
      return;
    }
    if (stored.noteId || creatingEventNotes.current.has(stored.id)) return;
    creatingEventNotes.current.add(stored.id);
    void createNote(stored.title, stored.boardId, day ? withDateHeading('', day) : '', async (created) => {
      await api<Task>('/tasks/' + stored.id, 'PATCH', { eventNoteId: created.id });
      setWorkspace((current) => current && {
        ...current,
        tasks: current.tasks.map((item) => item.id === stored.id ? { ...item, eventNoteId: created.id } : item),
      });
    }).finally(() => creatingEventNotes.current.delete(stored.id));
  }
  async function writeNote(action: 'copy' | 'delete') {
    const note = activeNote;
    if (!note) return;
    if (action === 'delete') return askDeleteNotes([note]);
    if (activeDraft?.writing) return;
    const id = beginNoteRequest();
    if (id === undefined) return;
    try {
      const saved = await api<Note>('/notes', 'POST', {
        body: note.body, boardId: note.boardId, title: note.title.slice(0, 492) + t('notes.copySuffix'),
      });
      noteAutosave.discard(note.id);
      if (id === noteSelection.current) showNote(saved);
      await refresh();
    } catch (error) {
      report(error);
    } finally {
      endNoteRequest(id);
    }
  }
  function focusTask(linked: Task) {
    // Home already shows every task, so a link does not leave it.
    const targetId = boardId === HOME_BOARD ? HOME_BOARD : linked.boardId;
    const target = workspace?.boards.find((item) => item.id === targetId);
    if (!target) return;
    selectBoard(targetId);
    // A repeating task is shown at its next occurrence, a finished series at its first one.
    if (linked.repeat) linked = nextOccurrence(linked, dateKey()) ?? nextOccurrence(linked, linked.date!) ?? linked;
    if (!hasTimeline(targetId)) {
      editTask(linked);
      return;
    }
    if (linked.date) setDate(linked.date);
    const day = linked.date ?? date;
    const key = taskKey(linked);
    setSelection({ kind: 'tasks', boardId: targetId, day, keys: [key], anchor: key });
    setReveal({ date: day, id: linked.id });
    if (linked.start !== null) setFocusMinute({ minute: linked.start });
    if (Array.isArray(target.layout?.collapsed) && target.layout.collapsed.includes('timeline'))
      changeBoardLayout((layout) => ({
        ...layout,
        collapsed: Array.isArray(layout.collapsed) ? layout.collapsed.filter((item) => item !== 'timeline') : [],
      }), { animate: false, target });
  }
  function openPalette(help = false, idea = false) {
    paletteReturn.current = document.activeElement as HTMLElement | null;
    setBoardsOpen(undefined);
    setWidgetMenu(undefined);
    setPreview(undefined);
    setDialog(null);
    setPalette({ help, idea });
  }
  function closePalette(restoreFocus = true) {
    setPalette(undefined);
    if (restoreFocus) paletteReturn.current?.focus({ preventScroll: true });
  }
  /** A task found by search: outlined on its day or in the "No date" list, with its linked notes. */
  function jumpToTask(found: Task) {
    const links = linkedNotes(draftedNotes(), [found]);
    if (activeNote && links.size && !links.has(activeNote.id)) leaveNote();
    focusTask(found);
    // The "No date" list does not show a done task.
    if (!found.date && !found.repeat && found.done) editTask(found);
    else requestAnimationFrame(() => {
      const shown = document.querySelector<HTMLElement>(`.widget-grid > .timeline [data-task="${CSS.escape(found.id)}"]`);
      shown?.focus({ preventScroll: true });
      if (!found.date) shown?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  }
  const homeClick = useHomeDoubleClick({
    surface: boardSurface,
    listOpen: Boolean(boardsOpen),
    setListOpen: (open) => setBoardsOpen(open ? 'manual' : undefined),
    goHome: () => {
      if (boardId !== HOME_BOARD) switchBoard(HOME_BOARD);
    },
  });
  function switchBoard(id: string) {
    const index = boards.findIndex((item) => item.id === id);
    if (index < 0) return;
    setBoardsOpen(undefined);
    selectBoard(id, index > boards.findIndex((item) => item.id === boardId) ? 'next' : 'previous');
  }
  /** The same as the "Now" button, also when the timeline is collapsed. */
  function goToNow() {
    setDate(dateKey());
    // A board without a timeline leaves it to Home, which shows every task.
    if (removed.includes('timeline')) return switchBoard(HOME_BOARD);
    if (collapsed.includes('timeline')) setCollapsed('timeline', false);
    requestAnimationFrame(() => document.querySelector<HTMLButtonElement>('.widget-grid > .timeline .now-button')?.click());
  }
  async function quickTask(quick: QuickTask) {
    try {
      const saved = await saveTask(null, null, {
        boardId: quick.boardId ?? boardId,
        title: quick.title,
        date: quick.date,
        start: quick.start,
        end: quick.end,
        done: false,
        // As the form does: a task with a time reminds by default.
        remind: quick.start !== null,
        ...(quick.start === null ? {} : { remindBefore: defaultLead(quick.start, quick.end) }),
        repeat: null,
        ...(quick.tie && { tie: quick.tie }),
      });
      setWorkspace((current) => current && {
        ...current, tasks: [...current.tasks.filter((item) => item.id !== saved.id), saved],
      });
      closePalette();
      if (!announceOverlaps(saved, null, saved.date ?? date)) {
        const time = saved.start === null ? '' : clockText(saved.start) + (saved.end === null ? '' : '–' + clockText(saved.end));
        setMessage(t('palette.added', {
          title: saved.title,
          when: [saved.date ? dateLabel(saved.date) : t('palette.noDate'), time].filter(Boolean).join(' '),
        }));
      }
      void refresh().catch(report);
      return true;
    } catch (error) {
      report(error);
      return false;
    }
  }
  /** A click in the switcher. */
  /** Home keeps its name and its house. */
  function editBoard(id: string, anchor: HTMLElement) {
    if (!boardSwitcher.current?.contains(anchor)) setBoardsOpen(undefined);
    setEditedBoard({ id, anchor });
    setDialog('editBoard');
  }
  const boardMenu = (id: string) => id === HOME_BOARD ? undefined : (event: MouseEvent<HTMLElement>) => {
    event.preventDefault();
    editBoard(id, event.currentTarget);
  };
  function pickBoard(id: string) {
    const place = (board: string) => boards.findIndex((item) => item.id === board);
    selectBoard(id, place(id) > place(boardId) ? 'next' : 'previous');
    setBoardsOpen(undefined);
    if (boardsOpen === 'manual') boardTrigger.current?.focus();
  }
  /** Saves a thought to the ideas widget, of this board if it has one. The user stays where they are. */
  async function createIdea(text: string) {
    try {
      const ideas = (workspace?.widgets ?? []).filter((item) => item.template === 'ideas');
      let widget = ideas.find((item) => item.boardId === boardId) ?? ideas[0];
      let title = boards.find((item) => item.id === widget?.boardId)?.title ?? '';
      if (!widget) {
        title = t('ideas.boardName');
        const made = await api<Board>('/boards', 'POST', {
          title, color: boardColors[Math.max(0, boards.length - 1) % 4],
          layout: { removedWidgets: ['timeline', 'notes'] },
        });
        widget = await api<PlacedWidget>('/widgets', 'POST', { boardId: made.id, template: 'ideas' });
      }
      await addFirst(widget.id, { text });
      closePalette();
      await refresh().catch(report);
      setMessage(t('ideas.saved', { board: title }));
      return true;
    } catch (error) {
      report(error);
      return false;
    }
  }
  useShortcuts({
    active: Boolean(session?.user && workspace && !palette && !boardPreviewId),
    date,
    setDate,
    boards,
    openPalette,
    newIdea: () => openPalette(false, true),
    newTask: () => editTask(null),
    newNote,
    goToNow,
    switchBoard,
    picked: pickedTasks.length || pickedNotes.length,
    deletePicked,
    clearPicked,
    openPicked: pickedTasks.length === 1 ? () => editTask(pickedTasks[0]) : undefined,
  });
  /** `behind`: on the board drawn unseen, see `boardPictures.ts`. Nothing there is picked, open or looked for. */
  function timeline(day = date, compact = false, widgetBoardId = boardId, tile?: TileRect, behind = false) {
    return (
      <Timeline
        key="timeline"
        date={day}
        setDate={setDate}
        tasks={
          workspace?.tasks.filter((item) => widgetBoardId === HOME_BOARD || item.boardId === widgetBoardId) ||
          []
        }
        allTasks={workspace?.tasks ?? []}
        boards={boards}
        showBoards={widgetBoardId === HOME_BOARD}
        onCreate={createAt}
        focusMinute={compact || behind ? undefined : focusMinute}
        reveal={compact || behind ? undefined : reveal}
        onRevealed={() => setReveal(undefined)}
        onAdd={() => editTask(null)}
        onEdit={editTask}
        selected={new Set(behind ? [] : pickedTasks.map(taskKey))}
        onSelect={(item, order, mode) =>
          pick('tasks', taskKey(item), order, mode, pickedTasks.map(taskKey), compact ? { day, noteId: activeNote?.id } : { day })}
        onDeselect={clearPicked}
        selectionBar={compact || behind ? undefined : selectionBar('tasks')}
        onToggle={toggleTask}
        onMove={moveTask}
        noteIds={new Set(workspace?.notes.map((item) => item.id))}
        onNote={openEventNote}
        onCollapse={compact ? undefined : () => setCollapsed('timeline', true)}
        compact={compact}
        tile={tile}
      />
    );
  }
  function notesPanel(compact = false, tile?: TileRect, behind?: string) {
    const note = compact || boardPreviewId || behind ? undefined : activeNote;
    return (
      <NotesPanel
        key="notes"
        compact={compact}
        tile={tile}
        boardId={behind ?? visibleBoardId}
        boards={boards}
        notes={behind ? notesOf(behind) : notes}
        note={note}
        status={activeDraft?.error ? t('note.notSaved') : activeDraft ? t('note.saving') : t('note.saved')}
        sheet={note && (
          <Suspense fallback={<p className="note-load" role="status">{t('note.loading')}</p>}>
          <NoteSheet
            key={note.id}
            note={note}
            tasks={workspace?.tasks ?? []}
            saving={Boolean(activeDraft?.writing)}
            error={activeDraft?.error}
            busy={noteBusy}
            takeFocus={() => {
              const take = writeNoteId.current === note.id;
              writeNoteId.current = undefined;
              return take;
            }}
            onChange={(next) => noteAutosave.edit(syncedNote ?? note, next)}
            onRetry={() => void noteAutosave.save(note.id)}
            onCopy={() => void writeNote('copy')}
            onDelete={() => void writeNote('delete')}
            onTask={focusTask}
            onEditTask={editTask}
            renderTimeline={(day, id) => timeline(day === 'today' ? dateKey() : day, true, id)}
          />
          </Suspense>
        )}
        draft={(id) => noteAutosave.drafts.get(id)?.note}
        linked={linked}
        picked={behind ? [] : pickedNotes}
        allNotes={allNotes}
        busy={noteBusy}
        listRef={compact || behind ? undefined : notesList}
        selectionBar={compact || behind ? undefined : selectionBar('notes')}
        onCollapse={() => setCollapsed('notes', true)}
        onBack={() => leaveNote(true)}
        onNew={newNote}
        onPick={(id, mode) => pick('notes', id, notes.map((entry) => entry.id), mode, pickedNotes.map((entry) => entry.id))}
        onOpen={(item) => {
          if (here?.kind === 'notes') clearPicked();
          showNote(item);
        }}
        onAllNotes={() => setAllNotes(!allNotes)}
      />
    );
  }
  function widgetBlock(id: WidgetId, tile?: TileRect, compact = !tile, behind?: string) {
    if (id === 'timeline')
      return timeline(date, compact, behind ?? (compact ? boardId : visibleBoardId), tile, Boolean(behind));
    if (id === 'notes') return notesPanel(compact, tile, behind);
    const { widget, template } = widgets.describe(id);
    if (!widget) return;
    const Block = kindOf(widget.template).component ?? TemplateWidget;
    return (
      <DailyContext.Provider value={{
        tasks: workspace?.tasks ?? [], notes: draftedNotes(), boards, toggleTask, openTask: editTask, openNote,
        saveSettings: (widgetId, settings) => act(() => api('/widgets/' + widgetId, 'PATCH', { settings })),
      }}>
        <Suspense fallback={null}>
          <Block widget={widget} template={template} tile={tile} compact={compact}
            onCollapse={() => setCollapsed(id, true)} onError={report} />
        </Suspense>
      </DailyContext.Provider>
    );
  }
  /** A widget that fails to draw leaves its tile with a message, and the board works on. */
  function safeWidgetBlock(id: WidgetId, tile?: TileRect, compact = !tile, behind?: string) {
    const { title, collapseLabel } = widgets.describe(id);
    return (
      <ErrorBoundary key={id} wrap={(message) => (
        <WidgetFrame id={id} title={title} tile={tile} collapseLabel={collapseLabel}
          onCollapse={tile && (() => setCollapsed(id, true))}>
          {message}
        </WidgetFrame>
      )}>
        {widgetBlock(id, tile, compact, behind)}
      </ErrorBoundary>
    );
  }

  function columnWidget(id: WidgetId) {
    const { collapseLabel, expandLabel } = widgets.describe(id);
    const folded = collapsed.includes(id);
    return (
      <ColumnContext.Provider key={id} value={{
        width: canvasSize.width,
        folded,
        label: folded ? expandLabel : collapseLabel,
        toggle: () => widgets.fold(id, !folded),
      }}>
        {safeWidgetBlock(id, undefined, false)}
      </ColumnContext.Provider>
    );
  }

  function templateNameOf(id: WidgetId) {
    const { template, title } = widgets.describe(id);
    return template ? templateName(template) : title;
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
      <div
        className="board-surface"
        ref={boardSurface}
        {...homeClick.stripHandlers}
      >
        <header className="workspace-controls">
          <h1 className="board-title">
            <button
              ref={boardTrigger}
              className="board-trigger"
              data-home={visibleBoardId === HOME_BOARD ? '' : undefined}
              aria-controls="board-options"
              aria-expanded={Boolean(boardsOpen)}
              aria-label={board ? t('board.current', { name: board.title }) : t('board.boards')}
              onClick={homeClick.clickName}
              onContextMenu={boardMenu(boardId)}
            >
              <House size={14} />
              <LayoutGrid size={14} />
              <span>{visibleBoard?.title ?? t('board.workspace')}</span>
            </button>
          </h1>
          <div className="workspace-actions">
            <button
              type="button"
              className="icon-button top-search"
              aria-label={t('palette.open')}
              title={`${t('palette.open')} (${paletteKey})`}
              aria-keyshortcuts="Control+K Meta+K /"
              onClick={() => openPalette()}
            >
              <Search size={18} />
            </button>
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

        <main className="workspace" inert={Boolean(boardPreviewId)} data-column={widgets.column || undefined}>
          {visibleBoard && (
            <div
              className="widget-grid"
              ref={canvas}
              style={widgets.column
                ? { '--column-height': canvasSize.height + 'px' } as CSSProperties
                : { minHeight: tiling.minHeight }}
              {...widgetDrag}
              {...widgetMenuEvents}
            >
              {widgets.column
                ? widgets.order.map(columnWidget)
                // The same wrapper as in a column, so that turning the phone keeps what is being typed.
                : Array.from(tiling.tiles, ([widget, tile]) => (
                  <ColumnContext.Provider key={widget} value={null}>{safeWidgetBlock(widget, tile)}</ColumnContext.Provider>
                ))}
              {!widgets.column && tiling.dividers.map((divider) => (
                <TileDivider
                  key={divider.path}
                  divider={divider}
                  onPreview={setTileResize}
                  onCommit={finishTileResize}
                />
              ))}
              {!widgets.present.length && (
                <div className="empty-widget-grid">
                  <button type="button" className="button subtle" onClick={() => setDialog('widget')}>
                    <Plus size={16} /> {t('widget.add')}
                  </button>
                </div>
              )}
            </div>
          )}
        </main>
        {behindBoard && (
          <main key={behindBoard.id} className="workspace" data-board-copy="" data-behind="" inert aria-hidden="true">
            <div className="widget-grid" style={{ minHeight: behindWidgets.tiling.minHeight }}>
              {Array.from(behindWidgets.tiling.tiles, ([widget, tile]) => (
                <ColumnContext.Provider key={widget} value={null}>
                  {safeWidgetBlock(widget, tile, false, behindBoard.id)}
                </ColumnContext.Provider>
              ))}
            </div>
          </main>
        )}
      </div>

      {collapsed.length > 0 && !widgets.column && (
        <WidgetDock
          collapsed={collapsed}
          describe={widgets.describe}
          preview={preview}
          setPreview={setPreview}
          renderPreview={(id) => safeWidgetBlock(id)}
          onExpand={(id) => setCollapsed(id, false)}
          menuOpen={Boolean(widgetMenu)}
          inert={Boolean(boardPreviewId)}
          events={widgetMenuEvents}
        />
      )}

      {widgetMenu && widgetMenu.boardId === boardId && !boardPreviewId && !dialog && (
        <WidgetContextMenu
          key={widgetMenu.key}
          title={menuItems ? menuItems.length > 1 ? t('bulk.actions') : t('menu.actionsFor', { name: withoutMarks(menuItems[0].title) })
            : t('widget.actionsFor', { name: widgets.describe(widgetMenu.widget).title })}
          x={widgetMenu.x}
          y={widgetMenu.y}
          anchor={widgetMenu.anchor}
          onClose={() => setWidgetMenu((current) => current === widgetMenu ? undefined : current)}
          actions={widgetMenu.tasks ? taskActions(widgetMenu.tasks) : widgetMenu.notes ? noteActions(widgetMenu.notes)
            : widgetActions(widgetMenu)}
        />
      )}

      <nav
        ref={boardSwitcher}
        className="board-switcher"
        aria-label={t('board.boards')}
        {...homeClick.switcherHandlers}
        onPointerEnter={(event) => {
          if (event.pointerType === 'mouse' && !boardsOpen) {
            boardWheelDelta.current = 0;
            setBoardsOpen('edge');
          }
        }}
        onPointerLeave={() => {
          if (
            boardsOpen === 'edge' && dialog !== 'editBoard' &&
            !boardSwitcher.current?.contains(document.activeElement)
          )
            setBoardsOpen(undefined);
        }}
        onBlur={(event) => {
          if (
            dialog !== 'editBoard' &&
            event.relatedTarget !== boardTrigger.current &&
            !event.currentTarget.contains(event.relatedTarget)
          )
            setBoardsOpen(undefined);
        }}
        onWheel={(event) => {
          if (!boardsOpen || dialog || !workspace || workspace.boards.length < 2) return;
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
            ? (progress: number) => {
                placeIndicator(
                  from.offsetLeft + (to.offsetLeft - from.offsetLeft) * progress,
                  from.offsetWidth + (to.offsetWidth - from.offsetWidth) * progress,
                  true,
                );
                boardPreviews.current?.place(index + direction * progress);
              }
            : undefined;
          if (startBoardScroll(boardSurface.current, boardTarget(id, motion), distance, () => setBoardPreviewId(id), (selected) => {
            setBoardPreviewId(undefined);
            if (selected) commitBoard(id);
            else restIndicator();
            boardPreviews.current?.place(selected ? next : index);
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
        <BoardPreviews ref={boardPreviews} open={Boolean(boardsOpen) && dialog !== 'editBoard'} capsuleOpen={Boolean(boardsOpen)}
          current={Math.max(0, boards.findIndex((item) => item.id === boardId))}
          boards={workspace ? boards.map((item) => item.id) : []} onPick={pickBoard}
          onGone={() => setCapsuleUp(false)} />
        <div className="board-options" id="board-options" hidden={!boardsOpen && !capsuleUp}>
          {/* While the capsule leaves, only its content is inert: the pointer back on it opens the switcher again. */}
          <div className="board-scroll" inert={!boardsOpen} onPointerLeave={() => boardPreviews.current?.leave()}
            onPointerMove={(event) => event.pointerType === 'mouse' && boardPreviews.current?.follow(event.clientX,
              Array.from(event.currentTarget.querySelectorAll('button'), (name) => name.getBoundingClientRect()))}>
            <span className="board-indicator" aria-hidden="true" />
            {workspace && boards.map((item, index) => (
              <button
                key={item.id}
                aria-current={item.id === boardId || undefined}
                title={index < 9 ? `${item.title} (${index + 1})` : undefined}
                aria-keyshortcuts={index < 9 ? String(index + 1) : undefined}
                onClick={() => pickBoard(item.id)}
                onContextMenu={boardMenu(item.id)}
                onFocus={(event) => event.currentTarget.matches(':focus-visible') && boardPreviews.current?.place(index)}
              >
                {item.id === HOME_BOARD
                  ? <House size={14} />
                  : <span style={{ background: item.color, '--dot': item.color } as CSSProperties} />} {item.title}
              </button>
            ))}
          </div>
          <button
            className="board-add"
            inert={!boardsOpen}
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
            key={task ? task.id + ':' + (task.occurrence ?? '') : 'new'}
            task={task}
            series={workspace?.tasks.find((item) => item.id === task?.id) ?? task}
            tasks={workspace?.tasks ?? []}
            date={date}
            boardId={task?.boardId ?? boardId}
            boards={boards}
            slot={slot}
            remindersAvailable={push.canUse && push.active}
            save={(draft, scope) => {
              const series = workspace?.tasks.find((item) => item.id === task?.id) ?? task;
              let saved: Task | undefined;
              void act(async () => {
                saved = await saveTask(series, task, draft, scope);
              }).then((ok) => {
                if (!ok) return;
                setDialog(null);
                if (saved) announceOverlaps(saved, series, draft.date ?? date);
              });
            }}
            openNote={() => {
              setDialog(null);
              if (task) openEventNote(task);
            }}
            remove={(scope) => {
              // With a scope the form has already asked.
              if (!task) return;
              const erase = () => act(() => deleteTask(task, scope)).then((ok) => {
                if (ok) setDialog(null);
              });
              if (scope) return void erase();
              setDeleting({
                title: t('remove.askTask', { name: withoutMarks(task.title) }),
                detail: task.noteId ? t('remove.lineToo') : undefined,
                fallback: '.widget-grid .timeline-view',
                run: erase,
              });
            }}
          />
        </Modal>
      )}
      {dialog === 'board' && (
        <Modal title={t('board.new')} close={() => setDialog(null)}>
          <NewBoardForm
            // Home does not take a colour from the rotation.
            color={boardColors[Math.max(0, boards.length - 1) % 4]}
            templates={widgets.templates}
            onCreated={async (id) => {
              await refresh().catch(report);
              selectBoard(id);
              setDialog(null);
            }}
            onError={report}
          />
        </Modal>
      )}
      {dialog === 'widget' && board && (
        <AddWidget
          removed={removed}
          templates={widgets.templates}
          onRestore={(id) => {
            flushSync(() => setDialog(null));
            widgets.setRemoved(id, false, true);
          }}
          onAdd={(template) => widgets.add(template, () => setDialog(null))}
          onCreated={widgets.addTemplate}
          onDelete={widgets.removeTemplate}
          close={() => setDialog(null)}
        />
      )}
      {dialog === 'editBoard' && editedBoard && boards.some((item) => item.id === editedBoard.id) && (
        <Popover
          key={editedBoard.id}
          title={t('board.edit')}
          compact
          anchor={editedBoard.anchor}
          // A right click on another name changes the panel to that board.
          toggle={editedBoard.anchor.closest<HTMLElement>('.board-options')}
          onClosing={() => setBoardsOpen(undefined)}
          close={() => {
            setBoardsOpen(undefined);
            setDialog(null);
          }}
        >
          {(dismiss) => (
            <EditBoardForm
              board={boards.find((item) => item.id === editedBoard.id)!}
              save={(change) => api<Board>('/boards/' + editedBoard.id, 'PATCH', change).then((saved) => {
                setWorkspace((current) => current && {
                  ...current, boards: current.boards.map((item) => item.id === saved.id ? { ...item, ...change } : item),
                });
              }).catch(report)}
              done={dismiss}
            />
          )}
        </Popover>
      )}
      {dialog === 'rename' && widgets.describe(renaming).widget && (
        <Modal title={t('widgets.renameTitle')} close={() => setDialog(null)}>
          <RenameForm
            title={widgets.describe(renaming).widget!.title}
            placeholder={templateNameOf(renaming)}
            save={(title) => widgets.rename(renaming, title).then(() => setDialog(null))}
            onError={report}
          />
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
          <SettingsContent
            user={session.user}
            board={board}
            pairCode={pairCode}
            onPairCode={setPairCode}
            canUsePush={push.canUse}
            pushActive={push.active}
            pushBusy={push.busy}
            onTogglePush={() => void push.toggle()}
            onAddWidget={() => setDialog('widget')}
            pair={pair}
            onError={report}
          />
        </Popover>
      )}
      {deleting && <ConfirmDelete request={deleting} close={() => setDeleting(undefined)} />}
      {palette && workspace && (
        <CommandPalette
          boards={boards}
          tasks={workspace.tasks}
          notes={draftedNotes()}
          boardId={boardId}
          help={palette.help}
          idea={palette.idea}
          onCreateIdea={createIdea}
          onClose={closePalette}
          onTask={jumpToTask}
          onNote={openNote}
          onBoard={switchBoard}
          onEditBoard={boardId === HOME_BOARD ? undefined : () => editBoard(boardId, boardTrigger.current!)}
          onNewTask={() => editTask(null)}
          onNewNote={newNote}
          onToday={goToNow}
          onCreateTask={quickTask}
          onCreateNote={async (title, target) => {
            const ok = await createNote(title, target);
            if (ok) closePalette(false);
            return ok;
          }}
        />
      )}
      {message && (
        <div className={'toast' + (overlapAt?.text === message ? ' overlap-toast' : '')} role="status">
          <span>{message}</span>
          {overlapAt?.text === message && (
            <button className="button subtle" onClick={showOverlap}>{t('overlap.show')}</button>
          )}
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
