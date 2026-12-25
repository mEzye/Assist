import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const dir = mkdtempSync(join(tmpdir(), 'assist-notes-'));
let store: typeof import('./store');
let notes: typeof import('./noteTasks');

beforeAll(async () => {
  vi.stubEnv('ASSIST_DATA_DIR', dir);
  store = await import('./store');
  notes = await import('./noteTasks');
  await store.init();
}, 60_000);
afterAll(async () => {
  await store.closeStore();
  rmSync(dir, { recursive: true, force: true });
});

const today = '2026-12-25';
let next = 0;
const plan = (body: string, previous = '', tasks: any[] = []) => notes.planSync(body, previous, tasks, today, () => `t-new${++next}`);
const task = (blockId: string, title: string, extra = {}) =>
  ({ id: 'id-' + blockId, blockId, title, date: null, start: null, end: null, done: false, remind: false, ...extra });

describe('planSync', () => {
  const timed = task('t-a', 'Report', { date: '2026-12-26', start: 840, end: 930, remind: true, timed: true });
  const previous = '- [ ] Report @2026-12-26 14:00-15:30 ^t-a\n- [ ] Cable ^t-b';
  const tasks = [timed, task('t-b', 'Cable')];

  it('matches lines that lost their ids by title, then by position', () => {
    const result = plan('- [x] Report @2026-12-26 14:00-15:30\n- [ ] Cable USB\n- [ ] new', previous, tasks);
    expect(result.remove).toEqual([]);
    expect(result.update).toEqual([{ ...timed, done: true }, { ...tasks[1], title: 'Cable USB' }]);
    expect(result.create.map((item) => item.title)).toEqual(['new']);
    expect(result.body).toContain('Report @2026-12-26 14:00-15:30 ^t-a');
  });

  it('gives a copied line a new task and id', () => {
    const result = plan('- [ ] Cable ^t-b\n- [ ] Cable ^t-b', '- [ ] Cable ^t-b', [tasks[1]]);
    expect(result.update).toEqual([]);
    expect(result.create).toHaveLength(1);
    expect(result.body).toBe(`- [ ] Cable ^t-b\n- [ ] Cable ^${result.create[0].blockId}`);
  });

  it('keeps one task while a line gains and loses its date, without restoring a switched-off reminder', () => {
    const dated = plan('- [ ] Cable @tomorrow 14:00 ^t-b', '- [ ] Cable ^t-b', [tasks[1]]);
    expect(dated.update[0]).toMatchObject({ id: 'id-t-b', date: '2026-12-26', start: 840, remind: true });
    const off = { ...dated.update[0], remind: false };
    const undated = plan('- [ ] Cable ^t-b', dated.body, [off]);
    expect(undated.update[0]).toMatchObject({ id: 'id-t-b', date: null, start: null });
    const again = plan('- [ ] Cable @today 9:00 ^t-b', undated.body, undated.update);
    expect(again.update[0]).toMatchObject({ id: 'id-t-b', start: 540, remind: false });
  });

  it('keeps the task of a line that is emptied for retyping', () => {
    const result = plan('- [ ]  ^t-b', '- [ ] Cable ^t-b', [tasks[1]]);
    expect([result.remove, result.update, result.create]).toEqual([[], [], []]);
  });
});

describe('deleting a task', () => {
  it('removes its line and raises the note revision', async () => {
    await store.put('u', 'notes', { id: 'n', body: '# List\n- [ ] A ^t-a\n- [ ] B ^t-b\n', revision: 3 });
    await notes.unlinkTask('u', { noteId: 'n', blockId: 't-a' });
    expect(await store.get('u', 'notes', 'n')).toMatchObject({ body: '# List\n- [ ] B ^t-b\n', revision: 4 });
  });
});

describe('a line that is cut and pasted back', () => {
  it('keeps its task, with the reminder switched off', async () => {
    const note = { id: 'cut', boardId: 'b', body: '- [ ] Call @2099-01-01 9:00', revision: 1 };
    const save = async (body: string, previous?: any) => {
      const sync = await notes.prepareNote('u', { ...note, body }, previous);
      await sync.apply();
      return { ...note, body: sync.body };
    };
    const mine = async () => (await store.list('u', 'tasks')).filter((item: any) => item.noteId === 'cut');
    const first = await save(note.body);
    const [stored] = await mine();
    await store.put('u', 'tasks', { ...stored, remind: false });
    const without = await save('', first);
    expect(await mine()).toEqual([]);
    await save('Plan\n' + first.body, without);
    expect(await mine()).toEqual([{ ...stored, remind: false }]);
  });
});

describe('a line tied to an event', () => {
  const sync = task('t-e', 'Sync', { date: '2026-12-29', start: 600, end: 660 });
  const read = (body: string) => notes.readTies(body, [sync], today, 0);

  it('changes nothing but the tie: not the indentation, inline code or the text after it', () => {
    expect(read('\t- [ ] Run `a  b` @before Sync, soon').body).toBe('\t- [ ] Run `a  b` @2026-12-29, soon');
    expect(read('- [ ] Mail @2026-12-26 9:00 @after sync ^t-a').body).toBe('- [ ] Mail @2026-12-29 11:00 ^t-a');
    expect(read('- [ ] `@before Sync` is code').ties.size).toBe(0);
  });

  it('keeps its words until it has a name, and no task is made of them', () => {
    const body = '- [ ] @before Sync 2026-12-29';
    const unnamed = read(body);
    expect(notes.planSync(unnamed.body, '', [], today, () => 't-n', unnamed.ties)).toMatchObject({ body, create: [] });
    const named = read(body + ' Slides');
    expect(notes.planSync(named.body, body, [], today, () => 't-n', named.ties).create)
      .toMatchObject([{ title: 'Slides', date: '2026-12-29', tie: { taskId: sync.id, when: 'before' } }]);
  });

  it('links to an event of the same save, moves with it and keeps its date when it is gone', async () => {
    const { settleTies } = await import('./ties');
    const mine = async () => (await store.list('v', 'tasks')) as any[];
    const line = async () => (await store.get('v', 'notes', 'n')).body.split('\n')[1];
    const save = async (body: string) => {
      const before = await mine();
      const old = await store.get('v', 'notes', 'n');
      const note = { id: 'n', boardId: 'b', title: 'N', body, revision: (old?.revision ?? 0) + 1 };
      const sync = await notes.prepareNote('v', note, old ?? undefined);
      await store.put('v', 'notes', { ...note, body: sync.body });
      await sync.apply();
      await settleTies('v', before);
      return (await store.get('v', 'notes', 'n')).body as string;
    };
    let body = await save('- [ ] Demo @2099-03-02 10:00-11:00\n- [ ] Slides @до demo');
    expect(await line()).toMatch(/^- \[ \] Slides @2099-03-02 \^t-/);
    body = await save(body.replace('Demo @2099-03-02', 'Demo @2099-03-05'));
    expect(await line()).toContain('Slides @2099-03-05 ^t-');
    await save(body.split('\n')[1]);
    expect(await mine()).toMatchObject([{ title: 'Slides', date: '2099-03-05', tie: { when: 'before', gone: 'Demo' } }]);
  });
});
