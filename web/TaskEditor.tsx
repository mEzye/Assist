// A task is written in its own card: the name in the card, the rest in a strip of buttons under it.
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ArrowLeft, Bell, Calendar, Check, CircleCheck, Clock, Link2, Paperclip, Repeat as RepeatIcon, Trash2 } from 'lucide-react';
import { clockText, dateKey, dayMinutes, moveDay, TIMELINE_SCALE as SCALE, timeValue } from './model';
import type { Repeat, Task, TaskDraft } from './model';
import { useLang, useT, type StringKey } from './i18n';
import type { Scope } from './taskRequests';
import { taskKey } from './selection';
import { withoutMarks } from '../shared/plainText';
import { addDays, expandTasks, isoWeekday, resolveOccurrence } from '../shared/recurrence';
import { HOME_BOARD } from '../shared/homeBoard';
import { defaultLead, reminderLeads } from '../shared/reminders';
import { placeBy, tieEvents } from '../shared/ties';
import type { Tie } from '../shared/ties';
import { dateLabel } from './dateLabel';
import { ice } from './ice/ice';
import './ice/ice.css';
import './taskEditor.css';

const presets = {
  none: null,
  daily: { unit: 'day', every: 1 },
  weekly: { unit: 'week', every: 1 },
  fortnightly: { unit: 'week', every: 2 },
  monthly: { unit: 'month', every: 1 },
  custom: null,
} as const;
type Preset = keyof typeof presets;
const WEEK = [1, 2, 3, 4, 5, 6, 7];
const LAST = 1439;

function presetOf(rule: Repeat | null | undefined): Preset {
  if (!rule) return 'none';
  return (Object.keys(presets) as Preset[]).find((key) =>
    presets[key]?.unit === rule.unit && presets[key]?.every === rule.every) ?? 'custom';
}

/** A comparable form of a rule: week days are always listed and sorted. */
function ruleText(rule: Repeat | null | undefined, first: string | null | undefined) {
  if (!rule) return '';
  const days = rule.unit === 'week'
    ? [...(rule.days ?? (first ? [isoWeekday(first)] : []))].sort()
    : null;
  return JSON.stringify([rule.unit, rule.every, days, rule.until]);
}

/** Where the card is written: on the time scale, or over the row the task was opened from. */
type Host = { original?: HTMLElement; color: string } & ({ track: HTMLElement; top: number } | { track?: undefined; box: DOMRect });

const shownOnPage = (element: Element) => element.getClientRects().length > 0 && !element.closest('[inert], .board-pane');

/** The card or row of the task, else for a new one the time scale of the board. */
function findHost(task: Task | null, start: number, end: number, sameDay: boolean): Host {
  const found = task ? [...document.querySelectorAll<HTMLElement>(
    `.time-task[data-item="${CSS.escape(taskKey(task))}"], [data-task="${CSS.escape(task.id)}"]`)].filter(shownOnPage) : [];
  const original = found.find((element) => element === document.activeElement) ??
    found.find((element) => element.closest('.widget-grid > .timeline')) ?? found[0];
  const color = /color-\d/.exec(original?.className ?? '')?.[0] ?? 'color-0';
  const track = original ? original.closest<HTMLElement>('.time-track') : sameDay && !task
    ? [...document.querySelectorAll<HTMLElement>('.widget-grid > .timeline .time-track')].find(shownOnPage) : undefined;
  if (!track) {
    const row = original?.closest('.day-task, .day-row') ?? original;
    return { original: (row as HTMLElement | undefined), color, box: row?.getBoundingClientRect() ?? new DOMRect(innerWidth / 2 - 130, 120, 260, 48) };
  }
  const step = (name: string) => parseFloat(track.style.getPropertyValue(name));
  if (original) {
    const layer = Number(original.style.getPropertyValue('--layer'));
    const top = parseFloat(original.style.top) +
      layer * step(original.classList.contains('open') ? '--lane-step' : '--layer-step');
    return { original, color, track, top: top || 52 };
  }
  // The first lane that is free at this time.
  const taken = [...track.querySelectorAll<HTMLElement>(':scope > .time-task')].filter((card) =>
    card.offsetLeft < end * SCALE && card.offsetLeft + card.offsetWidth > start * SCALE).map((card) => card.offsetTop);
  let top = 52;
  while (taken.some((other) => Math.abs(other - top) < 48)) top += step('--lane-step');
  return { color, track, top };
}

