import { lazy, Suspense, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Bold, CalendarClock, Clock3, Code2, Eye, Italic, List, ListChecks, Plus, Trash2, Type } from 'lucide-react';
import type { EditorView } from '@codemirror/view';
import { LiveNoteEditor, toggleNoteList, toggleNoteStyle } from './LiveNoteEditor';
import { blockAt } from './noteEditorTasks';
import { attachDate } from './NoteFields';
import { readingBody } from './notePresentation';
import type { Note, Task } from './model';
import { useT } from './i18n';
import { Button } from './ice/Button';
import { ice } from './ice/ice';

const NotePreview = lazy(() => import('./NotePreview'));

export function NoteSheet({ note, tasks, saving, error, busy, takeFocus, onChange,
  onRetry, onCopy, onDelete, onTask, onEditTask, renderTimeline }: {
  note: Note;
  tasks: Task[];
  saving: boolean;
  error?: 'conflict' | 'failed' | 'title';
  busy: boolean;
  /** Asked when the editor appears: whether the cursor goes into the text. */
  takeFocus: () => boolean;
  onChange: (note: Note) => void;
  onRetry: () => void;
  onCopy: () => void;
  onDelete: () => void;
  onTask: (task: Task) => void;
  onEditTask: (task: Task) => void;
  renderTimeline: (date: string, boardId: string) => ReactNode;
}) {
  const t = useT();
  const [showPreview, setShowPreview] = useState(false);
  const [source, setSource] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [showTitle, setShowTitle] = useState(() => readingBody(note) === note.body);
  const [rename, setRename] = useState(false);
  const editor = useRef<EditorView>(null);

  function insert(block: { type: 'task'; id: string } | { type: 'timeline'; date: 'today' }) {
    const view = editor.current;
    if (!view || view.state.readOnly) return;
    const lineEnd = view.state.doc.lineAt(view.state.selection.main.head).to;
    // Never into an element: the new one goes after it.
    const from = blockAt(view.state, lineEnd)?.to ?? lineEnd;
    const content = `${from ? '\n\n' : ''}\`\`\`assist\n${JSON.stringify(block)}\n\`\`\`\n`;
    view.dispatch({ changes: { from, insert: content }, selection: { anchor: from + content.length }, userEvent: 'input' });
    view.focus();
  }

  return (
    <div className="note-stage">
      <div className="note-sheet" onMouseDown={(event) => {
        // The margins around the text write too; past `clientWidth` is the scrollbar.
        const sheet = event.currentTarget;
        const view = editor.current;
        if (event.target !== sheet || event.button || !view ||
          event.clientX - sheet.getBoundingClientRect().left >= sheet.clientWidth) return;
        event.preventDefault();
        view.dispatch({ selection: { anchor: view.posAtCoords({ x: event.clientX, y: event.clientY }, false) } });
        view.focus();
      }}>
          <div className="note-form">
            {showTitle && <input
              className="note-title-input"
              aria-label={t('note.titleLabel')}
              value={note.title}
              placeholder={t('note.titleLabel')}
              required
              maxLength={500}
              autoFocus={rename}
              disabled={busy}
              onChange={(event) => onChange({ ...note, title: event.target.value })}
            />}
            <LiveNoteEditor
              body={note.body}
              editor={editor}
              noteId={note.id}
              boardId={note.boardId}
              tasks={tasks}
              onTask={onTask}
              renderTimeline={renderTimeline}
              source={source}
              readOnly={busy}
              takeFocus={takeFocus}
              onChange={(body) => onChange({ ...note, body })}
            />
            {error && (
              <div className="note-conflict" role="alert">
                {error === 'conflict' ? (
                  <>
                    <p>{t('note.conflict')}</p>
                    <Button onClick={onCopy} disabled={busy || !note.title.trim()}>{t('note.saveCopy')}</Button>
                  </>
                ) : error === 'title' ? (
                  <p>{t('note.titleRequired')}</p>
                ) : (
                  <>
                    <p>{t('note.saveFailed')}</p>
                    <Button onClick={onRetry} disabled={busy}>{t('note.retrySave')}</Button>
                  </>
                )}
              </div>
            )}
          </div>
        {showPreview && (
          <Suspense fallback={<p className="note-load" role="status">{t('note.previewLoading')}</p>}>
            <NotePreview note={note} tasks={tasks} onTask={onTask} renderTimeline={renderTimeline} />
          </Suspense>
        )}
      </div>
      <div className="note-actions">
        {showTools && (
          <div className="note-inserts" data-ice="group" ref={ice}>
            <button type="button" className="ice-cell" aria-label={t('note.rename')} title={t('note.rename')} disabled={busy} onClick={() => {
              const title = editor.current?.dom.closest('.note-sheet')?.querySelector<HTMLInputElement>('.note-title-input');
              if (title) title.focus();
              else {
                setRename(true);
                setShowTitle(true);
              }
            }}>
              <Type size={16} />
            </button>
            <button type="button" className="ice-cell" data-text="" title={t('note.schedule')} aria-label={t('note.schedule')} disabled={busy} onClick={() => insert({ type: 'timeline', date: 'today' })}>
              <Clock3 size={16} /> <span>{t('note.schedule')}</span>
            </button>
            <select className="ice-cell" aria-label={t('note.insertTask')} value="" disabled={busy || !tasks.length} onChange={(event) => {
              if (event.target.value) insert({ type: 'task', id: event.target.value });
            }}>
              <option value="">{t('note.insertTask')}</option>
              {tasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
            </select>
            <button type="button" className="ice-cell" aria-label={t('note.markdownPreview')} title={t('note.markdownPreview')} aria-pressed={showPreview} onClick={() => setShowPreview(!showPreview)}>
              <Eye size={16} />
            </button>
            <button type="button" className="ice-cell" data-danger="" aria-label={t('note.delete')} title={t('note.delete')} onClick={onDelete} disabled={busy || saving}>
              <Trash2 size={16} />
            </button>
          </div>
        )}
        <div className="note-toolbar" data-ice="group" data-hover="" ref={ice} role="group" aria-label={t('note.formatting')}>
          <button type="button" className="ice-cell" aria-label={t('note.bold')} title={t('note.bold')} disabled={busy} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.current && toggleNoteStyle(editor.current, '**')}><Bold size={18} /></button>
          <button type="button" className="ice-cell" aria-label={t('note.italic')} title={t('note.italic')} disabled={busy} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.current && toggleNoteStyle(editor.current, '*')}><Italic size={18} /></button>
          <button type="button" className="ice-cell" aria-label={t('note.list')} title={t('note.list')} disabled={busy} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.current && toggleNoteList(editor.current, false)}><List size={18} /></button>
          <button type="button" className="ice-cell" aria-label={t('note.checklist')} title={t('note.checklist')} disabled={busy} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.current && toggleNoteList(editor.current, true)}><ListChecks size={18} /></button>
          <button type="button" className="ice-cell" aria-label={t('noteTasks.attach')} title={`${t('noteTasks.attach')} (@)`} disabled={busy || source} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.current && attachDate(editor.current, (blockId) => {
            const task = tasks.find((item) => item.noteId === note.id && item.blockId === blockId);
            if (task) onEditTask(task);
            return Boolean(task);
          })}><CalendarClock size={18} /></button>
          <button type="button" className="ice-cell" aria-label={t('note.markdownSource')} title={t('note.markdownSource')} aria-pressed={source} onClick={() => setSource(!source)}><Code2 size={18} /></button>
          <button type="button" className="ice-cell" aria-label={t('note.actions')} title={t('note.actions')} aria-expanded={showTools} onClick={() => setShowTools(!showTools)}><Plus size={18} /></button>
        </div>
      </div>
    </div>
  );
}
