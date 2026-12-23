// C.9E.1 Tropos Edge (migration 0080): gateway enrolment and approval, signed requests (replay, tampering, revocation),
// configuration pull, telemetry protocol 1 (idempotent, scope from the gateway, units never converted, clock skew),
// health and counted data loss, counter energy without resets or gaps, and isolation. Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import { canonicalRequest, keyFingerprint, SIGNATURE_HEADERS as H } from '@tropos/edge-protocol';
import { harness, U } from './helpers';
import { createApp } from '../src/http/app';
import { allowedEquipmentHost } from '../src/modules/edge';
import { runEdgeMonitor } from '../src/services/edge-monitor';

let h: Awaited<ReturnType<typeof harness>>;
let app: ReturnType<typeof createApp>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const MIN = 60_000;

type Gw = { id: string; key: KeyObject; pub: string; fingerprint: string };
const newKey = () => { const { publicKey, privateKey } = generateKeyPairSync('ed25519'); const der = publicKey.export({ type: 'spki', format: 'der' }); return { key: privateKey, pub: der.toString('base64'), fingerprint: keyFingerprint(der) }; };

async function signed(gw: Gw, method: 'GET' | 'POST', path: string, payload?: unknown, o: { ts?: string; nonce?: string; tamper?: boolean; key?: KeyObject } = {}) {
  const raw = payload === undefined ? '' : JSON.stringify(payload);
  const ts = o.ts ?? h.deps.now().toISOString();
  const nonce = o.nonce ?? randomBytes(12).toString('hex');
  const sig = sign(null, Buffer.from(canonicalRequest(method, path, ts, nonce, raw)), o.key ?? gw.key).toString('base64');
  const r = await app.request(path, { method, headers: { 'content-type': 'application/json', [H.gateway]: gw.id, [H.timestamp]: ts, [H.nonce]: nonce, [H.signature]: sig },
    body: method === 'GET' ? undefined : (o.tamper ? raw.replace('"value":', '"value":1') : raw) });
  const text = await r.text();
  return { status: r.status, json: text ? JSON.parse(text) : null, nonce, ts };
}
const batch = (id: string, observations: unknown[], extra: Record<string, unknown> = {}) => ({ protocol: 1, agent: { version: '0.1.0-alpha.1', hardware: 'SYNTHETIC lab' }, configRevision: 1,
  batch: { id, sequence: 1, createdAt: h.deps.now().toISOString() }, observations, ...extra });
const obs = (equipment: string, parameter: string, value: number | null, unit: string, minutesAgo = 0, extra: Record<string, unknown> = {}) => {
  const t = new Date(h.deps.now().getTime() - minutesAgo * MIN).toISOString();
  return { equipment, parameter, value, unit, observedAt: t, collectedAt: t, profile: 'synthetic.inverter@1', quality: 'good', ...extra };
};

async function newGateway(site = 'esite_harbour_cold', tenantId = 'ten_harbour', as = U.energyMgr): Promise<Gw & { code: string }> {
  const r = await h.req('POST', '/v1/edge/gateways', { as, body: { tenantId, energySiteId: site, name: 'SYNTHETIC lab gateway', pollSeconds: 30 } });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  return { id: r.json.gateway.id, code: r.json.enrolmentCode, ...newKey() };
}
async function enrolAndApprove(gw: Gw & { code: string }) {
  const e = await h.req('POST', '/v1/edge/enrol', { body: { code: gw.code, publicKey: gw.pub, agentVersion: '0.1.0-alpha.1', hardware: 'SYNTHETIC lab' } });
  expect(e.status, JSON.stringify(e.json)).toBe(201);
  expect(e.json.fingerprint).toBe(gw.fingerprint);
  const a = await h.req('POST', `/v1/edge/gateways/${gw.id}/approve`, { as: U.energyMgr, body: { fingerprint: gw.fingerprint } });
  expect(a.status, JSON.stringify(a.json)).toBe(200);
}
let G: Gw & { code: string };

beforeAll(async () => {
  h = await harness(); app = createApp(h.deps, h.svc);
  G = await newGateway();
});
afterAll(async () => { await h.close(); });

