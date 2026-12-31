// Gateways of Tropos Edge: enrolment, approval by fingerprint, configuration, readings, health and losses (C.9E.1; ADR-0010; docs/98 §4; migration 0080).
//
// Two kinds of caller:
//  • People (Energy): create a gateway for one installation, issue a single-use enrolment code, approve the gateway's
//    key by comparing its fingerprint, map registered equipment to a versioned profile, revoke. energy.write at the
//    installation for changes; energy.read to see.
//  • Gateways: enrol once with the code and an Ed25519 public key; after approval, every request is signed (gateway id,
//    timestamp, single-use nonce, body hash). Scope always comes from the gateway record, never from the payload.
//
// Read-only: there is no command channel. A gateway pulls its configuration; it can send telemetry and health only.
// Telemetry is idempotent by (gateway, batch id); observations are unique per equipment, parameter and instant, so a
// duplicated or out-of-order batch never counts twice. The acknowledgement is returned only after commit.
import type { Context, Hono } from 'hono';
import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';
import { z } from 'zod';
import {
  CLOCK_SKEW_MS, EDGE_PROTOCOL, GatewayConfig, Health, MAX_BATCH_BYTES, MIN_AGENT_VERSION, Profile, SIGNATURE_HEADERS, SIGNATURE_WINDOW_MS, STALE_AFTER_MS,
  SUPPORTED_PROTOCOLS, TelemetryBatch, canonicalRequest, counterIntervals, keyFingerprint, profileRef, sha256Hex, versionAtLeast, type HealthReceipt, type TelemetryAck,
} from '@tropos/edge-protocol';
import type { Deps, Env } from './common';
import { audit, body, iso, newId, requireAuth } from './common';
import type { Queryable } from '../db/db';
import { ApiError } from '../http/errors';
import { siteAllowed, tenantsWith, type Principal } from '../auth/principal';
import { contactLimitMs } from '../services/edge-monitor';

type Row = Record<string, unknown>;
const s = (v: unknown) => v as string;
const notFound = (what: string) => new ApiError('not_found', `${what} not found`);
const ENROL_HOURS = 24;
/** Microseconds since 1970 of an ISO instant: PostgreSQL keeps six decimals, JavaScript dates only three. */
function epochMicros(t: string): string {
  const f = /\.(\d+)/.exec(t)?.[1] ?? '';
  return (BigInt(Math.floor(Date.parse(t.replace(/\.\d+/, '')) / 1000)) * 1_000_000n + BigInt(f.slice(0, 6).padEnd(6, '0')) + (Number(f[6] ?? 0) >= 5 ? 1n : 0n)).toString();
}
const codeHash = (code: string) => createHash('sha256').update(code.trim().toUpperCase()).digest('hex');
/** Single-use code, shown once: TEC-XXXX-XXXX-XXXX-XXXX (Crockford-style alphabet, no I/L/O/U). */
function newCode(): string {
  const A = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const b = randomBytes(16);
  return `TEC-${Array.from({ length: 4 }, (_, g) => Array.from({ length: 4 }, (_, i) => A[b[g * 4 + i]! % 32]).join('')).join('-')}`;
}
/** Equipment addresses on the gateway's own local network only: private IPv4 or loopback (laboratory simulator). */
export function allowedEquipmentHost(h: string): boolean {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  if ([m[1], m[2], m[3], m[4]].some((x) => Number(x) > 255)) return false;
  return a === 10 || a === 127 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168);
}

/** Ends what a gateway may deliver, with its keys and its open enrolments. Also used while a restored system is reconciled (modules/recovery.ts). */
export async function endGateway(q: Queryable, c: Context<Env>, g: Row, status: 'revoked' | 'decommissioned', userId: string, reason: string, now: Date, because: Record<string, unknown> = {}): Promise<void> {
  await q.query(`UPDATE edge_gateways SET status=$2, revoked_by=$3, revoked_at=$4, revoke_reason=$5 WHERE id=$1`, [g.id, status, userId, now, reason]);
  await q.query(`UPDATE edge_gateway_keys SET status=CASE WHEN status='pending' THEN 'rejected' ELSE 'revoked' END, decided_at=$2 WHERE gateway_id=$1 AND status IN ('pending','approved')`, [g.id, now]);
  await q.query('UPDATE edge_enrolments SET withdrawn_at=$2 WHERE gateway_id=$1 AND used_at IS NULL AND withdrawn_at IS NULL', [g.id, now]);
  await audit(q, c, { tenantId: s(g.tenant_id), action: `edge.gateway.${status}`, category: 'config', targetType: 'edge_gateway', targetId: s(g.id), detail: { reason, ...because } });
}

