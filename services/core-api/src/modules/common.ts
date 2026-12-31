// Shared building blocks for every API module: dependencies (Deps), request helpers, audit, idempotency and
// local-time ranges.
//
// • `requireAuth` / `body` / `queryParams`: authentication and zod validation; validation failures become 400s with
//   field paths, never 500s.
// • `audit`: append-only audit log (who, what, which organisation, correlation id). Called inside the same
//   transaction as the change it records wherever possible, so a rolled-back change leaves no audit row.
// • `idempotent`: claim → execute → record, so a retried money or charger request never runs twice (see below).
// • `createOnce`: the same promise for what is created in this database alone, in one transaction (visits, work orders, service delegations, inspections, findings, plans, schedules, instruments).
// • Local time: reports and "today" are computed in a site's or territory's IANA zone, never the server's; the
//   default is DEFAULT_TIMEZONE (packages/shared). Values are stored in UTC.
import type { Context } from 'hono';
import type { z } from 'zod';
import { createHash, randomUUID } from 'node:crypto';
import type { Config } from '../config';
import type { Db, DbContext, Queryable } from '../db/db';
import type { AuthProvider, Principal } from '../auth/principal';
import type { SessionService } from '../auth/sessions';
import type { AlertSink, ErrorReporter, Logger } from '../obs/log';
import type { JobQueue } from '../services/jobs';
import type { ObjectStore } from '../storage/objects';
import type { ChargingAdapter } from '../integrations/charging/types';
import type { PaymentProvider } from '../integrations/payments/types';
import { ApiError } from '../http/errors';
import { localDate, localPeriod, DEFAULT_TIMEZONE } from '@tropos/shared';

export interface Deps {
  cfg: Config;
  db: Db;
  auth: AuthProvider;
  charging: ChargingAdapter;
  payments: PaymentProvider;
  now: () => Date;
  sessions: SessionService;
  /** Whether this database was restored from a backup and still waits for somebody to accept it. */
  recovery: import('../services/recovery').Recovery;
  log: Logger;
  errors: ErrorReporter;
  alerts: AlertSink;
  jobs: JobQueue;
  objects: ObjectStore;
  scanner: import('../storage/scanner').MalwareScanner;
  /** C.7.3: transactional message provider (log in development and test, off elsewhere until one is chosen). */
  mail: import('../services/messages').MessageProvider;
  /** C.8.6: Tropos Intelligence gateway (AI off unless AI_PROVIDER=mock; external providers not implemented). */
  ai: import('../services/intelligence').Gateway;
  /** The configured AI provider (null when off); tests may replace it. */
  aiProvider: import('../services/intelligence').AiProvider | null;
  /** Engine liveness (updated each tick; read by health checks). */
  heartbeat: { engineAt: Date | null; draining?: boolean };
}

export type Env = { Variables: { principal: Principal | null; cid: string; sessionId: string | null; recovery: import('../services/recovery').RecoveryState | null } };

export function principal(c: Context<Env>): Principal | null { return c.get('principal'); }
export function requireAuth(c: Context<Env>): Principal {
  const p = c.get('principal');
  if (!p) throw new ApiError('unauthenticated', 'sign in required');
  return p;
}

