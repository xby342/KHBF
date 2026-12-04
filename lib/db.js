import { mkdir, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const databaseUrl = process.env.DATABASE_URL?.trim() ?? '';
let pool;
let local;

async function startLocal() {
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = path.resolve(process.env.DATA_DIR || 'data', 'pglite');
  await mkdir(dir, { recursive: true });
  const db = new PGlite(dir);
  await db.waitReady;
  const hasSpaces = (await db.query("select to_regclass('public.spaces') as t")).rows[0].t;
  const hasLog = (await db.query("select to_regclass('public.schema_migrations') as t")).rows[0].t;
  await db.exec('create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())');
  // Data dirs created before migrations were tracked already contain 001.
  if (hasSpaces && !hasLog) await db.query("insert into schema_migrations (name) values ('001_init.sql') on conflict do nothing");
  const done = new Set((await db.query('select name from schema_migrations')).rows.map(r => r.name));
  const files = (await readdir('migrations').catch(() => [])).filter(f => f.endsWith('.sql')).sort();
  for (const file of files.filter(f => !done.has(f))) {
    await db.transaction(async t => {
      await t.exec(await readFile(`migrations/${file}`, 'utf8'));
      await t.query('insert into schema_migrations (name) values ($1)', [file]);
    });
  }
  return db;
}

export async function withTx(fn) {
  if (databaseUrl !== '') {
    const { default: pg } = await import('pg');
    pool ??= new pg.Pool({ connectionString: databaseUrl, max: 5 });
    const client = await pool.connect();
    try {
      await client.query('begin');
      const out = await fn(async (text, params = []) => (await client.query(text, params)).rows);
      await client.query('commit');
      return out;
    } catch (e) {
      await client.query('rollback').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
  local ??= startLocal().catch(e => { local = undefined; throw e; });
  const db = await local;
  return db.transaction(t => fn(async (text, params = []) => (await t.query(text, params)).rows));
}
