import * as webpush from 'web-push';
import { comparePut, db, list, remove, userById } from './store.js';
import { pushKeys } from './pushKeys.js';
import { isLang, message } from './messages.js';
import type { Lang } from './messages.js';
import { withoutMarks } from '../shared/plainText.js';
import { addDays, daysBetween, occurrencesOn } from '../shared/recurrence.js';
import { clockText } from '../shared/dates.js';
import { openBefore } from '../shared/ties.js';

/** The user's current date and minutes after midnight. */
export function clockOf(timeZone = 'UTC') {
  // The locale gives `YYYY-MM-DD HH:MM:SS`.
  const [today, clock] = new Date().toLocaleString('sv-SE', { timeZone }).split(' ');
  return { today, minutes: Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5)) };
}

async function reminders() {
  const users = await db.query('SELECT id FROM users');
  for (const { id } of users.rows) {
    const user = await userById(id);
    if (!user) continue;
    const { today, minutes } = clockOf(user.timeZone);
    const subscriptions = await list(id, 'subscriptions');
    if (!subscriptions.length) continue;
    const tasks = await list(id, 'tasks');
    for (const stored of tasks) {
      let task = stored;
      for (const { item, due } of dueReminders(task, today, minutes)) {
        const sent = new Set(sentFor(task, due));
        const lang = isLang(user.lang) ? user.lang : 'en';
        for (const subscription of subscriptions) {
          if (sent.has(subscription.id)) continue;
          try {
            await webpush.sendNotification(
              subscription.subscription,
              JSON.stringify({
                title: message(lang, 'reminder'),
                body: reminderBody(lang, item, today, minutes, openBefore(tasks, item)),
                tag: task.id + ':' + due,
              }),
              { timeout: 8000 },
            );
            sent.add(subscription.id);
          } catch (error) {
            const status = (error as { statusCode?: number }).statusCode;
            if (status === 404 || status === 410) {
              await remove(id, 'subscriptions', subscription.id);
              sent.add(subscription.id);
            }
          }
        }
        const complete = subscriptions.every((entry: { id: string }) =>
          sent.has(entry.id),
        );
        const next = { ...task, ...marks(task, due, complete, [...sent], today) };
        // The task changed meanwhile: leave the rest to the next tick.
        if (!(await comparePut(id, 'tasks', task.id, task, next))) break;
        task = next;
      }
    }
  }
}

/** Ahead of time the text of a reminder says when the task starts. `open` is what is not done before it. */
export function reminderBody(lang: Lang, item: any, today: string, minutes: number, open: { title: string }[] = []) {
  const params = { time: clockText(item.start ?? 0), title: withoutMarks(item.title) };
  const text = item.date > today ? message(lang, 'reminderTomorrow', params)
    : item.date === today && item.start > minutes ? message(lang, 'reminderAt', params) : params.title;
  if (!open.length) return text;
  const list = open.slice(0, 4).map((task) => withoutMarks(task.title)).join(', ') + (open.length > 4 ? ` +${open.length - 4}` : '');
  return text + '\n' + message(lang, 'reminderOpen', { list });
}

/**
 * What of a task is due now, `remindBefore` minutes ahead of its start, and not yet sent. A repeating task
 * only fires from yesterday to tomorrow.
 */
export function dueReminders(task: any, today: string, minutes: number) {
  if (!task.remind) return [];
  const items: any[] = task.repeat
    ? [addDays(today, -1), today, addDays(today, 1)].flatMap((day) => occurrencesOn(task, day))
    : [task];
  return items.flatMap((item) => {
    if (item.done || !item.date || item.start === null) return [];
    if (daysBetween(today, item.date) * 1440 + item.start - (task.remindBefore ?? 0) > minutes) return [];
    const time = item.date + ':' + item.start;
    // The date comes first so that old marks of a series can be dropped by comparing strings.
    const due = task.repeat ? time + ':' + item.occurrence : time;
    // A string mark is left from before the task started repeating.
    const marked = Array.isArray(task.notifiedFor)
      ? task.notifiedFor.includes(due)
      : task.notifiedFor === time;
    return marked ? [] : [{ item, due }];
  });
}

// `notifiedFor` marks what is fully sent, `notifiedProgress` who got a partly sent reminder. A plain task
// keeps one `due` string and `{ due, subscriptions }`. Several occurrences of a series can be due, so it
// keeps a list of dues and `{ [due]: subscriptions }`.

/** The subscriptions that already got `due`. */
function sentFor(task: any, due: string): string[] {
  const progress = task.notifiedProgress;
  if (task.repeat) return progress?.[due] ?? [];
  return progress?.due === due ? progress.subscriptions : [];
}

/** The fields to store after sending `due`. */
export function marks(task: any, due: string, complete: boolean, sent: string[], today: string) {
  if (!task.repeat)
    return {
      notifiedFor: complete ? due : task.notifiedFor,
      notifiedProgress: complete ? null : { due, subscriptions: sent },
    };
  const yesterday = addDays(today, -1);
  const recent = (key: string) => key >= yesterday;
  // A string mark from before the task started repeating becomes the mark of that day's occurrence.
  const old: string[] = typeof task.notifiedFor === 'string'
    ? [task.notifiedFor + ':' + task.notifiedFor.slice(0, 10)]
    : task.notifiedFor ?? [];
  const done = old.filter(recent);
  // The pattern drops the keys left from before the task started repeating.
  const progress: Record<string, string[]> = Object.fromEntries(
    Object.entries<string[]>(task.notifiedProgress ?? {})
      .filter(([key]) => /^\d{4}-/.test(key) && recent(key) && key !== due),
  );
  if (complete) done.push(due);
  else progress[due] = sent;
  return { notifiedFor: done, notifiedProgress: progress };
}

/**
 * `task` as it should be stored after an edit of `old` (null for a new one). A reminder whose start has
 * passed and that is due only because of the edit counts as sent. One inside its lead time is still sent.
 */
export function silencePast(old: any, task: any, timeZone?: string) {
  const { today, minutes } = clockOf(timeZone);
  const started = (record: any) => dueReminders({ ...record, remindBefore: 0 }, today, minutes);
  const before = new Set(old ? started(old).map(({ due }) => due) : []);
  return started(task)
    .filter(({ due }) => !before.has(due))
    .reduce((record, { due }) => ({ ...record, ...marks(record, due, true, [], today) }), task);
}

function schedule(label: string, work: () => Promise<void>) {
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await work();
    } catch (error) {
      console.error(label, error);
    } finally {
      running = false;
    }
  };
  void tick();
  setInterval(tick, 60000).unref();
}

export function startWorker() {
  if (!pushKeys) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:admin@example.com', pushKeys.publicKey, pushKeys.privateKey,
  );
  schedule('Reminder worker:', reminders);
}