/** Half of an emoji, where a page, a phone or `slice` cut a text in the middle of one, is no character: a JSON column refuses the whole record. It becomes "\uFFFD". */
export const wellFormed = (s: string) => Buffer.from(s, 'utf8').toString('utf8');
/** For the tests only: hears which schema reads the body of which request, so that docs/api/openapi.yaml can be held against it (test/openapi.ts). */
export const reads: { heard?: (method: string, path: string, schema: z.ZodType) => void } = {};
export async function body<S extends z.ZodType>(c: Context<Env>, schema: S): Promise<z.infer<S>> {
  reads.heard?.(c.req.method, c.req.path, schema);
  let raw: unknown;
  try {
    const text = await c.req.text();
    raw = JSON.parse(text, /\\u[dD][89a-fA-F]/.test(text) ? (_k, v: unknown) => (typeof v === 'string' ? wellFormed(v) : v) : undefined);
  } catch { throw new ApiError('bad_request', 'body must be JSON'); }
  const r = schema.safeParse(raw);
  if (!r.success) throw new ApiError('bad_request', 'validation failed', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  return r.data;
}

/** A planned date with a year that nobody can have meant is a slip of the keyboard: a date field takes "0026" for 26 (C.11E). It is said in words that
 *  the screens show as they are. No rule about how far ahead or back somebody plans. */
export function plausibleYear(date: string | null | undefined, what: string): void {
  if (date && (date < '2000' || date >= '2100')) throw new ApiError('bad_request', `check the year of ${what}: ${date}`);
}

/** One value from the address (path or query). A malformed value is the caller's mistake: 400, never an internal error. */
export function arg<S extends z.ZodType>(schema: S, value: unknown): z.infer<S> {
  const r = schema.safeParse(value);
  if (!r.success) throw new ApiError('bad_request', 'invalid value in the address', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  return r.data;
}

export function queryParams<S extends z.ZodType>(c: Context<Env>, schema: S): z.infer<S> {
  const r = schema.safeParse(c.req.query());
  if (!r.success) throw new ApiError('bad_request', 'invalid query', r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })));
  return r.data;
}

/** Keyset pagination. `cursor` is opaque (base64url JSON of the last row's sort key); pages are stable under
 *  inserts and cost the same at any depth. `limit` defaults per endpoint and is capped. */
export function pageParams(c: Context<Env>, def: number, max: number): { limit: number; after: unknown[] | null } {
  const raw = c.req.query('limit');
  const limit = raw == null ? def : Number(raw);
  if (!Number.isInteger(limit) || limit < 1 || limit > max) throw new ApiError('bad_request', `limit must be 1–${max}`);
  const cur = c.req.query('cursor');
  if (!cur) return { limit, after: null };
  try {
    const v = JSON.parse(Buffer.from(cur, 'base64url').toString('utf8'));
    if (Array.isArray(v) && v.length <= 4 && v.every((x) => typeof x === 'string' && x.length <= 80)) return { limit, after: v };
  } catch { /* fall through */ }
  throw new ApiError('bad_request', 'invalid cursor');
}
export const encodeCursor = (key: string[]) => Buffer.from(JSON.stringify(key), 'utf8').toString('base64url');

/** What people decide about, with the column that holds its state. */
type Decided = 'work_orders.state' | 'inspections.status' | 'inspection_findings.status' | 'warranty_claims.status' | 'payment_recon_cases.state' | 'field_sync_operations.resolution';
/**
 * Inside the change: locks the row and makes sure that it still is what was judged before the change began. Of two people at the same
 * moment the first decides, and the second is told what it is now (409); before C.10.7 both were thanked and the later one won.
 */
export async function stillIs(q: Queryable, what: Decided, id: string, was: unknown, key = 'id'): Promise<void> {
  const [table, column] = what.split('.');
  const now = (await q.query<{ now: unknown }>(`SELECT ${column} AS now FROM ${table} WHERE ${key}=$1 FOR UPDATE`, [id])).rows[0]?.now ?? null;
  if (now !== (was ?? null)) throw new ApiError('conflict', `Somebody else was faster: this is ${String(now).replace(/_/g, ' ')} now`, { reason: 'changed_meanwhile', now });
}

/** A list ends at its limit; the query asks for one row more, and `truncated` says that there are others. What is still open is ordered
 *  first, so what is left out is finished (C.10.7). */
export const cut = <T>(rows: T[], limit = 200) => ({ rows: rows.length > limit ? rows.slice(0, limit) : rows, truncated: rows.length > limit });
export const newId = (prefix: string) => `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 20)}`;

export type AuditCategory = 'auth' | 'money' | 'charger' | 'data_access' | 'config' | 'consent' | 'energy' | 'support';

