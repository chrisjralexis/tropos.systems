// Polling runner for read-only energy vendor connections (integration_connections, mode live_readonly).
//
//  • Due selection: enabled connections whose next_attempt_at has passed.
//  • Quota: per-connection daily request counter, kept below the vendor's documented limit.
//  • Credentials: secret_ref env://NAME read at call time (never stored, never logged). If NAME is
//    rejected and NAME_NEXT exists, NAME_NEXT is tried — zero-downtime rotation — and an alert asks
//    an operator to promote it.
//  • Window: from the cursor (last interval with data, minus a 1-hour overlap) up to now, at most
//    maxWindowDays per request; the overlap plus idempotent upserts make re-polling safe.
//  • Raw retention: every payload is stored in telemetry_raw (sha256-deduplicated) before normalising.
//  • Failures: exponential backoff (interval × 2^n, capped at 6 h); auth failures stop polling
//    until an operator re-enables; stale data (no success for 3 intervals) raises an alert.
import { CHANNELS } from './energy-basis';
import { createHash } from 'node:crypto';
import { zoneOffsetHours } from '@tropos/shared';
import type { Deps } from '../modules/common';
import { audit, num, systemActor } from '../modules/common';
import { connector, ConnectorError } from '../integrations/energy/connectors';

type Row = Record<string, unknown>;
const MAX_BACKOFF_S = 6 * 3600;
/** Recorded when no credential is there. The portal was not asked, so nobody may say that it refused anything (services/work-evidence.ts). */
export const NO_CREDENTIAL = 'credential not configured for this environment';

export interface PollOptions { fetchImpl?: typeof fetch; env?: NodeJS.ProcessEnv; force?: string }
export interface PollResult { id: string; outcome: 'ok' | 'duplicate' | 'skipped_quota' | 'auth_failed' | 'failed' | 'no_credential' | 'site_closed'; rows?: number; error?: string }

function secret(env: NodeJS.ProcessEnv, ref: string | null): { primary: string | null; next: string | null; name: string | null } {
  const m = ref ? /^env:\/\/([A-Z][A-Z0-9_]{2,63})$/.exec(ref) : null;
  if (!m) return { primary: null, next: null, name: null };
  return { primary: env[m[1]!] || null, next: env[`${m[1]}_NEXT`] || null, name: m[1]! };
}

/** Every channel that a row holds beside generation keeps its own mark (migration 0024; battery and irradiation since C.11A). */
const KEEP_OTHERS = `(energy_intervals.channel_provenance - 'generation')${CHANNELS.filter(([c]) => c !== 'generation').map(([c, col]) => ` || CASE WHEN energy_intervals.${col} IS NOT NULL AND NOT energy_intervals.channel_provenance ? '${c}'
                THEN jsonb_build_object('${c}', jsonb_build_object('source', energy_intervals.source, 'quality', energy_intervals.quality, 'provider', energy_intervals.provider)) ELSE '{}'::jsonb END`).join('')}`;

/** A missing connection must never be read as a facility that stands still. */
export const NOT_THE_PLANT = 'This is about the connection: whether the facility produces is not known';

export async function pollConnections(deps: Deps, opts: PollOptions = {}): Promise<PollResult[]> {
  if (deps.cfg.ENERGY_CONNECTORS !== 'on' && !opts.force) return [];
  const env = opts.env ?? process.env;
  const fetchImpl = opts.fetchImpl ?? fetch;
  const now = deps.now();
  const due = (await deps.db.sys((q) => q.query<Row>(
    `SELECT * FROM integration_connections WHERE mode='live_readonly' AND ${opts.force ? 'id=$1' : `enabled AND (next_attempt_at IS NULL OR next_attempt_at <= $1)`} ORDER BY next_attempt_at NULLS FIRST LIMIT 20`,
    [opts.force ?? now.toISOString()]))).rows;
  const out: PollResult[] = [];
  for (const c of due) out.push(await pollOne(deps, c, env, fetchImpl, now));
  // Staleness sweep: enabled connections with no success for 3 polling intervals.
  const stale = (await deps.db.sys((q) => q.query<Row>(
    `UPDATE integration_connections SET poll_state='stale' WHERE mode='live_readonly' AND enabled AND poll_state='ok'
     AND last_success_at < $1::timestamptz - make_interval(secs => poll_interval_s * 3) RETURNING id, adapter, energy_site_id`, [now.toISOString()]))).rows;
  for (const s of stale) deps.alerts.alert(`energy.connection.stale.${s.id}`, `No data from ${s.adapter} for site ${s.energy_site_id} for 3 polling intervals. ${NOT_THE_PLANT}`);
  return out;
}

