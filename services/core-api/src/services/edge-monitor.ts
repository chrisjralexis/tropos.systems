// Edge monitoring (staging gap ST-05): what an operator needs to know about gateways without watching a screen.
//
// Every five minutes the worker compares each ACTIVE gateway with what it should be doing and opens or resolves signals
// (edge_gateway_signals). An alert is sent when a signal opens and once when it ends. While a gateway is offline its other
// signals are left as they are: there is no new information about them.
//
// Nothing is late before it could have arrived. After an outage, a renewed key or a stop of Tropos Core itself, the usual
// limits count from the moment the gateway was back, could connect, or was watched again (C.10.7). They are not longer for
// that: what is still missing when they have passed is reported.
//
// A signal is about communication and data flow. It is never a diagnosis of the equipment, and nothing is sent to the
// gateway: there is no command channel.
import type { Deps } from '../modules/common';
import type { Queryable } from '../db/db';

export const EDGE_SIGNALS = ['offline', 'telemetry_stale', 'equipment_unreachable', 'deliveries_rejected', 'queue_backlog', 'data_loss', 'health_refused', 'health_missing'] as const;
export type EdgeSignal = (typeof EDGE_SIGNALS)[number];
const MIN = 60_000;
/** Time after approval in which a new gateway may still be connecting. */
const NEW_GATEWAY_MS = 60 * MIN;
const WINDOW_MS = 15 * MIN;
/** Unsent readings older than this while the gateway is online: it is not catching up. */
const BACKLOG_MS = 60 * MIN;
/** The worker looks every five minutes. A longer pause between two looks means that nothing looked: Core was stopped. */
const NOT_WATCHED_MS = 7 * MIN;
/** Without contact for longer than this, a gateway is offline: three polls, plus two minutes for clocks and retries.
 *  Also used for the state shown in Energy, so the screen and the alert always agree. */
export const contactLimitMs = (pollSeconds: number) => 3 * pollSeconds * 1000 + 2 * MIN;

type GatewayFacts = {
  id: string; tenant_id: string; energy_site_id: string; poll_seconds: number; last_seen_at: string | Date | null; approved_at: string | Date; last_health: Health | null;
  health_refused_at: string | Date | null; health_refused_reason: string | null; mapped_since: string | Date | null; last_accepted_at: string | Date | null; rejected: number; rejected_batches: number; reasons: string[] | null; lost: number; damaged: number;
  /** The end of its last outage (now, while that is still open); null: it had none. */ back_since?: string | Date | null;
};
type Health = { receivedAt?: string; queueDepth?: number; oldestUnacknowledgedAt?: string | null; refusedObservations?: number; polls?: { equipment: string; ok: boolean }[] };
const ms = (t: string | Date | null | undefined) => (t == null ? null : new Date(t).getTime());

/** What is known only from a health report. Without a recent accepted one it is not known now: neither open nor over. */
const FROM_HEALTH: EdgeSignal[] = ['equipment_unreachable', 'queue_backlog'];

/** Which signals hold now (value = facts for the operator), and which cannot be judged ("unknown": left unchanged).
 *  `watchedSince`: when Core began to look again after it had been stopped; null when it was not. */
