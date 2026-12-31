// `npm run restore -- <folder of a day>`: makes a new data folder out of a daily copy. Never writes over existing data.
import { cp, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const copy = resolve(process.argv[2] ?? '');
const target = resolve(process.env.ASSIST_DATA_DIR || '.data');
function stop(text: string): never {
  console.error(text);
  process.exit(1);
}
if (!process.argv[2] || !existsSync(join(copy, 'database.json')))
  stop('Name the folder of a day, for example: npm run restore -- .data-backup/2026-12-31');
if (existsSync(target) && (await readdir(target)).length)
  stop(`${target} is not empty. Stop the server and rename that folder first, then run this again.`);

await mkdir(target, { recursive: true });
// The secret must be there before the store opens: it would make a new one.
await cp(copy, target, { recursive: true, filter: (path) => !path.endsWith('database.json') });
const { restoreRows } = await import('./backup.js');
const { closeStore } = await import('./store.js');
await restoreRows(copy);
await closeStore();
console.log(`Restored into ${target}`);