async function pollOne(deps: Deps, c: Row, env: NodeJS.ProcessEnv, fetchImpl: typeof fetch, now: Date): Promise<PollResult> {
  const id = c.id as string;
  const conn = connector(c.adapter as string);
  const interval = num(c.poll_interval_s);
  const today = now.toISOString().slice(0, 10);
  const used = c.requests_day && String(c.requests_day instanceof Date ? (c.requests_day as Date).toISOString() : c.requests_day).slice(0, 10) === today ? num(c.requests_count) : 0;
  const set = (sql: string, args: unknown[]) => deps.db.sys((q) => q.query(`UPDATE integration_connections SET ${sql} WHERE id=$1`, [id, ...args]));

  if (!conn) { await set(`poll_state='failing', last_error=$2, enabled=false`, ['no live connector for this adapter']); return { id, outcome: 'failed', error: 'unsupported adapter' }; }
  if (used >= conn.dailyQuota) {
    const tomorrow = new Date(`${today}T00:05:00Z`); tomorrow.setUTCDate(tomorrow.getUTCDate() + 1);
    await set(`poll_state='rate_limited', next_attempt_at=$2`, [tomorrow.toISOString()]);
    return { id, outcome: 'skipped_quota' };
  }
  const cred = secret(env, c.secret_ref as string | null);
  if (!cred.primary && !cred.next) {
    await set(`poll_state='auth_failed', last_error=$2, last_attempt_at=$3`, [NO_CREDENTIAL, now.toISOString()]);
    return { id, outcome: 'no_credential' };
  }
  // Window: from the cursor (1-hour overlap) for at most maxWindowDays. Before Phase 6 the start was clamped to
  // now − maxWindowDays, so an outage longer than one window left a permanent gap. Now a connection that is behind
  // walks forward one window per poll (within the daily quota) until it reaches the present: backfill and outage
  // recovery are the same mechanism. A historical backfill is started by moving the cursor back (…/backfill).
  const start = c.cursor_at ? new Date(c.cursor_at as string).getTime() - 3_600_000 : now.getTime() - 86_400_000;
  const from = new Date(start);
  const to = new Date(Math.min(start + conn.maxWindowDays * 86_400_000, now.getTime()));
  const behind = to.getTime() < now.getTime(); // this window is wholly in the past
  let requests = 0;
  // The site's own time zone (vendors take a fixed offset per request; computed for this window).
  const siteRow = (await deps.db.sys((q) => q.query<Row>('SELECT dc_kwp, timezone, closed_on FROM energy_sites WHERE id=$1', [c.energy_site_id]))).rows[0];
  if (siteRow?.closed_on) { // B25: nothing is asked from the vendor for a closed facility; enabling it again is a decision of a person
    await set(`enabled=false, poll_state='disabled', last_error=$2`, ['the facility is closed']);
    return { id, outcome: 'site_closed' };
  }
  const TZ = zoneOffsetHours(String(siteRow?.timezone ?? 'UTC'), from);
  const attempt = async (credential: string) => { requests++; return conn.fetchWindow({ sourceRef: c.scope_ref as string, from, to, credential, tzOffsetH: TZ, baseUrl: conn.key === 'huawei.fusionsolar' ? deps.cfg.HUAWEI_BASE_URL : deps.cfg.SOLAREDGE_BASE_URL }, fetchImpl); };

  let payload: unknown;
  let rotated = false;
  try {
    try { payload = await attempt(cred.primary ?? cred.next!); }
    catch (e) {
      if (!(e instanceof ConnectorError && e.kind === 'auth' && cred.primary && cred.next)) throw e;
      payload = await attempt(cred.next); rotated = true;
    }
  } catch (e) {
    const err = e instanceof ConnectorError ? e : new ConnectorError('unavailable', 'unexpected connector error');
    const failures = num(c.consecutive_failures) + 1;
    const auth = err.kind === 'auth' || err.kind === 'not_found';
    const backoff = Math.min(interval * 2 ** Math.min(failures, 10), MAX_BACKOFF_S);
    await set(`poll_state=$2, last_error=$3, last_attempt_at=$4, next_attempt_at=$5, consecutive_failures=$6, enabled=$7, requests_day=$8, requests_count=$9`,
      [auth ? 'auth_failed' : err.kind === 'rate_limited' ? 'rate_limited' : 'failing', err.message, now.toISOString(), new Date(now.getTime() + backoff * 1000).toISOString(), failures, !auth, today, used + requests]);
    if (auth || failures === 3) deps.alerts.alert(`energy.connection.${auth ? 'auth' : 'failing'}.${id}`, `${conn.vendor} connection ${id}: ${err.message}. ${NOT_THE_PLANT}`);
    deps.log.warn('energy connector poll failed', { connection: id, adapter: conn.key, kind: err.kind, failures });
    return { id, outcome: auth ? 'auth_failed' : 'failed', error: err.message };
  }
  if (rotated) deps.alerts.alert(`energy.connection.rotate.${id}`, `${conn.vendor} connection ${id} is using ${cred.name}_NEXT; promote it to ${cred.name} and retire the old key`);

  let rows: ReturnType<typeof conn.normalise> = [];
  let normaliseError: string | null = null;
  const capacityKwp = Number(siteRow?.dc_kwp ?? NaN);
  try { rows = conn.normalise(payload, TZ, { capacityKwp: Number.isFinite(capacityKwp) ? capacityKwp : null, timeZone: String(siteRow?.timezone ?? 'UTC') }); } catch (e) { normaliseError = (e as Error).message; }
  const raw = JSON.stringify(payload);
  const sha = createHash('sha256').update(raw).digest('hex');
  const res = await deps.db.sys(async (q) => {
    const ins = (await q.query<Row>(`INSERT INTO telemetry_raw (tenant_id,adapter,source_ref,energy_site_id,observed_from,observed_to,payload,sha256,normalised_rows,normalise_error,received_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) ON CONFLICT DO NOTHING RETURNING id`, // unique per adapter, source, site and payload (0019)
      [c.tenant_id, conn.key, c.scope_ref, c.energy_site_id, rows[0]?.intervalStart ?? null, rows.at(-1)?.intervalStart ?? null, raw, sha, rows.length, normaliseError, now.toISOString()])).rows[0];
    if (!ins) return { duplicate: true, stored: 0 };
    let stored = 0;
    if (!normaliseError) {
      for (const r of rows) {
        // Vendor-reported generation; a "missing" interval never overwrites a value we already hold.
        if (r.quality === 'missing') {
          await q.query(`INSERT INTO energy_intervals (tenant_id,energy_site_id,interval_start,generation_kwh,source,quality,provider,received_at) VALUES ($1,$2,$3,NULL,'reported','missing',$4,$5) ON CONFLICT DO NOTHING`,
            [c.tenant_id, c.energy_site_id, r.intervalStart, conn.key, now.toISOString()]);
        } else {
          // An hour of the vendor divided into quarters was worked out by Tropos: calculated, like an hourly file (docs/53 §1; C.11A).
          await q.query(`INSERT INTO energy_intervals (tenant_id,energy_site_id,interval_start,generation_kwh,source,quality,provider,received_at) VALUES ($1,$2,$3,$4,$8,$5,$6,$7)
            ON CONFLICT (energy_site_id, interval_start) DO UPDATE SET generation_kwh=EXCLUDED.generation_kwh, source=EXCLUDED.source, quality=EXCLUDED.quality, provider=EXCLUDED.provider, received_at=EXCLUDED.received_at,
              -- The row now carries the vendor's provenance; other channels it already held keep their OWN (migration 0024).
              channel_provenance = ${KEEP_OTHERS}
            WHERE tropos_interval_rank(energy_intervals.source, energy_intervals.quality, energy_intervals.provider) <= tropos_interval_rank(EXCLUDED.source, EXCLUDED.quality, EXCLUDED.provider)
              AND NOT (EXCLUDED.generation_kwh IS NULL AND energy_intervals.generation_kwh IS NOT NULL AND energy_intervals.quality <> 'simulated') -- a doubtful hour without a value takes nothing away`,
            [c.tenant_id, c.energy_site_id, r.intervalStart, r.generationKwh, r.quality, conn.key, now.toISOString(), 'derivation' in r && r.derivation === 'hourly_split' ? 'calculated' : 'reported']);
        }
        stored++;
      }
    }
    await audit(q, systemActor(`poll-${id}`), { tenantId: c.tenant_id as string, action: normaliseError ? 'telemetry.ingest.rejected' : 'telemetry.ingest', category: 'energy', targetType: 'energy_site', targetId: c.energy_site_id as string, detail: { adapter: conn.key, rows: stored, rawId: num(ins.id), live: true } });
    return { duplicate: false, stored };
  });
  const lastData = [...rows].reverse().find((r) => r.quality !== 'missing')?.intervalStart ?? null;
  // A past window that parsed is settled: the cursor moves to its end even if it held no data (night, outage), so an
  // empty window never stalls the walk. Its missing intervals stay missing (never zero). An unparseable window is
  // NOT skipped: the cursor stays and the raw payload is kept for review. While behind, poll again soon.
  const nextCursor = behind && !normaliseError ? to.toISOString() : lastData;
  const nextAt = new Date(now.getTime() + (behind && !normaliseError ? Math.min(interval, 120) : interval) * 1000);
  await set(`poll_state=$2, last_error=$3, last_attempt_at=$4, last_success_at=$4, next_attempt_at=$5, consecutive_failures=0, cursor_at=coalesce($6::timestamptz, cursor_at), requests_day=$7, requests_count=$8`,
    [normaliseError ? 'failing' : 'ok', normaliseError, now.toISOString(), nextAt.toISOString(), nextCursor, today, used + requests]);
  if (normaliseError) deps.alerts.alert(`energy.connection.payload.${id}`, `${conn.vendor} payload for ${id} could not be normalised (raw kept): ${normaliseError}`);
  return { id, outcome: res.duplicate ? 'duplicate' : normaliseError ? 'failed' : 'ok', rows: res.stored, ...(normaliseError ? { error: normaliseError } : {}) };
}