describe('enrolment and approval', () => {
  it('the code is shown once and stored only as a hash; the gateway sends nothing before approval', async () => {
    expect(G.code).toMatch(/^TEC-([0-9A-Z]{4}-){3}[0-9A-Z]{4}$/);
    const rows = await sys('SELECT code_hash FROM edge_enrolments WHERE gateway_id=$1', [G.id]);
    expect(JSON.stringify(rows)).not.toContain(G.code);
    expect((await h.req('POST', '/v1/edge/enrol', { body: { code: 'TEC-0000-0000-0000-0000', publicKey: G.pub, agentVersion: '0.1.0' } })).status).toBe(404);
    expect((await h.req('POST', '/v1/edge/enrol', { body: { code: G.code, publicKey: Buffer.from(generateKeyPairSync('ec', { namedCurve: 'P-256' }).publicKey.export({ type: 'spki', format: 'der' })).toString('base64'), agentVersion: '0.1.0' } })).status).toBe(400);
    const e = await h.req('POST', '/v1/edge/enrol', { body: { code: G.code.toLowerCase(), publicKey: G.pub, agentVersion: '0.1.0-alpha.1' } });
    expect(e.json).toMatchObject({ gatewayId: G.id, status: 'awaiting_approval', fingerprint: G.fingerprint });
    expect((await h.req('POST', '/v1/edge/enrol', { body: { code: G.code, publicKey: G.pub, agentVersion: '0.1.0' } })).status).toBe(404); // single use
    expect((await signed(G, 'GET', '/v1/edge/config')).status).toBe(401); // not approved yet
  });

  it('approval needs energy.write at the installation and the matching fingerprint', async () => {
    expect((await h.req('POST', `/v1/edge/gateways/${G.id}/approve`, { as: U.harbour, body: { fingerprint: G.fingerprint } })).status).toBe(403); // energy_owner reads only
    expect((await h.req('POST', `/v1/edge/gateways/${G.id}/approve`, { as: U.host, body: { fingerprint: G.fingerprint } })).status).toBe(404);    // another organisation
    expect((await h.req('POST', `/v1/edge/gateways/${G.id}/approve`, { as: U.energyMgr, body: { fingerprint: '0000-0000-0000-0000-0000-0000-0000-0000' } })).status).toBe(422);
    expect((await h.req('POST', `/v1/edge/gateways/${G.id}/approve`, { as: U.energyMgr, body: { fingerprint: G.fingerprint.toLowerCase() } })).json).toEqual({ id: G.id, status: 'active' });
    const cfg = await signed(G, 'GET', '/v1/edge/config');
    expect(cfg.status).toBe(200);
    expect(cfg.json).toMatchObject({ protocol: 1, gatewayId: G.id, mappings: [], profiles: {} });
  });

  it('an expired or withdrawn code cannot enrol', async () => {
    const g2 = await newGateway();
    const again = await h.req('POST', `/v1/edge/gateways/${g2.id}/enrolment-code`, { as: U.energyMgr });
    expect((await h.req('POST', '/v1/edge/enrol', { body: { code: g2.code, publicKey: g2.pub, agentVersion: '0.1.0' } })).status).toBe(404); // withdrawn by the reissue
    h.advance(25 * 3_600_000);
    try { expect((await h.req('POST', '/v1/edge/enrol', { body: { code: again.json.enrolmentCode, publicKey: g2.pub, agentVersion: '0.1.0' } })).status).toBe(404); }
    finally { h.advance(-25 * 3_600_000); }
  });
});

describe('signed requests', () => {
  it('rejects a replayed nonce, a stale timestamp, a tampered body and another key', async () => {
    const first = await signed(G, 'GET', '/v1/edge/config');
    expect(first.status).toBe(200);
    expect((await signed(G, 'GET', '/v1/edge/config', undefined, { nonce: first.nonce })).status).toBe(401);
    expect((await signed(G, 'GET', '/v1/edge/config', undefined, { ts: new Date(h.deps.now().getTime() - 10 * MIN).toISOString() })).status).toBe(401);
    expect((await signed(G, 'POST', '/v1/edge/telemetry', batch('batch_tamper01', [obs('edev_harbour_inv1', 'ac_active_power', 1, 'kW')]), { tamper: true })).status).toBe(401);
    expect((await signed(G, 'GET', '/v1/edge/config', undefined, { key: newKey().key })).status).toBe(401);
    // A user's session is not a gateway credential.
    expect((await h.req('GET', '/v1/edge/config', { as: U.energyMgr })).status).toBe(401);
  });
});

