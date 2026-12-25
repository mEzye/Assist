// How long before the start a task reminds. No DOM or Node imports.

/** Minutes before the start that a reminder can be set to. */
export const reminderLeads = [0, 5, 10, 15, 30, 60, 1440];

/** A task with a duration reminds ahead of time, a point in time when it comes. */
export const defaultLead = (start: number | null, end: number | null) =>
  start !== null && end !== null && end > start ? 15 : 0;
