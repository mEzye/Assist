import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError, clockText, dateKey, lanesFor, moveDay, taskWidth, timeValue, type Task } from './model';

process.env.TZ = 'America/New_York'; // has DST transitions on 2026-03-08 and 2026-11-01

const task = (id: string, start: number | null, end: number | null): Task => ({
  id, boardId: 'b', title: id, date: '2026-01-01', start, end, done: false, remind: false,
});

describe('dates', () => {
  it('formats local dates zero-padded', () => {
    expect(dateKey(new Date(2026, 0, 5))).toBe('2026-01-05');
  });

  it('moves across month, year and leap-day boundaries', () => {
    expect(moveDay('2026-01-31', 1)).toBe('2026-02-01');
    expect(moveDay('2026-01-01', -1)).toBe('2025-12-31');
    expect(moveDay('2028-02-28', 1)).toBe('2028-02-29');
    expect(moveDay('2026-02-28', 1)).toBe('2026-03-01');
    expect(moveDay('2026-03-01', 0)).toBe('2026-03-01');
  });

  it('moves exactly one calendar day over DST changes', () => {
    expect(moveDay('2026-03-08', 1)).toBe('2026-03-09');
    expect(moveDay('2026-03-09', -1)).toBe('2026-03-08');
    expect(moveDay('2026-11-01', 1)).toBe('2026-11-02');
    expect(moveDay('2026-11-02', -1)).toBe('2026-11-01');
  });
});

describe('time values', () => {
  it('round-trips between "HH:MM" and minutes', () => {
    expect(timeValue('00:00')).toBe(0);
    expect(timeValue('07:05')).toBe(425);
    expect(clockText(425)).toBe('07:05');
    expect(clockText(timeValue('23:59'))).toBe('23:59');
  });
});

describe('taskWidth', () => {
  it('uses a default width for tasks without a duration', () => {
    expect(taskWidth(task('a', 60, null))).toBe(taskWidth(task('b', 60, 60)));
  });

  it('never shrinks very short tasks below the minimum and grows with duration', () => {
    expect(taskWidth(task('a', 60, 65))).toBe(36);
    expect(taskWidth(task('a', 60, 120))).toBeLessThan(taskWidth(task('a', 60, 180)));
  });
});

describe('lanesFor', () => {
  const laneOf = (tasks: Task[]) => Object.fromEntries(lanesFor(tasks).entries.map((e) => [e.task.id, e.lane]));

  it('puts overlapping tasks in different lanes', () => {
    expect(laneOf([task('a', 60, 120), task('b', 90, 150)])).toEqual({ a: 0, b: 1 });
  });

  it('reuses a lane once the earlier task is over', () => {
    expect(laneOf([task('a', 60, 120), task('b', 90, 150), task('c', 300, 330)])).toEqual({ a: 0, b: 1, c: 0 });
  });

  it('reuses a lane for a task that starts exactly when the previous one ends', () => {
    expect(laneOf([task('a', 60, 120), task('b', 120, 180)])).toEqual({ a: 0, b: 0 });
  });

  it('is independent of input order and ignores unscheduled tasks', () => {
    const a = task('a', 60, 120);
    const b = task('b', 60, 120);
    const result = lanesFor([b, task('x', null, null), a]);
    expect(result.entries.map((e) => e.task.id)).toEqual(['a', 'b']);
    expect(laneOf([a, b])).toEqual({ a: 0, b: 1 });
  });

  it('reports at least two lanes, more when needed', () => {
    expect(lanesFor([]).count).toBe(2);
    expect(lanesFor([task('a', 0, 60), task('b', 0, 60), task('c', 0, 60)]).count).toBe(3);
  });
});

describe('api', () => {
  const failure = (p: Promise<unknown>) => p.then(() => { throw new Error('expected rejection'); }, (e: Error) => e);
  afterEach(() => vi.unstubAllGlobals());
  const respond = (status: number, body: unknown) =>
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

  it('returns the parsed body on success', async () => {
    respond(200, { ok: 1 });
    await expect(api('/x')).resolves.toEqual({ ok: 1 });
  });

  it('surfaces an application error message with the HTTP status', async () => {
    respond(409, { error: 'custom-message' });
    await expect(api('/x')).rejects.toMatchObject({ status: 409, message: 'custom-message' });
  });

  it('does not leak framework error text (statusCode present) or non-JSON bodies', async () => {
    respond(400, { statusCode: 400, error: 'Bad Request', message: 'body must be object' });
    const error = await failure(api('/x'));
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).not.toContain('Bad Request');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('<html>proxy stack trace</html>', { status: 502 })));
    const proxy = await failure(api('/x'));
    expect(proxy).toMatchObject({ status: 502 });
    expect(proxy.message).not.toContain('stack trace');
  });

  it('wraps network failure in a plain Error', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline'); }));
    const error = await failure(api('/x'));
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(ApiError);
  });
});
