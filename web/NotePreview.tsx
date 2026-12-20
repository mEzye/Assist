import { isValidElement } from 'react';
import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Check, Clock3 } from 'lucide-react';
import { readingBody } from './notePresentation';
import type { Note, Task } from './model';
import { useT } from './i18n';

export default function NotePreview({ note, tasks, onTask, renderTimeline }: {
  note: Note;
  tasks: Task[];
  onTask: (task: Task) => void;
  renderTimeline: (date: string, boardId: string) => ReactNode;
}) {
  const t = useT();
  return (
    <article className="note-preview" aria-label={t('note.markdownPreview')}>
      <div className="markdown">
        <ReactMarkdown remarkPlugins={[remarkGfm]} components={{
          pre({ children }) {
            if (isValidElement<{ className?: string; children?: string }>(children) &&
                children.props.className === 'language-assist') {
              try {
                const block = JSON.parse(String(children.props.children));
                if (block.type === 'task') {
                  const task = tasks.find((item) => item.id === block.id);
                  return task ? (
                    <button className="button subtle note-task-link" onClick={() => onTask(task)}>
                      {task.done ? <Check size={15} /> : <Clock3 size={15} />}
                      <span>{task.title}</span>
                    </button>
                  ) : <span className="muted">{t('note.taskUnavailable')}</span>;
                }
                if (block.type === 'timeline' && typeof block.date === 'string' &&
                    (block.date === 'today' || /^\d{4}-\d{2}-\d{2}$/.test(block.date)))
                  return renderTimeline(block.date, note.boardId);
              } catch {
                /* Keep invalid blocks as readable Markdown. */
              }
            }
            return <pre>{children}</pre>;
          },
        }}>
          {note.body.trim() ? readingBody(note) : `*${t('note.empty')}*`}
        </ReactMarkdown>
      </div>
    </article>
  );
}