export function registerEdge(app: Hono<Env>, deps: Deps) {
  // ── Helpers for people ──
  async function loadGateway(id: string): Promise<Row | null> {
    if (!/^egw_[a-z0-9]{8,40}$/.test(id)) return null;
    return (await deps.db.sys((q) => q.query<Row>('SELECT g.*, e.name AS site_name FROM edge_gateways g JOIN energy_sites e ON e.id=g.energy_site_id WHERE g.id=$1', [id]))).rows[0] ?? null;
  }
  async function gatewayFor(p: Principal, id: string, write: boolean): Promise<Row> {
    const g = await loadGateway(id);
    if (!g || !siteAllowed(p, 'energy.read', s(g.tenant_id), s(g.energy_site_id))) throw notFound('gateway');
    if (write && !siteAllowed(p, 'energy.write', s(g.tenant_id), s(g.energy_site_id))) throw new ApiError('forbidden', 'energy.write required for this installation');
    return g;
  }
  const gatewayDto = (g: Row, now: Date) => ({
    id: g.id, tenantId: g.tenant_id, energySiteId: g.energy_site_id, siteName: g.site_name ?? null, name: g.name, status: g.status, configRevision: g.config_revision,
    pollSeconds: g.poll_seconds, agentVersion: g.agent_version ?? null, hardware: g.hardware ?? null, lastSeenAt: iso(g.last_seen_at),
    // Connectivity is a fact about the gateway only; equipment communication and data freshness are reported separately.
    connectivity: !g.last_seen_at ? 'never_connected' : now.getTime() - new Date(s(g.last_seen_at)).getTime() <= contactLimitMs(Number(g.poll_seconds)) ? 'online' : 'offline',
    lastHealth: g.last_health ?? null,
    // What Core knows about the reports themselves (B49): the last one it accepted and the last signed one it refused.
    // The later of the two holds now. A report that never arrived leaves nothing here, and Core cannot say why.
    healthReport: { acceptedAt: iso((g.last_health as { receivedAt?: string } | null)?.receivedAt), refusedAt: iso(g.health_refused_at), refusedReason: g.health_refused_reason ?? null },
    approvedAt: iso(g.approved_at), revokedAt: iso(g.revoked_at), revokeReason: g.revoke_reason ?? null, createdAt: iso(g.created_at),
  });
  async function issueCode(c: Context<Env>, p: Principal, g: Row) {
    const code = newCode();
    const now = deps.now();
    const expires = new Date(now.getTime() + ENROL_HOURS * 3_600_000);
    await deps.db.sys(async (q) => {
      await q.query('UPDATE edge_enrolments SET withdrawn_at=$2 WHERE gateway_id=$1 AND used_at IS NULL AND withdrawn_at IS NULL', [g.id, now]);
      await q.query('INSERT INTO edge_enrolments (id, gateway_id, tenant_id, code_hash, expires_at, created_by, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)',
        [newId('een'), g.id, g.tenant_id, codeHash(code), expires, p.userId, now]);
    });
    await deps.db.tx({ tenantIds: [s(g.tenant_id)], userId: p.userId }, (q) => audit(q, c, { tenantId: s(g.tenant_id), action: 'edge.enrolment_code.issued', category: 'config', targetType: 'edge_gateway', targetId: s(g.id), detail: { expiresAt: expires.toISOString() } }));
    // The code itself is returned once and never stored or logged in clear.
    return { enrolmentCode: code, expiresAt: expires.toISOString(), shownOnce: true };
  }

  // ── Gateways (people) ──
  const CreateGateway = z.object({ tenantId: z.string().regex(/^ten_[a-z0-9_]+$/), energySiteId: z.string().min(1).max(64), name: z.string().trim().min(1).max(120), pollSeconds: z.number().int().min(5).max(3600).optional() });
  app.post('/v1/edge/gateways', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, CreateGateway);
    if (!siteAllowed(p, 'energy.read', req.tenantId, req.energySiteId)) throw notFound('installation');
    if (!siteAllowed(p, 'energy.write', req.tenantId, req.energySiteId)) throw new ApiError('forbidden', 'energy.write required for this installation');
    const site = (await deps.db.tx({ tenantIds: [req.tenantId], userId: p.userId }, (q) => q.query('SELECT 1 FROM energy_sites WHERE id=$1 AND tenant_id=$2', [req.energySiteId, req.tenantId]))).rows[0];
    if (!site) throw notFound('installation');
    const id = `egw_${randomBytes(10).toString('hex')}`;
    const now = deps.now();
    await deps.db.tx({ tenantIds: [req.tenantId], userId: p.userId }, async (q) => {
      await q.query(`INSERT INTO edge_gateways (id, tenant_id, energy_site_id, name, poll_seconds, created_by, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [id, req.tenantId, req.energySiteId, req.name, req.pollSeconds ?? 60, p.userId, now]);
      await audit(q, c, { tenantId: req.tenantId, action: 'edge.gateway.created', category: 'config', targetType: 'edge_gateway', targetId: id, detail: { energySiteId: req.energySiteId } });
    });
    const g = (await loadGateway(id))!;
    return c.json({ gateway: gatewayDto(g, now), ...(await issueCode(c, p, g)) }, 201);
  });

  app.post('/v1/edge/gateways/:id/enrolment-code', async (c) => {
    const p = requireAuth(c);
    const g = await gatewayFor(p, c.req.param('id'), true);
    if (!['pending', 'active'].includes(s(g.status))) throw new ApiError('conflict', `a ${s(g.status).replace('_', ' ')} gateway cannot be given a code`);
    // For an active gateway this starts a key rotation: the new key needs approval before it is used.
    return c.json(await issueCode(c, p, g), 201);
  });

  app.get('/v1/edge/gateways', async (c) => {
    const p = requireAuth(c);
    const tenants = tenantsWith(p, 'energy.read');
    if (tenants !== '*' && !tenants.length) throw new ApiError('forbidden', 'energy.read required');
    const site = c.req.query('energySiteId') ?? null;
    const rows = (await deps.db.tx({ tenantIds: tenants, userId: p.userId }, (q) => q.query<Row>(`SELECT g.*, e.name AS site_name FROM edge_gateways g JOIN energy_sites e ON e.id=g.energy_site_id
      WHERE ($1::text IS NULL OR g.energy_site_id=$1) ORDER BY g.created_at DESC LIMIT 500`, [site]))).rows;
    const now = deps.now();
    return c.json({ data: rows.filter((g) => siteAllowed(p, 'energy.read', s(g.tenant_id), s(g.energy_site_id))).map((g) => gatewayDto(g, now)) });
  });

  app.get('/v1/edge/gateways/:id', async (c) => {
    const p = requireAuth(c);
    const g = await gatewayFor(p, c.req.param('id'), false);
    const t = s(g.tenant_id);
    const d = await deps.db.tx({ tenantIds: [t], userId: p.userId }, async (q) => ({
      keys: (await q.query<Row>('SELECT id, fingerprint, status, submitted_at, decided_by, decided_at FROM edge_gateway_keys WHERE gateway_id=$1 ORDER BY submitted_at DESC', [g.id])).rows,
      mappings: (await q.query<Row>(`SELECT m.*, d.kind, d.manufacturer, d.model, d.serial,
          (SELECT max(o.observed_at) FROM edge_observations o WHERE o.device_id=m.device_id AND o.gateway_id=m.gateway_id) AS last_observed_at,
          (SELECT max(o.observed_at) FROM edge_observations o WHERE o.device_id=m.device_id AND o.gateway_id=m.gateway_id AND o.quality='good') AS last_good_at
        FROM edge_equipment_mappings m JOIN energy_devices d ON d.id=m.device_id WHERE m.gateway_id=$1 AND m.removed_at IS NULL ORDER BY m.created_at`, [g.id])).rows,
      codes: (await q.query<Row>('SELECT id, expires_at, created_at, used_at, withdrawn_at FROM edge_enrolments WHERE gateway_id=$1 ORDER BY created_at DESC LIMIT 10', [g.id])).rows,
      loss: (await q.query<Row>('SELECT from_at, to_at, observations, reason, reported_at FROM edge_data_loss WHERE gateway_id=$1 ORDER BY reported_at DESC LIMIT 50', [g.id])).rows,
      // Damaged queues (B50): each once, as it was reported. How many readings were lost with them is not known.
      damage: (await q.query<Row>(`SELECT detail, occurred_at FROM audit_events WHERE target_id=$1 AND tenant_id=$2 AND action='edge.queue.damaged' ORDER BY occurred_at DESC, id DESC LIMIT 50`, [g.id, t])).rows,
      signals: (await q.query<Row>('SELECT signal, detail, opened_at, last_observed_at, resolved_at FROM edge_gateway_signals WHERE gateway_id=$1 ORDER BY resolved_at IS NOT NULL, opened_at DESC LIMIT 20', [g.id])).rows,
      batches: (await q.query<Row>('SELECT count(*)::int AS n, max(received_at) AS last FROM edge_batches WHERE gateway_id=$1', [g.id])).rows[0]!,
    }));
    const now = deps.now();
    const polls = ((g.last_health as { polls?: { equipment: string; ok: boolean; at: string; error?: string }[] } | null)?.polls) ?? [];
    return c.json({
      gateway: gatewayDto(g, now),
      keys: d.keys.map((k) => ({ id: k.id, fingerprint: k.fingerprint, status: k.status, submittedAt: iso(k.submitted_at), decidedBy: k.decided_by ?? null, decidedAt: iso(k.decided_at) })),
      enrolmentCodes: d.codes.map((e) => ({ id: e.id, state: e.used_at ? 'used' : e.withdrawn_at ? 'withdrawn' : new Date(s(e.expires_at)).getTime() <= now.getTime() ? 'expired' : 'open', expiresAt: iso(e.expires_at), createdAt: iso(e.created_at) })),
      mappings: d.mappings.map((m) => {
        const poll = polls.find((x) => x.equipment === m.device_id);
        return { id: m.id, deviceId: m.device_id, device: `${s(m.kind)} · ${m.manufacturer ?? '—'} ${m.model ?? '—'}${m.serial ? ` · serial ${s(m.serial)}` : ''}`, profile: `${s(m.profile_key)}@${m.profile_version}`,
          host: m.host, port: m.port, unitId: m.unit_id, createdAt: iso(m.created_at),
          // Three separate facts: did the last poll reach the equipment; when did it last report anything; when last a good value.
          communication: poll ? { ok: poll.ok, at: poll.at, error: poll.error ?? null } : null, lastObservedAt: iso(m.last_observed_at), lastGoodAt: iso(m.last_good_at) };
      }),
      dataLoss: d.loss.map((l) => ({ from: iso(l.from_at), to: iso(l.to_at), observations: l.observations, reason: l.reason, reportedAt: iso(l.reported_at) })),
      queueDamage: d.damage.map((x) => { const v = x.detail as { at: string; recovered: number }; return { at: v.at, recovered: v.recovered, reportedAt: iso(x.occurred_at) }; }),
      signals: d.signals.map((x) => ({ signal: x.signal, detail: x.detail, openedAt: iso(x.opened_at), lastObservedAt: iso(x.last_observed_at), resolvedAt: iso(x.resolved_at) })),
      batches: { count: d.batches.n, lastReceivedAt: iso(d.batches.last) },
    });
  });

  const Approve = z.object({ fingerprint: z.string().trim().regex(/^([0-9A-Fa-f]{4}-){7}[0-9A-Fa-f]{4}$/) });
  app.post('/v1/edge/gateways/:id/approve', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Approve);
    const g = await gatewayFor(p, c.req.param('id'), true);
    if (g.status !== 'awaiting_approval') throw new ApiError('conflict', 'no key is waiting for approval');
    const now = deps.now();
    const t = s(g.tenant_id);
    await deps.db.tx({ tenantIds: [t], userId: p.userId }, async (q) => {
      const k = (await q.query<Row>(`SELECT id, fingerprint FROM edge_gateway_keys WHERE gateway_id=$1 AND status='pending' FOR UPDATE`, [g.id])).rows[0];
      if (!k) throw new ApiError('conflict', 'no key is waiting for approval');
      // The administrator types the fingerprint the gateway displays: approval of a key nobody has compared is refused.
      if (s(k.fingerprint) !== req.fingerprint.toUpperCase()) throw new ApiError('unprocessable', 'the fingerprint does not match the key this gateway submitted; do not approve');
      await q.query(`UPDATE edge_gateway_keys SET status='superseded', decided_at=$2 WHERE gateway_id=$1 AND status='approved'`, [g.id, now]);
      await q.query(`UPDATE edge_gateway_keys SET status='approved', decided_by=$2, decided_at=$3 WHERE id=$1`, [k.id, p.userId, now]);
      await q.query(`UPDATE edge_gateways SET status='active', approved_by=$2, approved_at=$3, config_revision=config_revision+1 WHERE id=$1 AND status='awaiting_approval'`, [g.id, p.userId, now]);
      await audit(q, c, { tenantId: t, action: 'edge.gateway.key_approved', category: 'config', targetType: 'edge_gateway', targetId: s(g.id), detail: { keyId: k.id, fingerprint: k.fingerprint } });
    });
    return c.json({ id: g.id, status: 'active' });
  });

  const Revoke = z.object({ reason: z.string().trim().min(5).max(500), decommission: z.boolean().optional() });
  app.post('/v1/edge/gateways/:id/revoke', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, Revoke);
    const g = await gatewayFor(p, c.req.param('id'), true);
    if (['revoked', 'decommissioned'].includes(s(g.status))) throw new ApiError('conflict', `the gateway is already ${s(g.status)}`);
    const status = req.decommission ? 'decommissioned' : 'revoked';
    const now = deps.now();
    const t = s(g.tenant_id);
    await deps.db.tx({ tenantIds: [t], userId: p.userId }, (q) => endGateway(q, c, g, status, p.userId, req.reason, now));
    return c.json({ id: g.id, status });
  });

  const MappingIn = z.object({ deviceId: z.string().min(1).max(64), profile: z.string().regex(/^[a-z][a-z0-9_.-]{1,63}@\d+$/), host: z.string().max(64), port: z.number().int().min(1).max(65535).default(502), unitId: z.number().int().min(0).max(255).default(1) });
  app.post('/v1/edge/gateways/:id/mappings', async (c) => {
    const p = requireAuth(c);
    const req = await body(c, MappingIn);
    const g = await gatewayFor(p, c.req.param('id'), true);
    if (['revoked', 'decommissioned'].includes(s(g.status))) throw new ApiError('conflict', `the gateway is ${s(g.status)}`);
    if (!allowedEquipmentHost(req.host)) throw new ApiError('unprocessable', 'equipment must be addressed on the gateway\'s local network (private IPv4 address)');
    const [key, ver] = req.profile.split('@') as [string, string];
    const t = s(g.tenant_id);
    const id = newId('emp');
    await deps.db.tx({ tenantIds: [t], userId: p.userId }, async (q) => {
      if (!(await q.query('SELECT 1 FROM energy_devices WHERE id=$1 AND energy_site_id=$2 AND tenant_id=$3', [req.deviceId, g.energy_site_id, t])).rows.length) throw notFound('equipment at this installation');
      if (!(await q.query('SELECT 1 FROM edge_profiles WHERE key=$1 AND version=$2', [key, Number(ver)])).rows.length) throw new ApiError('unprocessable', 'unknown equipment profile');
      if ((await q.query('SELECT 1 FROM edge_equipment_mappings WHERE gateway_id=$1 AND device_id=$2 AND removed_at IS NULL', [g.id, req.deviceId])).rows.length) throw new ApiError('conflict', 'this equipment is already mapped on this gateway');
      await q.query(`INSERT INTO edge_equipment_mappings (id, gateway_id, tenant_id, energy_site_id, device_id, profile_key, profile_version, host, port, unit_id, created_by, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
        [id, g.id, t, g.energy_site_id, req.deviceId, key, Number(ver), req.host, req.port, req.unitId, p.userId, deps.now()]);
      await q.query('UPDATE edge_gateways SET config_revision=config_revision+1 WHERE id=$1', [g.id]);
      await audit(q, c, { tenantId: t, action: 'edge.mapping.added', category: 'config', targetType: 'edge_gateway', targetId: s(g.id), detail: { deviceId: req.deviceId, profile: req.profile } });
    });
    return c.json({ id }, 201);
  });

  app.post('/v1/edge/gateways/:id/mappings/:mappingId/remove', async (c) => {
    const p = requireAuth(c);
    const g = await gatewayFor(p, c.req.param('id'), true);
    const t = s(g.tenant_id);
    await deps.db.tx({ tenantIds: [t], userId: p.userId }, async (q) => {
      const u = await q.query(`UPDATE edge_equipment_mappings SET removed_by=$3, removed_at=$4 WHERE id=$1 AND gateway_id=$2 AND removed_at IS NULL RETURNING device_id`, [c.req.param('mappingId'), g.id, p.userId, deps.now()]);
      if (!u.rows.length) throw notFound('mapping');
      await q.query('UPDATE edge_gateways SET config_revision=config_revision+1 WHERE id=$1', [g.id]);
      await audit(q, c, { tenantId: t, action: 'edge.mapping.removed', category: 'config', targetType: 'edge_gateway', targetId: s(g.id), detail: { mappingId: c.req.param('mappingId') } });
    });
    return c.json({ removed: true });
  });

  app.get('/v1/edge/profiles', async (c) => {
    requireAuth(c);
    const rows = (await deps.db.sys((q) => q.query<Row>('SELECT * FROM edge_profiles ORDER BY key, version'))).rows;
    return c.json({ data: rows.map((r) => ({ ref: `${s(r.key)}@${r.version}`, key: r.key, version: r.version, manufacturer: r.manufacturer, model: r.model, firmware: r.firmware ?? null,
      verification: r.verification, sourceDocument: r.source_document, minPollSeconds: r.min_poll_seconds, parameters: (r.definition as { parameters: unknown[] }).parameters })),
      note: 'A profile describes one register map; "supports Modbus" never implies compatibility. Only verified profiles may be used with real equipment.' });
  });

  app.get('/v1/edge/observations', async (c) => {
    const p = requireAuth(c);
    const site = c.req.query('energySiteId') ?? '';
    const device = c.req.query('deviceId') ?? null;
    const parameter = c.req.query('parameter') ?? null;
    const from = c.req.query('from') ?? new Date(deps.now().getTime() - 86_400_000).toISOString();
    const to = c.req.query('to') ?? deps.now().toISOString();
    if (!Number.isFinite(Date.parse(from)) || !Number.isFinite(Date.parse(to))) throw new ApiError('bad_request', 'from and to must be timestamps');
    const tenant = (await deps.db.sys((q) => q.query<{ tenant_id: string }>('SELECT tenant_id FROM energy_sites WHERE id=$1', [site]))).rows[0]?.tenant_id;
    if (!tenant || !siteAllowed(p, 'energy.read', tenant, site)) throw notFound('installation');
    const LISTED = 20_000, COUNTED = 200_000;
    const found = (await deps.db.tx({ tenantIds: [tenant], userId: p.userId }, (q) => q.query<Row>(`SELECT device_id, parameter, value, unit, quality, observed_at, received_at, stale, gateway_id
      FROM edge_observations WHERE energy_site_id=$1 AND ($2::text IS NULL OR device_id=$2) AND ($3::text IS NULL OR parameter=$3) AND observed_at >= $4 AND observed_at <= $5
      ORDER BY observed_at DESC LIMIT ${LISTED + 1}`, [site, device, parameter, from, to]))).rows;
    // The latest readings when there are more than a list can hold; the energy below is made of every reading of the counter, listed or not.
    const truncated = found.length > LISTED, rows = found.slice(0, LISTED).reverse();
    const data = rows.map((r) => ({ deviceId: r.device_id, parameter: r.parameter, value: r.value == null ? null : Number(r.value), unit: r.unit, quality: r.quality, observedAt: iso(r.observed_at), receivedAt: iso(r.received_at), stale: r.stale, gatewayId: r.gateway_id, source: 'edge' }));
    // Energy only between real counter readings; resets and gaps are reported, never counted or filled.
    const readings = parameter && parameter !== 'ac_energy_total_kwh' ? [] : (await deps.db.tx({ tenantIds: [tenant], userId: p.userId }, (q) => q.query<Row>(`SELECT device_id, value, quality, observed_at FROM edge_observations
      WHERE energy_site_id=$1 AND ($2::text IS NULL OR device_id=$2) AND parameter='ac_energy_total_kwh' AND observed_at >= $3 AND observed_at <= $4 ORDER BY observed_at LIMIT ${COUNTED + 1}`, [site, device, from, to]))).rows;
    if (readings.length > COUNTED) throw new ApiError('unprocessable', 'the period holds too many readings to add up at once; ask for a shorter one');
    const counters = [...new Set(readings.map((d) => d.device_id as string))].map((dev) => {
      const intervals = counterIntervals(readings.filter((d) => d.device_id === dev).map((d) => ({ observedAt: iso(d.observed_at)!, value: d.value == null ? null : Number(d.value), quality: d.quality as string })));
      return { deviceId: dev, intervals: intervals.slice(-LISTED), observedKwh: Math.round(intervals.reduce((a, i) => a + (i.kwh ?? 0), 0) * 1e4) / 1e4, resets: intervals.filter((i) => i.flag === 'reset').length, gaps: intervals.filter((i) => i.flag === 'gap').length };
    });
    return c.json({ energySiteId: site, from, to, truncated, data, counters, basis: 'Edge observations as received. Energy is the difference between consecutive cumulative counter readings; a counter decrease (reset) and gaps are shown, not counted or filled. Not yet merged into installation energy intervals.' });
  });

  // ── Gateways (machines) ──
  const Enrol = z.object({ code: z.string().trim().min(10).max(40), publicKey: z.string().regex(/^[A-Za-z0-9+/=]{40,200}$/), agentVersion: z.string().max(32), hardware: z.string().max(64).optional() });
  app.post('/v1/edge/enrol', async (c) => {
    const req = await body(c, Enrol);
    let der: Buffer;
    try {
      der = Buffer.from(req.publicKey, 'base64');
      if (createPublicKey({ key: der, format: 'der', type: 'spki' }).asymmetricKeyType !== 'ed25519') throw new Error('type');
    } catch { throw new ApiError('bad_request', 'publicKey must be an Ed25519 public key (SPKI DER, base64)'); }
    const fingerprint = keyFingerprint(der);
    const now = deps.now();
    const r = await deps.db.sys(async (q) => {
      const e = (await q.query<Row>(`SELECT e.*, g.status AS gstatus FROM edge_enrolments e JOIN edge_gateways g ON g.id=e.gateway_id WHERE e.code_hash=$1 FOR UPDATE OF e`, [codeHash(req.code)])).rows[0];
      // One answer for every unusable code (unknown, used, withdrawn, expired), so codes cannot be probed.
      if (!e || e.used_at || e.withdrawn_at || new Date(s(e.expires_at)).getTime() <= now.getTime() || !['pending', 'active'].includes(s(e.gstatus))) return null;
      await q.query('UPDATE edge_enrolments SET used_at=$2 WHERE id=$1', [e.id, now]);
      await q.query(`UPDATE edge_gateway_keys SET status='rejected', decided_at=$2 WHERE gateway_id=$1 AND status='pending'`, [e.gateway_id, now]);
      await q.query(`INSERT INTO edge_gateway_keys (id, gateway_id, tenant_id, public_key, fingerprint, submitted_at) VALUES ($1,$2,$3,$4,$5,$6)`, [newId('egk'), e.gateway_id, e.tenant_id, req.publicKey, fingerprint, now]);
      await q.query(`UPDATE edge_gateways SET status='awaiting_approval', agent_version=$2, hardware=$3 WHERE id=$1`, [e.gateway_id, req.agentVersion, req.hardware ?? null]);
      await q.query(`INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, category, target_type, target_id, correlation_id, detail) VALUES ($1,NULL,'edge_gateway','edge.gateway.enrolled','config','edge_gateway',$2,$3,$4)`,
        [e.tenant_id, e.gateway_id, c.get('cid'), JSON.stringify({ fingerprint, agentVersion: req.agentVersion })]);
      return { gatewayId: s(e.gateway_id) };
    });
    if (!r) throw new ApiError('not_found', 'enrolment code not valid');
    return c.json({ gatewayId: r.gatewayId, fingerprint, status: 'awaiting_approval', next: 'An administrator must compare this fingerprint and approve the gateway before it can send data.' }, 201);
  });

  /** Verify a signed gateway request. Returns the active gateway; any failure is the same 401. */
  async function signedGateway(c: Context<Env>, raw: string): Promise<Row> {
    const H = SIGNATURE_HEADERS;
    const id = c.req.header(H.gateway) ?? '', ts = c.req.header(H.timestamp) ?? '', nonce = c.req.header(H.nonce) ?? '', sig = c.req.header(H.signature) ?? '';
    const deny = () => new ApiError('unauthenticated', 'gateway signature not accepted');
    if (!/^egw_[a-z0-9]{8,40}$/.test(id) || !/^[A-Za-z0-9_-]{16,64}$/.test(nonce) || !sig) throw deny();
    const t = Date.parse(ts), now = deps.now().getTime();
    if (!Number.isFinite(t) || Math.abs(now - t) > SIGNATURE_WINDOW_MS) throw deny();
    const g = (await deps.db.sys((q) => q.query<Row>(`SELECT g.*, k.public_key FROM edge_gateways g JOIN edge_gateway_keys k ON k.gateway_id=g.id AND k.status='approved' WHERE g.id=$1 AND g.status='active'`, [id]))).rows[0];
    if (!g) throw deny();
    let ok = false;
    try {
      const key = createPublicKey({ key: Buffer.from(s(g.public_key), 'base64'), format: 'der', type: 'spki' });
      ok = verify(null, Buffer.from(canonicalRequest(c.req.method, new URL(c.req.url).pathname, ts, nonce, raw)), key, Buffer.from(sig, 'base64'));
    } catch { ok = false; }
    if (!ok) throw deny();
    const fresh = await deps.db.sys(async (q) => {
      if (Math.random() < 0.02) await q.query('DELETE FROM edge_request_nonces WHERE seen_at < $1', [new Date(now - 2 * SIGNATURE_WINDOW_MS)]);
      return (await q.query('INSERT INTO edge_request_nonces (gateway_id, nonce, seen_at) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING nonce', [id, nonce, new Date(now)])).rows.length > 0;
    });
    if (!fresh) throw deny(); // replay
    return g;
  }
  const readRaw = async (c: Context<Env>) => {
    const raw = await c.req.text();
    if (Buffer.byteLength(raw) > MAX_BATCH_BYTES) throw new ApiError('bad_request', `request body above ${MAX_BATCH_BYTES} bytes`);
    return raw;
  };
  const parseJson = (raw: string) => { try { return JSON.parse(raw) as unknown; } catch { throw new ApiError('bad_request', 'body must be JSON'); } };

  async function configFor(g: Row): Promise<GatewayConfig> {
    const { maps, profiles } = await deps.db.sys(async (q) => ({
      maps: (await q.query<Row>('SELECT device_id, profile_key, profile_version, host, port, unit_id FROM edge_equipment_mappings WHERE gateway_id=$1 AND removed_at IS NULL ORDER BY created_at', [g.id])).rows,
      profiles: (await q.query<Row>(`SELECT p.* FROM edge_profiles p WHERE (p.key, p.version) IN (SELECT profile_key, profile_version FROM edge_equipment_mappings WHERE gateway_id=$1 AND removed_at IS NULL)`, [g.id])).rows,
    }));
    const prof: Record<string, z.infer<typeof Profile>> = {};
    for (const r of profiles) prof[`${s(r.key)}@${r.version}`] = Profile.parse({ key: r.key, version: r.version, manufacturer: r.manufacturer, model: r.model, firmware: r.firmware ?? null, verification: r.verification,
      sourceDocument: r.source_document, minPollSeconds: r.min_poll_seconds, parameters: (r.definition as { parameters: unknown[] }).parameters });
    const minPoll = Math.max(Number(g.poll_seconds), ...Object.values(prof).map((x) => x.minPollSeconds));
    return GatewayConfig.parse({ protocol: EDGE_PROTOCOL, gatewayId: g.id, configRevision: g.config_revision, pollSeconds: minPoll,
      mappings: maps.map((m) => ({ equipment: m.device_id, profile: `${s(m.profile_key)}@${m.profile_version}`, host: m.host, port: m.port, unitId: m.unit_id })), profiles: prof });
  }
  app.get('/v1/edge/config', async (c) => {
    const g = await signedGateway(c, '');
    await deps.db.sys((q) => q.query('UPDATE edge_gateways SET last_seen_at=$2 WHERE id=$1', [g.id, deps.now()]));
    return c.json(await configFor(g));
  });

  const unsupported = () => new ApiError('conflict', 'protocol or agent version not supported', { supported: { protocol: SUPPORTED_PROTOCOLS, agent: `>=${MIN_AGENT_VERSION}` } });
  app.post('/v1/edge/telemetry', async (c) => {
    const raw = await readRaw(c);
    const g = await signedGateway(c, raw);
    const j = parseJson(raw) as { protocol?: unknown; agent?: { version?: unknown } };
    if (typeof j?.protocol !== 'number' || j.protocol < SUPPORTED_PROTOCOLS[0] || j.protocol > SUPPORTED_PROTOCOLS[1] || typeof j.agent?.version !== 'string' || !versionAtLeast(j.agent.version, MIN_AGENT_VERSION)) throw unsupported();
    const parsed = TelemetryBatch.safeParse(j);
    if (!parsed.success) throw new ApiError('bad_request', 'invalid telemetry batch', parsed.error.issues.slice(0, 5).map((i) => ({ path: i.path.join('.'), message: i.message })));
    const b = parsed.data;
    const config = await configFor(g);
    const mapped = new Map(config.mappings.map((m) => [m.equipment, m]));
    const now = deps.now();
    const content = sha256Hex(JSON.stringify(b.observations));
    const ack = await deps.db.sys(async (q) => {
      await q.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`edge:${s(g.id)}:${b.batch.id}`]);
      const prior = (await q.query<{ ack: TelemetryAck; content_sha256: string | null }>('SELECT ack, content_sha256 FROM edge_batches WHERE gateway_id=$1 AND batch_id=$2', [g.id, b.batch.id])).rows[0];
      // Acknowledging different observations under a used id would make the gateway delete readings that were never stored.
      if (prior?.content_sha256 && prior.content_sha256 !== content) throw new ApiError('unprocessable', 'batch id already used for different observations');
      if (prior) return { ...prior.ack, replayed: true } as TelemetryAck;
      const a: TelemetryAck = { batchId: b.batch.id, sequence: b.batch.sequence, accepted: 0, duplicates: 0, rejected: [], stale: 0 };
      const valid: { i: number; o: (typeof b.observations)[number]; value: number | null; stale: boolean }[] = [];
      for (const [i, o] of b.observations.entries()) {
        const m = mapped.get(o.equipment);
        if (!m) { a.rejected.push({ index: i, reason: 'equipment not mapped to this gateway' }); continue; }
        const prof = config.profiles[m.profile]!;
        const def = prof.parameters.find((x) => x.name === o.parameter);
        if (!def) { a.rejected.push({ index: i, reason: `parameter not declared by ${profileRef(prof)}` }); continue; }
        if (o.unit !== def.unit) { a.rejected.push({ index: i, reason: `unit must be ${def.unit} (values are never converted)` }); continue; }
        if (o.profile !== m.profile) { a.rejected.push({ index: i, reason: `profile must be ${m.profile}` }); continue; }
        const at = Date.parse(o.observedAt);
        if (at > now.getTime() + CLOCK_SKEW_MS) { a.rejected.push({ index: i, reason: 'observedAt is in the future (clock skew)' }); continue; }
        if (o.quality === 'good' && o.value == null) { a.rejected.push({ index: i, reason: 'a good observation needs a value' }); continue; }
        valid.push({ i, o, value: o.quality === 'good' || o.quality === 'uncertain' ? o.value : null, stale: now.getTime() - at > STALE_AFTER_MS });
      }
      // One statement for the whole batch: a full batch (2,000 readings) is one round trip to the database, not 2,000.
      // ON CONFLICT keeps the first reading of an instant, also when a batch names the same instant twice.
      const col = <T,>(f: (v: (typeof valid)[number]) => T) => valid.map(f);
      const stored = new Set(!valid.length ? [] : (await q.query<{ n: string }>(`INSERT INTO edge_observations (tenant_id, energy_site_id, gateway_id, device_id, parameter, value, unit, quality, observed_at, collected_at, received_at, stale, batch_id, profile, raw)
        SELECT $1, $2, $3, x.device_id, x.parameter, x.value, x.unit, x.quality, x.observed_at, x.collected_at, $4, x.stale, $5, x.profile, x.raw::jsonb
        FROM unnest($6::text[], $7::text[], $8::numeric[], $9::text[], $10::text[], $11::timestamptz[], $12::timestamptz[], $13::boolean[], $14::text[], $15::text[]) WITH ORDINALITY
          AS x(device_id, parameter, value, unit, quality, observed_at, collected_at, stale, profile, raw, n)
        ORDER BY x.n ON CONFLICT (device_id, parameter, observed_at) DO NOTHING RETURNING device_id || '|' || parameter || '|' || (extract(epoch FROM observed_at) * 1000000)::bigint AS n`,
        [g.tenant_id, g.energy_site_id, g.id, now, b.batch.id, col((v) => v.o.equipment), col((v) => v.o.parameter), col((v) => v.value), col((v) => v.o.unit), col((v) => v.o.quality),
          col((v) => v.o.observedAt), col((v) => v.o.collectedAt), col((v) => v.stale), col((v) => v.o.profile), col((v) => (v.o.raw ? JSON.stringify(v.o.raw) : null))])).rows.map((r) => r.n));
      // The first reading recorded for an instant is kept. The same reading again is a duplicate; a different one is
      // refused and said so, never counted as if it had been stored.
      const again: typeof valid = [];
      for (const v of valid) {
        const key = `${v.o.equipment}|${v.o.parameter}|${epochMicros(v.o.observedAt)}`;
        if (stored.delete(key)) { a.accepted += 1; if (v.stale) a.stale += 1; } else again.push(v);
      }
      if (again.length) {
        const kept = (await q.query<{ value: string | null; quality: string }>(`SELECT e.value, e.quality FROM unnest($1::text[], $2::text[], $3::timestamptz[]) WITH ORDINALITY AS x(device_id, parameter, observed_at, n)
          JOIN edge_observations e ON e.device_id=x.device_id AND e.parameter=x.parameter AND e.observed_at=x.observed_at ORDER BY x.n`, [again.map((v) => v.o.equipment), again.map((v) => v.o.parameter), again.map((v) => v.o.observedAt)])).rows;
        if (kept.length !== again.length) throw new Error('an observation was neither stored nor already recorded');
        again.forEach((v, n) => {
          const k = kept[n]!;
          if (k.quality === v.o.quality && (k.value == null ? v.value == null : v.value != null && Number(k.value) === v.value)) a.duplicates += 1;
          else a.rejected.push({ index: v.i, reason: 'a different reading is already recorded for this instant' });
        });
        a.rejected.sort((x, y) => x.index - y.index);
      }
      await q.query(`INSERT INTO edge_batches (gateway_id, batch_id, tenant_id, sequence, agent_version, config_revision, ack, received_at, content_sha256) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
        [g.id, b.batch.id, g.tenant_id, b.batch.sequence, b.agent.version, b.configRevision, JSON.stringify(a), now, content]);
      await q.query('UPDATE edge_gateways SET last_seen_at=$2, agent_version=$3 WHERE id=$1', [g.id, now, b.agent.version]);
      return a;
    });
    return c.json({ ...ack, configRevision: config.configRevision });
  });

  /** A signed report that is refused leaves its time and Core's own reason (B49), so that people see it in Energy and not
   *  only at the gateway. Nothing the gateway wrote is kept. The answer to the gateway stays the error. */
  async function refuseHealth(g: Row, reason: 'unsupported_protocol' | 'invalid_report' | 'conflicting_loss', error: ApiError): Promise<never> {
    await deps.db.sys((q) => q.query('UPDATE edge_gateways SET health_refused_at=$2, health_refused_reason=$3 WHERE id=$1', [g.id, deps.now(), reason]));
    throw error;
  }
  app.post('/v1/edge/health', async (c) => {
    const raw = await readRaw(c);
    const g = await signedGateway(c, raw);
    let j: { protocol?: unknown };
    try { j = parseJson(raw) as { protocol?: unknown }; } catch (e) { return refuseHealth(g, 'invalid_report', e as ApiError); }
    if (j?.protocol !== EDGE_PROTOCOL) return refuseHealth(g, 'unsupported_protocol', unsupported());
    const parsed = Health.safeParse(j);
    if (!parsed.success) return refuseHealth(g, 'invalid_report', new ApiError('bad_request', 'invalid health report'));
    const h = parsed.data;
    const now = deps.now();
    const ids = h.dataLoss.flatMap((l) => l.id ?? []);
    if (new Set(ids).size !== ids.length) return refuseHealth(g, 'invalid_report', new ApiError('bad_request', 'a data-loss id is used twice'));
    const reused = new ApiError('conflict', 'a data-loss id was already used for another incident');
    const done = await deps.db.sys(async (q) => {
      // A report repeated after a lost response carries the same loss ids and is recorded once.
      const added: typeof h.dataLoss = [], states = new Map<string, 'recorded' | 'already_recorded'>();
      for (const l of h.dataLoss) {
        const r = await q.query('INSERT INTO edge_data_loss (gateway_id, tenant_id, from_at, to_at, observations, reason, reported_at, loss_ref) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (gateway_id, loss_ref) DO NOTHING RETURNING id', [g.id, g.tenant_id, l.from, l.to, l.observations, l.reason, now, l.id ?? null]);
        if (r.rows.length) added.push(l);
        if (!l.id) continue;
        // "Already recorded" is said only of the same incident; an id used for another one would hide a loss.
        if (!r.rows.length && !(await q.query('SELECT 1 FROM edge_data_loss WHERE gateway_id=$1 AND loss_ref=$2 AND from_at=$3 AND to_at=$4 AND observations=$5 AND reason=$6', [g.id, l.id, l.from, l.to, l.observations, l.reason])).rows.length)
          throw reused; // nothing of the report is stored
        states.set(l.id, r.rows.length ? 'recorded' : 'already_recorded');
      }
      await q.query('UPDATE edge_gateways SET last_seen_at=$2, last_health=$3, agent_version=$4 WHERE id=$1', [g.id, now, JSON.stringify({ ...h, receivedAt: now.toISOString() }), h.agent.version]);
      if (added.length) await q.query(`INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, category, target_type, target_id, correlation_id, detail) VALUES ($1,NULL,'edge_gateway','edge.data_loss.reported','energy','edge_gateway',$2,$3,$4)`,
        [g.tenant_id, g.id, c.get('cid'), JSON.stringify({ periods: added.length, observations: added.reduce((n, l) => n + l.observations, 0) })]);
      // Durable and once per incident: the latest health report is overwritten by the next one, the audit log is not.
      const damage = h.queueDamage && await q.query(`INSERT INTO audit_events (tenant_id, actor_user_id, actor_role, action, category, target_type, target_id, correlation_id, detail)
        SELECT $1,NULL,'edge_gateway','edge.queue.damaged','energy','edge_gateway',$2,$3,$4::jsonb WHERE NOT EXISTS (SELECT 1 FROM audit_events WHERE tenant_id=$1 AND target_id=$2 AND action='edge.queue.damaged' AND detail->>'at'=$5) RETURNING id`,
        [g.tenant_id, g.id, c.get('cid'), JSON.stringify({ at: h.queueDamage.at, recovered: h.queueDamage.recovered, lost: 'unknown' }), h.queueDamage.at]);
      return { recorded: added.length, states, damage: h.queueDamage ? { at: h.queueDamage.at, state: damage!.rows.length ? 'recorded' as const : 'already_recorded' as const } : null };
    }).catch((e: unknown) => { if (e === reused) return refuseHealth(g, 'conflicting_loss', reused); throw e; });
    // The receipt (C.10.2) goes out only after the transaction above has committed. Older agents ignore it.
    const receipt: HealthReceipt | undefined = h.reportId && ids.length === h.dataLoss.length
      ? { gatewayId: g.id as string, reportId: h.reportId, dataLoss: [...done.states].map(([id, state]) => ({ id, state })), queueDamage: done.damage } : undefined;
    return c.json({ received: true, configRevision: g.config_revision, dataLossRecorded: done.recorded, ...(receipt ? { receipt } : {}) });
  });

  // Edge never grants equipment control: there is no route that sends anything to a gateway or to equipment.
}
