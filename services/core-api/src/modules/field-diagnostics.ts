// C.9EF: Edge diagnostic sessions inside Field visits (migration 0081; ADR-0010 §1; docs/98 §7 step 3).
//
// The visit's assignee starts a session on an ACTIVE gateway at the visit's installation while the visit is in
// progress, may mark one intervention time, and ends it. Anyone who may see the visit and its records then sees the
// gateway's telemetry for the session window only, summarised per device and parameter, with a descriptive comparison
// either side of the intervention.
//
// Authority: the visit's rules (field.ts) decide who may act and see. Telemetry is read with the system role but bounded
// to the session's gateway, devices and window, after that check, so a delegated provider sees the customer's readings
// for the sessions it ran and nothing else. A provider whose delegation has ended loses the telemetry with the records.
// Nothing here writes to equipment or to the gateway: diagnostic sessions are a view of data the gateway already sends.
import type { Context, Hono } from 'hono';
import { z } from 'zod';
import { comparePrePost, summariseWindow, DIAGNOSTIC_BASIS, type ParameterKind, type PrePost, type WindowSummary } from '@tropos/edge-protocol';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, requireAuth } from './common';
import { ApiError } from '../http/errors';
import type { Principal } from '../auth/principal';
import type { DbContext } from '../db/db';

type Row = Record<string, unknown>;
const s = (v: unknown) => v as string;
/** Upper bound on readings read for one session; beyond it the response says it was truncated. */
export const SESSION_READING_CAP = 50_000;

export interface DiagnosticsHelpers {
  visibleVisit(p: Principal, id: string): Promise<Row>;
  isWorker(p: Principal, v: Row): boolean;
  live(v: Row): boolean;
  requestCtx(p: Principal): Promise<DbContext>;
  recordsVisible(p: Principal, v: Row): boolean;
}

export interface SessionParameter {
  deviceId: string; parameter: string; unit: string; kind: ParameterKind;
  whole: WindowSummary; prePost: PrePost | null;
}
export interface SessionDto {
  id: string; gateway: { id: string; name: string | null }; devices: { id: string; kind: string | null; label: string }[];
  startedBy: string; startedAt: string; endedBy: string | null; endedAt: string | null; endNote: string | null; open: boolean;
  intervention: { at: string; note: string } | null; window: { from: string; to: string };
  parameters: SessionParameter[]; dataLoss: { from: string; to: string; observations: number; reason: string }[];
  truncated: boolean; source: 'edge';
}

