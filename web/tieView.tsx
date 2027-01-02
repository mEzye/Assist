// How a task tied to an event names it: on chips, cards and date chips of notes.
import { translate } from './i18n';
import type { Task } from './model';
import { withoutMarks } from '../shared/plainText';
import { resolveOccurrence } from '../shared/recurrence';

export type TieView = { word: string; name: string; gone: boolean; /** The event's day. */ day: string | null };

export function tieView(task: Task, tasks: Task[]): TieView | null {
  const { tie } = task;
  if (!tie) return null;
  const word = translate(tie.when === 'before' ? 'ties.wordBefore' : 'ties.wordAfter');
  if (tie.gone !== undefined) return { word, name: withoutMarks(tie.gone), gone: true, day: null };
  const event = tasks.find((item) => item.id === tie.taskId);
  if (!event) return null;
  const shown = event.repeat && tie.occurrence ? resolveOccurrence(event, tie.occurrence) : event;
  return { word, name: withoutMarks(shown.title), gone: false, day: shown.date };
}

/** The quiet "before Team sync" of a chip. */
export function TieOf({ view }: { view: TieView }) {
  return (
    <span className="tie-of" data-gone={view.gone || undefined} title={view.gone ? translate('ties.goneTip') : undefined}>
      {view.word} <span className="tie-name">{view.name}</span>
    </span>
  );
}
