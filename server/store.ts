import pg from 'pg';
import { isLang, message } from './messages.js';
import { PGlite } from '@electric-sql/pglite';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
  randomUUID,
} from 'node:crypto';

const databaseUrl = process.env.DATABASE_URL;
const production = process.env.NODE_ENV === 'production';
const dataFolder = resolve(process.env.ASSIST_DATA_DIR || '.data');
/** The folder of the local database; missing on a server with its own PostgreSQL. */
export const localData = databaseUrl ? undefined : dataFolder;
if (production && !databaseUrl) throw new Error('DATABASE_URL is required in production');
if (production && (process.env.APP_SECRET?.length ?? 0) < 32)
  throw new Error('APP_SECRET must be at least 32 characters');

function localSecret() {
  mkdirSync(dataFolder, { recursive: true });
  const path = resolve(dataFolder, 'app-secret');
  try {
    writeFileSync(path, randomBytes(32).toString('base64url'), { flag: 'wx', mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  const value = readFileSync(path, 'utf8').trim();
  if (value.length < 32) throw new Error('The local app secret file is incomplete');
  return value;
}

const secret = process.env.APP_SECRET || (databaseUrl ? 'development-only-change-me' : localSecret());
const key = createHash('sha256').update(secret).digest();
export function seal(value: unknown) {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(value)), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString('base64url');
}
export function open<T = any>(value: string): T {
  const b = Buffer.from(value, 'base64url');
  const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return JSON.parse(
    Buffer.concat([d.update(b.subarray(28)), d.final()]).toString(),
  );
}
type Database = { query(sql: string, values?: any[]): Promise<{ rows: any[] }> };
const pool = databaseUrl ? new pg.Pool({ connectionString: databaseUrl }) : undefined;
const local = localData ? new PGlite(resolve(localData, 'postgres')) : undefined;
// Local PGlite only: remember whether anything was written since the last CHECKPOINT.
let dirty = false;
const writes = (sql: string) => !/^\s*(select|show|explain)\b/i.test(sql);
export const db: Database = pool ?? {
  query(sql, values) {
    if (writes(sql)) dirty = true;
    return local!.query(sql, values);
  },
};

// A periodic CHECKPOINT keeps a recent valid checkpoint record on disk, so after a hard kill
// Postgres recovers from the WAL instead of failing to find a checkpoint.
async function checkpoint(force = false) {
  if (!local || local.closed || (!dirty && !force)) return;
  dirty = false;
  try {
    await local.query('CHECKPOINT');
  } catch (error) {
    dirty = true;
    console.error('CHECKPOINT failed', error);
  }
}
let checkpointTimer: NodeJS.Timeout | undefined;

let closing: Promise<void> | undefined;
/** Checkpoints and closes the database. Safe to call more than once. */
export function closeStore() {
  closing ??= (async () => {
    clearInterval(checkpointTimer);
    if (local) {
      await checkpoint(true);
      await local.close();
    } else await pool?.end();
  })();
  return closing;
}

export async function transaction<T>(work: (db: Database) => Promise<T>) {
  if (local) {
    dirty = true;
    return local.transaction(work);
  }
  const client = await pool!.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
export const id = () => randomUUID();
// Older databases made records.id the sole primary key, so ids were global across users.
// Swap it for (user_id, kind, id) in place; a no-op once the key already has three columns.
export async function migrateRecordsKey() {
  await transaction(async (tx) => {
    await tx.query('LOCK TABLE records IN ACCESS EXCLUSIVE MODE');
    const pk = await tx.query(
      `SELECT conname FROM pg_constraint WHERE conrelid='records'::regclass AND contype='p' AND array_length(conkey,1)<>3`,
    );
    for (const row of pk.rows) {
      await tx.query(
        `ALTER TABLE records DROP CONSTRAINT "${String(row.conname).replace(/"/g, '""')}", ADD PRIMARY KEY (user_id, kind, id)`,
      );
    }
  });
}
export async function init() {
  await db.query(
    `CREATE TABLE IF NOT EXISTS users (id TEXT PRIMARY KEY, subject TEXT UNIQUE NOT NULL, data TEXT NOT NULL)`,
  );
  await db.query(
    `CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires BIGINT NOT NULL)`,
  );
  await db.query(
    `CREATE TABLE IF NOT EXISTS records (id TEXT NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL, PRIMARY KEY (user_id, kind, id))`,
  );
  await migrateRecordsKey();
  await db.query(
    `CREATE INDEX IF NOT EXISTS records_owner ON records (user_id, kind)`,
  );
  await db.query(
    `CREATE TABLE IF NOT EXISTS pair_codes (code TEXT PRIMARY KEY, user_id TEXT NOT NULL, board_id TEXT NOT NULL, expires BIGINT NOT NULL)`,
  );
  await db.query(
    `CREATE TABLE IF NOT EXISTS devices (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, board_id TEXT NOT NULL)`,
  );
  if (local) {
    await checkpoint(true);
    checkpointTimer = setInterval(() => void checkpoint(), 30_000);
    checkpointTimer.unref();
  }
}
export async function userById(uid: string) {
  const r = await db.query('SELECT * FROM users WHERE id=$1', [uid]);
  return r.rows[0] ? { id: uid, ...open<any>(r.rows[0].data) } : null;
}
export async function saveUser(uid: string, data: any) {
  const { id: _, ...rest } = data;
  await db.query('UPDATE users SET data=$1 WHERE id=$2', [seal(rest), uid]);
}
export async function list(uid: string, kind: string) {
  const r = await db.query(
    'SELECT id,data FROM records WHERE user_id=$1 AND kind=$2',
    [uid, kind],
  );
  return r.rows.map((x: any) => ({ id: x.id, ...open<any>(x.data) }));
}
export async function get(uid: string, kind: string, rid: string) {
  const r = await db.query(
    'SELECT data FROM records WHERE user_id=$1 AND kind=$2 AND id=$3',
    [uid, kind, rid],
  );
  return r.rows[0] ? { id: rid, ...open<any>(r.rows[0].data) } : null;
}
export async function put(uid: string, kind: string, value: any) {
  const { id: rid, ...data } = value;
  const current = await get(uid, kind, rid);
  if (current)
    await db.query(
      'UPDATE records SET data=$1 WHERE user_id=$2 AND kind=$3 AND id=$4',
      [seal(data), uid, kind, rid],
    );
  else
    await db.query(
      'INSERT INTO records (id,user_id,kind,data) VALUES ($1,$2,$3,$4)',
      [rid, uid, kind, seal(data)],
    );
  return value;
}
export async function remove(uid: string, kind: string, rid: string) {
  await db.query('DELETE FROM records WHERE user_id=$1 AND kind=$2 AND id=$3', [
    uid,
    kind,
    rid,
  ]);
}
export async function userBySubject(subject: string) {
  const r = await db.query('SELECT id,data FROM users WHERE subject=$1', [subject]);
  return r.rows[0] ? { id: r.rows[0].id, ...open<any>(r.rows[0].data) } : null;
}
export async function createUser(subject: string, profile: Record<string, unknown>) {
  const uid = id();
  const data = { ...profile, timeZone: 'UTC' };
  return transaction(async (tx) => {
    const result = await tx.query(
      'INSERT INTO users (id,subject,data) VALUES ($1,$2,$3) ON CONFLICT (subject) DO NOTHING RETURNING id',
      [uid, subject, seal(data)],
    );
    if (!result.rows.length) return null;
    await tx.query('INSERT INTO records (id,user_id,kind,data) VALUES ($1,$2,$3,$4)', [
      id(), uid, 'boards', seal({ title: message(isLang(profile.lang) ? profile.lang : 'en', 'defaultBoard'), color: '#7c8cf8' }),
    ]);
    return { ...data, id: uid };
  });
}
export async function ensureUser(subject: string, profile: Record<string, unknown>) {
  return await userBySubject(subject) ?? await createUser(subject, profile) ?? await userBySubject(subject);
}
// Compare the exact encrypted value so concurrent changes cannot be silently overwritten.
export async function comparePut(
  uid: string,
  kind: string,
  rid: string,
  old: any,
  next: any,
) {
  const row = await db.query(
    'SELECT data FROM records WHERE user_id=$1 AND kind=$2 AND id=$3',
    [uid, kind, rid],
  );
  if (!row.rows[0]) return false;
  const current = { id: rid, ...open<any>(row.rows[0].data) };
  if (JSON.stringify(current) !== JSON.stringify(old)) return false;
  const { id: _, ...data } = next;
  const r = await db.query(
    'UPDATE records SET data=$1 WHERE user_id=$2 AND kind=$3 AND id=$4 AND data=$5 RETURNING id',
    [seal(data), uid, kind, rid, row.rows[0].data],
  );
  return !!r.rows.length;
}
export async function compareRemove(
  uid: string,
  kind: string,
  rid: string,
  old: any,
) {
  const row = await db.query(
    'SELECT data FROM records WHERE user_id=$1 AND kind=$2 AND id=$3',
    [uid, kind, rid],
  );
  if (
    !row.rows[0] ||
    JSON.stringify({ id: rid, ...open<any>(row.rows[0].data) }) !==
      JSON.stringify(old)
  )
    return false;
  const r = await db.query(
    'DELETE FROM records WHERE user_id=$1 AND kind=$2 AND id=$3 AND data=$4 RETURNING id',
    [uid, kind, rid, row.rows[0].data],
  );
  return !!r.rows.length;
}
