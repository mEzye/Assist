// Date and time helpers of the client and the server. No DOM or Node imports.

/** A real calendar day as `YYYY-MM-DD`. */
export const isDate = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

/** Minutes after midnight as `HH:MM`. */
export const clockText = (minutes: number) =>
  String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0');
