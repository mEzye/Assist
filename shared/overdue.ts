/** Left undone on a past day. A repeating task is not: it comes again anyway. */
export const isOverdue = (
  task: { date: string | null; done: boolean; repeat?: unknown },
  today: string,
) => !task.repeat && !task.done && task.date !== null && task.date < today;
