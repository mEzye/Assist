import { isValidElement } from 'react';
import type { ReactNode } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AssistBlock, readAssist } from './AssistBlock';
import { readingBody, withoutTaskIds } from './notePresentation';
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
              const block = readAssist(String(children.props.children));
              if (block)
                return <AssistBlock block={block} boardId={note.boardId} tasks={tasks} onTask={onTask} renderTimeline={renderTimeline} />;
            }
            return <pre>{children}</pre>;
          },
        }}>
          {note.body.trim() ? withoutTaskIds(readingBody(note)) : `*${t('note.empty')}*`}
        </ReactMarkdown>
      </div>
    </article>
  );
}
