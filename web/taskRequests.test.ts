// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Task, TaskDraft } from './model';
import { saveTask } from './taskRequests';
import { occurrencesOn, resolveOccurrence } from '../shared/recurrence';

const series = {
  id: 'a', boardId: 'b', title: 'Class', date: '2026-12-28', start: 600, end: 690, done: false, remind: true,
  repeat: { unit: 'week', every: 1, days: [1, 3], until: null },
} as Task;

afterEach(() => vi.unstubAllGlobals());

/** Saves `edit` of the occurrence `key` for all; gives the stored series. */
async function saveAll(task: Task, key: string, edit: Partial<TaskDraft>) {
  let stored = task;
  vi.stubGlobal('fetch', async (_url: string, init: RequestInit) => {
    const { occurrence, ...change } = JSON.parse(String(init.body));
    if (!occurrence) stored = { ...stored, ...change };
    return new Response(JSON.stringify(stored), { headers: { 'content-type': 'application/json' } });
  });
  const shown = resolveOccurrence(task, key);
  const { boardId, title, date, start, end, done, remind, repeat } = shown;
  await saveTask(task, shown, { boardId, title, date, start, end, done, remind: remind && start !== null, repeat: repeat!, ...edit }, 'all');
  return stored;
}

describe('saving all of a repeating task', () => {
  it.each([
    ['Monday to Tuesday', '2026-12-28', '2026-12-29', ['2026-12-29', '2026-12-30', '2027-01-05', '2027-01-06']],
    ['Wednesday to Thursday, keeping the first Monday', '2026-12-30', '2026-12-31', ['2026-12-28', '2026-12-31', '2027-01-04', '2027-01-07']],
  ])('moves one of its weekdays: %s', async (_name, key, date, expected) => {
    const stored = await saveAll(series, key, { date });
    const days = Array.from({ length: 11 }, (_, index) => new Date(Date.UTC(2026, 11, 28 + index)).toISOString().slice(0, 10));
    expect(days.filter((day) => occurrencesOn(stored, day).length)).toEqual(expected);
  });

  it.each([
    ['2026-03-31', ['2026-03-31', '2026-05-31']],
    ['2026-03-05', ['2026-02-05', '2026-03-05', '2026-04-05', '2026-05-05']],
  ])('moves a monthly one to the chosen day: %s', async (date, expected) => {
    const monthly: Task = { ...series, date: '2026-02-20', repeat: { unit: 'month', every: 1, days: null, until: null } };
    const stored = await saveAll(monthly, '2026-03-20', { date });
    const days = Array.from({ length: 120 }, (_, index) => new Date(Date.UTC(2026, 1, 1 + index)).toISOString().slice(0, 10));
    expect(days.filter((day) => occurrencesOn(stored, day).length)).toEqual(expected);
  });

  it('keeps the reminder when edited from an occurrence without a time', async () => {
    const changed = { ...series, changes: { '2026-12-28': { start: null, end: null } } };
    expect(await saveAll(changed, '2026-12-28', { title: 'Lab' })).toMatchObject({ title: 'Lab', start: 600, remind: true });
  });
});
