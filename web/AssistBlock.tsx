import type { ReactNode } from 'react';
import { ArrowUpRight, Check, Clock3 } from 'lucide-react';
import { clockText, dateKey } from './model';
import type { Task } from './model';
import { useT } from './i18n';
import { dateLabel } from './dateLabel';
import { withoutMarks } from '../shared/plainText';
import { nextOccurrence } from '../shared/recurrence';
import './noteTasks.css';

export type AssistData = { type: 'task'; id: string } | { type: 'timeline'; date: string };

/** The content of an `assist` fenced block, or null when it is not a valid one. */
export function readAssist(source: string): AssistData | null {
  try {
    const block = JSON.parse(source);
    if (block.type === 'task' && typeof block.id === 'string') return block;
    if (block.type === 'timeline' && typeof block.date === 'string' &&
        (block.date === 'today' || /^\d{4}-\d{2}-\d{2}$/.test(block.date))) return block;
  } catch {
    // Invalid blocks stay readable Markdown.
  }
  return null;
}

export function AssistBlock({ block, boardId, tasks, onTask, renderTimeline }: {
  block: AssistData;
  boardId: string;
  tasks: Task[];
  onTask: (task: Task) => void;
  renderTimeline: (date: string, boardId: string) => ReactNode;
}) {
  const t = useT();
  if (block.type === 'timeline') return <>{renderTimeline(block.date, boardId)}</>;
  const stored = tasks.find((item) => item.id === block.id);
  // A repeating task shows its next occurrence, the one a click leads to.
  const task = stored?.repeat ? nextOccurrence(stored, dateKey()) ?? stored : stored;
  if (!stored || !task) return <span className="note-task-card muted">{t('note.taskUnavailable')}</span>;
  const time = task.start === null ? '' :
    clockText(task.start) + (task.end !== null && task.end > task.start ? '–' + clockText(task.end) : '');
  return (
    <button type="button" className="note-task-card" data-done={task.done || undefined} title={t('noteTasks.openTask')} onClick={() => onTask(stored)}>
      <span className="note-task-mark">{task.done ? <Check size={15} /> : <Clock3 size={15} />}</span>
      <span className="note-task-text">
        <strong>{withoutMarks(task.title)}</strong>
        <small>{task.date ? dateLabel(task.date) + (time && ' · ' + time) : t('noteTasks.noDate')}</small>
      </span>
      <ArrowUpRight className="note-task-go" size={15} />
    </button>
  );
}
