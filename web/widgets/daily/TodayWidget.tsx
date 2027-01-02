// The tasks and events of today of all boards, in time order.
import { useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { Check, ChevronDown, ChevronRight, Repeat } from 'lucide-react';
import { HOME_BOARD } from '../../../shared/homeBoard';
import { isOverdue } from '../../../shared/overdue';
import { withoutMarks } from '../../../shared/plainText';
import { dateLabel } from '../../dateLabel';
import { useT } from '../../i18n';
import { clockText, dateKey, dayMinutes } from '../../model';
import type { Task } from '../../model';
import { taskKey } from '../../selection';
import { describeWidget } from '../registry';
import type { WidgetProps } from '../registry';
import { WidgetFrame } from '../WidgetFrame';
import { useDaily } from './context';
import { tasksOfDay } from './day';
import { useNow } from './useNow';
import { useDayTitle } from './useDayTitle';
import './daily.css';

export default function TodayWidget({ widget, tile, compact, onCollapse }: WidgetProps) {
  const t = useT();
  const { tasks, boards, toggleTask, openTask } = useDaily();
  const now = useNow();
  const today = dateKey(now);
  const minutes = dayMinutes(now);
  const subtitle = useDayTitle(today);
  const { title, collapseLabel } = describeWidget(widget.id, [widget], []);
  const [late, setLate] = useState(false);
  const body = useRef<HTMLDivElement>(null);

  const shown = tasksOfDay(tasks, today);
  // Newest day first, as on the timeline.
  const overdue = tasks.filter((task) => isOverdue(task, today))
    .sort((a, b) => b.date!.localeCompare(a.date!) || (a.start ?? -1) - (b.start ?? -1));
  // The line of the current moment stands before the first thing that has not started yet.
  const timed = shown.filter((task) => task.start !== null);
  const next = timed.find((task) => task.start! > minutes);

  // A long list opens at the current moment. Only the list scrolls, never the page.
  useLayoutEffect(() => {
    const list = body.current;
    const line = list?.querySelector('.day-now');
    if (!list || !line) return;
    const box = list.getBoundingClientRect();
    const at = line.getBoundingClientRect().top - box.top;
    if (at > box.height * 0.6 || at < 0) list.scrollTop += at - box.height * 0.35;
  }, [next && taskKey(next), shown.length, tile?.height]);

  const nowLine = (
    <li className="day-now" key="now">
      <span>{clockText(minutes)}</span>
    </li>
  );

  function row(task: Task, overdueDay?: string) {
    const board = task.boardId === HOME_BOARD || task.boardId === widget.boardId
      ? undefined : boards.find((item) => item.id === task.boardId);
    const running = !overdueDay && !task.done && task.start !== null && task.end !== null &&
      task.start <= minutes && minutes < task.end;
    return (
      <li
        key={taskKey(task)}
        className={'day-row' + (task.done ? ' done' : '') + (running ? ' running' : '')}
        data-item={taskKey(task)}
        data-day={today}
      >
        <button
          type="button"
          className={'checkbox' + (task.done ? ' checked' : '')}
          aria-label={`${task.done ? t('timeline.markUndone') : t('timeline.markDone')}: ${withoutMarks(task.title)}`}
          disabled={compact}
          onClick={() => toggleTask(task)}
        >
          {task.done && <Check size={12} />}
        </button>
        <button type="button" data-task={task.id} className="day-open" disabled={compact} onClick={() => openTask(task)}>
          <span className="day-time">
            {overdueDay ? dateLabel(overdueDay) : task.start === null ? t('timeline.allDay') : clockText(task.start)}
            {!overdueDay && task.start !== null && task.end !== null && task.end !== task.start &&
              <small>{clockText(task.end)}</small>}
          </span>
          <span className="day-text">
            <span className="day-title">{withoutMarks(task.title)}</span>
            {(board || task.repeat) && (
              <span className="day-meta">
                {board && <span className="board-tag" style={{ '--board-color': board.color } as CSSProperties}>{board.title}</span>}
                {task.repeat && <Repeat size={12} className="day-repeat" aria-label={t('repeat.mark')} />}
              </span>
            )}
          </span>
        </button>
      </li>
    );
  }

  return (
    <WidgetFrame id={widget.id} title={title} subtitle={subtitle} aria-label={title} tile={tile}
      collapseLabel={collapseLabel} onCollapse={compact ? undefined : onCollapse}>
      <div className="widget-body daily-body" ref={body}>
        {shown.length ? (
          <ul className="day-list">
            {shown.flatMap((task) => task === next ? [nowLine, row(task)] : [row(task)])}
            {!next && timed.length > 0 && nowLine}
          </ul>
        ) : (
          <p className="daily-empty">{t('daily.nothing')}</p>
        )}
      </div>
      {overdue.length > 0 && (
        <div className="day-late">
          <button type="button" className="day-late-head" aria-expanded={late} disabled={compact} onClick={() => setLate(!late)}>
            {late ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
            <span className="section-label">{t('timeline.overdue')}</span>
            <span className="day-late-count">{overdue.length}</span>
          </button>
          {late && <ul className="day-list">{overdue.map((task) => row(task, task.date!))}</ul>}
        </div>
      )}
    </WidgetFrame>
  );
}
