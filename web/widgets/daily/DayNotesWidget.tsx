// The notes of all boards that belong to today: of its events, and those with a task line of today.
import type { CSSProperties } from 'react';
import { ChevronRight, FileText } from 'lucide-react';
import { HOME_BOARD } from '../../../shared/homeBoard';
import { withoutMarks } from '../../../shared/plainText';
import { useT } from '../../i18n';
import { clockText, dateKey } from '../../model';
import { noteExcerpt } from '../../notePresentation';
import { describeWidget } from '../registry';
import type { WidgetProps } from '../registry';
import { WidgetFrame } from '../WidgetFrame';
import { useDaily } from './context';
import { notesOfDay } from './day';
import { useNow } from './useNow';
import './daily.css';

export default function DayNotesWidget({ widget, tile, compact, onCollapse }: WidgetProps) {
  const t = useT();
  const { tasks, notes, boards, openNote } = useDaily();
  const today = dateKey(useNow());
  const shown = notesOfDay(tasks, notes, today);
  const { title, collapseLabel } = describeWidget(widget.id, [widget], []);
  return (
    <WidgetFrame id={widget.id} title={title} aria-label={title} tile={tile}
      collapseLabel={collapseLabel} onCollapse={compact ? undefined : onCollapse}>
      <div className="widget-body daily-body day-notes">
        {shown.map(({ note, events: [event, ...more] }) => {
          const excerpt = noteExcerpt(note);
          const board = note.boardId === HOME_BOARD || note.boardId === widget.boardId
            ? undefined : boards.find((item) => item.id === note.boardId);
          return (
            <button type="button" className="note-row" key={note.id} data-note-id={note.id} disabled={compact}
              onClick={() => openNote(note)}>
              <span className="note-file"><FileText size={16} /></span>
              <span className="note-row-text">
                <strong>{note.title}</strong>
                {excerpt && <small>{excerpt}</small>}
                <span className="day-note-of">
                  <span className="day-note-event">
                    {event.start === null ? '' : clockText(event.start) + ' '}{withoutMarks(event.title)}
                    {more.length > 0 && ` +${more.length}`}
                  </span>
                  {board && <span className="board-tag" style={{ '--board-color': board.color } as CSSProperties}>{board.title}</span>}
                </span>
              </span>
              <ChevronRight size={15} className="note-row-arrow" />
            </button>
          );
        })}
        {!shown.length && <p className="daily-empty">{t('daily.noNotes')}</p>}
      </div>
    </WidgetFrame>
  );
}
