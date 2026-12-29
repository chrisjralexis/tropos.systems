// Database access: a single interface over node-postgres (staging/prod) and
// PGlite (embedded Postgres for local dev, Replit demos and tests).
//
// Every request-scoped query runs through `tx(ctx, fn)`, which switches to the
// non-owner role `tropos_app` and sets the tenant/user GUCs that row-level
// security policies read (database/migrations/0005_rls.sql).

import type { PoolConfig } from 'pg';
import type { Config } from '../config';
import { PartAway } from '../http/errors';

/** The connection failed, not the statement. Codes of the network and of a PostgreSQL that starts, stops or is full. */
const AWAY = new Set(['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH', 'ENETUNREACH', 'ETIMEDOUT', 'EPIPE', '57P01', '57P02', '57P03', '53300']);
const isAway = (e: unknown) => AWAY.has((e as { code?: string })?.code ?? '') || /^(Query read timeout|timeout exceeded when trying to connect|Connection terminated)/.test((e as Error)?.message ?? '');
const said = (e: unknown) => (isAway(e) ? new PartAway('database', (e as { code?: string }).code ?? (e as Error).message, e) : e);

const ONE_MOMENT = 'ISOLATION LEVEL REPEATABLE READ READ ONLY';

export interface Queryable {
  query<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<{ rows: T[] }>;
}

export interface DbContext {
  /** Tenant ids visible to the caller, or '*' for platform scope. Empty = public only. */
  tenantIds: string[] | '*';
  userId: string | null;
  /** C.9F.1: installations covered by a delegation in force for the caller's own field roles (computed server-side per
   *  request; read by tropos_delegated() in RLS). Never taken from the client. */
  delegatedSites?: string[];
}