/** The next whole hour of the day with nothing in it: from now today, from nine on another day. */
function freeHour(tasks: Task[], date: string) {
  const busy = expandTasks(tasks, date).filter((task) => task.date === date && task.start !== null);
  let start = date === dateKey() ? Math.ceil(dayMinutes() / 60) * 60 : 540;
  while (start < 1380 && busy.some((task) => task.start! < start + 60 && (task.end ?? task.start!) > start)) start += 60;
  return Math.min(1380, start);
}

export function TaskEditor({
  boardId,
  date,
  task,
  series = task,
  tasks,
  boards,
  slot,
  remindersAvailable,
  save,
  remove,
  openNote,
  close,
}: {
  boardId: string;
  date: string;
  /** The task as shown: an occurrence of a repeating one has `occurrence` set. */
  task: Task | null;
  /** The stored task behind it. */
  series?: Task | null;
  /** All stored tasks: the events to link to. */
  tasks: Task[];
  boards: { id: string; title: string; color: string }[];
  /** The time picked on the timeline for a new task. */
  slot?: { start: number; end: number };
  remindersAvailable: boolean;
  /** Both resolve to false when the server refused. */
  save: (draft: TaskDraft, scope?: Scope) => Promise<boolean>;
  remove: (scope?: Scope) => Promise<boolean>;
  /** Opens or creates the note of the task; unsaved edits are dropped. */
  openNote: () => void;
  close: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const rule = series?.repeat;
  const occurrence = Boolean(rule && task?.occurrence);
  const [first] = useState(() => {
    const start = task?.start ?? slot?.start ??
      (task ? 540 : freeHour(boardId === HOME_BOARD ? tasks : tasks.filter((item) => item.boardId === boardId), date));
    return { start, end: task?.end ?? slot?.end ?? Math.min(LAST, start + 60) };
  });
  const [title, setTitle] = useState(task?.title ?? '');
  const [board, setBoard] = useState(boardId);
  const [kind, setKind] = useState(
    !task ? 'range' : task.start === null ? 'day' : task.end === null ? 'point' : 'range',
  );
  const [day, setDay] = useState(task ? task.date || '' : date);
  const [start, setStart] = useState(first.start);
  const [end, setEnd] = useState(first.end);
  const [preset, setPreset] = useState<Preset>(() => presetOf(rule));
  const [every, setEvery] = useState(String(rule?.every ?? 1));
  const [unit, setUnit] = useState<Repeat['unit']>(rule?.unit ?? 'week');
  // Null follows the weekday of the chosen date.
  const [days, setDays] = useState<number[] | null>(
    rule?.unit === 'week' && series?.date ? rule.days ?? [isoWeekday(series.date)] : null,
  );
  const [until, setUntil] = useState(rule?.until ?? '');
  const [done, setDone] = useState(Boolean(task?.done));
  // A link whose event was deleted counts as none here.
  const tie = task?.tie && task.tie.gone === undefined ? task.tie : null;
  const eventKey = (id: string, key?: string | null) => id + ':' + (key ?? '');
  const event = tie && tasks.find((item) => item.id === tie.taskId);
  // An event that has lost its date holds nothing: the link shows as none and stays as it is stored.
  const firstLink = event?.date ? tie!.when : 'none';
  const [link, setLink] = useState<Tie['when'] | 'none'>(firstLink);
  const [linked, setLinked] = useState(tie ? eventKey(tie.taskId, tie.occurrence) : '');
  const [own, setOwn] = useState(Boolean(tie?.own));
  const [events] = useState(() => {
    const found = tieEvents(tasks, dateKey(), dayMinutes())
      .filter((item) => item.id !== task?.id);
    // The current one stays in the list after it has ended.
    if (event?.date && !found.some((item) => eventKey(item.id, item.occurrence) === linked))
      found.unshift(event.repeat && tie!.occurrence ? resolveOccurrence(event, tie!.occurrence) : event);
    return found;
  });
  // Neither a series nor an event that has tasks of its own can be tied.
  const linkable = !rule && preset === 'none' && events.length > 0 &&
    !tasks.some((item) => item.tie && item.tie.gone === undefined && item.tie.taskId === task?.id);
  const tiedTo = linkable && link !== 'none'
    ? events.find((item) => eventKey(item.id, item.occurrence) === linked) : undefined;
  // Not touched here: the task stays where it is, which for a done or past one need not be by its event.
  const kept = tie && task && link === firstLink && own === Boolean(tie.own) &&
    (link === 'none' || linked === eventKey(tie.taskId, tie.occurrence));
  const placed = !tiedTo || own || link === 'none' ? null
    : kept && task.date ? { date: task.date, start: task.start, end: task.end } : placeBy(link, tiedTo);
  const timeKind = placed ? (placed.start === null ? 'day' : 'point') : kind;
  const allDay = task?.googleId ? t('task.noTime') : t('task.allDay');
  const when = (date: string, start: number | null) =>
    dateLabel(date) + ' · ' + (start === null ? allDay.toLowerCase() : clockText(start));

  // Minutes before the start, or 'off'. Unset until the user picks.
  const [picked, setPicked] = useState<number | 'off'>();
  // On for whatever gets its first time, and then it follows the kind of time. An occurrence keeps the
  // choice of its series.
  const reminder = picked ?? (task && (occurrence || task.start !== null)
    ? (task.remind ? task.remindBefore ?? 0 : 'off')
    : task?.remindBefore ?? defaultLead(0, timeKind === 'range' ? 1 : null));
  const reminderText = (lead: number | 'off') =>
    lead === 'off' ? t('reminder.off') : lead === 0 ? t('reminder.atStart') : lead === 60 ? t('reminder.hour')
      : lead === 1440 ? t('reminder.day') : t('reminder.minutes', { count: lead });
  const [error, setError] = useState<StringKey | ''>('');
  const [asking, setAsking] = useState<{ action: 'save' | 'delete'; allOnly: boolean } | null>(null);
  /** The list unfolded under the strip; `out` while it folds back. */
  const [fold, setFold] = useState<{ key: string; out?: boolean }>();

  const current = preset === 'custom' ? { unit, every: Number(every) } : presets[preset];
  const chosenDays = days ?? (day ? [isoWeekday(day)] : []);
  const weekday = new Intl.DateTimeFormat(lang === 'uk' ? 'uk' : 'en-GB', { weekday: 'short', timeZone: 'UTC' });
  const dayName = (number: number) => weekday.format(new Date(addDays('2024-01-01', number - 1)));

  const form = JSON.stringify([title, board, day, kind, start, end, preset, every, unit, days, until,
    link, linked, own, picked, done]);
  const [untouched] = useState(form);
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  /** Runs a request and closes when it went through. A second one does not start meanwhile. */
  function send(request: () => Promise<boolean>) {
    if (busy.current) return;
    busy.current = true;
    void request().then((ok) => {
      busy.current = false;
      if (ok && alive.current) close();
    });
  }

  function submit(scope?: Scope) {
    const chosen = placed ? placed.date : day || null;
    const from = placed ? placed.start : kind === 'day' ? null : start;
    const to = placed ? placed.end : kind === 'range' ? end : null;
    const fail = (key: StringKey) => {
      setAsking(null);
      setError(key);
    };
    if (!chosen && from !== null) return fail('task.errorDateRequired');
    if (from !== null && to !== null && to <= from) return fail('task.errorEndBeforeStart');
    const name = title.trim();
    if (!name) return fail('task.errorTitleRequired');
    let repeat: Repeat | null = null;
    if (current && !task?.noteId) {
      const last = until || null;
      if (!chosen) return fail('repeat.errorDate');
      if (!Number.isInteger(current.every) || current.every < 1 || current.every > 52) return fail('repeat.errorEvery');
      if (current.unit === 'week' && !chosenDays.length) return fail('repeat.errorDays');
      if (last && last < (occurrence ? series!.date! : chosen)) return fail('repeat.errorUntil');
      repeat = { ...current, days: current.unit === 'week' ? chosenDays : null, until: last };
    }
    setError('');
    const draft: TaskDraft = {
      boardId: board,
      title: name,
      date: chosen,
      start: from,
      end: to,
      done,
      remind: from !== null && reminder !== 'off',
      // Without a time or with the reminder off, the stored lead stays.
      remindBefore: from === null || reminder === 'off' ? task?.remindBefore : reminder,
      repeat,
      // Sent only for a link that is chosen or taken away. A repeating task has none.
      ...(kept && !repeat ? {} : tiedTo && link !== 'none'
        ? { tie: { taskId: tiedTo.id, occurrence: tiedTo.occurrence ?? null, when: link, ...(own && { own: true as const }) } }
        : link === 'none' && tie ? { tie: null } : {}),
    };
    if (!occurrence || !task || scope) return send(() => save(draft, scope));
    const allOnly = draft.boardId !== series!.boardId || ruleText(repeat, series!.date) !== ruleText(rule, series!.date) ||
      draft.remind !== Boolean(task.remind && from !== null) ||
      draft.remind && (draft.remindBefore ?? 0) !== (task.remindBefore ?? 0);
    const edited = name !== task.title || chosen !== task.date || from !== task.start || to !== task.end;
    if (allOnly || edited) {
      setFold(undefined);
      return setAsking({ action: 'save', allOnly });
    }
    send(() => save(draft));
  }

  /** A click outside: a draft with a name is saved, an empty or untouched one goes away. */
  function commit() {
    if (asking?.action === 'save') return;
    if (task ? form === untouched : !title.trim()) return close();
    submit();
  }

  const [host, setHost] = useState<Host>();
  useLayoutEffect(() => {
    const found = findHost(task, first.start, first.end, day === date);
    found.original?.setAttribute('data-editing', '');
    setHost(found);
    return () => {
      found.original?.removeAttribute('data-editing');
      if (found.track) found.track.style.minHeight = '';
    };
  }, []);

  const card = useRef<HTMLDivElement>(null);
  const tools = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!host) return;
    const node = card.current!;
    if (host.track) {
      // The card may be below or beside what the time scale shows.
      if (host.top + 56 > host.track.offsetHeight) host.track.style.minHeight = host.top + 56 + 'px';
      const view = host.track.parentElement!;
      if (node.offsetLeft < view.scrollLeft || node.offsetLeft + node.offsetWidth > view.scrollLeft + view.clientWidth)
        view.scrollLeft = node.offsetLeft - view.clientWidth / 3;
      node.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
    input.current!.focus({ preventScroll: true });
    if (task) input.current!.select();
    return () => {
      if (node.contains(document.activeElement)) host.original?.focus({ preventScroll: true });
    };
  }, [host]);

  /** The strip stands under the card, above it where there is no room; the list unfolds at its button. */
  function place() {
    const node = card.current, panel = tools.current;
    if (!node || !panel) return;
    const box = node.getBoundingClientRect();
    const up = box.bottom + 290 > innerHeight && box.top > innerHeight - box.bottom;
    const strip = panel.querySelector<HTMLElement>(':scope > [data-ice]')!;
    const wide = strip.offsetWidth + (parseFloat(strip.style.getPropertyValue('--ice-name')) || 0);
    const left = Math.max(8, Math.min(box.left, innerWidth - 8 - Math.min(innerWidth - 16, wide)));
    panel.style.left = left + 'px';
    panel.style.top = up ? 'auto' : box.bottom + 7 + 'px';
    panel.style.bottom = up ? innerHeight - box.top + 7 + 'px' : 'auto';
    panel.toggleAttribute('data-up', up);
    const list = panel.querySelector<HTMLElement>('.task-fold');
    if (!list) return;
    const button = strip.querySelector<HTMLElement>('[aria-expanded="true"]');
    if (button) list.style.marginLeft =
      Math.max(0, Math.min(button.offsetLeft - 2, innerWidth - 8 - left - list.offsetWidth)) + 'px';
    list.style.maxHeight = Math.max(120, (up ? box.top : innerHeight - box.bottom) - strip.offsetHeight - 22) + 'px';
  }
  useLayoutEffect(place);
  const placer = useRef(place);
  placer.current = place;
  const leave = useRef(commit);
  leave.current = commit;
  useEffect(() => {
    const move = () => placer.current();
    const swallow = (event: Event) => event.stopPropagation();
    const down = (event: globalThis.PointerEvent) => {
      const target = event.target as Element;
      if (card.current?.contains(target) || tools.current?.contains(target)) return;
      // A click past the card only ends it: it does not start the next one.
      if (target.closest('.timeline-view') && !target.closest('button')) {
        event.stopPropagation();
        addEventListener('click', swallow, { capture: true, once: true });
        addEventListener('pointerup', () => setTimeout(() => removeEventListener('click', swallow, true)), { once: true });
      }
      leave.current();
    };
    const escape = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      close();
    };
    document.addEventListener('pointerdown', down, true);
    document.addEventListener('keydown', escape);
    addEventListener('scroll', move, true);
    addEventListener('resize', move);
    return () => {
      document.removeEventListener('pointerdown', down, true);
      document.removeEventListener('keydown', escape);
      removeEventListener('scroll', move, true);
      removeEventListener('resize', move);
    };
  }, []);

  /** Opens a list with its chosen row in sight. */
  const shown = useCallback((box: HTMLDivElement | null) => {
    const chosen = box?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (box && chosen) box.scrollTop = chosen.offsetTop - 40;
  }, []);

  if (!host) return null;

  function changeDay(next: string) {
    // A single weekday that matched the date moves with it. For an occurrence `saveTask` does that, once "All" is chosen.
    if (!occurrence && next && day && days?.length === 1 && days[0] === isoWeekday(day)) setDays([isoWeekday(next)]);
    setDay(next);
    setError('');
  }

  function changeStart(next: number) {
    // The duration stays, as far as the day has room for it.
    setEnd(Math.min(LAST, next + Math.max(15, end - start)));
    setStart(next);
    setError('');
  }

  function dragGrip(down: PointerEvent<HTMLSpanElement>, edge: 'start' | 'end') {
    const grip = down.currentTarget, x = down.clientX, from = edge === 'start' ? start : end;
    down.preventDefault();
    grip.setPointerCapture(down.pointerId);
    grip.onpointermove = (move) => {
      const at = Math.round((from + (move.clientX - x) / SCALE) / 15) * 15;
      if (edge === 'start') setStart(Math.max(0, Math.min(end - 15, at)));
      else setEnd(Math.min(LAST, Math.max(start + 15, at)));
      setError('');
    };
    grip.onpointerup = grip.onpointercancel = () => { grip.onpointermove = null; };
  }

  function enter(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    if (!task && !title.trim()) close();
    else submit();
  }

  const showTime = placed ? placed.start : kind === 'day' ? null : start;
  const showEnd = placed ? placed.end : kind === 'range' ? end : null;
  const showDay = placed ? placed.date : day;
  const timeText = showTime === null ? allDay
    : clockText(showTime) + (showEnd === null ? '' : ' – ' + clockText(showEnd));
  const left = (showTime ?? first.start) * SCALE;
  const width = Math.max(120, showTime !== null && showEnd !== null ? (showEnd - showTime) * SCALE - 3 : 0);

  const draftCard = (
    <div ref={card} className={'time-task task-draft ' + host.color + (host.track ? '' : ' float')}
      style={host.track ? { left, top: host.top, width } : {
        left: Math.max(8, Math.min(host.box.left, innerWidth - 8 - Math.max(240, host.box.width))),
        top: Math.max(8, Math.min(host.box.top, innerHeight - 100)),
        width: Math.min(innerWidth - 16, Math.max(240, host.box.width)),
      }}
      // The board under the card must not take its clicks and menus for its own.
      onContextMenu={(event) => event.stopPropagation()} onDoubleClick={(event) => event.stopPropagation()}>
      <input ref={input} value={title} maxLength={200} placeholder={t('task.name') + '…'} aria-label={t('task.name')}
        onChange={(change) => {
          setTitle(change.target.value);
          setError('');
          setAsking(null);
        }}
        onKeyDown={enter} />
      <span className="time-task-time">{(showDay === date ? '' : (showDay ? dateLabel(showDay) : t('timeline.noDate')) + ' · ') + timeText}</span>
      {host.track && !placed && kind === 'range' && (['start', 'end'] as const).map((edge) => (
        <span key={edge} className="task-grip" data-edge={edge} onPointerDown={(down) => dragGrip(down, edge)} />
      ))}
    </div>
  );

  const menu = (children: ReactNode, label?: string) => (
    <div data-ice="menu" data-solid data-size="s" ref={ice} role="group" aria-label={label}>{children}</div>
  );
  const row = (key: string | number, label: ReactNode, on: boolean, pick: () => void, mark?: ReactNode) => (
    <button type="button" className="ice-cell" key={key} aria-pressed={on} onClick={() => {
      pick();
      setError('');
      setAsking(null);
    }}>
      {mark}
      <span>{label}</span>
      {on && <Check size={14} />}
    </button>
  );
  const dot = (id: string) => <i className="task-dot" style={{ background: boards.find((item) => item.id === id)?.color }} />;
  const done_ = () => setFold((old) => matchMedia('(prefers-reduced-motion: reduce)').matches ? undefined : old && { ...old, out: true });

  const timeList = (edge: 'start' | 'end') => {
    const value = edge === 'start' ? start : end;
    const set = edge === 'start' ? changeStart : (next: number) => { setEnd(next); setError(''); };
    const steps = Array.from({ length: 96 }, (_, index) => index * 15)
      .filter((minute) => edge === 'start' || minute > start);
    return (
      <div className="task-column">
        <input type="time" required aria-label={t(edge === 'start' ? kind === 'point' ? 'task.time' : 'task.start' : 'task.end')}
          value={clockText(value)} onKeyDown={enter}
          onChange={(change) => change.target.value && set(timeValue(change.target.value)!)} />
        <div className="task-scroll" ref={shown}>
          {menu(steps.map((minute) => row(minute, clockText(minute), minute === value, () => set(minute))))}
        </div>
      </div>
    );
  };

  type Key = { key: string; label: string; value?: string; icon: ReactNode; set?: boolean; list?: () => ReactNode };
  const keys: (Key | false | null | undefined)[] = [
    !task?.noteId && {
      key: 'board', label: t('home.board'), value: boards.find((item) => item.id === board)?.title ?? '', icon: dot(board),
      list: () => menu(boards.map((item) => row(item.id, item.title, item.id === board, () => { setBoard(item.id); done_(); }, dot(item.id)))),
    },
    !placed && {
      key: 'day', label: t('task.date'), value: day ? dateLabel(day) : t('timeline.noDate'), icon: <Calendar size={16} />,
      set: day !== date,
      list: () => <>
        {menu([dateKey(), moveDay(dateKey(), 1), ...(date === dateKey() ? [] : [date]), ''].map((item) =>
          row(item || 'none', item ? dateLabel(item) : t('timeline.noDate'), item === day, () => { changeDay(item); done_(); })))}
        <input type="date" aria-label={t('task.date')} value={day} onKeyDown={enter}
          onChange={(change) => changeDay(change.target.value)} />
      </>,
    },
    !placed && {
      key: 'time', label: t('task.time'), value: timeText, icon: <Clock size={16} />,
      list: () => <>
        {menu([['day', allDay], ['range', t('task.range')], ['point', t('task.point')]].map(([item, label]) =>
          row(item, label, item === kind, () => {
            setKind(item);
            if (item === 'range' && end <= start) setEnd(Math.min(LAST, start + 60));
          })))}
        {kind !== 'day' && <div className="task-columns">
          {timeList('start')}
          {kind === 'range' && timeList('end')}
        </div>}
      </>,
    },
    !task?.noteId && link === 'none' && {
      key: 'repeat', label: t('repeat.label'), value: t(`repeat.${preset}`), icon: <RepeatIcon size={16} />,
      set: preset !== 'none',
      list: () => <>
        {menu((Object.keys(presets) as Preset[]).map((item) => row(item, t(`repeat.${item}`), item === preset, () => {
          // Custom starts from the rule that was selected.
          if (item === 'custom' && current) {
            setEvery(String(current.every));
            setUnit(current.unit);
          }
          setPreset(item);
          if (item === 'none') done_();
        })))}
        {preset === 'custom' && <>
          <input type="number" min={1} max={52} aria-label={t('repeat.every')} value={every} onKeyDown={enter}
            onChange={(change) => { setEvery(change.target.value); setError(''); }} />
          {menu((['day', 'week', 'month'] as const).map((item) =>
            row(item, t(`repeat.${item}s`), item === unit, () => setUnit(item))), t('repeat.unit'))}
        </>}
        {current?.unit === 'week' && (
          <div data-ice="group" data-solid data-size="s" ref={ice} role="group" aria-label={t('repeat.onDays')}>
            {WEEK.map((number) => (
              <button type="button" className="ice-cell" key={number} aria-pressed={chosenDays.includes(number)}
                onClick={() => {
                  setDays(chosenDays.includes(number)
                    ? chosenDays.filter((item) => item !== number)
                    : [...chosenDays, number].sort());
                  setError('');
                  setAsking(null);
                }}>
                {dayName(number)}
              </button>
            ))}
          </div>
        )}
        {preset !== 'none' && (
          <label>
            {t('repeat.until')}
            <input type="date" value={until} onKeyDown={enter}
              onChange={(change) => { setUntil(change.target.value); setError(''); setAsking(null); }} />
          </label>
        )}
      </>,
    },
    timeKind !== 'day' && remindersAvailable && {
      key: 'remind', label: t('task.reminder'), value: reminderText(reminder), icon: <Bell size={16} />, set: reminder !== 'off',
      list: () => menu((['off', ...reminderLeads] as const).map((lead) =>
        row(lead, reminderText(lead), lead === reminder, () => { setPicked(lead); done_(); }))),
    },
    linkable && {
      key: 'tie', label: t('ties.field'), icon: <Link2 size={16} />, set: link !== 'none',
      value: tiedTo && link !== 'none' ? t(link === 'before' ? 'ties.wordBefore' : 'ties.wordAfter') + ' ' + withoutMarks(tiedTo.title) : t('ties.none'),
      list: () => <>
        {menu((['none', 'before', 'after'] as const).map((item) => row(item,
          t(item === 'none' ? 'ties.none' : item === 'before' ? 'ties.beforeOption' : 'ties.afterOption'), item === link, () => {
            setLink(item);
            if (item !== 'none' && !linked) setLinked(eventKey(events[0].id, events[0].occurrence));
            if (item === 'none') done_();
          })))}
        {link !== 'none' && <div className="task-scroll" ref={shown}>
          {menu(events.map((item) => {
            const key = eventKey(item.id, item.occurrence);
            return row(key, <>{withoutMarks(item.title)} <small>{when(item.date!, item.start)}</small></>,
              key === linked, () => setLinked(key));
          }), t('ties.event'))}
        </div>}
        {tiedTo && <>
          {placed && <p className="task-line" role="status">{t('ties.follows', { when: when(placed.date, placed.start) })}</p>}
          {menu(row('own', t(own ? 'ties.follow' : 'ties.ownDate'), false, () => {
            if (own) return setOwn(false);
            if (!placed) return;
            setDay(placed.date);
            setKind(placed.start === null ? 'day' : 'point');
            if (placed.start !== null) setStart(placed.start);
            setOwn(true);
          }))}
        </>}
      </>,
    },
  ];
  const lists = keys.filter(Boolean) as Key[];
  const openList = lists.find((item) => item.key === fold?.key);
  const tool = (name: string, label: string, icon: ReactNode, value: string | undefined, props: object) => (
    <button type="button" className="ice-cell" key={name} aria-label={value ? label + ': ' + value : label}
      title={innerWidth < 480 ? label : undefined} {...props}>
      {icon}
      {innerWidth >= 480 && <span className="ice-name"><span>{label} {value && <b>{value}</b>}</span></span>}
    </button>
  );
  const group = { 'data-ice': 'group', 'data-solid': true, 'data-size': 's', 'data-from': 'left', ref: ice } as const;

  const scopeQuestion = asking && t(asking.action === 'delete' ? occurrence ? 'repeat.deleteWhich' : 'remove.askTask' : 'repeat.saveWhich',
    { name: withoutMarks(task?.title ?? '') });
  const answer = (scope?: Scope) => asking!.action === 'delete' ? send(() => remove(scope)) : submit(scope);

  const strip = (
    <div ref={tools} className="task-tools" role="dialog" aria-label={task ? t('task.edit') : t('task.new')}
      onContextMenu={(event) => event.stopPropagation()}>
      {asking && <p className="task-line">
        {scopeQuestion}
        {asking.allOnly && ' ' + t('repeat.allOnly')}
        {asking.action === 'delete' && task?.noteId && ' ' + t('remove.lineToo')}
      </p>}
      {asking ? (
        <div key="ask" {...group}>
          {tool('back', t('repeat.back'), <ArrowLeft size={16} />, undefined, { onClick: () => setAsking(null) })}
          {occurrence ? <>
            <button type="button" className="ice-cell" data-text disabled={asking.allOnly}
              data-main={!asking.allOnly || undefined} data-danger={asking.action === 'delete' || undefined}
              onClick={() => answer('one')}>{t('repeat.one')}</button>
            <button type="button" className="ice-cell" data-text data-main={asking.allOnly || undefined}
              data-danger={asking.action === 'delete' || undefined} onClick={() => answer('all')}>{t('repeat.all')}</button>
          </> : (
            <button type="button" className="ice-cell" data-text data-danger onClick={() => answer()}>{t('common.delete')}</button>
          )}
        </div>
      ) : (
        <div key="strip" {...group} data-names={innerWidth >= 480 || undefined}>
          {lists.map((item) => tool(item.key, item.label, item.icon, item.value, {
            'aria-expanded': fold?.key === item.key && !fold.out,
            'data-set': item.set || undefined,
            onClick: () => fold?.key === item.key && !fold.out ? done_() : setFold({ key: item.key }),
          }))}
          {task && tool('note', t('eventNote.button'), <Paperclip size={16} />, undefined, { onClick: openNote })}
          {task && (!rule || occurrence) && tool('done', t('task.done'), <CircleCheck size={16} />, undefined,
            { 'aria-pressed': done, onClick: () => setDone(!done) })}
          {tool('save', task ? t('common.save') : t('task.add'), <Check size={16} />, undefined,
            { 'data-main': true, onClick: () => submit() })}
          {task && tool('delete', t('common.delete'), <Trash2 size={16} />, undefined, {
            'data-danger': true,
            onClick: () => {
              setFold(undefined);
              setAsking({ action: 'delete', allOnly: false });
            },
          })}
        </div>
      )}
      {task?.tie?.gone !== undefined && <p className="task-line">{t('ties.gone', { title: task.tie.gone })}</p>}
      {error && <p className="task-line form-error" role="alert">{t(error)}</p>}
      {!asking && openList && (
        <div key={openList.key} className={'task-fold' + (fold!.out ? ' out' : '')}
          onAnimationEnd={(end) => end.target === end.currentTarget && fold!.out && setFold(undefined)}>
          {openList.list!()}
        </div>
      )}
    </div>
  );

  return <>
    {createPortal(draftCard, host.track ?? document.body)}
    {createPortal(strip, document.body)}
  </>;
}
