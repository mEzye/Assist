import * as webpush from 'web-push';
import { comparePut, db, list, remove, userById } from './store.js';
import { isLang, message } from './messages.js';
import { addDays, occurrencesOn } from '../shared/recurrence.js';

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
    for (const stored of await list(id, 'tasks')) {
      let task = stored;
      for (const { item, due } of dueReminders(task, today, minutes)) {
        const sent = new Set(sentFor(task, due));
        for (const subscription of subscriptions) {
          if (sent.has(subscription.id)) continue;
          try {
            await webpush.sendNotification(
              subscription.subscription,
              JSON.stringify({
                title: message(isLang(user.lang) ? user.lang : 'en', 'reminder'),
                body: item.title,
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

/** What of a task is due now and not yet sent. A repeating task only fires for yesterday and today. */
export function dueReminders(task: any, today: string, minutes: number) {
  if (!task.remind) return [];
  const items: any[] = task.repeat
    ? [addDays(today, -1), today].flatMap((day) => occurrencesOn(task, day))
    : [task];
  return items.flatMap((item) => {
    if (item.done || !item.date || item.start === null) return [];
    if (item.date > today || (item.date === today && minutes < item.start)) return [];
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
 * `task` as it should be stored after an edit of `old` (null for a new one). A reminder that is due only
 * because of the edit, not because its time has come, counts as sent.
 */
export function silencePast(old: any, task: any, timeZone?: string) {
  const { today, minutes } = clockOf(timeZone);
  const before = new Set(old ? dueReminders(old, today, minutes).map(({ due }) => due) : []);
  return dueReminders(task, today, minutes)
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
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) return;
  webpush.setVapidDetails(
    process.env.VAPID_SUBJECT || 'mailto:admin@example.com',
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY,
  );
  schedule('Reminder worker:', reminders);
}
