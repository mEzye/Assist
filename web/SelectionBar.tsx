// The count and the actions of a selection, over the head of its widget.
import { Trash2, X } from 'lucide-react';
import { useT } from './i18n';
import { ice } from './ice/ice';
import type { Board } from './model';

export function SelectionBar({ count, boards, stuck, onMove, onDelete, onClear }: {
  count: number;
  boards: Board[];
  /** Nothing selected can move by itself: all are tasks from notes. */
  stuck: boolean;
  onMove: (boardId: string) => void;
  onDelete: () => void;
  onClear: () => void;
}) {
  const t = useT();
  return (
    <div className="selection-bar" role="toolbar" aria-label={t('bulk.actions')}>
      <strong role="status" aria-label={t('bulk.count', { count })}>
        <span className="selection-full">{t('bulk.count', { count })}</span>
        <span className="selection-short" aria-hidden="true">{count}</span>
      </strong>
      <select value="" disabled={stuck} aria-label={t('bulk.moveTo')} title={stuck ? t('bulk.fromNotes') : undefined}
        onChange={(event) => onMove(event.target.value)}>
        <option value="" disabled>{t('bulk.moveTo')}</option>
        {boards.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}
      </select>
      <div data-ice="group" ref={ice}>
        <button type="button" className="ice-cell" data-danger="" aria-label={t('common.delete')} title={t('common.delete')}
          onClick={onDelete}>
          <Trash2 size={16} />
        </button>
        <button type="button" className="ice-cell" aria-label={t('bulk.clear')} title={t('bulk.clear')} onClick={onClear}>
          <X size={16} />
        </button>
      </div>
    </div>
  );
}
