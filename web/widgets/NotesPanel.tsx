// The notes widget: the list of notes, or the open one.
import type { CSSProperties, ReactNode, Ref } from 'react';
import { ChevronLeft, ChevronRight, FileText, Layers3, Plus, SquarePen } from 'lucide-react';
import { HOME_BOARD } from '../../shared/homeBoard';
import { ShowAll, useFirstRows } from '../boardColumn';
import { useT } from '../i18n';
import { ice } from '../ice/ice';
import type { Board, Note } from '../model';
import { noteExcerpt } from '../notePresentation';
import { pickMode } from '../selection';
import type { TileRect } from '../tiles';
import { WidgetFrame } from './WidgetFrame';

export function NotesPanel({
  compact, tile, boardId, boards, notes, note, status, sheet, draft, linked, picked, allNotes, busy, listRef,
  selectionBar, onCollapse, onBack, onNew, onPick, onOpen, onAllNotes,
}: {
  compact: boolean;
  tile?: TileRect;
  /** The board on screen. */
  boardId: string;
  boards: Board[];
  notes: Note[];
  /** The open note, with its save state and its sheet. */
  note?: Note;
  status?: string;
  sheet?: ReactNode;
  /** What is typed in a note and not saved yet. */
  draft: (id: string) => Note | undefined;
  /** Notes of the selected tasks. */
  linked: { has: (id: string) => boolean };
  picked: Note[];
  allNotes: boolean;
  busy: boolean;
  listRef?: Ref<HTMLDivElement>;
  selectionBar?: ReactNode;
  onCollapse: () => void;
  onBack: () => void;
  onNew: () => void;
  onPick: (id: string, mode: ReturnType<typeof pickMode>) => void;
  onOpen: (note: Note) => void;
  onAllNotes: () => void;
}) {
  const t = useT();
  const rows = useFirstRows(notes.length, 5);
  return (
    <WidgetFrame
      id="notes"
      className="notes-panel"
      aria-label={t('widget.notes')}
      tile={tile}
      collapseLabel={t('widget.collapseNotes')}
      onCollapse={compact ? undefined : onCollapse}
      title={t('widget.notes')}
      subtitle={allNotes || boardId === HOME_BOARD ? t('notes.allBoards') : t('notes.currentBoard')}
      heading={note && (
        <div className="notes-back" data-ice="group" data-hover="" data-from="left" ref={ice}>
          <button type="button" className="ice-cell" data-text="" onClick={onBack} aria-label={t('notes.backToList')}>
            <ChevronLeft size={18} /> {t('widget.notes')}
          </button>
        </div>
      )}
      actions={<>
        {note ? (
          <span className="note-status" role="status">{status}</span>
        ) : !compact && notes.length > 0 ? (
          <div data-ice="group" ref={ice}>
            <button
              className="ice-cell"
              onClick={onNew}
              aria-label={t('notes.create')}
              title={`${t('notes.create')} (M)`}
              aria-keyshortcuts="M"
              disabled={busy}
            >
              <Plus size={18} />
            </button>
          </div>
        ) : null}
        {selectionBar}
      </>}
    >
      <div className={'notes-content' + (note && linked.has(note.id) ? ' linked' : '')}>
        {note ? sheet : (
          <div className="note-list" ref={listRef}>
            {notes.slice(0, rows.shown).map((item) => {
              const typed = draft(item.id);
              const excerpt = noteExcerpt(typed ?? item);
              const selected = !compact && picked.includes(item);
              const otherBoard = boardId === HOME_BOARD
                ? item.boardId !== HOME_BOARD : !allNotes && item.boardId !== boardId;
              return (
                <button type="button" data-note-id={item.id} key={item.id} aria-pressed={selected || undefined}
                  className={'note-row' + (linked.has(item.id) ? ' linked' : '') + (selected ? ' selected' : '')}
                  onClick={(event) => {
                    const mode = pickMode(event);
                    if (!compact && (mode.toggle || mode.range)) return onPick(item.id, mode);
                    onOpen(item);
                  }}>
                  <span className="note-file"><FileText size={16} /></span>
                  <span className="note-row-text">
                  <strong>{typed?.title || item.title}</strong>
                    {excerpt && <small>{excerpt}</small>}
                    {otherBoard && (
                      <span className="board-tag" style={{
                        '--board-color': boards.find((entry) => entry.id === item.boardId)?.color,
                      } as CSSProperties}>
                        {boards.find((entry) => entry.id === item.boardId)?.title}
                      </span>
                    )}
                  </span>
                  <ChevronRight size={16} className="note-row-arrow" />
                </button>
              );
            })}
            <ShowAll rows={rows} total={notes.length} />
            {!notes.length && (compact ? (
              <p className="note-empty">{t('notes.empty')}</p>
            ) : (
              <button type="button" className="note-empty" onClick={onNew} disabled={busy}>
                <SquarePen size={18} /> {t('notes.create')}
              </button>
            ))}
          </div>
        )}
        {!compact && !note && boardId !== HOME_BOARD && (
          <button className="notes-footer" onClick={onAllNotes}>
            <Layers3 size={16} />
            {allNotes ? t('notes.thisBoard') : t('notes.all')}
          </button>
        )}
      </div>
    </WidgetFrame>
  );
}