/** Who performed an action: a request principal, or the system (engine, adapters). */
export interface Actor { userId: string | null; role: string | null; cid: string }
export const systemActor = (cid = `sys-${randomUUID()}`): Actor => ({ userId: null, role: 'system', cid });
export function actorOf(c: Context<Env>): Actor {
  const p = c.get('principal');
  return { userId: p?.userId ?? null, role: p?.memberships[0]?.role ?? null, cid: c.get('cid') };
}

/** Audit entries never contain personal data — ids and coded facts only. */
export async function audit(q: Queryable, who: Context<Env> | Actor, e: { tenantId: string | null; action: string; category: AuditCategory; targetType?: string; targetId?: string; detail?: Record<string, unknown>; role?: string }) {
  const a: Actor = 'get' in who ? actorOf(who) : who;
  await q.query(
    `INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, category, target_type, target_id, correlation_id, detail) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [e.tenantId, a.userId, e.role ?? a.role, e.action, e.category, e.targetType ?? null, e.targetId ?? null, a.cid, JSON.stringify(e.detail ?? {})],
  );
}

/**
 * Idempotent mutation: the same (user, route, key) returns the stored response;
 * reusing a key with a different body is a 409.
 */
/** A claimed key with no outcome after this long belongs to an attempt that never finished (process ended).
 *  Its side effects are unknown, so it is NOT re-executed automatically; the client must check and use a new key. */
export const IDEMPOTENCY_ABANDONED_MS = 10 * 60_000;

/**
 * Run a mutation at most once per (user, route, key), across concurrent requests and API instances.
 * Claim → execute → record:
 *  1. The key is claimed with an INSERT (primary key user_id, route, key). Only one request can claim it.
 *  2. A concurrent duplicate sees the claim: same payload → 409 request_in_progress (retry shortly);
 *     different payload → 409 key reused. A completed claim replays the stored response.
 *  3. If the mutation throws, the claim is marked failed and the same key may be used again (the mutation's own
 *     guards — database constraints, conditional updates — decide whether anything had already happened).
 * This does not make an external provider call exactly-once; it prevents Tropos itself from repeating it.
 */
export async function idempotent<T>(deps: Deps, p: Principal, route: string, key: string, payload: unknown, fn: () => Promise<{ status: number; body: T }>): Promise<{ status: number; body: T; replayed: boolean }> {
  const hash = createHash('sha256').update(JSON.stringify(payload)).digest('hex');
  const ctx = { tenantIds: [] as string[], userId: p.userId };
  const claimed = (await deps.db.tx(ctx, (q) => q.query<{ key: string }>(
    `INSERT INTO idempotency_keys (key,user_id,route,request_hash,state,updated_at) VALUES ($1,$2,$3,$4,'pending',now())
     ON CONFLICT (user_id, route, key) DO UPDATE SET state='pending', request_hash=EXCLUDED.request_hash, response=NULL, status_code=NULL, updated_at=now()
       WHERE idempotency_keys.state='failed'
     RETURNING key`, [key, p.userId, route, hash]))).rows.length > 0;
  if (!claimed) {
    const row = (await deps.db.tx(ctx, (q) => q.query<{ request_hash: string; response: T; status_code: number; state: string; updated_at: string }>(
      'SELECT request_hash, response, status_code, state, updated_at FROM idempotency_keys WHERE user_id=$1 AND route=$2 AND key=$3', [p.userId, route, key]))).rows[0];
    if (!row) throw new ApiError('conflict', 'request in progress; retry shortly', { reason: 'request_in_progress' });
    if (row.request_hash !== hash) throw new ApiError('conflict', 'idempotency key reused with a different request', { reason: 'key_reused' });
    if (row.state === 'pending') {
      const abandoned = deps.now().getTime() - new Date(row.updated_at).getTime() > IDEMPOTENCY_ABANDONED_MS;
      throw new ApiError('conflict', abandoned ? 'an earlier attempt with this key did not finish; check the outcome, then use a new key' : 'request in progress; retry shortly',
        { reason: abandoned ? 'previous_attempt_unknown' : 'request_in_progress' });
    }
    return { status: row.status_code, body: row.response, replayed: true };
  }
  let out: { status: number; body: T };
  try {
    out = await fn();
  } catch (e) {
    // An external side effect whose outcome is unknown keeps the claim: the same key must never run it again
    // (the client gets request_in_progress, then previous_attempt_unknown). Any other failure releases the key.
    if (!(e instanceof ApiError && e.code === 'outcome_unknown')) {
      await deps.db.tx(ctx, (q) => q.query(`UPDATE idempotency_keys SET state='failed', updated_at=now() WHERE user_id=$1 AND route=$2 AND key=$3 AND state='pending'`, [p.userId, route, key])).catch(() => { /* original error wins */ });
    }
    throw e;
  }
  await deps.db.tx(ctx, (q) => q.query(
    `UPDATE idempotency_keys SET state='completed', response=$4, status_code=$5, updated_at=now() WHERE user_id=$1 AND route=$2 AND key=$3`,
    [p.userId, route, key, JSON.stringify(out.body), out.status]));
  return { ...out, replayed: false };
}

/**
 * Create something at most once per (user, route, key), where everything that is created lies in this database: a visit, a work order.
 * `idempotent` claims its key in a transaction of its own, because a provider is called in between. When the process ends after the change was
 * kept and before the key was, its answer is unknown for ever. Here the key, the change and its audit entries are ONE transaction:
 *  1. The same request again gets the first answer, however the first one ended for the caller. Nothing is made or recorded twice.
 *  2. Of two at the same moment the second waits at the primary key for the first: it then gets that answer, or, if the first failed, its turn.
 *  3. A refused or failed request leaves no key, so that it can be sent again after the reason is gone.
 *  4. The same key with other content is a 409 `key_reused`, and creates nothing.
 * The caller decides BEFORE this whether the person may do it now: an earlier answer is given only to somebody who still may. `before` holds the
 * other conditions of a new one ("the job is still open"), which must not stand between a person and the answer to what is done already.
 * Without a key (clients from before Stage 5.1) every request is a new one: that two requests look alike does not say that one was a mistake.
 */
export async function createOnce<T>(deps: Deps, p: Principal, o: { route: string; key: string | undefined; request: unknown; ctx: DbContext; before?: () => Promise<void>; create: (q: Queryable) => Promise<T> }): Promise<T> {
  const { route, key } = o;
  if (key === undefined) { await o.before?.(); return deps.db.tx(o.ctx, o.create); }
  const hash = createHash('sha256').update(JSON.stringify(o.request)).digest('hex');
  const earlier = async (q: Queryable): Promise<{ answer: T } | null> => {
    const row = (await q.query<{ request_hash: string; response: T }>('SELECT request_hash, response FROM idempotency_keys WHERE user_id=$1 AND route=$2 AND key=$3', [p.userId, route, key])).rows[0];
    if (row && row.request_hash !== hash) throw new ApiError('conflict', 'idempotency key reused with a different request', { reason: 'key_reused' });
    return row ? { answer: row.response } : null;
  };
  const done = await deps.db.tx(o.ctx, earlier);
  if (done) return done.answer;
  await o.before?.();
  return deps.db.tx(o.ctx, async (q) => {
    const mine = (await q.query(`INSERT INTO idempotency_keys (key,user_id,route,request_hash,state,updated_at) VALUES ($1,$2,$3,$4,'pending',now()) ON CONFLICT (user_id, route, key) DO NOTHING RETURNING key`, [key, p.userId, route, hash])).rows.length > 0;
    if (!mine) return (await earlier(q))!.answer; // the other one is kept by now: the insert waited for it
    const answer = await o.create(q);
    await q.query(`UPDATE idempotency_keys SET state='completed', response=$4, status_code=201, updated_at=now() WHERE user_id=$1 AND route=$2 AND key=$3`, [p.userId, route, key, JSON.stringify(answer)]);
    return answer;
  });
}

/**
 * Serialise every change to one vehicle's availability (C.4.6 SAFE-01): starting a charge with it, archiving it,
 * assigning it. Each path takes this transaction-scoped lock, THEN re-reads the state it depends on, so a check and
 * its write can no longer interleave with the other path's (an active session on an archived vehicle was reproduced
 * on PostgreSQL). Advisory, so it needs no table privilege and works under every role's RLS.
 */
export const lockVehicle = (q: Queryable, vehicleId: string) => q.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`tropos.vehicle:${vehicleId}`]);

/** For counts and for columns that are never NULL. NULL becomes 0, so it is not for a reading or an amount that can be missing (docs/qa/c9-calculation-verification.md §5). */
export const num = (v: unknown): number => (v == null ? 0 : Number(v));
/** The energy of a charging session in Wh, from its two meter readings. null when one is missing: with the last reading alone, the register of the charger since it was built became the energy of one session. */
export const sessionWh = (start: unknown, stop: unknown): number | null => (start == null || stop == null ? null : Number(stop) - Number(start));
export const iso = (v: unknown): string | null => (v == null ? null : new Date(v as string).toISOString());
/** A date without a time, as the database holds it: 2026-12-30. Not for an instant: the day of an instant depends on a place (`localDate`). */
export const dateOnly = (v: unknown): string | null => (v == null ? null : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10));

/**
 * A report range in LOCAL calendar days: `from` and `to` (YYYY-MM-DD; `to` exclusive, as before) are local
 * midnights in `timeZone`, converted to UTC instants for SQL. Without `to`, the range ends at the end of
 * today (local); without `from`, it starts `defaultDays` local days earlier. Phase 5.5: replaces UTC midnights.
 */
export function localRange(q: { from?: string; to?: string }, timeZone: string, now: Date, defaultDays = 30): { from: Date; to: Date; days: number; timeZone: string; fromDate: string; toDate: string } {
  if (!localPeriod('2000-01-01', timeZone)) throw new ApiError('bad_request', `invalid time zone ${timeZone}`);
  const startOf = (d: string) => { const p = localPeriod(d, timeZone); if (!p) throw new ApiError('bad_request', `invalid date ${d} or time zone ${timeZone}`); return new Date(p.from); };
  const today = localDate(now, timeZone);
  const to = q.to ? startOf(q.to) : new Date(localPeriod(today, timeZone)!.to);
  const toDate = q.to ?? localDate(new Date(to.getTime() + 6 * 3_600_000), timeZone);
  const fromDate = q.from ?? localDate(new Date(to.getTime() - defaultDays * 86_400_000 + 6 * 3_600_000), timeZone);
  const from = startOf(fromDate);
  return { from, to, days: Math.round((to.getTime() - from.getTime()) / 86_400_000), timeZone, fromDate, toDate };
}

/** Default reporting zone (Grenada, the launch territory) where no site or territory zone applies. */
export const REPORT_ZONE = DEFAULT_TIMEZONE;
/** UTC instant of local midnight at the start of a YYYY-MM-DD date in a zone. */
export function localStart(date: string, timeZone = REPORT_ZONE): Date {
  const p = localPeriod(date, timeZone);
  if (!p) throw new ApiError('bad_request', `invalid date ${date}`);
  return new Date(p.from);
}
/** UTC instants of local midnight starting today / tomorrow. */
export const localStartOfToday = (now: Date, timeZone = REPORT_ZONE) => localStart(localDate(now, timeZone), timeZone);
export const localEndOfToday = (now: Date, timeZone = REPORT_ZONE) => new Date(localPeriod(localDate(now, timeZone), timeZone)!.to);
/** Local first day of the month (or quarter) containing the instant just before `t`. */
export function localMonthStart(t: Date, timeZone = REPORT_ZONE, quarter = false): Date {
  const d = localDate(new Date(t.getTime() - 1), timeZone);
  const m = Number(d.slice(5, 7));
  const mm = quarter ? Math.floor((m - 1) / 3) * 3 + 1 : m;
  return localStart(`${d.slice(0, 4)}-${String(mm).padStart(2, '0')}-01`, timeZone);
}