export function judge(g: GatewayFacts, now: Date, watchedSince: Date | null = null): { open: Partial<Record<EdgeSignal, Record<string, unknown>>>; unknown: EdgeSignal[] } {
  const t = now.getTime(), seen = ms(g.last_seen_at), limit = contactLimitMs(Number(g.poll_seconds));
  const reachable = Math.max(ms(g.approved_at)!, watchedSince?.getTime() ?? 0); // before this it could not have been in contact
  if (seen == null ? t - reachable > NEW_GATEWAY_MS : t - Math.max(seen, reachable) > limit)
    return { open: { offline: { lastSeenAt: seen == null ? null : new Date(seen).toISOString() } }, unknown: EDGE_SIGNALS.filter((x) => x !== 'offline') };
  if (seen == null || t - seen > limit) return { open: {}, unknown: [...EDGE_SIGNALS] }; // still connecting, for the first time or again
  const since = Math.max(reachable, ms(g.back_since) ?? 0); // in contact since then at the earliest
  const open: Partial<Record<EdgeSignal, Record<string, unknown>>> = {}, unknown: EdgeSignal[] = [];
  const mapped = ms(g.mapped_since), accepted = ms(g.last_accepted_at), freshness = Math.max(WINDOW_MS, limit);
  /** Too long ago, counted from when it could first have arrived. Too long ago only because of the interruption: not known yet. */
  const late = (signal: EdgeSignal, last: number, detail: Record<string, unknown>) => { if (t - Math.max(last, since) > freshness) open[signal] = detail; else if (t - last > freshness) unknown.push(signal); };
  if (mapped != null) late('telemetry_stale', Math.max(mapped, accepted ?? 0), { lastAcceptedAt: accepted == null ? null : new Date(accepted).toISOString() });
  const h = g.last_health;
  // The reports themselves (B59), by the rule of the screen in Energy. Core stores a refusal only for a request that carries the
  // signature of the gateway's approved key; one without it says nothing about the gateway and changes nothing here.
  const reported = ms(h?.receivedAt), refused = ms(g.health_refused_at), last = { lastAcceptedAt: reported == null ? null : new Date(reported).toISOString() };
  const refusedLast = refused != null && refused > (reported ?? 0), refusedNow = refusedLast && t - refused <= freshness;
  // One refused report between accepted ones is no problem for anybody. Refused reports only, for longer than a contact may be late, are.
  if (refusedNow && t - Math.max(since, reported ?? 0) > limit) open.health_refused = { reason: g.health_refused_reason, lastRefusedAt: new Date(refused).toISOString(), ...last };
  else if (refusedLast) unknown.push('health_refused'); // it stopped sending after a refusal: that is not "accepted again"
  if (!refusedNow) late('health_missing', reported ?? 0, last);
  // An old health report says nothing about now (the gateway may be sending telemetry only).
  if (reported == null || t - reported > freshness) unknown.push(...FROM_HEALTH);
  else {
    const failing = (h!.polls ?? []).filter((p) => !p.ok).map((p) => p.equipment);
    if (failing.length) open.equipment_unreachable = { equipment: failing.slice(0, 20), count: failing.length };
    const oldest = ms(h!.oldestUnacknowledgedAt ?? null), waiting = oldest != null && t - oldest > BACKLOG_MS;
    // What it kept during an outage is old when it comes back; it is behind only if it has had the time to send it.
    if ((waiting && t - since > freshness) || (h!.refusedObservations ?? 0) > 0) open.queue_backlog = { queueDepth: h!.queueDepth ?? null, oldestUnacknowledgedAt: h!.oldestUnacknowledgedAt ?? null, refusedObservations: h!.refusedObservations ?? 0 };
    else if (waiting) unknown.push('queue_backlog');
  }
  if (g.rejected > 0) open.deliveries_rejected = { observations: g.rejected, batches: g.rejected_batches, reasons: (g.reasons ?? []).slice(0, 5) };
  // A damaged queue lost a number of readings that nobody knows; it is said so, not counted as none.
  if (g.lost > 0 || g.damaged > 0) open.data_loss = { ...(g.lost > 0 ? { observations: g.lost } : {}), ...(g.damaged > 0 ? { damagedQueues: g.damaged } : {}) };
  return { open, unknown };
}

const SUMMARY: Record<EdgeSignal, string> = {
  offline: 'has not been in contact. This is about the connection: whether the facility produces is not known', telemetry_stale: 'is in contact but has delivered no reading', equipment_unreachable: 'cannot read some of its equipment',
  deliveries_rejected: 'sent readings that were rejected', queue_backlog: 'is not clearing its backlog', data_loss: 'reported lost readings',
  health_refused: 'sends health reports that Tropos Core refuses', health_missing: 'is in contact but no health report arrives',
};
/** An event ends by not happening again. Readings that were lost or rejected stay so. */
const ENDED: Partial<Record<EdgeSignal, string>> = { data_loss: 'has reported no further lost readings', deliveries_rejected: 'has sent no further readings that were rejected' };

/** When the monitor last looked, and since when it has looked without a pause; null when it never did or never paused. */
async function watching(q: Queryable, now: Date): Promise<{ last: Date | null; since: Date | null }> {
  const runs = (await q.query<{ at: string | Date }>(`SELECT updated_at AS at FROM jobs WHERE kind='edge.monitor' AND state='done' ORDER BY id DESC LIMIT 60`)).rows.map((r) => ms(r.at)!);
  if (!runs.length) return { last: null, since: null };
  if (now.getTime() - runs[0]! > NOT_WATCHED_MS) return { last: new Date(runs[0]!), since: now };
  const pause = runs.findIndex((at, i) => i + 1 < runs.length && at - runs[i + 1]! > NOT_WATCHED_MS);
  return { last: new Date(runs[0]!), since: pause < 0 ? null : new Date(runs[pause]!) };
}

