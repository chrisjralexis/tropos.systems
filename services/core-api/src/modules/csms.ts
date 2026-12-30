// CSMS integration endpoints.
//
// Inbound (from the CSMS, no user session): OCPP-J frame mirror and command callbacks.
// CitrineOS subscriptions and callbacks carry no request signature (verified in its source), so the URL holds a
// per-source secret token (CSMS_INGEST_TOKEN_<SOURCE>, "current,previous" during rotation) and the endpoint
// must additionally be reachable only from the CSMS's private network (deploy/compose, docs/48).
// Operators: CSMS transactions needing review, resolution with a note, and the per-charger message log.
import type { Hono } from 'hono';
import { z } from 'zod';
import { timingSafeEqual } from 'node:crypto';
import type { Deps, Env } from './common';
import { audit, body, cut, iso, num, queryParams, requireAuth } from './common';
import { ctxFor, hasPerm, siteAllowed, siteCondition } from '../auth/principal';
import { ApiError, notFound } from '../http/errors';
import { recordSecurityEvent } from '../services/security';
import { clientIp } from '../http/client-ip';
import type { CsmsIngest } from '../services/csms';

type Row = Record<string, unknown>;

export function csmsTokens(env: NodeJS.ProcessEnv, source: string): string[] {
  const v = env[`CSMS_INGEST_TOKEN_${source.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`] ?? '';
  return v.split(',').map((x) => x.trim()).filter((x) => x.length >= 32).slice(0, 2);
}
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

const Frame = z.object({
  ocppConnectionName: z.string().min(1).max(64), event: z.enum(['message', 'connected', 'closed']),
  origin: z.enum(['cs', 'csms']).optional(), message: z.string().max(65_536).optional(), info: z.record(z.string(), z.string()).optional(),
});

