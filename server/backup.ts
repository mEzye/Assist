// A daily copy of the local data: a folder per day beside the data folder, and the way back.
// Rows are copied as they lie in the database, sealed, so a copy is useless without its `app-secret` and holds it too.
import { constants } from 'node:fs';
import { access, copyFile, link, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { db, init, localData, transaction } from './store.js';
import { mediaRoot } from './media.js';
import { pushKeysFile } from './pushKeys.js';

const tables = {
  users: ['id', 'subject', 'data'],
  sessions: ['id', 'user_id', 'expires'],
  records: ['id', 'user_id', 'kind', 'data'],
  pair_codes: ['code', 'user_id', 'board_id', 'expires'],
  devices: ['token', 'user_id', 'board_id'],
};
type Rows = Record<string, Record<string, unknown>[]>;
const rowsFile = 'database.json';
const keptDays = 14;
const dayName = /^\d{4}-\d{2}-\d{2}$/;

const exists = (path: string) => access(path, constants.F_OK).then(() => true, () => false);
const days = async (folder: string) => (await readdir(folder)).filter((name) => dayName.test(name)).sort();

/** Pictures never change once written, so one that the last copy has is linked and takes no more space. */
async function copyMedia(from: string, to: string, last?: string) {
  if (!(await exists(from))) return;
  for (const owner of await readdir(from, { withFileTypes: true })) {
    if (!owner.isDirectory()) continue;
    await mkdir(join(to, owner.name), { recursive: true });
    for (const file of await readdir(join(from, owner.name))) {
      const target = join(to, owner.name, file);
      const linked = last && await link(join(last, owner.name, file), target).then(() => true, () => false);
      if (!linked) await copyFile(join(from, owner.name, file), target);
    }
  }
}

async function copyIfThere(from: string, to: string) {
  if (await exists(from)) await copyFile(from, to);
}

/** Makes the copy named `day`, unless there is one, and drops the oldest. */
export async function backUp(folder: string, day: string) {
  await mkdir(folder, { recursive: true });
  const target = join(folder, day);
  if (!localData || await exists(target)) return;
  const last = (await days(folder)).at(-1);
  // The name of a day is given only to a complete copy.
  const partial = join(folder, 'partial');
  await rm(partial, { recursive: true, force: true });
  await mkdir(partial);
  const rows: Rows = {};
  await transaction(async (tx) => {
    for (const [table, columns] of Object.entries(tables))
      rows[table] = (await tx.query(`SELECT ${columns.join(',')} FROM ${table}`)).rows;
  });
  await writeFile(join(partial, rowsFile), JSON.stringify(rows), { mode: 0o600 });
  for (const file of ['app-secret', pushKeysFile]) await copyIfThere(join(localData, file), join(partial, file));
  await copyMedia(mediaRoot, join(partial, 'media'), last && join(folder, last, 'media'));
  await rename(partial, target);
  for (const old of (await days(folder)).slice(0, -keptDays)) await rm(join(folder, old), { recursive: true, force: true });
}

/** Puts the rows of a copy into an empty database. The files are already in place, see `restore.ts`. */
export async function restoreRows(copy: string) {
  const rows: Rows = JSON.parse(await readFile(join(copy, rowsFile), 'utf8'));
  await init();
  await transaction(async (tx) => {
    for (const [table, columns] of Object.entries(tables))
      for (const row of rows[table])
        await tx.query(
          `INSERT INTO ${table} (${columns.join(',')}) VALUES (${columns.map((_, index) => '$' + (index + 1)).join(',')})`,
          columns.map((column) => row[column]),
        );
  });
}

export function startBackups() {
  // A hosted server has its own database and its own copies.
  if (!localData || process.env.ASSIST_BACKUP_DIR === 'off') return;
  const folder = resolve(process.env.ASSIST_BACKUP_DIR || localData + '-backup');
  let running: Promise<void> | undefined;
  const tick = () => {
    running ??= backUp(folder, new Date().toLocaleDateString('sv-SE'))
      .catch((error) => console.error('Daily copy failed:', error))
      .finally(() => { running = undefined; });
  };
  tick();
  setInterval(tick, 3600_000).unref();
}
