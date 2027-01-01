import { useState } from 'react';
import type { FormEvent } from 'react';
import { Paperclip } from 'lucide-react';
import { clockText, dateKey, dayMinutes, timeValue } from './model';
import type { Repeat, Task, TaskDraft } from './model';
import { useLang, useT, type StringKey } from './i18n';
import type { Scope } from './taskRequests';
import { withoutMarks } from '../shared/plainText';
import { addDays, isoWeekday, resolveOccurrence } from '../shared/recurrence';
import { defaultLead, reminderLeads } from '../shared/reminders';
import { placeBy, tieEvents } from '../shared/ties';
import type { Tie } from '../shared/ties';
import { dateLabel } from './dateLabel';

const presets = {
  none: null,
  daily: { unit: 'day', every: 1 },
  weekly: { unit: 'week', every: 1 },
  fortnightly: { unit: 'week', every: 2 },
  monthly: { unit: 'month', every: 1 },
  custom: null,
} as const;
type Preset = keyof typeof presets;
const WEEK = [1, 2, 3, 4, 5, 6, 7];

function presetOf(rule: Repeat | null | undefined): Preset {
  if (!rule) return 'none';
  return (Object.keys(presets) as Preset[]).find((key) =>
    presets[key]?.unit === rule.unit && presets[key]?.every === rule.every) ?? 'custom';
}

/** A comparable form of a rule: week days are always listed and sorted. */
function ruleText(rule: Repeat | null | undefined, first: string | null | undefined) {
  if (!rule) return '';
  const days = rule.unit === 'week'
    ? [...(rule.days ?? (first ? [isoWeekday(first)] : []))].sort()
    : null;
  return JSON.stringify([rule.unit, rule.every, days, rule.until]);
}

