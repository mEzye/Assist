import { useEffect, useRef, useState } from 'react';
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

const HOURS = Array.from({ length: 24 }, (_, index) => index);
const dayFormat = new Intl.DateTimeFormat('uk', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
});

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
  onMove: (task: Task, start: number, end: number | null) => void;
  onCollapse?: () => void;
  focusMinute?: { minute: number };
  compact?: boolean;
  tile?: TileRect;
}) {
  const viewport = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    task: Task;
    startX: number;
    delta: number;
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
    id: string;
    delta: number;
  } | null>(null);
  const isToday = date === dateKey(now);
  const minutes =
    now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const today = dateKey();
  const { entries, count } = lanesFor(
    tasks.filter((task) => task.date === date),
  );
  const allDay = tasks.filter(
    (task) => task.date === date && task.start === null,
  );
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
    if (event.button !== 0 || compact) return;
    drag.current = { task, startX: event.clientX, delta: 0, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function pointerMove(event: PointerEvent<HTMLButtonElement>) {
    const active = drag.current;
    if (!active) return;
    const diff = event.clientX - active.startX;
    if (!active.moved && Math.abs(diff) < 7) return;
    active.moved = true;
    setFollow(false);
    const start = active.task.start!;
    const end = active.task.end ?? start;
    const delta = Math.max(
      -start,
      Math.min(1439 - end, Math.round(diff / SCALE / 5) * 5),
    );
    active.delta = delta;
    setDragging({ id: active.task.id, delta });
  }

  function pointerUp() {
    const active = drag.current;
    drag.current = null;
    setDragging(null);
    if (active?.moved) {
      suppressClick.current = true;
      if (active.delta)
        onMove(
          active.task,
          active.task.start! + active.delta,
          active.task.end === null ? null : active.task.end + active.delta,
        );
      window.setTimeout(() => {
        suppressClick.current = false;
      }, 0);
    }
  }

  function stopPan(event: PointerEvent<HTMLDivElement>) {
    if (pan.current?.pointerId !== event.pointerId) return;
    pan.current = null;
    setPanning(false);
  }

  return (
    <section className="panel timeline" data-widget="timeline" aria-label="Таймлайн" style={tile}>
      {onCollapse && (
        <WidgetCollapseStrip label="Згорнути розклад" onCollapse={onCollapse} />
      )}
      <div className="panel-head">
        <div className="panel-title">
          <div>
            <h2>Розклад дня</h2>
            <p>{dayFormat.format(localDate(date))}</p>
          </div>
        </div>
        {!compact && (
          <div className="actions">
            <button
              className="icon-button"
              aria-label="Попередній день"
              onClick={() => setDate(moveDay(date, -1))}
            >
              <ChevronLeft size={17} />
            </button>
            <button
              className="icon-button"
              aria-label="Наступний день"
              onClick={() => setDate(moveDay(date, 1))}
            >
              <ChevronRight size={17} />
            </button>
            <button
              className={
                'button subtle now-button' +
                (follow && isToday ? ' following' : '')
              }
              aria-label="Повернутися до поточного часу"
              aria-pressed={follow && isToday}
              onClick={() => {
                setDate(today);
                setFollow(true);
                center(minutes);
              }}
            >
              <LocateFixed size={15} /> Зараз
            </button>
            <button
              className="icon-button timeline-add"
              aria-label="Нове завдання"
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
      <div className="all-day">
        <span className="section-label">На весь день</span>
        <div className="day-items">
          {allDay.map((task) => (
            <div className="day-task" key={task.id}>
              <button
                className={'checkbox' + (task.done ? ' checked' : '')}
                aria-label={
                  task.done ? 'Позначити невиконаним' : 'Позначити виконаним'
                }
                onClick={() => onToggle(task)}
              >
                {task.done && <Check size={12} />}
              </button>
              <button
                className={task.done ? 'struck' : ''}
                onClick={() => {
                  setFollow(false);
                  onEdit(task);
                }}
              >
                {task.title}
              </button>
            </div>
          ))}
          {allDay.length === 0 && (
            <span className="muted small">Поки немає завдань</span>
          )}
        </div>
      </div>
      <div
        className={'timeline-view' + (panning ? ' panning' : '')}
        ref={viewport}
        tabIndex={compact ? undefined : 0}
        aria-label="Часова шкала"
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
            const start =
              task.start! + (dragging?.id === task.id ? dragging.delta : 0);
            const point = task.end === null || task.end === task.start;
            const width = taskWidth(task);
            return (
              <button
                key={task.id}
                className={`time-task color-${index % 3} ${point ? 'point' : ''} ${task.done ? 'done' : ''}`}
                style={{ left: start * SCALE, top: 52 + lane * 65, width }}
                title={task.title}
                onPointerDown={(event) => pointerDown(event, task)}
                onPointerMove={pointerMove}
                onPointerCancel={() => {
                  drag.current = null;
                  setDragging(null);
                }}
                onPointerUp={pointerUp}
                onClick={() => {
                  if (!suppressClick.current) {
                    setFollow(false);
                    onEdit(task);
                  }
                }}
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
          <span className="section-label">Без дати</span>
          {backlog.map((task) => (
            <button
              className="button subtle"
              key={task.id}
              onClick={() => {
                setFollow(false);
                onEdit(task);
              }}
            >
              {task.title}
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