/** The sessions of one visit with their telemetry summaries. The caller has already decided the visit is visible. */
export async function visitDiagnostics(deps: Deps, visitId: string): Promise<{ sessions: SessionDto[]; basis: string }> {
  const now = deps.now().toISOString();
  const sessions = (await deps.db.sys((q) => q.query<Row>(`SELECT s.*, g.name AS gateway_name FROM edge_diagnostic_sessions s JOIN edge_gateways g ON g.id=s.gateway_id
    WHERE s.visit_id=$1 ORDER BY s.started_at, s.id`, [visitId]))).rows;
  const out: SessionDto[] = [];
  for (const ses of sessions) {
    const from = s(iso(ses.started_at)), to = ses.ended_at ? s(iso(ses.ended_at)) : now;
    const deviceIds = ses.device_ids as string[];
    const data = await deps.db.sys(async (q) => ({
      devices: (await q.query<Row>('SELECT id, kind, manufacturer, model, serial FROM energy_devices WHERE id = ANY($1::text[]) ORDER BY kind, id', [deviceIds])).rows,
      // The profile the device was mapped with on this gateway (latest mapping, removed or not: it fixes units and kinds).
      profiles: (await q.query<Row>(`SELECT DISTINCT ON (m.device_id) m.device_id, p.definition FROM edge_equipment_mappings m
        JOIN edge_profiles p ON p.key=m.profile_key AND p.version=m.profile_version WHERE m.gateway_id=$1 AND m.device_id = ANY($2::text[]) ORDER BY m.device_id, m.created_at DESC`, [ses.gateway_id, deviceIds])).rows,
      readings: (await q.query<Row>(`SELECT device_id, parameter, value, unit, quality, observed_at FROM edge_observations
        WHERE gateway_id=$1 AND device_id = ANY($2::text[]) AND observed_at >= $3 AND observed_at < $4 ORDER BY observed_at LIMIT $5`, [ses.gateway_id, deviceIds, from, to, SESSION_READING_CAP + 1])).rows,
      loss: (await q.query<Row>(`SELECT from_at, to_at, observations, reason FROM edge_data_loss WHERE gateway_id=$1 AND from_at < $3 AND to_at >= $2 ORDER BY from_at`, [ses.gateway_id, from, to])).rows,
    }));
    const truncated = data.readings.length > SESSION_READING_CAP;
    const readings = truncated ? data.readings.slice(0, SESSION_READING_CAP) : data.readings;
    const params: SessionParameter[] = [];
    for (const pr of data.profiles) {
      for (const def of ((pr.definition as { parameters: { name: string; unit: string; kind: ParameterKind }[] }).parameters)) {
        const rs = readings.filter((r) => r.device_id === pr.device_id && r.parameter === def.name)
          .map((r) => ({ observedAt: s(iso(r.observed_at)), value: r.value == null ? null : Number(r.value), quality: s(r.quality) }));
        params.push({
          deviceId: s(pr.device_id), parameter: def.name, unit: def.unit, kind: def.kind,
          whole: summariseWindow(rs, def.kind, from, to),
          prePost: ses.intervention_at ? comparePrePost(rs, def.kind, { from, to }, s(iso(ses.intervention_at))) : null,
        });
      }
    }
    out.push({
      id: s(ses.id), gateway: { id: s(ses.gateway_id), name: (ses.gateway_name as string) ?? null },
      devices: data.devices.map((d) => ({ id: s(d.id), kind: (d.kind as string) ?? null, label: [d.manufacturer, d.model, d.serial].filter(Boolean).join(' ') || s(d.id) })),
      startedBy: s(ses.started_by), startedAt: from, endedBy: (ses.ended_by as string) ?? null, endedAt: ses.ended_at ? s(iso(ses.ended_at)) : null,
      endNote: (ses.end_note as string) ?? null, open: ses.ended_at == null,
      intervention: ses.intervention_at ? { at: s(iso(ses.intervention_at)), note: s(ses.intervention_note) } : null,
      window: { from, to }, parameters: params,
      dataLoss: data.loss.map((l) => ({ from: s(iso(l.from_at)), to: s(iso(l.to_at)), observations: Number(l.observations), reason: s(l.reason) })),
      truncated, source: 'edge',
    });
  }
  return { sessions: out, basis: DIAGNOSTIC_BASIS };
}

