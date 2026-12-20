import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Check,
  ChevronLeft,
  ChevronRight,
  LocateFixed,
  Plus,
} from 'lucide-react';
import type { PointerEvent } from 'react';
import {
  clockText,
  dateKey,
  lanesFor,
  localDate,
  moveDay,
  taskWidth,
  TIMELINE_SCALE as SCALE,
} from './model';
import type { Task } from './model';
import type { TileRect } from './tiles';
import { WidgetCollapseStrip } from './WidgetCollapseStrip';
import { useLang, useT } from './i18n';

const HOURS = Array.from({ length: 24 }, (_, index) => index);

export function Timeline({
  date,
  setDate,
  tasks,
  onAdd,
  onEdit,
  onToggle,
  onMove,
  onCollapse,
  focusMinute,
  compact = false,
  tile,
}: {
  date: string;
  setDate: (date: string) => void;
  tasks: Task[];
  onAdd: () => void;
  onEdit: (task: Task) => void;
  onToggle: (task: Task) => void;
  onMove: (task: Task, date: string, start: number, end: number | null) => void;
  onCollapse?: () => void;
  focusMinute?: { minute: number };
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
  } | null>(null);
  const pan = useRef<{
    pointerId: number;
    startX: number;
    scrollLeft: number;
  } | null>(null);
  const suppressClick = useRef(false);
  const programmatic = useRef(0);
  const [now, setNow] = useState(() => new Date());
  const [follow, setFollow] = useState(true);
  const [panning, setPanning] = useState(false);
  const [dragging, setDragging] = useState<{
    task: Task;
    start: number;
  } | null>(null);
  const isToday = date === dateKey(now);
  const minutes =
    now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const today = dateKey();
  const { entries, count } = lanesFor(
    tasks.filter((task) => task.date === date),
  );
  const withoutTime = tasks.filter(
    (task) => task.date === date && task.start === null,
  );
  const importedDateOnly = withoutTime.filter((task) => task.googleId);
  const allDay = withoutTime.filter((task) => !task.googleId);
  const dayGroups = [
    ...(allDay.length || !importedDateOnly.length ? [{ label: t('timeline.allDay'), items: allDay }] : []),
    ...(importedDateOnly.length ? [{ label: t('timeline.noTime'), items: importedDateOnly }] : []),
  ];
  const backlog = tasks.filter((task) => task.date === null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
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

  function pointerDown(event: PointerEvent<HTMLButtonElement>, task: Task) {
    if (event.button !== 0 || compact || drag.current) return;
    drag.current = {
      task, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, moved: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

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
    if (task.start === null) return dropMinute(event);
    const end = task.end ?? task.start;
    const delta = Math.max(
      -task.start,
      Math.min(1439 - end, Math.round((event.clientX - startX) / SCALE / 5) * 5),
    );
    return task.start + delta;
  }

  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const x = event.clientX - active.startX;
    const y = active.task.start === null ? event.clientY - active.startY : 0;
    if (!active.moved && Math.hypot(x, y) < 7) return;
    active.moved = true;
    setFollow(false);
    const start = moveStart(event, active.task, active.startX);
    setDragging(start === null ? null : { task: active.task, start });
  }

  function cancelDrag(event: PointerEvent<HTMLButtonElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    const active = drag.current;
    drag.current = null;
    setDragging(null);
    return active;
  }

  function pointerUp(event: PointerEvent<HTMLButtonElement>) {
    const active = cancelDrag(event);
    if (active?.moved) {
      suppressClick.current = true;
      const { task } = active;
      const start = moveStart(event, task, active.startX);
      if (start !== null && start !== task.start) {
        const end = task.start === null || task.end === null ? null : task.end + start - task.start;
        onMove(task, date, start, end);
      }
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
    }
  }

  function taskPointerHandlers(task: Task) {
    return {
      onPointerDown: (event: PointerEvent<HTMLButtonElement>) => pointerDown(event, task),
      onPointerMove: pointerMove,
      onPointerCancel: cancelDrag,
      onLostPointerCapture: cancelDrag,
      onPointerUp: pointerUp,
      onClick: () => {
        if (!suppressClick.current) {
          setFollow(false);
          onEdit(task);
        }
      },
    };
  }

  function stopPan(event: PointerEvent<HTMLDivElement>) {
    if (pan.current?.pointerId !== event.pointerId) return;
    pan.current = null;
    setPanning(false);
  }

  return (
    <section className="panel timeline" data-widget="timeline" aria-label={t('timeline.label')} style={tile}>
      {onCollapse && (
        <WidgetCollapseStrip label={t('timeline.collapse')} onCollapse={onCollapse} />
      )}
      <div className="panel-head">
        <div className="panel-title">
          <div>
            <h2>{t('timeline.title')}</h2>
            <p>{dayFormat.format(localDate(date))}</p>
          </div>
        </div>
        {!compact && (
          <div className="actions">
            <button
              className="icon-button"
              aria-label={t('timeline.previousDay')}
              onClick={() => setDate(moveDay(date, -1))}
            >
              <ChevronLeft size={17} />
            </button>
            <button
              className="icon-button"
              aria-label={t('timeline.nextDay')}
              onClick={() => setDate(moveDay(date, 1))}
            >
              <ChevronRight size={17} />
            </button>
            <button
              className="button primary now-button"
              aria-label={t('timeline.nowAria')}
              aria-pressed={follow && isToday}
              onClick={() => {
                setDate(today);
                setFollow(true);
                center(minutes);
              }}
            >
              <LocateFixed size={15} /> {t('timeline.now')}
            </button>
            <button
              className="icon-button"
              aria-label={t('timeline.newTask')}
              onClick={() => {
                setFollow(false);
                onAdd();
              }}
            >
              <Plus size={18} />
            </button>
          </div>
        )}
      </div>
      {dayGroups.map(({ label, items }) => (
        <div className="all-day" key={label}>
          <span className="section-label">{label}</span>
          <div className="day-items">
            {items.map((task) => (
              <div className="day-task" key={task.id}>
                <button
                  className={'checkbox' + (task.done ? ' checked' : '')}
                  aria-label={
                    task.done ? t('timeline.markUndone') : t('timeline.markDone')
                  }
                  onClick={() => onToggle(task)}
                >
                  {task.done && <Check size={12} />}
                </button>
                <button
                  className={`${compact ? '' : 'schedule-source'} ${task.done ? 'struck' : ''}`}
                  {...taskPointerHandlers(task)}
                >
                  {task.title}
                </button>
              </div>
            ))}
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
        onPointerDown={(event) => {
          if (
            compact ||
            event.pointerType === 'touch' ||
            event.button !== 0 ||
            !(event.target instanceof Element) ||
            !event.target.closest('.time-track') ||
            event.target.closest('button')
          )
            return;
          pan.current = {
            pointerId: event.pointerId,
            startX: event.clientX,
            scrollLeft: event.currentTarget.scrollLeft,
          };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          const active = pan.current;
          if (!active || active.pointerId !== event.pointerId) return;
          const distance = event.clientX - active.startX;
          if (!panning && Math.abs(distance) < 5) return;
          setFollow(false);
          setPanning(true);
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
          style={{ width: 1440 * SCALE, height: 49 + count * 65 }}
        >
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
            <div key={lane} className="lane" style={{ top: 45 + lane * 65 }} />
          ))}
          {entries.map(({ task, lane }, index) => {
            const start = dragging?.task.id === task.id ? dragging.start : task.start!;
            const point = task.end === null || task.end === task.start;
            const width = taskWidth(task);
            return (
              <button
                key={task.id}
                className={`time-task color-${index % 3} ${point ? 'point' : ''} ${task.done ? 'done' : ''}`}
                style={{ left: start * SCALE, top: 52 + lane * 65, width }}
                title={task.title}
                {...taskPointerHandlers(task)}
              >
                {point && (
                  <span className="point-marker">
                    {task.done ? <Check size={10} /> : <Bell size={10} />}
                  </span>
                )}
                <span className="time-task-title">{task.title}</span>
                <span className="time-task-time">
                  {clockText(start)}
                  {!point && ' – ' + clockText(start + task.end! - task.start!)}
                </span>
              </button>
            );
          })}
          {dragging?.task.start === null && (
            <div
              className="time-task point schedule-preview"
              style={{ left: dragging.start * SCALE, top: 52, width: taskWidth(dragging.task) }}
              aria-hidden="true"
            >
              <span className="point-marker"><Bell size={10} /></span>
              <span className="time-task-title">{dragging.task.title}</span>
              <span className="time-task-time">{clockText(dragging.start)}</span>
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
      {!compact && backlog.length > 0 && (
        <div className="backlog">
          <span className="section-label">{t('timeline.noDate')}</span>
          {backlog.map((task) => (
            <button
              className="button subtle schedule-source"
              key={task.id}
              {...taskPointerHandlers(task)}
            >
              {task.title}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