export interface Db extends Queryable {
  kind: 'pg' | 'pglite';
  /** Privileged transaction (migrations, auth lookup, adapter/system events). */
  sys<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  /** RLS-scoped transaction for request handling. */
  tx<T>(ctx: DbContext, fn: (q: Queryable) => Promise<T>): Promise<T>;
  /** As tx, but read only and as of one moment: every query sees the database as it was at the first one, whatever others write meanwhile (C.11B). null: as sys. */
  snapshot<T>(ctx: DbContext | null, fn: (q: Queryable) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  /** Run a multi-statement SQL script atomically (migrations). */
  script(sql: string): Promise<void>;
  close(): Promise<void>;
  /** Run fn while holding a cluster-wide advisory lock (PostgreSQL); a no-op lock on PGlite (single process). */
  withLock<T>(key: number, fn: () => Promise<T>): Promise<T>;
}

async function applyContext(q: Queryable, ctx: DbContext) {
  await q.query('SET LOCAL ROLE tropos_app');
  const tenants = ctx.tenantIds === '*' ? '*' : ctx.tenantIds.join(',');
  await q.query("SELECT set_config('app.tenant_ids', $1, true), set_config('app.user_id', $2, true), set_config('app.delegated_sites', $3, true)",
    [tenants, ctx.userId ?? '', (ctx.delegatedSites ?? []).join(',')]);
}

/**
 * A calendar day and a wall time without a zone are read the same on every computer (C.11I). Both drivers made a Date of them in the time zone
 * of the process: on a computer in Grenada the hour 00:00 of a chart became 04:00 and a trial of 30 days had 31, and east of Greenwich a day
 * became the one before. The tests ran in UTC, where nothing of this shows. They are read as if in UTC, which the rest of Tropos expects
 * (`toISOString().slice(0, 10)`). An instant (timestamptz) names its zone and is not affected.
 */
const DATE = 1082, TIMESTAMP = 1114;
export const readDay = (v: string) => (/^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(`${v}T00:00:00Z`) : v);
export const readWallTime = (v: string) => (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/.test(v) ? new Date(`${v.replace(' ', 'T')}Z`) : v);

export async function openDb(cfg: Pick<Config, 'DATABASE_URL' | 'PGLITE_DIR'> & Partial<Pick<Config, 'DB_POOL_MAX' | 'DB_STATEMENT_TIMEOUT_MS'>>): Promise<Db> {
  if (cfg.DATABASE_URL) {
    const pg = await import('pg');
    pg.default.defaults.parseInputDatesAsUTC = true; // the same on the way in: a day that was read and is written again stays that day
    // Bounded pool; a statement timeout stops one runaway query from holding a connection indefinitely.
    // The server enforces that timeout only while it answers. When the network is gone the client has to stop waiting itself, a little
    // later; before C.10.8 it waited for as long as the operating system did, and ten such requests used up the pool.
    const statementMs = cfg.DB_STATEMENT_TIMEOUT_MS ?? 30_000;
    const pool = new pg.default.Pool({ connectionString: cfg.DATABASE_URL, max: cfg.DB_POOL_MAX ?? 10, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000,
      statement_timeout: statementMs, query_timeout: statementMs + 5_000, keepAlive: true, keepAliveInitialDelayMillis: 30_000, application_name: 'tropos-core',
      types: { getTypeParser: ((oid: number, format?: 'text' | 'binary') => (oid === DATE ? readDay : oid === TIMESTAMP ? readWallTime : pg.default.types.getTypeParser(oid, format))) as never },
      // SQL that turns an instant into a day, or a day into an instant, without naming a zone means UTC, whatever the server is set to.
      onConnect: async (client: { query(sql: string): Promise<unknown> }) => { await client.query(`SET TIME ZONE 'UTC'`); } } as PoolConfig);
    const connect = () => pool.connect().catch((e) => { throw said(e); });
    pool.on('error', (e) => console.error(JSON.stringify({ level: 'error', msg: 'idle database connection error', error: e.message })));
    const run = async <T>(ctx: DbContext | null, fn: (q: Queryable) => Promise<T>, begin = 'BEGIN') => {
      const client = await connect(); let broken = false;
      try {
        await client.query(begin);
        if (ctx) await applyContext(client as unknown as Queryable, ctx);
        const out = await fn(client as unknown as Queryable);
        await client.query('COMMIT');
        return out;
      } catch (e) {
        // Nothing can be rolled back over a connection that no longer answers: the server does it when it notices. Such a connection
        // is thrown away, never given to the next request.
        if (isAway(e)) broken = true; else await client.query('ROLLBACK').catch(() => { broken = true; });
        throw said(e);
      } finally {
        client.release(broken);
      }
    };
    return {
      kind: 'pg',
      query: (sql, params) => pool.query(sql, params as unknown[]).catch((e: unknown) => { throw said(e); }) as never,
      sys: (fn) => run(null, fn),
      tx: (ctx, fn) => run(ctx, fn),
      snapshot: (ctx, fn) => run(ctx, fn, `BEGIN ${ONE_MOMENT}`),
      exec: async (sql) => { await pool.query(sql); },
      script: async (sql) => { await run(null, async (q) => { await q.query(sql); }); },
      close: () => pool.end(),
      withLock: async (key, fn) => {
        const client = await connect();
        try {
          await client.query('SELECT pg_advisory_lock($1)', [key]);
          try { return await fn(); } finally { await client.query('SELECT pg_advisory_unlock($1)', [key]).catch(() => {}); }
        } finally { client.release(); }
      },
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const lite = new PGlite({ ...(cfg.PGLITE_DIR ? { dataDir: cfg.PGLITE_DIR } : {}), parsers: { [DATE]: readDay, [TIMESTAMP]: readWallTime } });
  await lite.waitReady;
  await lite.query(`SET TIME ZONE 'UTC'`);
  const run = <T>(ctx: DbContext | null, fn: (q: Queryable) => Promise<T>, mode?: string) =>
    lite.transaction(async (t) => {
      if (mode) await t.query(`SET TRANSACTION ${mode}`);
      const q: Queryable = { query: (sql, params) => t.query(sql, params) as never };
      if (ctx) await applyContext(q, ctx);
      return fn(q);
    });
  return {
    kind: 'pglite',
    query: (sql, params) => lite.query(sql, params) as never,
    sys: (fn) => run(null, fn),
    tx: (ctx, fn) => run(ctx, fn),
    snapshot: (ctx, fn) => run(ctx, fn, ONE_MOMENT),
    exec: async (sql) => { await lite.exec(sql); },
    script: async (sql) => { await lite.transaction(async (t) => { await t.exec(sql); }); },
    close: () => lite.close(),
    withLock: (_key, fn) => fn(),
  };
}