export function registerFieldDiagnostics(app: Hono<Env>, deps: Deps, h: DiagnosticsHelpers) {
  async function workerVisit(p: Principal, id: string): Promise<Row> {
    const v = await h.visibleVisit(p, id);
    if (!h.isWorker(p, v)) throw new ApiError('forbidden', 'only the assigned person can run diagnostic sessions on this visit');
    if (v.state !== 'in_progress') throw new ApiError('conflict', `diagnostic sessions run while the visit is in progress (it is ${s(v.state).replace('_', ' ')})`);
    // A provider uses the customer's gateway only when the delegation covers diagnostic sessions.
    if (v.provider_tenant_id != null && !((v.del_activities as string[] | null) ?? []).includes('diagnostic_session')) {
      throw new ApiError('forbidden', 'the delegation for this visit does not cover diagnostic sessions');
    }
    return v;
  }
  const auditBoth = async (q: Parameters<typeof audit>[0], c: Context<Env>, v: Row, action: string, targetId: string, detail: Record<string, unknown>) => {
    for (const t of new Set([s(v.tenant_id), ...(v.provider_tenant_id ? [s(v.provider_tenant_id)] : [])])) {
      await audit(q, c, { tenantId: t, action, category: 'energy', targetType: 'edge_diagnostic_session', targetId, detail: { visitId: v.id, ...detail } });
    }
  };

  /** Gateways the assignee may use for this visit: active at the installation, with mapped equipment. */
  app.get('/v1/field/visits/:id/diagnostic-gateways', async (c) => {
    const p = requireAuth(c);
    const v = await workerVisit(p, c.req.param('id'));
    const rows = (await deps.db.sys((q) => q.query<Row>(`SELECT g.id, g.name, g.last_seen_at, m.device_id, d.kind, d.manufacturer, d.model, d.serial,
        (SELECT max(o.observed_at) FROM edge_observations o WHERE o.gateway_id=g.id AND o.device_id=m.device_id) AS last_observed_at
      FROM edge_gateways g JOIN edge_equipment_mappings m ON m.gateway_id=g.id AND m.removed_at IS NULL JOIN energy_devices d ON d.id=m.device_id
      WHERE g.tenant_id=$1 AND g.energy_site_id=$2 AND g.status='active' ORDER BY g.name, g.id, d.kind, d.id`, [v.tenant_id, v.energy_site_id]))).rows;
    const byId = new Map<string, { id: string; name: string; lastSeenAt: string | null; devices: { id: string; kind: string | null; label: string; lastObservedAt: string | null }[] }>();
    for (const r of rows) {
      const g = byId.get(s(r.id)) ?? { id: s(r.id), name: s(r.name), lastSeenAt: iso(r.last_seen_at), devices: [] };
      g.devices.push({ id: s(r.device_id), kind: (r.kind as string) ?? null, label: [r.manufacturer, r.model, r.serial].filter(Boolean).join(' ') || s(r.device_id), lastObservedAt: iso(r.last_observed_at) });
      byId.set(g.id, g);
    }
    return c.json({ data: [...byId.values()] });
  });

  const Start = z.object({ gatewayId: z.string().regex(/^egw_[a-z0-9]{8,40}$/), deviceIds: z.array(z.string().min(1).max(64)).min(1).max(64).optional() });
  app.post('/v1/field/visits/:id/diagnostic-sessions', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Start);
    const v = await workerVisit(p, c.req.param('id'));
    const mapped = (await deps.db.sys((q) => q.query<{ device_id: string }>(`SELECT m.device_id FROM edge_equipment_mappings m JOIN edge_gateways g ON g.id=m.gateway_id
      WHERE g.id=$1 AND g.tenant_id=$2 AND g.energy_site_id=$3 AND g.status='active' AND m.removed_at IS NULL ORDER BY m.device_id`, [req.gatewayId, v.tenant_id, v.energy_site_id]))).rows.map((r) => r.device_id);
    // A gateway elsewhere, of another organisation, or not active is indistinguishable from an unknown one.
    if (!mapped.length) throw new ApiError('unprocessable', 'no active gateway with mapped equipment by that id at this installation');
    const devices = req.deviceIds ? [...new Set(req.deviceIds)] : mapped;
    if (devices.some((d) => !mapped.includes(d))) throw new ApiError('unprocessable', 'every device must be mapped on that gateway');
    const id = newId('eds');
    const now = deps.now();
    try {
      await deps.db.tx(await h.requestCtx(p), async (q) => {
        await q.query(`INSERT INTO edge_diagnostic_sessions (id, visit_id, tenant_id, energy_site_id, gateway_id, device_ids, actor_tenant_id, started_by, started_at)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`, [id, v.id, v.tenant_id, v.energy_site_id, req.gatewayId, devices, s(v.provider_tenant_id ?? v.tenant_id), p.userId, now]);
        await auditBoth(q, c, v, 'field.diagnostic.started', id, { gatewayId: req.gatewayId, devices: devices.length });
      });
    } catch (e) {
      if ((e as { code?: string }).code === '23505') throw new ApiError('conflict', 'a diagnostic session is already open on this visit; end it first');
      throw e;
    }
    return c.json({ id, startedAt: now.toISOString(), deviceIds: devices }, 201);
  });

  async function openSession(v: Row, sid: string): Promise<Row> {
    const ses = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM edge_diagnostic_sessions WHERE id=$1 AND visit_id=$2', [sid, v.id]))).rows[0];
    if (!ses) throw new ApiError('not_found', 'diagnostic session not found');
    if (ses.ended_at) throw new ApiError('conflict', 'the diagnostic session has ended');
    return ses;
  }

  const Mark = z.object({ at: z.iso.datetime({ offset: true }).optional(), note: z.string().trim().min(5).max(500) });
  app.post('/v1/field/visits/:id/diagnostic-sessions/:sid/intervention', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Mark);
    const v = await workerVisit(p, c.req.param('id'));
    const ses = await openSession(v, c.req.param('sid'));
    if (ses.intervention_at) throw new ApiError('conflict', 'the intervention time is already marked for this session');
    const now = deps.now();
    const at = req.at ? new Date(req.at) : now;
    if (at.getTime() > now.getTime()) throw new ApiError('unprocessable', 'the intervention time cannot be in the future');
    if (at.getTime() <= new Date(s(ses.started_at)).getTime()) throw new ApiError('unprocessable', 'the intervention time must be after the session started');
    await deps.db.tx(await h.requestCtx(p), async (q) => {
      const u = await q.query(`UPDATE edge_diagnostic_sessions SET intervention_at=$2, intervention_note=$3 WHERE id=$1 AND ended_at IS NULL AND intervention_at IS NULL RETURNING id`, [ses.id, at, req.note]);
      if (!u.rows.length) throw new ApiError('conflict', 'the session changed meanwhile; reload it');
      await auditBoth(q, c, v, 'field.diagnostic.intervention', s(ses.id), { at: at.toISOString() });
    });
    return c.json({ id: ses.id, intervention: { at: at.toISOString(), note: req.note } });
  });

  const End = z.object({ note: z.string().trim().max(2000).optional() });
  app.post('/v1/field/visits/:id/diagnostic-sessions/:sid/end', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, End);
    const v = await workerVisit(p, c.req.param('id'));
    const ses = await openSession(v, c.req.param('sid'));
    const now = deps.now();
    if (ses.intervention_at && now.getTime() <= new Date(s(ses.intervention_at)).getTime()) throw new ApiError('conflict', 'the session cannot end before its intervention time');
    await deps.db.tx(await h.requestCtx(p), async (q) => {
      const u = await q.query(`UPDATE edge_diagnostic_sessions SET ended_at=$2, ended_by=$3, end_note=$4 WHERE id=$1 AND ended_at IS NULL RETURNING id`, [ses.id, now, p.userId, req.note || null]);
      if (!u.rows.length) throw new ApiError('conflict', 'the session changed meanwhile; reload it');
      await auditBoth(q, c, v, 'field.diagnostic.ended', s(ses.id), {});
    });
    return c.json({ id: ses.id, endedAt: now.toISOString() });
  });

  app.get('/v1/field/visits/:id/diagnostics', async (c) => {
    const p = requireAuth(c);
    const v = await h.visibleVisit(p, c.req.param('id'));
    // As for the visit's other records: a provider whose delegation has ended keeps the visit but not the customer's data.
    if (!h.recordsVisible(p, v)) return c.json({ recordsVisible: false, sessions: [], basis: DIAGNOSTIC_BASIS });
    const d = await visitDiagnostics(deps, s(v.id));
    return c.json({ recordsVisible: true, canRun: h.isWorker(p, v) && v.state === 'in_progress', ...d });
  });
}