export function registerCsms(app: Hono<Env>, deps: Deps, ingest: CsmsIngest) {
  const SOURCES = new Set(['citrineos', 'generic']);
  async function guard(c: any): Promise<string> {
    const source = c.req.param('source');
    const tokens = SOURCES.has(source) ? csmsTokens(process.env, source) : [];
    if (!tokens.length) throw new ApiError('not_found', 'CSMS source not enabled');
    if (!tokens.some((t) => same(t, c.req.param('token')))) {
      await recordSecurityEvent(deps, { kind: 'webhook.signature_invalid', ip: clientIp(c, deps.cfg.TRUSTED_PROXY_HOPS), detail: { csms: source } });
      throw new ApiError('not_found', 'CSMS source not enabled'); // do not reveal that the source exists
    }
    return source;
  }

  app.post('/v1/csms/:source/frames/:token', async (c) => {
    const source = await guard(c);
    const req = await body(c, Frame);
    const r = await ingest.ingest(source, req);
    return c.json({ received: true, outcome: r.outcome, events: r.events });
  });

  // Station response to a command Tropos dispatched through the CSMS (CitrineOS callbackUrl). Body = OCPP response payload.
  app.post('/v1/csms/:source/callback/:token', async (c) => {
    await guard(c);
    const cmd = String(c.req.query('command') ?? '');
    if (!/^cmd_[A-Za-z0-9]{6,40}$/.test(cmd)) throw new ApiError('bad_request', 'command reference required');
    const payload = (await c.req.json().catch(() => null)) as { status?: string } | null;
    const status = String(payload?.status ?? '');
    const state = status === 'Accepted' ? 'accepted' : status ? 'rejected' : 'failed';
    const done = await deps.db.sys(async (q) => {
      const r = (await q.query<Row>(`UPDATE charger_commands SET state=$2, detail=$3, updated_at=$4 WHERE id=$1 AND state='submitted' RETURNING id, tenant_id, charger_id`, [cmd, state, `station response: ${status || 'none'}`, deps.now().toISOString()])).rows[0];
      if (r) await audit(q, { userId: null, role: 'system', cid: `csms-callback-${cmd}` }, { tenantId: r.tenant_id as string, action: `charger.command.${state}`, category: 'charger', targetType: 'charger', targetId: r.charger_id as string, detail: { command: cmd, status } });
      return !!r;
    });
    return c.json({ received: true, applied: done });
  });

  const Review = z.object({ status: z.enum(['review', 'all']).default('review'), chargerId: z.string().max(64).optional() });
  app.get('/v1/csms/transactions', async (c) => {
    const p = requireAuth(c);
    if (!hasPerm(p, 'sessions.read')) throw new ApiError('forbidden', 'sessions.read required');
    const q0 = queryParams(c, Review);
    const args: unknown[] = [q0.status, q0.chargerId ?? null];
    // What waits for a person first.
    const { rows, truncated } = cut((await deps.db.tx(ctxFor(p, 'sessions.read'), (q) => q.query<Row>(`SELECT x.* FROM csms_transactions x JOIN chargers ch ON ch.id=x.charger_id
      WHERE ($1 = 'all' OR x.reconciliation IN ('unmatched','energy_mismatch','stale')) AND ($2::text IS NULL OR x.charger_id=$2) AND ${siteCondition(p, 'sessions.read', args, 'ch.site_id', 'x.tenant_id')}
      ORDER BY (x.reconciliation NOT IN ('unmatched','energy_mismatch','stale')), coalesce(x.last_event_at, x.created_at) DESC, x.id LIMIT 201`, args))).rows);
    return c.json({ truncated, data: rows.map((t) => ({ id: t.id, source: t.source, stationId: t.station_id, chargerId: t.charger_id, csmsTxId: t.csms_tx_id ?? null, connectorNo: t.connector_no ?? null,
      sessionId: t.session_id ?? null, state: t.state, reconciliation: t.reconciliation, note: t.reconciliation_note ?? null,
      energyWh: t.meter_start_wh != null && (t.meter_stop_wh ?? t.meter_last_wh) != null ? num(t.meter_stop_wh ?? t.meter_last_wh) - num(t.meter_start_wh) : null,
      startedAt: iso(t.started_at), endedAt: iso(t.ended_at), lastEventAt: iso(t.last_event_at), offlineEvents: num(t.offline_events), stopReason: t.stop_reason ?? null })) });
  });

  const Resolve = z.object({ note: z.string().trim().min(10).max(1000) });
  app.post('/v1/csms/transactions/:id/resolve', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Resolve);
    const t = (await deps.db.tx(ctxFor(p, 'sessions.read'), (q) => q.query<Row>('SELECT x.id, x.tenant_id, x.reconciliation, ch.site_id FROM csms_transactions x JOIN chargers ch ON ch.id=x.charger_id WHERE x.id=$1', [c.req.param('id')]))).rows[0];
    if (!t || !siteAllowed(p, 'sessions.read', t.tenant_id as string, t.site_id as string)) throw notFound('CSMS transaction');
    if (!siteAllowed(p, 'payments.refund', t.tenant_id as string, t.site_id as string)) throw new ApiError('forbidden', 'payments.refund required to resolve billing discrepancies');
    if (!['unmatched', 'energy_mismatch', 'stale'].includes(t.reconciliation as string)) throw new ApiError('conflict', `nothing to resolve (${t.reconciliation})`);
    await deps.db.sys(async (q) => {
      await q.query(`UPDATE csms_transactions SET reconciliation='resolved', reconciliation_note=$2, resolved_by=$3, resolved_at=$4 WHERE id=$1`, [t.id, `${t.reconciliation}: ${req.note}`, p.userId, deps.now().toISOString()]);
      await audit(q, c, { tenantId: t.tenant_id as string, action: 'charging.csms_transaction.resolved', category: 'money', targetType: 'csms_transaction', targetId: t.id as string, detail: { was: t.reconciliation } });
    });
    return c.json({ id: t.id, reconciliation: 'resolved' });
  });

  app.get('/v1/chargers/:id/messages', async (c) => {
    const p = requireAuth(c);
    const ch = (await deps.db.tx(ctxFor(p, 'chargers.read'), (q) => q.query<Row>('SELECT id, tenant_id, site_id FROM chargers WHERE id=$1', [c.req.param('id')]))).rows[0];
    if (!ch || !siteAllowed(p, 'chargers.read', ch.tenant_id as string, ch.site_id as string)) throw notFound('charger');
    const rows = (await deps.db.tx(ctxFor(p, 'chargers.read'), (q) => q.query<Row>('SELECT id, event, origin, frame_kind, msg_id, action, outcome, detail, received_at, normalised FROM csms_messages WHERE charger_id=$1 ORDER BY id DESC LIMIT 200', [ch.id]))).rows;
    return c.json({ data: rows.map((m) => ({ id: num(m.id), event: m.event, origin: m.origin ?? null, kind: m.frame_kind ?? null, msgId: m.msg_id ?? null, action: m.action ?? null, outcome: m.outcome, detail: m.detail ?? null, receivedAt: iso(m.received_at), normalised: m.normalised })) });
  });
}
