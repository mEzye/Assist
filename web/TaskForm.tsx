import { useState } from 'react';
import type { FormEvent } from 'react';
import { Paperclip } from 'lucide-react';
import { clockText, timeValue } from './model';
import type { Repeat, Task, TaskDraft } from './model';
import { useLang, useT, type StringKey } from './i18n';
import type { Scope } from './taskRequests';
import { addDays, isoWeekday } from '../shared/recurrence';
import { defaultLead, reminderLeads } from '../shared/reminders';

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
  // Minutes before the start, or 'off'. Unset until the user picks.
  const [picked, setPicked] = useState<number | 'off'>();
  // On for whatever gets its first time, and then it follows the kind of time. An occurrence keeps the
  // choice of its series.
  const reminder = picked ?? (task && (occurrence || task.start !== null)
    ? (task.remind ? task.remindBefore ?? 0 : 'off')
    : task?.remindBefore ?? defaultLead(0, kind === 'range' ? 1 : null));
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
    const chosen = day || null;
    const start =
      kind === 'day' ? null : timeValue(String(values.get('start')));
    const end = kind === 'range' ? timeValue(String(values.get('end'))) : null;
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
              defaultValue={clockText(task?.start ?? slot?.start ?? 540)}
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
      {!task?.noteId && (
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
      {kind !== 'day' && remindersAvailable && (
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
