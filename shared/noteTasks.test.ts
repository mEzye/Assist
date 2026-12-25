import { describe, expect, it } from 'vitest';
import { carryRewrites, parseNoteLines, readLine, settleIds, stampLine, writeLine } from './noteTasks';

const today = '2026-12-25';
const read = (line: string) => readLine(line, today)!;

describe('checkbox lines', () => {
  it('reads absolute, relative and time-only dates', () => {
    expect(read('- [ ] Lab report @tomorrow 14:00-15:30 ^t-ab12').value).toEqual({ date: '2026-12-26', start: 840, end: 930 });
    expect(read('  1. [x] Здати звіт @Завтра').value).toEqual({ date: '2026-12-26', start: null, end: null });
    expect(read('* [ ] Call @9:30').value).toEqual({ date: today, start: 570, end: null });
    expect(read('- [ ] Buy a cable')).toMatchObject({ title: 'Buy a cable', token: null, value: { date: null } });
  });

  it.each(['@2026-02-30', '@today 25:00', '@today 15:00-14:00', 'me@today', '`@today`'])(
    'keeps %s as title text of an undated task', (text) => {
      expect(read(`- [ ] A ${text}`)).toMatchObject({ title: `A ${text}`, value: { date: null } });
    });

  it('ignores empty checkboxes and fenced code', () => {
    expect(read('- [ ] ').value).toBeNull();
    expect(read('- [ ] @').value).toBeNull();
    expect(parseNoteLines('```\n- [ ] A\n```\n- [ ] B', today).map((line) => line.title)).toEqual(['B']);
  });

  it('stamps an absolute date and the id without touching anything else', () => {
    const line = '  * [ ] Meet @tomorrow 10:00 the client ';
    expect(stampLine(line, read(line), 't-1')).toBe('  * [ ] Meet @2026-12-26 10:00 the client  ^t-1');
  });

  it('reads a time typed behind the id', () => {
    expect(settleIds('- [ ] A @2026-12-26 ^t-1 14:00', today)).toBe('- [ ] A @2026-12-26 14:00 ^t-1');
  });

  it('drops the id of a line that is no longer a task', () => {
    expect(settleIds(' ^t-1\n- a ^t-2\n- [ ] ^t-3\n```\nb ^t-4\n```', today)).toBe('\n- a\n- [ ] ^t-3\n```\nb ^t-4\n```');
  });

  it('rewrites a line from its task', () => {
    const task = { title: 'Gym', date: '2026-12-27', start: 600, end: 660, done: true };
    expect(writeLine('\t- [ ] Gym @2026-12-26 ^t-1', task, 't-1', today)).toBe('\t- [x] Gym @2026-12-27 10:00-11:00 ^t-1');
    expect(writeLine('- [ ] Gym ^t-1', { ...task, done: false }, 't-1', today)).toBe('- [ ] Gym @2026-12-27 10:00-11:00 ^t-1');
    expect(writeLine('- [x] Gym @2026-12-26 ^t-1', { ...task, date: null, start: null, end: null }, 't-1', today)).toBe('- [x] Gym ^t-1');
    expect(writeLine('- [ ] Gym @2026-12-26 ^t-1', { ...task, title: 'Swim' }, 't-1', today)).toBe('- [x] Swim @2026-12-27 10:00-11:00 ^t-1');
  });

  it('carries new ids into text typed during a save', () => {
    const sent = '- [ ] one\r\n- [ ] tw';
    const saved = '- [ ] one ^t-1\r\n- [ ] tw ^t-2';
    expect(carryRewrites(sent, saved, '- [ ] one\r\n- [ ] two\r\n- [ ] ')).toBe('- [ ] one ^t-1\r\n- [ ] two ^t-2\r\n- [ ] ');
  });
});