export function TaskForm({
  boardId,
  date,
  task,
  series = task,
  tasks,
  boards,
  slot,
  remindersAvailable,
  save,
  remove,
  openNote,
}: {
  boardId: string;
  date: string;
  /** The task as shown: an occurrence of a repeating one has `occurrence` set. */
  task: Task | null;
  /** The stored task behind it. */
  series?: Task | null;
  /** All stored tasks: the events to link to. */
  tasks: Task[];
  boards: { id: string; title: string }[];
  /** The time picked on the timeline for a new task. */
  slot?: { start: number; end: number };
  remindersAvailable: boolean;
  save: (draft: TaskDraft, scope?: Scope) => void;
  remove: (scope?: Scope) => void;
  /** Opens or creates the note of the task; unsaved edits are dropped. */
  openNote: () => void;
}) {
  const t = useT();
  const lang = useLang();
  const rule = series?.repeat;
  const occurrence = Boolean(rule && task?.occurrence);
  const [kind, setKind] = useState(
    !task && slot ? 'range' : task?.start == null ? 'day' : task.end === null ? 'point' : 'range',
  );
  const [day, setDay] = useState(task ? task.date || '' : date);
  const [preset, setPreset] = useState<Preset>(() => presetOf(rule));
  const [every, setEvery] = useState(String(rule?.every ?? 1));
  const [unit, setUnit] = useState<Repeat['unit']>(rule?.unit ?? 'week');
  // Null follows the weekday of the chosen date.
  const [days, setDays] = useState<number[] | null>(
    rule?.unit === 'week' && series?.date ? rule.days ?? [isoWeekday(series.date)] : null,
  );
  // A link whose event was deleted counts as none here.
  const tie = task?.tie && task.tie.gone === undefined ? task.tie : null;
  const eventKey = (id: string, key?: string | null) => id + ':' + (key ?? '');
  const event = tie && tasks.find((item) => item.id === tie.taskId);
  // An event that has lost its date holds nothing: the link shows as none and stays as it is stored.
  const firstLink = event?.date ? tie!.when : 'none';
  const [link, setLink] = useState<Tie['when'] | 'none'>(firstLink);
  const [linked, setLinked] = useState(tie ? eventKey(tie.taskId, tie.occurrence) : '');
  const [own, setOwn] = useState(Boolean(tie?.own));
  /** Where the event had put the task when its own date was asked for. */
  const [base, setBase] = useState<{ start: number | null }>();
  const [events] = useState(() => {
    const found = tieEvents(tasks, dateKey(), dayMinutes())
      .filter((item) => item.id !== task?.id);
    // The current one stays in the list after it has ended.
    if (event?.date && !found.some((item) => eventKey(item.id, item.occurrence) === linked))
      found.unshift(event.repeat && tie!.occurrence ? resolveOccurrence(event, tie!.occurrence) : event);
    return found;
  });
  // Neither a series nor an event that has tasks of its own can be tied.
  const linkable = !rule && preset === 'none' && events.length > 0 &&
    !tasks.some((item) => item.tie && item.tie.gone === undefined && item.tie.taskId === task?.id);
  const tiedTo = linkable && link !== 'none'
    ? events.find((item) => eventKey(item.id, item.occurrence) === linked) : undefined;
  // Not touched here: the task stays where it is, which for a done or past one need not be by its event.
  const kept = tie && task && link === firstLink && own === Boolean(tie.own) &&
    (link === 'none' || linked === eventKey(tie.taskId, tie.occurrence));
  const placed = !tiedTo || own || link === 'none' ? null
    : kept && task.date ? { date: task.date, start: task.start, end: task.end } : placeBy(link, tiedTo);
  const timeKind = placed ? (placed.start === null ? 'day' : 'point') : kind;
  const when = (date: string, start: number | null) =>
    dateLabel(date) + ' · ' + (start === null ? t('task.allDay').toLowerCase() : clockText(start));

  function chooseLink(next: Tie['when'] | 'none') {
    setLink(next);
    if (next !== 'none' && !linked && events[0]) setLinked(eventKey(events[0].id, events[0].occurrence));
  }

  function ownDate() {
    if (!placed) return;
    setDay(placed.date);
    setKind(placed.start === null ? 'day' : 'point');
    setBase(placed);
    setOwn(true);
  }

  // Minutes before the start, or 'off'. Unset until the user picks.
  const [picked, setPicked] = useState<number | 'off'>();
  // On for whatever gets its first time, and then it follows the kind of time. An occurrence keeps the
  // choice of its series.
  const reminder = picked ?? (task && (occurrence || task.start !== null)
    ? (task.remind ? task.remindBefore ?? 0 : 'off')
    : task?.remindBefore ?? defaultLead(0, timeKind === 'range' ? 1 : null));
  const reminderText = (lead: number) =>
    lead === 0 ? t('reminder.atStart') : lead === 60 ? t('reminder.hour') : lead === 1440 ? t('reminder.day')
      : t('reminder.minutes', { count: lead });
  const [error, setError] = useState<StringKey | ''>('');
  const [asking, setAsking] = useState<{ action: 'save' | 'delete'; allOnly: boolean } | null>(null);

  const current = preset === 'custom' ? { unit, every: Number(every) } : presets[preset];
  const chosenDays = days ?? (day ? [isoWeekday(day)] : []);
  const weekday = new Intl.DateTimeFormat(lang === 'uk' ? 'uk' : 'en-GB', { weekday: 'short', timeZone: 'UTC' });
  const dayName = (number: number) => weekday.format(new Date(addDays('2024-01-01', number - 1)));
  const scopeQuestion = t(asking?.action === 'delete' ? 'repeat.deleteWhich' : 'repeat.saveWhich');

  function changeDay(next: string) {
    // A single weekday that matched the date moves with it. For an occurrence `saveTask` does that, once "All" is chosen.
    if (!occurrence && next && day && days?.length === 1 && days[0] === isoWeekday(day)) setDays([isoWeekday(next)]);
    setDay(next);
  }

  function toggleDay(number: number) {
    setDays(chosenDays.includes(number)
      ? chosenDays.filter((item) => item !== number)
      : [...chosenDays, number].sort());
    setAsking(null);
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const scope = ((event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null)?.value as Scope | '' | undefined;
    if (asking?.action === 'delete') return remove(scope || 'one');
    const values = new FormData(event.currentTarget);
    const chosen = placed ? placed.date : day || null;
    const start = placed ? placed.start
      : kind === 'day' ? null : timeValue(String(values.get('start')));
    const end = placed ? placed.end : kind === 'range' ? timeValue(String(values.get('end'))) : null;
    if (!chosen && start !== null)
      return setError('task.errorDateRequired');
    if (start !== null && end !== null && end <= start)
      return setError('task.errorEndBeforeStart');
    const title = String(values.get('title')).trim();
    if (!title) return setError('task.errorTitleRequired');
    let repeat: Repeat | null = null;
    if (current && !task?.noteId) {
      const until = String(values.get('until') || '') || null;
      if (!chosen) return setError('repeat.errorDate');
      if (!Number.isInteger(current.every) || current.every < 1 || current.every > 52)
        return setError('repeat.errorEvery');
      if (current.unit === 'week' && !chosenDays.length) return setError('repeat.errorDays');
      if (until && until < (occurrence ? series!.date! : chosen)) return setError('repeat.errorUntil');
      repeat = { ...current, days: current.unit === 'week' ? chosenDays : null, until };
    }
    setError('');
    const draft: TaskDraft = {
      boardId: String(values.get('board') ?? boardId),
      title,
      date: chosen,
      start,
      end,
      done: values.has('done'),
      remind: start !== null && reminder !== 'off',
      // Without a time or with the reminder off, the stored lead stays.
      remindBefore: start === null || reminder === 'off' ? task?.remindBefore : reminder,
      repeat,
      // Sent only for a link that is chosen or taken away. A repeating task has none.
      ...(kept && !repeat ? {} : tiedTo && link !== 'none'
        ? { tie: { taskId: tiedTo.id, occurrence: tiedTo.occurrence ?? null, when: link, ...(own && { own: true as const }) } }
        : link === 'none' && tie ? { tie: null } : {}),
    };
    if (!occurrence || !task) return save(draft);
    if (scope) return save(draft, scope);
    const allOnly = draft.boardId !== series!.boardId || ruleText(repeat, series!.date) !== ruleText(rule, series!.date) ||
      draft.remind !== Boolean(task.remind && start !== null) ||
      draft.remind && (draft.remindBefore ?? 0) !== (task.remindBefore ?? 0);
    const edited = title !== task.title || chosen !== task.date || start !== task.start || end !== task.end;
    if (allOnly || edited) return setAsking({ action: 'save', allOnly });
    save(draft);
  }

  return (
    <form className="form" onSubmit={submit} onChange={() => setAsking(null)} noValidate={asking?.action === 'delete'}>
      <label>
        {t('task.name')}
        <input
          name="title"
          defaultValue={task?.title}
          maxLength={200}
          required
          autoFocus
        />
      </label>
      {!task?.noteId && (
        <label>
          {t('home.board')}
          <select name="board" defaultValue={boardId}>
            {boards.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}
          </select>
        </label>
      )}
      {!placed && <>
      <div className="form-row">
        <label>
          {t('task.date')}
          <input
            name="date"
            type="date"
            value={day}
            onChange={(event) => changeDay(event.target.value)}
          />
        </label>
        <label>
          {t('task.time')}
          <select
            value={kind}
            onChange={(event) => setKind(event.target.value)}
          >
            <option value="day">{task?.googleId ? t('task.noTime') : t('task.allDay')}</option>
            <option value="range">{t('task.range')}</option>
            <option value="point">{t('task.point')}</option>
          </select>
        </label>
      </div>
      {kind !== 'day' && (
        <div className="form-row">
          <label>
            {kind === 'point' ? t('task.time') : t('task.start')}
            <input
              name="start"
              type="time"
              required
              defaultValue={clockText(base?.start ?? task?.start ?? slot?.start ?? 540)}
            />
          </label>
          {kind === 'range' && (
            <label>
              {t('task.end')}
              <input
                name="end"
                type="time"
                required
                defaultValue={clockText(task?.end ?? slot?.end ?? 600)}
              />
            </label>
          )}
        </div>
      )}
      </>}
      {task?.tie?.gone !== undefined && <p className="tie-note">{t('ties.gone', { title: task.tie.gone })}</p>}
      {linkable && (
        <>
          <div className="form-row tie-row">
            <label>
              {t('ties.field')}
              <select value={link} onChange={(change) => chooseLink(change.target.value as Tie['when'] | 'none')}>
                <option value="none">{t('ties.none')}</option>
                <option value="before">{t('ties.beforeOption')}</option>
                <option value="after">{t('ties.afterOption')}</option>
              </select>
            </label>
            {link !== 'none' && (
              <label>
                {t('ties.event')}
                <select value={linked} onChange={(change) => setLinked(change.target.value)}>
                  {events.map((item) => (
                    <option value={eventKey(item.id, item.occurrence)} key={eventKey(item.id, item.occurrence)}>
                      {withoutMarks(item.title) + ' · ' + when(item.date!, item.start)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
          {tiedTo && (
            <div className="tie-line">
              {placed && <p className="tie-note" role="status">{t('ties.follows', { when: when(placed.date, placed.start) })}</p>}
              <button type="button" className="tie-switch" onClick={() => (own ? setOwn(false) : ownDate())}>
                {t(own ? 'ties.follow' : 'ties.ownDate')}
              </button>
            </div>
          )}
        </>
      )}
      {!task?.noteId && link === 'none' && (
        <>
          <label>
            {t('repeat.label')}
            <select value={preset} onChange={(event) => {
              const next = event.target.value as Preset;
              // Custom starts from the rule that was selected.
              if (next === 'custom' && current) {
                setEvery(String(current.every));
                setUnit(current.unit);
              }
              setPreset(next);
            }}>
              {(Object.keys(presets) as Preset[]).map((key) => (
                <option value={key} key={key}>{t(`repeat.${key}`)}</option>
              ))}
            </select>
          </label>
          {preset !== 'none' && (
            <div className="repeat-options">
              {preset === 'custom' && (
                <div className="form-row">
                  <label>
                    {t('repeat.every')}
                    <input type="number" min={1} max={52} required value={every}
                      onChange={(event) => setEvery(event.target.value)} />
                  </label>
                  <label>
                    {t('repeat.unit')}
                    <select value={unit} onChange={(event) => setUnit(event.target.value as Repeat['unit'])}>
                      <option value="day">{t('repeat.days')}</option>
                      <option value="week">{t('repeat.weeks')}</option>
                      <option value="month">{t('repeat.months')}</option>
                    </select>
                  </label>
                </div>
              )}
              {current?.unit === 'week' && (
                <div className="weekdays" role="group" aria-label={t('repeat.onDays')}>
                  {WEEK.map((number) => (
                    <button type="button" key={number} aria-pressed={chosenDays.includes(number)}
                      onClick={() => toggleDay(number)}>
                      {dayName(number)}
                    </button>
                  ))}
                </div>
              )}
              <label>
                {t('repeat.until')}
                <input name="until" type="date" defaultValue={rule?.until ?? ''} />
              </label>
            </div>
          )}
        </>
      )}
      {timeKind !== 'day' && remindersAvailable && (
        <label>
          {t('task.reminder')}
          <select value={reminder} onChange={(event) =>
            setPicked(event.target.value === 'off' ? 'off' : Number(event.target.value))}>
            <option value="off">{t('reminder.off')}</option>
            {reminderLeads.map((lead) => <option value={lead} key={lead}>{reminderText(lead)}</option>)}
          </select>
        </label>
      )}
      {task && (!rule || occurrence) && (
        <label className="check-label">
          <input type="checkbox" name="done" defaultChecked={task.done} />{' '}
          {t('task.done')}
        </label>
      )}
      {error && <p className="form-error">{t(error)}</p>}
      {asking ? (
        <div className="scope-ask" role="group" aria-label={scopeQuestion}>
          <p>{scopeQuestion}</p>
          {asking.allOnly && <p className="scope-note">{t('repeat.allOnly')}</p>}
          <div className="modal-actions">
            <button type="button" className="button subtle scope-back" onClick={() => setAsking(null)}>
              {t('repeat.back')}
            </button>
            <button type="submit" value="one" disabled={asking.allOnly}
              className={'button ' + (asking.action === 'delete' ? 'danger' : 'primary')}>
              {t('repeat.one')}
            </button>
            <button type="submit" value="all"
              className={'button ' + (asking.action === 'delete' ? 'danger' : asking.allOnly ? 'primary' : 'subtle')}>
              {t('repeat.all')}
            </button>
          </div>
        </div>
      ) : (
        <div className="modal-actions">
          {task && (
            <button type="button" className="button danger"
              onClick={() => (occurrence ? setAsking({ action: 'delete', allOnly: false }) : remove())}>
              {t('common.delete')}
            </button>
          )}
          {task && (
            <button type="button" className="button subtle task-note" onClick={openNote}>
              <Paperclip size={15} /> {t('eventNote.button')}
            </button>
          )}
          <button className="button primary" type="submit">
            {task ? t('common.save') : t('task.add')}
          </button>
        </div>
      )}
    </form>
  );
}