describe('mappings and telemetry', () => {
  it('maps only equipment of the gateway\'s installation, on a local address, with a known profile', async () => {
    const post = (b: Record<string, unknown>, as = U.energyMgr) => h.req('POST', `/v1/edge/gateways/${G.id}/mappings`, { as, body: { profile: 'synthetic.inverter@1', host: '127.0.0.1', port: 15020, unitId: 1, ...b } });
    expect((await post({ deviceId: 'edev_coral_inv1' })).status).toBe(404);
    expect((await post({ deviceId: 'edev_harbour_inv1', host: '8.8.8.8' })).status).toBe(422);
    expect((await post({ deviceId: 'edev_harbour_inv1', profile: 'huawei.smartlogger3000a@1' })).status).toBe(422); // not written: no register map is invented
    expect((await post({ deviceId: 'edev_harbour_inv1' }, U.harbour)).status).toBe(403);
    expect((await post({ deviceId: 'edev_harbour_inv1' })).status).toBe(201);
    expect((await post({ deviceId: 'edev_harbour_inv1' })).status).toBe(409);
    expect(['10.0.0.5', '192.168.1.20', '172.20.1.1', '127.0.0.1'].every(allowedEquipmentHost)).toBe(true);
    expect(['172.32.0.1', '8.8.8.8', 'example.invalid', '999.1.1.1', '169.254.1.1'].some(allowedEquipmentHost)).toBe(false);
    const cfg = (await signed(G, 'GET', '/v1/edge/config')).json;
    expect(cfg.mappings).toEqual([{ equipment: 'edev_harbour_inv1', profile: 'synthetic.inverter@1', host: '127.0.0.1', port: 15020, unitId: 1 }]);
    expect(cfg.profiles['synthetic.inverter@1'].verification).toBe('synthetic');
    expect(JSON.stringify(cfg)).not.toMatch(/functionCode":(5|6|15|16|22|23)\b/);
  });

  it('accepts mapped observations once; scope comes from the gateway; per-observation rejections', async () => {
    const b = batch('batch_000001', [
      obs('edev_harbour_inv1', 'ac_active_power', 41.2, 'kW', 2),
      obs('edev_harbour_inv1', 'ac_energy_total_kwh', 1000, 'kWh', 2),
      obs('edev_harbour_inv1', 'ac_energy_total_kwh', 1001.5, 'kWh', 1),
      obs('edev_harbour_inv2', 'ac_active_power', 1, 'kW'),                       // not mapped to this gateway
      obs('edev_coral_inv1', 'ac_active_power', 1, 'kW'),                         // another organisation's equipment
      obs('edev_harbour_inv1', 'ac_active_power', 41200, 'W'),                    // wrong unit: never converted
      obs('edev_harbour_inv1', 'grid_setpoint', 1, 'kW'),                          // not declared by the profile
      obs('edev_harbour_inv1', 'ac_active_power', 1, 'kW', -30),                  // 30 min in the future
      obs('edev_harbour_inv1', 'inverter_temperature', null, '°C', 1, { quality: 'invalid' }),
    ]);
    const r = await signed(G, 'POST', '/v1/edge/telemetry', b);
    expect(r.status, JSON.stringify(r.json)).toBe(200);
    expect(r.json).toMatchObject({ batchId: 'batch_000001', accepted: 4, duplicates: 0 });
    expect(r.json.rejected.map((x: any) => x.index)).toEqual([3, 4, 5, 6, 7]);
    const rows = await sys(`SELECT DISTINCT tenant_id, energy_site_id, gateway_id FROM edge_observations WHERE batch_id='batch_000001'`);
    expect(rows).toEqual([{ tenant_id: 'ten_harbour', energy_site_id: 'esite_harbour_cold', gateway_id: G.id }]);
    // A replay of the same batch returns the original acknowledgement and stores nothing new.
    const again = await signed(G, 'POST', '/v1/edge/telemetry', b);
    expect(again.json).toMatchObject({ batchId: 'batch_000001', accepted: 4, replayed: true });
    // The same observations in a different batch (a retry after a lost acknowledgement) do not count twice.
    const dup = await signed(G, 'POST', '/v1/edge/telemetry', { ...b, batch: { ...b.batch, id: 'batch_000002', sequence: 2 } });
    expect(dup.json).toMatchObject({ accepted: 0, duplicates: 4 });
    expect((await sys(`SELECT count(*)::int AS n FROM edge_observations WHERE gateway_id=$1`, [G.id]))[0].n).toBe(4);
  });

  it('negotiates versions with 409 and keeps the data on the gateway; flags stale readings', async () => {
    const r = await signed(G, 'POST', '/v1/edge/telemetry', batch('batch_000003', [obs('edev_harbour_inv1', 'ac_active_power', 1, 'kW')], { protocol: 2 }));
    expect(r.status).toBe(409);
    expect(r.json.error.details).toEqual({ supported: { protocol: [1, 1], agent: '>=0.1.0' } });
    expect((await signed(G, 'POST', '/v1/edge/telemetry', batch('batch_000004', [], { agent: { version: '0.0.9' } }))).status).toBe(409);
    const s = await signed(G, 'POST', '/v1/edge/telemetry', batch('batch_000005', [obs('edev_harbour_inv1', 'ac_active_power', 12, 'kW', 8 * 60)]));
    expect(s.json).toMatchObject({ accepted: 1, stale: 1 });
  });

  it('accepts a batch up to the protocol byte limit and refuses more (not the general 64 KB API limit)', async () => {
    const n = 700; // more than an hour of four parameters every 20 s
    const items = Array.from({ length: n }, (_, i) => obs('edev_harbour_inv1', 'ac_active_power', i / 10, 'kW', 0, { observedAt: new Date(h.deps.now().getTime() - 3 * 3_600_000 - i * 1000).toISOString(), raw: { register: 0, type: 'int32', scale: 0.001, raw: i } }));
    const b = batch('batch_long_backlog', items);
    expect(Buffer.byteLength(JSON.stringify(b))).toBeGreaterThan(64 * 1024);
    const r = await signed(G, 'POST', '/v1/edge/telemetry', b);
    expect(r.status, JSON.stringify(r.json).slice(0, 200)).toBe(200);
    expect(r.json).toMatchObject({ accepted: n, duplicates: 0, rejected: [] });
    const big = batch('batch_above_limit', Array.from({ length: 1900 }, () => items[0]));
    expect(Buffer.byteLength(JSON.stringify(big))).toBeGreaterThan(256 * 1024);
    expect((await signed(G, 'POST', '/v1/edge/telemetry', big)).status).toBe(400);
    expect((await signed(G, 'POST', '/v1/field/sync', { x: 'y'.repeat(70 * 1024) })).status).toBe(400); // other routes keep the general limit
  });

  it('never acknowledges readings it did not store: a reused batch id and a different reading for the same instant', async () => {
    const at = { observedAt: '2026-11-20T09:00:00.000Z', collectedAt: '2026-11-20T09:00:00.000Z' };
    const first = [obs('edev_harbour_inv1', 'inverter_temperature', 40, '°C', 0, at)];
    expect((await signed(G, 'POST', '/v1/edge/telemetry', batch('batch_content_01', first))).json).toMatchObject({ accepted: 1 });
    // The same content under the same id is a replay (the envelope may differ); other content is refused.
    expect((await signed(G, 'POST', '/v1/edge/telemetry', batch('batch_content_01', first))).json).toMatchObject({ accepted: 1, replayed: true });
    const other = [obs('edev_harbour_inv1', 'inverter_temperature', 55, '°C', 0, { observedAt: '2026-11-20T09:01:00.000Z' })];
    expect((await signed(G, 'POST', '/v1/edge/telemetry', batch('batch_content_01', other))).status).toBe(422);
    expect(await sys(`SELECT 1 FROM edge_observations WHERE device_id='edev_harbour_inv1' AND parameter='inverter_temperature' AND observed_at='2026-11-20T09:01:00Z'`)).toHaveLength(0);
    // Same instant: the same value is a duplicate, a different value or quality is refused, and the first reading stands.
    const r = await signed(G, 'POST', '/v1/edge/telemetry', batch('batch_content_02', [first[0], { ...first[0]!, value: 41 }, { ...first[0]!, value: null, quality: 'invalid' }]));
    expect(r.json).toMatchObject({ accepted: 0, duplicates: 1, rejected: [{ index: 1, reason: 'a different reading is already recorded for this instant' }, { index: 2 }] });
    expect((await sys(`SELECT value, quality FROM edge_observations WHERE device_id='edev_harbour_inv1' AND parameter='inverter_temperature' AND observed_at='2026-11-20T09:00:00Z'`)).map((x: any) => [Number(x.value), x.quality])).toEqual([[40, 'good']]);
  });

  it('counter energy is derived between real readings; a reset is flagged and never counted', async () => {
    await signed(G, 'POST', '/v1/edge/telemetry', batch('batch_000006', [obs('edev_harbour_inv1', 'ac_energy_total_kwh', 2, 'kWh', 0.5), obs('edev_harbour_inv1', 'ac_energy_total_kwh', 3, 'kWh', 0.25)]));
    const r = await h.req('GET', '/v1/edge/observations?energySiteId=esite_harbour_cold&parameter=ac_energy_total_kwh', { as: U.harbour });
    expect(r.status).toBe(200);
    const c = r.json.counters.find((x: any) => x.deviceId === 'edev_harbour_inv1');
    expect(c.intervals.map((i: any) => i.flag)).toEqual(['ok', 'reset', 'ok']);
    expect(c.observedKwh).toBe(2.5); // 1.5 + 1; the drop from 1001.5 to 2 is a reset, not -999.5 or +2
    expect(c.resets).toBe(1);
    expect(r.json.data.every((d: any) => d.source === 'edge')).toBe(true);
    expect((await h.req('GET', '/v1/edge/observations?energySiteId=esite_harbour_cold', { as: U.host })).status).toBe(404);
    // Nothing reaches the installation's energy intervals in C.9E.1.
    expect((await sys(`SELECT count(*)::int AS n FROM energy_intervals WHERE provider LIKE 'edge%'`))[0].n).toBe(0);
  });

  it('health records data loss (counted, never silent) and per-equipment poll results', async () => {
    const t0 = new Date(h.deps.now().getTime() - 60 * MIN).toISOString(), t1 = new Date(h.deps.now().getTime() - 30 * MIN).toISOString();
    const r = await signed(G, 'POST', '/v1/edge/health', { protocol: 1, agent: { version: '0.1.0-alpha.1' }, configRevision: 3, queueDepth: 12, oldestUnacknowledgedAt: t1, diskFreeBytes: 1e9,
      dataLoss: [{ from: t0, to: t1, observations: 240, reason: 'queue_full' }], polls: [{ equipment: 'edev_harbour_inv1', ok: false, at: t1, error: 'timeout' }] });
    expect(r.json).toMatchObject({ received: true, dataLossRecorded: 1 });
    const d = await h.req('GET', `/v1/edge/gateways/${G.id}`, { as: U.harbour });
    expect(d.status).toBe(200);
    expect(d.json.dataLoss).toEqual([expect.objectContaining({ observations: 240, reason: 'queue_full' })]);
    expect(d.json.gateway.connectivity).toBe('online');
    expect(d.json.mappings[0]).toMatchObject({ communication: { ok: false, error: 'timeout' }, lastGoodAt: expect.any(String) });
    expect(JSON.stringify(d.json)).not.toMatch(/code_hash|TEC-|BEGIN PRIVATE|public_key/);
    expect(d.json.keys[0]).toMatchObject({ fingerprint: G.fingerprint, status: 'approved' });
  });

  it('a damaged queue is recorded once per incident, with the number lost stated as unknown', async () => {
    const report = (queueDamage: unknown) => signed(G, 'POST', '/v1/edge/health', { protocol: 1, agent: { version: '0.1.0-alpha.1' }, configRevision: 1, queueDepth: 0, oldestUnacknowledgedAt: null, diskFreeBytes: null, dataLoss: [], polls: [], queueDamage });
    const d = { at: '2026-11-19T07:00:00.000Z', recovered: 12 };
    expect((await report(d)).status).toBe(200); expect((await report(d)).status).toBe(200);
    expect((await report({ ...d, recovered: -1 })).status).toBe(400);
    const rows = await sys(`SELECT detail FROM audit_events WHERE action='edge.queue.damaged' AND target_id=$1`, [G.id]);
    expect(rows.map((r: any) => r.detail)).toEqual([{ at: d.at, recovered: 12, lost: 'unknown' }]);
  });

  it('a loss report repeated after a lost response is recorded once; reports without an id still work', async () => {
    const loss = { id: 'loss_synthetic_0001', from: '2026-11-19T08:00:00.000Z', to: '2026-11-19T08:10:00.000Z', observations: 40, reason: 'queue_full' };
    const report = (dataLoss: unknown[]) => signed(G, 'POST', '/v1/edge/health', { protocol: 1, agent: { version: '0.1.0-alpha.1' }, configRevision: 1, queueDepth: 0, oldestUnacknowledgedAt: null, diskFreeBytes: null, dataLoss, polls: [] });
    const before = (await sys('SELECT count(*)::int AS n FROM edge_data_loss WHERE gateway_id=$1', [G.id]))[0].n;
    const audits = async () => (await sys(`SELECT count(*)::int AS n FROM audit_events WHERE action='edge.data_loss.reported' AND target_id=$1`, [G.id]))[0].n;
    const a0 = await audits();
    expect((await report([loss])).json).toMatchObject({ received: true, dataLossRecorded: 1 });
    const both = await Promise.all([report([loss]), report([loss, { ...loss, id: 'loss_synthetic_0002' }])]); // also under concurrency
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect(both.reduce((n, r) => n + r.json.dataLossRecorded, 0)).toBe(1);
    expect((await sys('SELECT count(*)::int AS n FROM edge_data_loss WHERE gateway_id=$1', [G.id]))[0].n).toBe(before + 2);
    expect(await audits()).toBe(a0 + 2);
    const { id: _id, ...legacy } = loss;
    expect((await report([legacy])).json.dataLossRecorded).toBe(1);
    // The same id from another gateway is that gateway's own record.
    const g2 = await newGateway(); await enrolAndApprove(g2);
    expect((await signed(g2, 'POST', '/v1/edge/health', { protocol: 1, agent: { version: '0.1.0-alpha.1' }, configRevision: 1, queueDepth: 0, oldestUnacknowledgedAt: null, diskFreeBytes: null, dataLoss: [loss], polls: [] })).json.dataLossRecorded).toBe(1);
  });

  it('the receipt names the gateway, the report and every incident, says what was known already, and is kept from older agents (C.10.2)', async () => {
    const at = '2026-11-19T05:00:00.000Z', loss = (id: string, over = {}) => ({ id, from: '2026-11-19T04:00:00.000Z', to: '2026-11-19T04:10:00.000Z', observations: 7, reason: 'queue_full', ...over });
    const report = (over: object) => signed(G, 'POST', '/v1/edge/health', { protocol: 1, agent: { version: '0.1.0-alpha.1' }, configRevision: 1, queueDepth: 0, oldestUnacknowledgedAt: null, diskFreeBytes: null, dataLoss: [], polls: [], ...over });
    const rows = async () => (await sys('SELECT count(*)::int AS n FROM edge_data_loss WHERE gateway_id=$1', [G.id]))[0].n;
    const n0 = await rows();
    const first = await report({ reportId: 'report_synthetic_0001', dataLoss: [loss('loss_receipt_0001')], queueDamage: { at, recovered: 2 } });
    expect(first.json).toEqual({ received: true, configRevision: expect.any(Number), dataLossRecorded: 1,
      receipt: { gatewayId: G.id, reportId: 'report_synthetic_0001', dataLoss: [{ id: 'loss_receipt_0001', state: 'recorded' }], queueDamage: { at, state: 'recorded' } } });
    const again = await report({ reportId: 'report_synthetic_0002', dataLoss: [loss('loss_receipt_0001'), loss('loss_receipt_0002')], queueDamage: { at, recovered: 2 } });
    expect(again.json).toMatchObject({ dataLossRecorded: 1, receipt: { reportId: 'report_synthetic_0002', queueDamage: { at, state: 'already_recorded' },
      dataLoss: [{ id: 'loss_receipt_0001', state: 'already_recorded' }, { id: 'loss_receipt_0002', state: 'recorded' }] } });
    expect(await rows()).toBe(n0 + 2);
    expect((await report({ reportId: 'report_synthetic_0003' })).json.receipt).toEqual({ gatewayId: G.id, reportId: 'report_synthetic_0003', dataLoss: [], queueDamage: null });
    // An agent that sends no report id gets the answer it always had. A loss without an id cannot be receipted.
    expect((await report({ dataLoss: [loss('loss_receipt_0002')] })).json).toEqual({ received: true, configRevision: expect.any(Number), dataLossRecorded: 0 });
    const { id: _id, ...noId } = loss('x');
    expect((await report({ reportId: 'report_synthetic_0004', dataLoss: [noId] })).json).not.toHaveProperty('receipt');
    expect((await report({ reportId: 'short' })).status).toBe(400);
  });

  it('nothing is receipted that was not kept: an id used twice, or used again for another incident, is refused and stores nothing (C.10.2)', async () => {
    const loss = { id: 'loss_reused_0001', from: '2026-11-19T03:00:00.000Z', to: '2026-11-19T03:10:00.000Z', observations: 5, reason: 'queue_full' };
    const report = (dataLoss: unknown[]) => signed(G, 'POST', '/v1/edge/health', { protocol: 1, reportId: 'report_synthetic_0100', agent: { version: '0.1.0-alpha.1' }, configRevision: 1, queueDepth: 0, oldestUnacknowledgedAt: null, diskFreeBytes: null, dataLoss, polls: [] });
    const rows = async () => (await sys('SELECT loss_ref, observations FROM edge_data_loss WHERE gateway_id=$1 ORDER BY id', [G.id]));
    expect((await report([loss])).status).toBe(200);
    const kept = await rows();
    expect((await report([{ ...loss, id: 'loss_reused_0002' }, { ...loss, id: 'loss_reused_0002', observations: 9 }])).status).toBe(400);
    const other = await report([{ ...loss, id: 'loss_reused_0003' }, { ...loss, observations: 9 }]);
    expect(other.status).toBe(409); expect(other.json).not.toHaveProperty('receipt');
    expect(await rows()).toEqual(kept); // the new incident in the refused report is not half-stored either
  });
});

describe('a refused health report, and damages of unknown size (C.10.5: B49, B50)', () => {
  let g: Gw & { code: string };
  const report = (over: object = {}, o: Parameters<typeof signed>[4] = {}) => signed(g, 'POST', '/v1/edge/health', { protocol: 1, agent: { version: '0.1.0-alpha.1' }, configRevision: 1, queueDepth: 0, oldestUnacknowledgedAt: null, diskFreeBytes: null, dataLoss: [], polls: [], ...over }, o);
  const detail = async (as = U.harbour) => (await h.req('GET', `/v1/edge/gateways/${g.id}`, { as })).json;
  const healthReport = async () => (await detail()).gateway.healthReport;
  beforeAll(async () => { g = await newGateway(); await enrolAndApprove(g); });

  it('before any report nothing is claimed', async () => {
    expect(await healthReport()).toEqual({ acceptedAt: null, refusedAt: null, refusedReason: null });
    expect(await detail()).toMatchObject({ dataLoss: [], queueDamage: [] });
  });

  it('a signed report that is refused leaves its time and a reason from Core\'s own list; the last accepted report stays as it was', async () => {
    expect((await report({ queueDepth: 7 })).status).toBe(200);
    const accepted = (await healthReport()).acceptedAt; expect(accepted).toBe(h.deps.now().toISOString());
    const loss = { id: 'loss_refused_0001', from: '2026-11-19T01:00:00.000Z', to: '2026-11-19T01:10:00.000Z', observations: 3, reason: 'queue_full' };
    expect((await report({ queueDepth: 7, dataLoss: [loss] })).status).toBe(200);
    const evil = '<img src=x onerror=alert(1)> SYNTHETIC text of the gateway';
    for (const [over, status, reason] of [
      [{ protocol: 9, note: evil }, 409, 'unsupported_protocol'],
      [{ queueDepth: evil }, 400, 'invalid_report'],
      [{ dataLoss: [loss, loss] }, 400, 'invalid_report'],
      [{ dataLoss: [{ ...loss, observations: 4 }] }, 409, 'conflicting_loss'],
    ] as const) {
      h.advance(MIN);
      const r = await report(over); expect([r.status, r.json.error.code]).toEqual([status, status === 409 ? 'conflict' : 'bad_request']); // the answer to the gateway is what it was
      expect(await healthReport()).toEqual({ acceptedAt: accepted, refusedAt: h.deps.now().toISOString(), refusedReason: reason });
    }
    const d = await detail();
    expect(d.gateway.lastHealth.queueDepth).toBe(7); expect(d.dataLoss).toHaveLength(1);
    expect(JSON.stringify(d)).not.toMatch(/onerror|SYNTHETIC text/);
    expect((await h.req('GET', '/v1/edge/gateways', { as: U.harbour })).json.data.find((x: any) => x.id === g.id).healthReport.refusedReason).toBe('conflicting_loss');
    // Accepted again: the refusal is history, older than the last accepted report.
    h.advance(MIN); expect((await report()).status).toBe(200);
    const now = await healthReport(); expect(now.acceptedAt > now.refusedAt).toBe(true);
  });

  it('only the gateway itself can leave a refusal: another key, a changed body, an old time or a replay leave none', async () => {
    const before = await healthReport(); h.advance(MIN);
    expect((await report({ protocol: 9 }, { key: newKey().key })).status).toBe(401);
    expect((await report({ protocol: 9 }, { ts: new Date(h.deps.now().getTime() - 10 * MIN).toISOString() })).status).toBe(401);
    const ok = await report(); expect((await report({ protocol: 9 }, { nonce: ok.nonce })).status).toBe(401);
    expect((await h.req('POST', '/v1/edge/health', { as: U.energyMgr, body: { protocol: 9 } })).status).toBe(401); // a person's session
    expect((await healthReport()).refusedAt).toBe(before.refusedAt);
  });

  it('a refusal is seen only by people of that installation, and the database keeps the list of reasons', async () => {
    expect((await h.req('GET', `/v1/edge/gateways/${g.id}`, { as: U.host })).status).toBe(404);
    expect((await h.req('GET', `/v1/edge/gateways/${g.id}`, {})).status).toBe(401);
    expect((await h.req('GET', '/v1/edge/gateways', { as: U.host })).json.data ?? []).not.toContainEqual(expect.objectContaining({ id: g.id }));
    await expect(sys(`UPDATE edge_gateways SET health_refused_reason='anything a gateway says' WHERE id=$1`, [g.id])).rejects.toThrow();
    await expect(sys('UPDATE edge_gateways SET health_refused_reason=NULL WHERE id=$1', [g.id])).rejects.toThrow(); // time and reason belong together
  });

  it('two damages are two incidents, each once, each with an unknown number of lost readings, and an operator is told', async () => {
    const first = { at: '2026-11-19T06:00:00.123Z', recovered: 12 }, second = { at: '2026-11-19T06:00:00.124Z', recovered: 0 };
    for (const queueDamage of [first, first, second, first, second]) expect((await report({ queueDamage })).status).toBe(200);
    const d = await detail();
    expect(d.queueDamage).toEqual([{ ...second, reportedAt: expect.any(String) }, { ...first, reportedAt: expect.any(String) }].map((x) => expect.objectContaining(x)));
    expect(d.dataLoss).toHaveLength(1); // no number is invented for them
    await runEdgeMonitor(h.deps);
    const signal = (await detail()).signals.find((x: any) => x.signal === 'data_loss' && !x.resolvedAt);
    expect(signal.detail).toMatchObject({ damagedQueues: 2 });
    expect((await h.req('GET', `/v1/edge/gateways/${g.id}`, { as: U.host })).status).toBe(404);
  });

  it('B59: an operator is told when a gateway\'s own reports are refused; anything not signed by it changes nothing', async () => {
    const signals = async () => (await detail()).signals.filter((x: any) => x.signal.startsWith('health_') && !x.resolvedAt).map((x: any) => x.signal);
    expect((await report()).status).toBe(200); await runEdgeMonitor(h.deps); expect(await signals()).toEqual([]);
    // Unsigned or wrongly signed "refusals", and a wrongly signed good report: neither a problem nor its end can be faked.
    for (let i = 0; i < 6; i++) { h.advance(MIN); expect((await signed(g, 'GET', '/v1/edge/config')).status).toBe(200); expect((await report({ protocol: 9 }, { key: newKey().key })).status).toBe(401); }
    await runEdgeMonitor(h.deps); expect(await signals()).toEqual([]);
    for (let i = 0; i < 2; i++) { h.advance(MIN); await signed(g, 'GET', '/v1/edge/config'); expect((await report({ protocol: 9 })).status).toBe(409); }
    await runEdgeMonitor(h.deps); await runEdgeMonitor(h.deps); expect(await signals()).toEqual(['health_refused']);
    expect((await report({}, { key: newKey().key })).status).toBe(401);
    await runEdgeMonitor(h.deps); expect(await signals()).toEqual(['health_refused']);
    // It stops reporting altogether, but still fetches its configuration.
    for (let i = 0; i < 4; i++) { h.advance(5 * MIN); await signed(g, 'GET', '/v1/edge/config'); }
    await runEdgeMonitor(h.deps); expect((await signals()).sort()).toEqual(['health_missing', 'health_refused']);
    h.advance(MIN); expect((await report()).status).toBe(200);
    await runEdgeMonitor(h.deps); expect(await signals()).toEqual([]);
    const past = (await detail()).signals.filter((x: any) => x.signal.startsWith('health_'));
    expect(past).toHaveLength(2); expect(past.every((x: any) => x.resolvedAt > x.openedAt)).toBe(true); // each problem is one line of the history
  });
});

describe('revocation, rotation and isolation', () => {
  it('a rotation needs a new code and re-approval; the old key stops working only once the new one is approved', async () => {
    const code = (await h.req('POST', `/v1/edge/gateways/${G.id}/enrolment-code`, { as: U.energyMgr })).json.enrolmentCode;
    expect((await signed(G, 'GET', '/v1/edge/config')).status).toBe(200); // still active with the old key
    const n = newKey();
    expect((await h.req('POST', '/v1/edge/enrol', { body: { code, publicKey: n.pub, agentVersion: '0.1.0' } })).status).toBe(201);
    expect((await signed(G, 'GET', '/v1/edge/config')).status).toBe(401); // awaiting approval: nothing is accepted
    await h.req('POST', `/v1/edge/gateways/${G.id}/approve`, { as: U.energyMgr, body: { fingerprint: n.fingerprint } });
    expect((await signed(G, 'GET', '/v1/edge/config')).status).toBe(401);           // old key superseded
    Object.assign(G, n);
    expect((await signed(G, 'GET', '/v1/edge/config')).status).toBe(200);
    expect((await sys(`SELECT status FROM edge_gateway_keys WHERE gateway_id=$1 ORDER BY submitted_at`, [G.id])).map((r: any) => r.status)).toEqual(['superseded', 'approved']);
  });

  it('revocation stops the gateway at once and is final', async () => {
    expect((await h.req('POST', `/v1/edge/gateways/${G.id}/revoke`, { as: U.energyMgr, body: { reason: 'no' } })).status).toBe(400);
    expect((await h.req('POST', `/v1/edge/gateways/${G.id}/revoke`, { as: U.energyMgr, body: { reason: 'SYNTHETIC lab unit returned' } })).json).toEqual({ id: G.id, status: 'revoked' });
    expect((await signed(G, 'POST', '/v1/edge/telemetry', batch('batch_000007', [obs('edev_harbour_inv1', 'ac_active_power', 1, 'kW')]))).status).toBe(401);
    expect((await h.req('POST', `/v1/edge/gateways/${G.id}/enrolment-code`, { as: U.energyMgr })).status).toBe(409);
    await expect(sys(`UPDATE edge_gateways SET status='active' WHERE id=$1`, [G.id])).rejects.toThrow();
  });

  it('lists and details are limited to the caller\'s installations; site-restricted members see only theirs', async () => {
    const coral = await newGateway('esite_coral_resort', 'ten_coral');
    expect((await h.req('GET', `/v1/edge/gateways/${coral.id}`, { as: U.harbour })).status).toBe(404);
    expect((await h.req('GET', '/v1/edge/gateways', { as: U.harbour })).json.data.every((g: any) => g.tenantId === 'ten_harbour')).toBe(true);
    expect((await h.req('POST', '/v1/edge/gateways', { as: U.harbour, body: { tenantId: 'ten_coral', energySiteId: 'esite_coral_resort', name: 'x' } })).status).toBe(404);
    expect((await h.req('POST', '/v1/edge/gateways', { as: U.energyMgr, body: { tenantId: 'ten_harbour', energySiteId: 'esite_coral_resort', name: 'x' } })).status).toBe(404);
    expect((await h.req('GET', '/v1/edge/profiles', { as: U.harbour })).json.data.map((p: any) => p.ref)).toEqual(['synthetic.inverter@1']);
  });

  it('the database refuses write function codes in profiles, profile edits, observation edits and gateway deletion', async () => {
    await expect(sys(`INSERT INTO edge_profiles (key, version, manufacturer, model, verification, source_document, min_poll_seconds, definition) VALUES ('bad.writer', 1, 'X', 'Y', 'synthetic', 'x', 5,
      '{"parameters":[{"name":"p","unit":"kW","kind":"instantaneous","functionCode":6,"register":0,"type":"uint16","scale":1}]}')`)).rejects.toThrow();
    await expect(sys(`UPDATE edge_profiles SET model='z'`)).rejects.toThrow();
    await expect(sys(`UPDATE edge_observations SET value=0`)).rejects.toThrow();
    await expect(sys(`DELETE FROM edge_gateways WHERE id=$1`, [G.id])).rejects.toThrow();
    await expect(sys(`INSERT INTO edge_gateways (id, tenant_id, energy_site_id, name, created_by, created_at) VALUES ('egw_crosstenant01','ten_harbour','esite_coral_resort','x','usr_energymgr',now())`)).rejects.toThrow();
  });
});
