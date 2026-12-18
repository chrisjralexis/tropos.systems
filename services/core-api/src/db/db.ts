// Database access: a single interface over node-postgres (staging/prod) and
// PGlite (embedded Postgres for local dev, Replit demos and tests).
//
// Every request-scoped query runs through `tx(ctx, fn)`, which switches to the
// non-owner role `tropos_app` and sets the tenant/user GUCs that row-level
// security policies read (database/migrations/0005_rls.sql).

import type { Config } from '../config';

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

export async function openDb(cfg: Pick<Config, 'DATABASE_URL' | 'PGLITE_DIR'> & Partial<Pick<Config, 'DB_POOL_MAX' | 'DB_STATEMENT_TIMEOUT_MS'>>): Promise<Db> {
  if (cfg.DATABASE_URL) {
    const pg = await import('pg');
    // Bounded pool; a statement timeout stops one runaway query from holding a connection indefinitely.
    const pool = new pg.default.Pool({ connectionString: cfg.DATABASE_URL, max: cfg.DB_POOL_MAX ?? 10, connectionTimeoutMillis: 10_000, idleTimeoutMillis: 30_000,
      statement_timeout: cfg.DB_STATEMENT_TIMEOUT_MS ?? 30_000, application_name: 'tropos-core' });
    pool.on('error', (e) => console.error(JSON.stringify({ level: 'error', msg: 'idle database connection error', error: e.message })));
    const run = async <T>(ctx: DbContext | null, fn: (q: Queryable) => Promise<T>) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        if (ctx) await applyContext(client as unknown as Queryable, ctx);
        const out = await fn(client as unknown as Queryable);
        await client.query('COMMIT');
        return out;
      } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    };
    return {
      kind: 'pg',
      query: (sql, params) => pool.query(sql, params as unknown[]) as never,
      sys: (fn) => run(null, fn),
      tx: (ctx, fn) => run(ctx, fn),
      exec: async (sql) => { await pool.query(sql); },
      script: async (sql) => { await run(null, async (q) => { await q.query(sql); }); },
      close: () => pool.end(),
      withLock: async (key, fn) => {
        const client = await pool.connect();
        try {
          await client.query('SELECT pg_advisory_lock($1)', [key]);
          try { return await fn(); } finally { await client.query('SELECT pg_advisory_unlock($1)', [key]).catch(() => {}); }
        } finally { client.release(); }
      },
    };
  }
  const { PGlite } = await import('@electric-sql/pglite');
  const lite = cfg.PGLITE_DIR ? new PGlite(cfg.PGLITE_DIR) : new PGlite();
  await lite.waitReady;
  const run = <T>(ctx: DbContext | null, fn: (q: Queryable) => Promise<T>) =>
    lite.transaction(async (t) => {
      const q: Queryable = { query: (sql, params) => t.query(sql, params) as never };
      if (ctx) await applyContext(q, ctx);
      return fn(q);
    });
  return {
    kind: 'pglite',
    query: (sql, params) => lite.query(sql, params) as never,
    sys: (fn) => run(null, fn),
    tx: (ctx, fn) => run(ctx, fn),
    exec: async (sql) => { await lite.exec(sql); },
    script: async (sql) => { await lite.transaction(async (t) => { await t.exec(sql); }); },
    close: () => lite.close(),
    withLock: (_key, fn) => fn(),
  };
}
