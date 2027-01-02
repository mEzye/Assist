import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ListTodo,
  LocateFixed,
  Plus,
  Repeat,
} from 'lucide-react';
import type { CSSProperties, KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react';
import {
  clockText,
  dateKey,
  lanesFor,
  localDate,
  moveDay,
  taskWidth,
  TIMELINE_SCALE as SCALE,
} from './model';
import type { Board, Task } from './model';
import { overlapStacks, overlapsOn } from '../shared/overlaps';
import { HOME_BOARD } from '../shared/homeBoard';
import { overlapItem } from './overlapText';
import { withoutMarks } from '../shared/plainText';
import { expandTasks } from '../shared/recurrence';
import type { TileRect } from './tiles';
import { isAheadBefore, pickMode, taskKey as itemKey } from './selection';
import type { PickMode } from './selection';
import { WidgetFrame } from './widgets/WidgetFrame';
import { EventClip, EventClipDefs } from './EventClip';
import { isOverdue } from '../shared/overdue';
import { openBefore } from '../shared/ties';
import { TaskGrips } from './TaskGrips';
import { TieOf, tieView } from './tieView';
import { dateLabel } from './dateLabel';
import { useLang, useT } from './i18n';
import { blurStacks } from './motionTrail';
import { ice } from './ice/ice';
import { Button } from './ice/Button';

// The height of a lane, and how far each next card of a folded stack sticks out. The CSS gets both.
const LANE = 65;
const LAYER = 19;
const HOURS = Array.from({ length: 24 }, (_, index) => index);
// Longer than this and a second click is not taken for a double click on the remembered task.
const DOUBLE_CLICK = 1000;
// A narrower card has no room to offer a note it does not have yet.
const CLIP_ROOM = 60;
// How long a finger rests on a task before it may drag it.
const HOLD = 350;
const OVERDUE_KEY = 'assist-overdue';

export function Timeline({
  date,
  setDate,
  tasks,
  allTasks,
  boards,
  showBoards = false,
  onAdd,
  onCreate,
  onEdit,
  selected,
  onSelect,
  onDeselect,
  selectionBar,
  onToggle,
  onMove,
  noteIds,
  onNote,
  onCollapse,
  focusMinute,
  reveal,
  onRevealed,
  compact = false,
  tile,
}: {
  date: string;
  setDate: (date: string) => void;
  tasks: Task[];
  /** Every board's tasks: overlaps are marked across boards. */
  allTasks: Task[];
  boards: Board[];
  /** Label each card with its board. */
  showBoards?: boolean;
  onAdd: () => void;
  onCreate: (start: number, end: number) => void;
  onEdit: (task: Task) => void;
  selected: ReadonlySet<string>;
  /** `order` lists the keys of the shown tasks, for a range. */
  onSelect: (task: Task, order: string[], mode: PickMode) => void;
  /** A click on an empty place. */
  onDeselect: () => void;
  selectionBar?: ReactNode;
  onToggle: (task: Task) => void;
  onMove: (task: Task, date: string, start: number | null, end: number | null) => void;
  /** The notes that exist: a card linked to one of them shows its clip. */
  noteIds: ReadonlySet<string>;
  /** A click on the clip of a card. */
  onNote: (task: Task) => void;
  onCollapse?: () => void;
  focusMinute?: { minute: number };
  /** Asks to unfold the stack with this task. */
  reveal?: { date: string; id: string };
  onRevealed?: () => void;
  compact?: boolean;
  tile?: TileRect;
}) {
  const t = useT();
  const lang = useLang();
  const dayFormat = useMemo(
    () => new Intl.DateTimeFormat(lang === 'uk' ? 'uk' : 'en-GB', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    }),
    [lang],
  );
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    task: Task;
    pointerId: number;
    startX: number;
    startY: number;
    moved: boolean;
    pen: boolean;
    /** A finger or a pen on a chip that had no scrolling of its own. */
    fixed: boolean;
    /** A finger waits for this before it may drag. */
    hold?: number;
    lifted: boolean;
  } | null>(null);
  // The card or chip a finger has picked up.
  const [lifted, setLifted] = useState<string>();
  /** Set from the lift to the end of that touch, which must not end in a click. */
  const held = useRef(false);
  const pan = useRef<{
    pointerId: number;
    startX: number;
    scrollLeft: number;
  } | null>(null);
  const suppressClick = useRef(false);
  // The first click can move cards, so a double click opens the task of the first one.
  const firstClick = useRef<{ task: Task; at: number }>(undefined);
  const touch = useRef(false);
  const [overdueOpen, setOverdueOpen] = useState(() => {
    try {
      return localStorage.getItem(OVERDUE_KEY) !== 'closed';
    } catch {
      return true;
    }
  });
  const [moving, setMoving] = useState(false);
  const press = useRef<{ x: number; y: number } | null>(null);
  // The unfolded stack, known by the keys of its cards so that it survives an edit of one of them.
  const [opened, setOpened] = useState<{ date: string; keys: string[] }>();
  const places = useRef({ date, keys: new Map<string, number>() });
  const [ghost, setGhost] = useState<{ start: number; lane: number } | null>(null);
  const programmatic = useRef(0);
  const [now, setNow] = useState(() => new Date());
  const [follow, setFollow] = useState(true);
  const [panning, setPanning] = useState(false);
  /** The selected task while one of its edges is dragged, with the new times. */
  const [sizing, setSizing] = useState<Task>();
  const [dragging, setDragging] = useState<{
    task: Task;
    start: number;
  } | null>(null);
  const isToday = date === dateKey(now);
  const minutes = now.getHours() * 60 + now.getMinutes();
  const today = dateKey();
  // Left open past midnight, the timeline of today goes on to the new day.
  const lastToday = useRef(today);
  useEffect(() => {
    if (!compact && date === lastToday.current && date !== today) setDate(today);
    lastToday.current = today;
  }, [today]);
  const shown = expandTasks(tasks, date);
  const withoutTime = shown.filter(
    (task) => task.date === date && task.start === null,
  );
  const importedDateOnly = withoutTime.filter((task) => task.googleId);
  const allDay = withoutTime.filter((task) => !task.googleId);
  const dayGroups = [
    ...(allDay.length || !importedDateOnly.length ? [{ label: t('timeline.allDay'), items: allDay }] : []),
    ...(importedDateOnly.length ? [{ label: t('timeline.noTime'), items: importedDateOnly }] : []),
  ];
  const backlog = shown.filter((task) => task.date === null && !task.done);
  // Newest day first.
  const overdue = !compact && date === today
    ? tasks.filter((task) => isOverdue(task, today))
      .sort((a, b) => b.date!.localeCompare(a.date!) || (a.start ?? -1) - (b.start ?? -1))
    : [];
  // Nearest first.
  const ahead = !compact && date >= today
    ? tasks.filter((task) => isAheadBefore(task, date)).sort((a, b) => a.date!.localeCompare(b.date!))
    : [];
  /** A chip of a list, not a card on this day's scale: a drag gives it the time under the pointer. */
  const unplaced = (task: Task) => task.start === null || task.date !== date;
  const everything = expandTasks(allTasks, date);
  const dayTasks = shown.filter((task) => task.date === date && task.start !== null);
  const ownKeys = new Set(dayTasks.map(itemKey));
  const own = (task: Task) => ownKeys.has(itemKey(task));
  // A stack needs a card of this board; its other cards may come from any board.
  const stacks = overlapStacks(everything.filter((task) => task.date === date))
    .filter((stack) => stack.some(own))
    .map((stack) => showBoards ? stack : [...stack.filter(own), ...stack.filter((task) => !own(task))]);
  const stackedKeys = new Set(stacks.flat().map(itemKey));
  const blocks = lanesFor(
    dayTasks.filter((task) => !stackedKeys.has(itemKey(task))),
    // A folded stack reserves the lanes its layers reach into.
    stacks.map((cards) => ({ cards, rows: Math.ceil((52 + (cards.length - 1) * LAYER) / LANE) })),
  );
  const open = opened?.date === date
    ? blocks.find(({ cards }) => cards.length > 1 && cards.some((task) => opened.keys.includes(itemKey(task))))
    : undefined;
  const openKeys = new Set(open?.cards.map(itemKey));
  // The lanes under an unfolded stack move down to make room for it.
  const extra = open ? open.cards.length - open.rows : 0;
  let count = 2;
  const entries = blocks.flatMap((block) => {
    const lane = open && block.lane >= open.lane + open.rows ? block.lane + extra : block.lane;
    count = Math.max(count, lane + (block === open ? block.cards.length : block.rows));
    return block.cards.map((task, layer) => ({ task, lane, layer, size: block.cards.length }));
  }).sort((a, b) => a.task.start! - b.task.start! || itemKey(a.task).localeCompare(itemKey(b.task)));
  // A card keeps its first place in the DOM and its colour for as long as the day is shown:
  // a moved element would jump instead of sliding, and its neighbours would change colour.
  if (places.current.date !== date) places.current = { date, keys: new Map() };
  const placeOf = (task: Task) => {
    const { keys } = places.current;
    const key = itemKey(task);
    if (!keys.has(key)) keys.set(key, keys.size);
    return keys.get(key)!;
  };
  const cards = entries.map((entry) => ({ ...entry, place: placeOf(entry.task) }))
    .sort((a, b) => a.place - b.place);
  const boardOf = (task: Task) =>
    (showBoards || stackedKeys.has(itemKey(task))) && task.boardId !== HOME_BOARD ? boards.find((board) => board.id === task.boardId) : undefined;
  const boardTag = (task: Task) => {
    const board = boardOf(task);
    return board && (
      <span className="board-tag" style={{ '--board-color': board.color } as CSSProperties}>{board.title}</span>
    );
  };

  const repeatMark = (task: Task, size: number) =>
    task.repeat && <Repeat size={size} className="repeat-mark" aria-label={t('repeat.mark')} />;

  /** Tied to one of the selected events. */
  const kin = ({ tie }: Task) =>
    Boolean(tie && tie.gone === undefined && selected.has(tie.taskId + ':' + (tie.occurrence ?? '')));
  const tieOf = (task: Task) => {
    const view = tieView(task, allTasks);
    return view && <TieOf view={view} />;
  };
  const beforeTitle = (waiting: Task[]) => t('ties.openBefore', { titles: waiting.map((item) => withoutMarks(item.title)).join(', ') });
  const beforeMark = (waiting: Task[], size: number) => waiting.length > 0 && (
    <span className="before-mark" title={beforeTitle(waiting)}>
      <ListTodo size={size} aria-hidden="true" />{waiting.length}
    </span>
  );
  /** A task in the all-day row or in a list under the time scale. `after` stands outside its button. */
  const chip = (task: Task, details: ReactNode, after?: ReactNode) => (
    <div
      className={'day-task' + (lifted === itemKey(task) ? ' lifted' : '') + (selected.has(itemKey(task)) ? ' selected' : kin(task) ? ' kin' : '')}
      data-item={itemKey(task)}
      key={itemKey(task)}
    >
      <button
        className={'checkbox' + (task.done ? ' checked' : '')}
        aria-label={task.done ? t('timeline.markUndone') : t('timeline.markDone')}
        onClick={() => onToggle(task)}
      >
        {task.done && <Check size={12} />}
      </button>
      <button
        className={[!compact && 'schedule-source', task.done && 'struck'].filter(Boolean).join(' ')}
        {...taskPointerHandlers(task)}
      >
        {withoutMarks(task.title)}
        {details}
        {boardTag(task)}
      </button>
      {after}
    </div>
  );

  useEffect(() => {
    // The board is drawn again only when the minute changes.
    const timer = window.setInterval(() => setNow((old) => {
      const next = new Date();
      return Math.floor(next.getTime() / 60_000) === Math.floor(old.getTime() / 60_000) ? old : next;
    }), 1000);
    return () => clearInterval(timer);
  }, []);

  function center(minute: number) {
    const element = viewport.current;
    if (!element) return;
    programmatic.current = performance.now() + 100;
    element.scrollLeft = minute * SCALE - element.clientWidth * 0.47;
  }

  useEffect(() => {
    if (follow && isToday && !compact) center(minutes);
  }, [follow, isToday, minutes, compact]);

  useEffect(() => {
    if (!isToday || compact) center((entries[0]?.task.start ?? 540) + 110);
  }, [date]);

  useEffect(() => {
    if (!focusMinute) return;
    setFollow(false);
    center(focusMinute.minute);
  }, [focusMinute]);

  // A day change folds the stack, and so does the end of its overlap.
  useEffect(() => {
    if (opened && !open) setOpened(undefined);
  }, [opened, open === undefined]);

  // After the effect above, so a request that comes with a day change wins.
  useEffect(() => {
    if (!reveal) return;
    const stack = stacks.find((cards) => cards.some((task) => task.id === reveal.id));
    if (stack) setOpened({ date: reveal.date, keys: stack.map(itemKey) });
    // Once the cards have slid into place.
    window.setTimeout(() => viewport.current
      ?.querySelector(`.time-task[data-task="${CSS.escape(reveal.id)}"]`)
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' }), 320);
    onRevealed?.();
  }, [reveal]);

  useEffect(() => {
    if (!open) return;
    const outsideDialog = (target: EventTarget | null) =>
      !(target as Element).closest?.('.overlay, [role="dialog"]');
    // Clicks on the time scale are handled there, so that panning it keeps the stack open.
    const click = (event: globalThis.MouseEvent) => {
      if (!event.ctrlKey && !event.metaKey && !event.shiftKey && outsideDialog(event.target) &&
        !(event.target as Element).closest?.('.timeline-view, .toast, .selection-bar'))
        setOpened(undefined);
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && outsideDialog(event.target) && !document.querySelector('[role="dialog"]'))
        setOpened(undefined);
    };
    document.addEventListener('click', click);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('click', click);
      document.removeEventListener('keydown', escape);
    };
  }, [open !== undefined]);

  function toggleOverdue() {
    // A hidden task must not stay selected.
    if (overdueOpen && overdue.some((task) => selected.has(itemKey(task)))) onDeselect();
    setOverdueOpen(!overdueOpen);
    try {
      localStorage.setItem(OVERDUE_KEY, overdueOpen ? 'closed' : 'open');
    } catch {
      // The list just opens again next time.
    }
  }

  function pointerDown(event: PointerEvent<HTMLButtonElement>, task: Task) {
    if (event.button !== 0 || compact || drag.current) return;
    const active: NonNullable<(typeof drag)['current']> = {
      task, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false,
      pen: event.pointerType === 'pen',
      fixed: unplaced(task) && !event.currentTarget.closest('.overdue'),
      lifted: false,
    };
    drag.current = active;
    held.current = false;
    if (event.pointerType === 'touch')
      active.hold = window.setTimeout(() => {
        active.lifted = held.current = true;
        firstClick.current = undefined;
        setFollow(false);
        setLifted(itemKey(task));
      }, HOLD);
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  // A touch scrolls the page until the task is lifted; from then on the page stays still.
  useEffect(() => {
    const move = (event: TouchEvent) => {
      const active = drag.current;
      if (!active) return;
      const touched = event.touches[0];
      // A pen drags at once.
      const pen = active.pen && (active.fixed ||
        Math.abs(touched.clientX - active.startX) > Math.abs(touched.clientY - active.startY));
      if (active.lifted || pen) event.preventDefault();
    };
    const end = (event: TouchEvent) => {
      if (held.current && event.cancelable) event.preventDefault();
    };
    // The menu of a held task waits for the finger to leave without a move.
    const menu = (event: Event) => {
      if (!event.isTrusted || drag.current?.hold === undefined) return;
      event.preventDefault();
      event.stopPropagation();
    };
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', end, { passive: false });
    window.addEventListener('contextmenu', menu, true);
    return () => {
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('contextmenu', menu, true);
      clearTimeout(drag.current?.hold);
    };
  }, []);

  function dropMinute(event: PointerEvent<HTMLButtonElement>) {
    const track = viewport.current?.querySelector('.time-track')?.getBoundingClientRect();
    const view = viewport.current?.getBoundingClientRect();
    if (!track || !view ||
      event.clientX < Math.max(view.left, track.left) ||
      event.clientX >= Math.min(view.right, track.right) ||
      event.clientY < Math.max(view.top, track.top) ||
      event.clientY >= Math.min(view.bottom, track.bottom)) return null;
    return Math.min(1439, Math.round((event.clientX - track.left) / SCALE / 5) * 5);
  }

  function moveStart(event: PointerEvent<HTMLButtonElement>, task: Task, startX: number) {
    if (unplaced(task)) return dropMinute(event);
    const end = task.end ?? task.start;
    const delta = Math.max(
      -task.start!,
      Math.min(1439 - end!, Math.round((event.clientX - startX) / SCALE / 5) * 5),
    );
    return task.start! + delta;
  }

  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const x = event.clientX - active.startX;
    const finger = active.hold !== undefined;
    const y = finger || unplaced(active.task) ? event.clientY - active.startY : 0;
    if (!active.moved && Math.hypot(x, y) < 7) return;
    // A finger that moves before the lift is scrolling.
    if (finger && !active.lifted) {
      cancelDrag(event);
      return;
    }
    active.moved = true;
    firstClick.current = undefined;
    setMoving(true);
    setFollow(false);
    const start = moveStart(event, active.task, active.startX);
    setDragging(start === null ? null : { task: active.task, start });
  }

  function cancelDrag(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    const active = drag.current;
    drag.current = null;
    clearTimeout(active.hold);
    setLifted(undefined);
    setDragging(null);
    setMoving(false);
    return active;
  }

  function pointerUp(event: PointerEvent<HTMLButtonElement>) {
    const active = cancelDrag(event);
    // Held and let go in place: the menu of the task.
    if (active?.lifted && !active.moved)
      event.currentTarget.dispatchEvent(new window.MouseEvent('contextmenu', {
        bubbles: true, cancelable: true, clientX: event.clientX, clientY: event.clientY,
      }));
    if (active?.moved) {
      suppressClick.current = true;
      const { task } = active;
      const start = moveStart(event, task, active.startX);
      if (start !== null && (unplaced(task) || start !== task.start)) {
        // The duration stays, as far as the day has room for it.
        const end = task.start === null || task.end === null ? null : Math.min(1439, task.end + start - task.start);
        onMove(task, date, start, end);
      }
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
    }
  }

  /** The second click of a double click opens the task of the first one, wherever it lands. */
  function openFirst(event: MouseEvent) {
    const first = firstClick.current;
    const { toggle, range } = pickMode(event);
    if (event.detail !== 2 || toggle || range || !first || event.timeStamp - first.at > DOUBLE_CLICK) return false;
    firstClick.current = undefined;
    setFollow(false);
    onEdit(first.task);
    return true;
  }

  function clickTask(event: MouseEvent, task: Task) {
    if (suppressClick.current || openFirst(event)) return;
    const mode = pickMode(event);
    const plain = !mode.toggle && !mode.range;
    // `detail` is 0 for a click made by the keyboard.
    const tap = touch.current && event.detail > 0;
    firstClick.current = plain && !tap && event.detail ? { task, at: event.timeStamp } : undefined;
    setFollow(false);
    // A card of a folded stack unfolds it first.
    const stack = compact || openKeys.has(itemKey(task))
      ? undefined
      : stacks.find((cards) => cards.some((card) => itemKey(card) === itemKey(task)));
    if (stack) {
      setOpened({ date, keys: stack.map(itemKey) });
      if (tap) return;
    } else if (plain && !openKeys.has(itemKey(task))) setOpened(undefined);
    const order = [
      ...dayGroups.flatMap((group) => group.items),
      ...entries.map((entry) => entry.task),
      ...ahead,
      ...(overdueOpen ? overdue : []),
      ...(compact ? [] : backlog),
    ].map(itemKey);
    onSelect(task, order, mode);
    // A finger has no double click.
    if (tap && plain) onEdit(task);
  }

  function taskPointerHandlers(task: Task) {
    return {
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
        touch.current = event.pointerType !== 'mouse';
        pointerDown(event, task);
      },
      onPointerMove: pointerMove,
      onPointerCancel: cancelDrag,
      onLostPointerCapture: cancelDrag,
      onPointerUp: pointerUp,
      onClick: (event: MouseEvent) => clickTask(event, task),
      // Enter opens; Space stays a click, which selects.
      onKeyDown: (event: KeyboardEvent) => {
        if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        if (!event.repeat) onEdit(task);
      },
      'data-task': task.id,
      'aria-pressed': selected.has(itemKey(task)),
    };
  }

  /** The hour-long slot, on a quarter hour, under the pointer; null over a task or off the track. */
  function slotAt(event: { target: EventTarget; clientX: number; clientY: number }) {
    if (!(event.target instanceof Element) || event.target.closest('button')) return null;
    const track = viewport.current?.querySelector('.time-track')?.getBoundingClientRect();
    if (!track || event.clientY < track.top + 40 || event.clientY > track.bottom || event.clientX < track.left)
      return null;
    const start = Math.min(1380, Math.round(((event.clientX - track.left) / SCALE - 7) / 15) * 15);
    const lane = Math.min(count - 1, Math.max(0, Math.floor((event.clientY - track.top - 45) / LANE)));
    return { start: Math.max(0, start), lane };
  }

  function stopPan(event: PointerEvent<HTMLDivElement>) {
    if (pan.current?.pointerId !== event.pointerId) return;
    pan.current = null;
    setPanning(false);
  }

  return (
    <WidgetFrame
      id="timeline"
      className={'timeline' + (moving ? ' moving' : '')}
      data-day={date}
      aria-label={t('timeline.label')}
      tile={tile}
      collapseLabel={t('timeline.collapse')}
      onCollapse={onCollapse}
      title={t('timeline.title')}
      subtitle={dayFormat.format(localDate(date))}
      actions={<>
        {!compact && (
          <div className="timeline-days" data-ice="group" ref={ice}>
            <button
              type="button"
              className="ice-cell"
              aria-label={t('timeline.previousDay')}
              title={`${t('timeline.previousDay')} (←)`}
              aria-keyshortcuts="ArrowLeft"
              onClick={() => setDate(moveDay(date, -1))}
            >
              <ChevronLeft size={18} />
            </button>
            <button
              type="button"
              className="ice-cell"
              aria-label={t('timeline.nextDay')}
              title={`${t('timeline.nextDay')} (→)`}
              aria-keyshortcuts="ArrowRight"
              onClick={() => setDate(moveDay(date, 1))}
            >
              <ChevronRight size={18} />
            </button>
            <button
              type="button"
              className="ice-cell now-button"
              data-main
              data-text
              aria-label={t('timeline.nowAria')}
              title={`${t('timeline.now')} (T)`}
              aria-keyshortcuts="T"
              onClick={() => {
                setDate(today);
                setFollow(true);
                center(minutes);
              }}
            >
              <LocateFixed size={16} /> <span>{t('timeline.now')}</span>
            </button>
            <button
              type="button"
              className="ice-cell"
              aria-label={t('timeline.newTask')}
              title={`${t('timeline.newTask')} (N)`}
              aria-keyshortcuts="N"
              onClick={() => {
                setFollow(false);
                onAdd();
              }}
            >
              <Plus size={18} />
            </button>
          </div>
        )}
        {selectionBar}
      </>}
    >
      {dayGroups.map(({ label, items }) => (
        <div className="all-day" key={label}>
          <span className="section-label">{label}</span>
          <div className="day-items">
            {items.map((task) => chip(task, <>
              {repeatMark(task, 11)}
              {beforeMark(openBefore(allTasks, task), 11)}
              {tieOf(task)}
            </>))}
            {items.length === 0 && (
              <span className="muted small">{t('timeline.noTasks')}</span>
            )}
          </div>
        </div>
      ))}
      <div
        className={'timeline-view' + (panning ? ' panning' : '')}
        ref={viewport}
        tabIndex={compact ? undefined : 0}
        aria-label={t('timeline.scale')}
        onClick={(event) => {
          const down = press.current;
          press.current = null;
          // The second click of a double click may land on the empty track.
          if (openFirst(event)) return;
          if (!down || Math.hypot(event.clientX - down.x, event.clientY - down.y) >= 5) return;
          firstClick.current = undefined;
          const mode = pickMode(event);
          if (!mode.toggle && !mode.range) onDeselect();
          if (compact) return;
          if (open) {
            setOpened(undefined);
            return;
          }
          // Pointer capture retargets the click to the viewport, so look under the pointer.
          const target = document.elementFromPoint(event.clientX, event.clientY);
          const slot = target?.closest('.time-track') &&
            slotAt({ target, clientX: event.clientX, clientY: event.clientY });
          if (!slot) return;
          setFollow(false);
          setGhost(null);
          onCreate(slot.start, Math.min(1439, slot.start + 60));
        }}
        onPointerLeave={() => setGhost(null)}
        onPointerDown={(event) => {
          const empty = event.button === 0 && event.target instanceof Element && !event.target.closest('button');
          const onTrack = empty && Boolean((event.target as Element).closest('.time-track'));
          press.current = empty ? { x: event.clientX, y: event.clientY } : null;
          if (!onTrack || compact || event.pointerType === 'touch') return;
          pan.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            scrollLeft: event.currentTarget.scrollLeft,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const active = pan.current;
          if (!active && !compact && !open && event.pointerType === 'mouse' && !drag.current) {
            const next = slotAt(event);
            setGhost((old) => old?.start === next?.start && old?.lane === next?.lane ? old : next);
          }
          if (!active || active.pointerId !== event.pointerId) return;
          const distance = event.clientX - active.startX;
          if (!panning && Math.abs(distance) < 5) return;
          setFollow(false);
          setPanning(true);
          press.current = null;
          setGhost(null);
          event.currentTarget.scrollLeft = active.scrollLeft - distance;
        }}
        onPointerUp={stopPan}
        onPointerCancel={stopPan}
        onLostPointerCapture={stopPan}
        onTouchMove={() => setFollow(false)}
        onWheel={(event) => {
          if (Math.abs(event.deltaX) > 0) setFollow(false);
        }}
        onScroll={() => {
          if (performance.now() > programmatic.current) setFollow(false);
        }}
      >
        <div
          className="time-track"
          style={{
            width: 1440 * SCALE, height: 49 + count * LANE,
            '--lane-step': LANE + 'px', '--layer-step': LAYER + 'px',
          } as CSSProperties}
          ref={blurStacks}
        >
          {!compact && <EventClipDefs />}
          {HOURS.map((hour) => (
            <div
              className="hour"
              key={hour}
              style={{ left: hour * 60 * SCALE }}
            >
              <span>{clockText(hour * 60)}</span>
            </div>
          ))}
          {Array.from({ length: count }, (_, lane) => (
            <div key={lane} className="lane" style={{ top: 45 + lane * LANE }} />
          ))}
          {cards.map(({ task: stored, lane, layer, size, place }) => {
            const task = sizing && itemKey(sizing) === itemKey(stored) ? sizing : stored;
            const start = dragging && itemKey(dragging.task) === itemKey(task) ? dragging.start : task.start!;
            const point = task.end === null || task.end === task.start;
            const width = taskWidth(task);
            const others = overlapsOn(task, everything);
            const overlapText = others.length
              ? t('overlap.with', { list: others.map((other) => overlapItem(other, boards)).join(', ') })
              : '';
            const board = boardOf(task);
            const stacked = size > 1;
            const unfolded = openKeys.has(itemKey(task));
            const waiting = openBefore(allTasks, task);
            const tied = tieView(task, allTasks);
            const hasNote = Boolean(task.noteId || (task.eventNoteId && noteIds.has(task.eventNoteId)));
            const clip = !compact && (hasNote || width >= CLIP_ROOM);
            // A folded stack has one clip, on its top card, beside the count mark.
            const tucked = stacked && layer > 0 && !unfolded;
            return (
              <Fragment key={itemKey(task)}>
              <button
                className={[
                  'time-task color-' + place % 3, point && 'point', task.done && 'done',
                  stacked && 'stacked', layer > 0 && 'under', unfolded && 'open',
                  lifted === itemKey(task) && 'lifted',
                  selected.has(itemKey(task)) ? 'selected' : kin(task) && 'kin', clip && hasNote && !tucked && 'noted',
                ].filter(Boolean).join(' ')}
                style={{
                  left: start * SCALE, top: 52 + lane * LANE, width,
                  ...(board && { '--board-color': board.color }),
                  ...(stacked && { '--layer': layer, zIndex: size - layer + 1 }),
                } as CSSProperties}
                title={[
                  withoutMarks(task.title), board?.title, tied && tied.word + ' ' + tied.name,
                  waiting.length > 0 && beforeTitle(waiting),
                  overlapText,
                ].filter(Boolean).join('\n')}
                data-start={task.start}
                data-item={itemKey(task)}
                data-board={board ? true : undefined}
                data-overlap={stacked && layer === 0 ? true : undefined}
                {...taskPointerHandlers(task)}
              >
                {point && (
                  <span className="point-marker">
                    {task.done ? <Check size={10} /> : <Bell size={10} />}
                  </span>
                )}
                {boardTag(task)}
                <span className="time-task-title">{withoutMarks(task.title)}</span>
                <span className={'time-task-time' + (waiting.length ? ' marked' : '')}>
                  <span className="time-text">
                    {clockText(start)}
                    {!point && ' – ' + clockText(start + task.end! - task.start!)}
                    {repeatMark(task, 10)}
                    {tied && <TieOf view={tied} />}
                  </span>
                  {beforeMark(waiting, 10)}
                </span>
                {stacked && layer === 0 && <span className="overlap-count" aria-hidden="true">{size}</span>}
                {others.length > 0 && <span className="visually-hidden">{overlapText}</span>}
                {!compact && !point && selected.size === 1 && selected.has(itemKey(task)) && (
                  <TaskGrips start={task.start!} end={task.end!}
                    onSize={(start, end) => {
                      firstClick.current = undefined;
                      setSizing({ ...stored, start, end });
                    }}
                    onDone={(start, end, kept) => {
                      setSizing(undefined);
                      if (kept && (start !== stored.start || end !== stored.end)) onMove(stored, date, start, end);
                    }} />
                )}
              </button>
              {clip && (
                <EventClip
                  item={itemKey(task)}
                  title={withoutMarks(task.title)}
                  has={hasNote}
                  className={[stacked && 'stacked', unfolded && 'open', tucked && 'tucked'].filter(Boolean).join(' ')}
                  style={{
                    left: start * SCALE + width - (stacked && layer === 0 && !unfolded ? 14 : 0),
                    top: 52 + lane * LANE,
                    ...(stacked && { '--layer': layer, zIndex: size - layer + 1 }),
                  } as CSSProperties}
                  onClick={() => {
                    firstClick.current = undefined;
                    setFollow(false);
                    onNote(task);
                  }}
                />
              )}
              </Fragment>
            );
          })}
          {dragging && unplaced(dragging.task) && (
            <div
              className="time-task point schedule-preview"
              style={{ left: dragging.start * SCALE, top: 52, width: taskWidth(dragging.task) }}
              aria-hidden="true"
            >
              <span className="point-marker"><Bell size={10} /></span>
              <span className="time-task-title">{withoutMarks(dragging.task.title)}</span>
              <span className="time-task-time">{clockText(dragging.start)}</span>
            </div>
          )}
          {ghost && !dragging && (
            <div className="slot-ghost" aria-hidden="true"
              style={{ left: ghost.start * SCALE, top: 52 + ghost.lane * LANE, width: 60 * SCALE - 3 }}>
              <Plus size={12} />
              {clockText(ghost.start)}
            </div>
          )}
          {isToday && (
            <div
              className="now-line"
              style={{ transform: `translateX(${minutes * SCALE}px)` }}
            >
              <span>{clockText(Math.floor(minutes))}</span>
            </div>
          )}
        </div>
      </div>
      {(ahead.length > 0 || overdue.length > 0 || !compact && backlog.length > 0) && <div className="bottom-lists">
        {ahead.length > 0 && (
          <div className="backlog before-events">
            <span className="section-label">{t('ties.beforeList')}</span>
            <div className="day-items">
              {ahead.map((task) => {
                const view = tieView(task, allTasks);
                return chip(task, view && <span className="overdue-day">{view.name} · {dateLabel(view.day ?? task.date!)}</span>);
              })}
            </div>
          </div>
        )}
        {overdue.length > 0 && (
          <div className="overdue">
            <button type="button" className="overdue-head" aria-expanded={overdueOpen} onClick={toggleOverdue}>
              {overdueOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              <span className="section-label">{t('timeline.overdue')}</span>
              <span className="overdue-count">{overdue.length}</span>
            </button>
            {overdueOpen && (
              <div className="day-items">
                {overdue.map((task) => chip(task,
                  <>
                    <span className="overdue-day">{dateLabel(task.date!)}</span>
                    {tieOf(task)}
                  </>,
                  <Button small data-hover="" className="to-today" onClick={() => onMove(task, today, null, null)}>
                    {t('timeline.toToday')}
                  </Button>,
                ))}
              </div>
            )}
          </div>
        )}
        {!compact && backlog.length > 0 && (
          <div className="backlog">
            <span className="section-label">{t('timeline.noDate')}</span>
            <div className="day-items">
              {backlog.map((task) => chip(task, null))}
            </div>
          </div>
        )}
      </div>}
    </WidgetFrame>
  );
}
