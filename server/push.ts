// Push subscriptions of a user: one per browser, keyed by its endpoint.
import { hash } from './hash.js';
import { comparePut, list, put, remove } from './store.js';
import { silencePast } from './worker.js';

export async function subscribe(userId: string, subscription: { endpoint: string }, timeZone?: string) {
  // Without a subscriber reminders stay due. They must not all arrive at once now.
  if (!(await list(userId, 'subscriptions')).length)
    for (const task of await list(userId, 'tasks')) {
      const silenced = silencePast(null, task, timeZone);
      if (silenced !== task) await comparePut(userId, 'tasks', task.id, task, silenced);
    }
  await put(userId, 'subscriptions', { id: hash(subscription.endpoint), subscription });
}

export async function unsubscribe(userId: string, endpoint: string) {
  await remove(userId, 'subscriptions', hash(endpoint));
}