export async function runEdgeMonitor(deps: Deps): Promise<{ gateways: number; opened: number; resolved: number }> {
  const now = deps.now();
  const changes = await deps.db.sys(async (q) => {
    const watched = await watching(q, now);
    // What was reported since the last look, also when that was long ago; at least the last quarter of an hour.
    const since = new Date(Math.min(now.getTime() - WINDOW_MS, watched.last?.getTime() ?? Infinity));
    const rows = (await q.query<GatewayFacts>(`SELECT g.id, g.tenant_id, g.energy_site_id, g.poll_seconds, g.last_seen_at, g.approved_at, g.last_health, g.health_refused_at, g.health_refused_reason,
        (SELECT coalesce(s.resolved_at, $2::timestamptz) FROM edge_gateway_signals s WHERE s.gateway_id=g.id AND s.signal='offline' ORDER BY s.opened_at DESC LIMIT 1) AS back_since,
        (SELECT min(m.created_at) FROM edge_equipment_mappings m WHERE m.gateway_id=g.id AND m.removed_at IS NULL) AS mapped_since,
        (SELECT b.received_at FROM edge_batches b WHERE b.gateway_id=g.id AND (b.ack->>'accepted')::int > 0 ORDER BY b.received_at DESC LIMIT 1) AS last_accepted_at,
        coalesce(r.rejected, 0)::int AS rejected, coalesce(r.batches, 0)::int AS rejected_batches, r.reasons,
        (SELECT coalesce(sum(l.observations), 0)::int FROM edge_data_loss l WHERE l.gateway_id=g.id AND l.reported_at > $1) AS lost,
        (SELECT count(*)::int FROM audit_events a WHERE a.target_id=g.id AND a.action='edge.queue.damaged' AND a.occurred_at > $1) AS damaged
      FROM edge_gateways g
      LEFT JOIN LATERAL (SELECT count(*) AS rejected, count(DISTINCT b.batch_id) AS batches, array_agg(DISTINCT x->>'reason') AS reasons
        FROM edge_batches b, jsonb_array_elements(b.ack->'rejected') x WHERE b.gateway_id=g.id AND b.received_at > $1) r ON true
      WHERE g.status='active'`, [since, now])).rows;
    const opened: { g: GatewayFacts; signal: EdgeSignal; detail: Record<string, unknown> }[] = [], resolved: { gateway_id: string; signal: EdgeSignal; opened_at: string | Date }[] = [];
    for (const g of rows) {
      const { open, unknown } = judge(g, now, watched.since);
      for (const signal of EDGE_SIGNALS) {
        const detail = open[signal];
        if (detail) {
          const r = await q.query<{ created: boolean }>(`INSERT INTO edge_gateway_signals (gateway_id, tenant_id, energy_site_id, signal, detail, opened_at, last_observed_at) VALUES ($1,$2,$3,$4,$5,$6,$6)
            ON CONFLICT (gateway_id, signal) WHERE resolved_at IS NULL DO UPDATE SET last_observed_at=EXCLUDED.last_observed_at, detail=EXCLUDED.detail RETURNING (xmax = 0) AS created` /* xmax is 0 only for a row this statement inserted, so one of two workers alerts */,
            [g.id, g.tenant_id, g.energy_site_id, signal, JSON.stringify(detail), now]);
          if (r.rows[0]!.created) opened.push({ g, signal, detail });
        } else if (!unknown.includes(signal)) {
          resolved.push(...(await q.query<{ gateway_id: string; signal: EdgeSignal; opened_at: string }>('UPDATE edge_gateway_signals SET resolved_at=$3 WHERE gateway_id=$1 AND signal=$2 AND resolved_at IS NULL RETURNING gateway_id, signal, opened_at', [g.id, signal, now])).rows);
        }
      }
    }
    // A revoked or decommissioned gateway is no longer expected to do anything.
    await q.query(`UPDATE edge_gateway_signals s SET resolved_at=$1 FROM edge_gateways g WHERE g.id=s.gateway_id AND g.status IN ('revoked','decommissioned') AND s.resolved_at IS NULL`, [now]);
    return { gateways: rows.length, opened, resolved };
  });
  // After commit: an alert never announces something that was rolled back. Identifiers only; no names or addresses.
  for (const { g, signal, detail } of changes.opened) deps.alerts.alert(`edge.${signal}.${g.id}`, `Edge gateway ${g.id} ${signal === 'offline' && detail.lastSeenAt == null ? 'has never been in contact' : SUMMARY[signal]}`, { gatewayId: g.id, energySiteId: g.energy_site_id, signal, ...detail });
  for (const r of changes.resolved) deps.alerts.alert(`edge.${r.signal}.${r.gateway_id}.resolved`, ENDED[r.signal] ? `Edge gateway ${r.gateway_id} ${ENDED[r.signal]}` : `Edge gateway ${r.gateway_id}: "${r.signal.replace(/_/g, ' ')}" is over`, { gatewayId: r.gateway_id, signal: r.signal, openedAt: new Date(r.opened_at).toISOString() });
  return { gateways: changes.gateways, opened: changes.opened.length, resolved: changes.resolved.length };
}
