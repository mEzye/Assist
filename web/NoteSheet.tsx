import { lazy, Suspense, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Bold, Clock3, Code2, Eye, Italic, List, ListChecks, Plus, Trash2, Type } from 'lucide-react';
import type { EditorView } from '@codemirror/view';
import { LiveNoteEditor, toggleNoteList, toggleNoteStyle } from './LiveNoteEditor';
import { readingBody } from './notePresentation';
import type { Note, Task } from './model';

const NotePreview = lazy(() => import('./NotePreview'));

export function NoteSheet({ note, tasks, saving, error, busy, onChange,
  onRetry, onCopy, onDelete, onTask, renderTimeline }: {
  note: Note;
  tasks: Task[];
  saving: boolean;
  error?: 'conflict' | 'failed' | 'title';
  busy: boolean;
  onChange: (note: Note) => void;
  onRetry: () => void;
  onCopy: () => void;
  onDelete: () => void;
  onTask: (task: Task) => void;
  renderTimeline: (date: string, boardId: string) => ReactNode;
}) {
  const [showPreview, setShowPreview] = useState(false);
  const [source, setSource] = useState(false);
  const [showTools, setShowTools] = useState(false);
  const [showTitle, setShowTitle] = useState(() => readingBody(note) === note.body);
  const [rename, setRename] = useState(false);
  const editor = useRef<EditorView>(null);

  function insert(block: { type: 'task'; id: string } | { type: 'timeline'; date: 'today' }) {
    const view = editor.current;
    if (!view || view.state.readOnly) return;
    const from = view.state.doc.lineAt(view.state.selection.main.head).to;
    const content = `${from ? '\n\n' : ''}\`\`\`assist\n${JSON.stringify(block)}\n\`\`\`\n`;
    view.dispatch({ changes: { from, insert: content }, selection: { anchor: from + content.length }, userEvent: 'input' });
    view.focus();
  }

  return (
    <div className="note-stage">
      <div className="note-sheet">
          <div className="note-form">
            {showTitle && <input
              className="note-title-input"
              aria-label="Назва замітки"
              value={note.title}
              placeholder="Назва замітки"
              required
              maxLength={500}
              autoFocus={rename}
              disabled={busy}
              onChange={(event) => onChange({ ...note, title: event.target.value })}
            />}
            <LiveNoteEditor
              body={note.body}
              editor={editor}
              source={source}
              readOnly={busy}
              onChange={(body) => onChange({ ...note, body })}
            />
            {error && (
              <div className="note-conflict" role="alert">
                {error === 'conflict' ? (
                  <>
                    <p>Замітка змінилася в іншому вікні або в Obsidian. Локальні зміни залишилися в редакторі.</p>
                    <button type="button" className="button subtle" onClick={onCopy} disabled={busy || !note.title.trim()}>
                      Зберегти копію
                    </button>
                  </>
                ) : error === 'title' ? (
                  <p>Для збереження замітки потрібна назва.</p>
                ) : (
                  <>
                    <p>Не вдалося зберегти замітку.</p>
                    <button type="button" className="button subtle" onClick={onRetry} disabled={busy}>Повторити збереження</button>
                  </>
                )}
              </div>
            )}
          </div>
        {showPreview && (
          <Suspense fallback={<p className="note-load" role="status">Завантаження перегляду…</p>}>
            <NotePreview note={note} tasks={tasks} onTask={onTask} renderTimeline={renderTimeline} />
          </Suspense>
        )}
      </div>
      <div className="note-actions">
        {showTools && (
          <div className="note-inserts">
            <button type="button" className="icon-button" aria-label="Змінити назву замітки" title="Змінити назву замітки" disabled={busy} onClick={() => {
              const title = editor.current?.dom.closest('.note-sheet')?.querySelector<HTMLInputElement>('.note-title-input');
              if (title) title.focus();
              else {
                setRename(true);
                setShowTitle(true);
              }
            }}>
              <Type size={16} />
            </button>
            <button type="button" className="button subtle" disabled={busy} onClick={() => insert({ type: 'timeline', date: 'today' })}>
              <Clock3 size={14} /> Розклад
            </button>
            <select aria-label="Вставити завдання" value="" disabled={busy || !tasks.length} onChange={(event) => {
              if (event.target.value) insert({ type: 'task', id: event.target.value });
            }}>
              <option value="">Вставити завдання</option>
              {tasks.map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
            </select>
            <button type="button" className="icon-button" aria-label="Перегляд Markdown" title="Перегляд Markdown" aria-pressed={showPreview} onClick={() => setShowPreview(!showPreview)}>
              <Eye size={16} />
            </button>
            <button type="button" className="icon-button note-delete" aria-label="Видалити замітку" title="Видалити замітку" onClick={onDelete} disabled={busy || saving}>
              <Trash2 size={16} />
            </button>
          </div>
        )}
        <div className="note-toolbar" role="group" aria-label="Форматування замітки">
          <button type="button" aria-label="Жирний текст" title="Жирний текст" disabled={busy} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.current && toggleNoteStyle(editor.current, '**')}><Bold size={17} /></button>
          <button type="button" aria-label="Курсив" title="Курсив" disabled={busy} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.current && toggleNoteStyle(editor.current, '*')}><Italic size={17} /></button>
          <button type="button" aria-label="Список" title="Список" disabled={busy} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.current && toggleNoteList(editor.current, false)}><List size={18} /></button>
          <button type="button" aria-label="Список із прапорцями" title="Список із прапорцями" disabled={busy} onMouseDown={(event) => event.preventDefault()} onClick={() => editor.current && toggleNoteList(editor.current, true)}><ListChecks size={18} /></button>
          <button type="button" aria-label="Розмітка Markdown" title="Розмітка Markdown" aria-pressed={source} onClick={() => setSource(!source)}><Code2 size={18} /></button>
          <button type="button" aria-label="Дії із заміткою" title="Дії із заміткою" aria-expanded={showTools} onClick={() => setShowTools(!showTools)}><Plus size={19} /></button>
        </div>
      </div>
    </div>
  );
}
