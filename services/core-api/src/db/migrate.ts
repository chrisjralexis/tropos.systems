// Applies the SQL files of database/migrations in order, once, and refuses a file that changed after it was applied.
import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import type { Db } from './db';

// Source (src/db/) and bundled (dist/) layouts differ; MIGRATIONS_DIR overrides both.
const candidates = [process.env.MIGRATIONS_DIR, fileURLToPath(new URL('../../../../database/migrations/', import.meta.url)), fileURLToPath(new URL('../../../database/migrations/', import.meta.url))].filter((x): x is string => !!x);
export const MIGRATIONS_DIR = candidates.find((d) => existsSync(d)) ?? candidates[0]!;

export class MigrationDriftError extends Error {}

/**
 * Apply pending migrations. Each file's SHA-256 is recorded; an applied file whose content has since changed is
 * "drift" (a migration must never be edited after it ran anywhere). Drift fails outside development/test.
 */
/** Advisory-lock key serialising migrations across replicas and the migrate job. */
export const MIGRATION_LOCK = 727_001;

export async function migrate(db: Db, dir = MIGRATIONS_DIR, opts: { onDrift?: 'error' | 'warn' } = {}): Promise<string[]> {
  return db.withLock(MIGRATION_LOCK, () => migrateLocked(db, dir, opts));
}

async function migrateLocked(db: Db, dir: string, opts: { onDrift?: 'error' | 'warn' }): Promise<string[]> {
  const onDrift = opts.onDrift ?? (['development', 'test', 'demo'].includes(process.env.TROPOS_ENV ?? 'development') ? 'warn' : 'error');
  // C.9V VG-04: when the schema is already current, verify it WITHOUT any DDL, so a command run as the runtime login (which
  // may not create or alter anything) succeeds against an up-to-date database and fails clearly against an outdated one.
  const files0 = (await readdir(dir)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  if (await upToDate(db, dir, files0, onDrift)) return [];
  await db.exec(`CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
  await db.exec(`ALTER TABLE schema_migrations ADD COLUMN IF NOT EXISTS checksum TEXT`);
  const done = new Map((await db.query<{ name: string; checksum: string | null }>('SELECT name, checksum FROM schema_migrations')).rows.map((r) => [r.name, r.checksum]));
  const files = (await readdir(dir)).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  const applied: string[] = [];
  const drift: string[] = [];
  for (const f of files) {
    const sql = await readFile(path.join(dir, f), 'utf8');
    const sum = createHash('sha256').update(sql).digest('hex');
    if (done.has(f)) {
      const prev = done.get(f);
      if (prev == null) await db.query('UPDATE schema_migrations SET checksum=$2 WHERE name=$1', [f, sum]); // first run after upgrade: adopt
      else if (prev !== sum) drift.push(f);
      continue;
    }
    // File names are validated by the regex above, and the checksum is hex, so inlining is safe.
    await db.script(`${sql}\n;INSERT INTO schema_migrations(name, checksum) VALUES ('${f}', '${sum}');`);
    applied.push(f);
  }
  if (drift.length) {
    const msg = `applied migration(s) changed on disk: ${drift.join(', ')} — restore the original file and add a new migration instead`;
    if (onDrift === 'error') throw new MigrationDriftError(msg);
    console.warn(`[migrate] WARNING ${msg}`);
  }
  // The login role must be able to SET ROLE tropos_app (no-op for superusers).
  try { await db.exec('GRANT tropos_app TO CURRENT_USER'); } catch { /* already a member or not permitted — documented in database/README.md */ }
  return applied;
}

/** True when every migration file is recorded with a matching checksum (drift handled as usual). Read-only. */
async function upToDate(db: Db, dir: string, files: string[], onDrift: 'error' | 'warn'): Promise<boolean> {
  const has = (await db.query<{ ok: boolean }>(`SELECT to_regclass('public.schema_migrations') IS NOT NULL
    AND EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'schema_migrations' AND column_name = 'checksum') AS ok`)).rows[0]?.ok;
  if (!has) return false;
  const done = new Map((await db.query<{ name: string; checksum: string | null }>('SELECT name, checksum FROM schema_migrations')).rows.map((r) => [r.name, r.checksum]));
  const drift: string[] = [];
  for (const f of files) {
    if (!done.has(f) || done.get(f) == null) return false;
    const sum = createHash('sha256').update(await readFile(path.join(dir, f), 'utf8')).digest('hex');
    if (done.get(f) !== sum) drift.push(f);
  }
  if (drift.length) {
    const msg = `applied migration(s) changed on disk: ${drift.join(', ')} — restore the original file and add a new migration instead`;
    if (onDrift === 'error') throw new MigrationDriftError(msg);
    console.warn(`[migrate] WARNING ${msg}`);
  }
  return true;
}
