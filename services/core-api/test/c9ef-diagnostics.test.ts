// C.9EF Edge diagnostic sessions in Field visits (migration 0081): who may run and see them, the telemetry window and
// the descriptive before/after comparison, the database backstops, and isolation (other providers, delegations that do
// not cover diagnostics, ended delegations, other customers). All people, organisations and equipment are synthetic.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateKeyPairSync, randomBytes, sign, type KeyObject } from 'node:crypto';
import { canonicalRequest, keyFingerprint, SIGNATURE_HEADERS as H } from '@tropos/edge-protocol';
import { approveReport, harness, U } from './helpers';
import { describedAnswers, operationsOf } from './openapi';
import { createApp } from '../src/http/app';

let h: Awaited<ReturnType<typeof harness>>;
let seen: Set<string>; // every answer of this area is held against docs/api/openapi.yaml (C.10.6)
let app: ReturnType<typeof createApp>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const MIN = 60_000, DAY = 86_400_000;
const at = (days: number) => new Date(h.deps.now().getTime() + days * DAY).toISOString();

const SVC = 'c9ef.service@example.invalid';    // service_manager, ten_reap
const SUP = 'c9ef.supervisor@example.invalid'; // field_supervisor, ten_reap
const T1 = 'c9ef.tech1@example.invalid';       // field_technician, ten_reap (assignee)
const T2 = 'c9ef.tech2@example.invalid';       // field_technician, ten_reap (not assigned)
const GSVC = 'c9ef.gsvc@example.invalid';      // service_manager, ten_green (delegation WITHOUT diagnostic sessions)
const GT = 'c9ef.gtech@example.invalid';       // field_technician, ten_green

type Gw = { id: string; key: KeyObject; pub: string; fingerprint: string; code: string };
async function gateway(site: string): Promise<Gw> {
  const r = await h.req('POST', '/v1/edge/gateways', { as: U.energyMgr, body: { tenantId: 'ten_harbour', energySiteId: site, name: `SYNTHETIC diagnostic gateway ${site}`, pollSeconds: 30 } });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const der = publicKey.export({ type: 'spki', format: 'der' });
  const g: Gw = { id: r.json.gateway.id, code: r.json.enrolmentCode, key: privateKey, pub: der.toString('base64'), fingerprint: keyFingerprint(der) };
  expect((await h.req('POST', '/v1/edge/enrol', { body: { code: g.code, publicKey: g.pub, agentVersion: '0.1.0-alpha.1', hardware: 'SYNTHETIC lab' } })).status).toBe(201);
  expect((await h.req('POST', `/v1/edge/gateways/${g.id}/approve`, { as: U.energyMgr, body: { fingerprint: g.fingerprint } })).status).toBe(200);
  return g;
}
async function map(g: Gw, device: string, port: number) {
  const r = await h.req('POST', `/v1/edge/gateways/${g.id}/mappings`, { as: U.energyMgr, body: { deviceId: device, profile: 'synthetic.inverter@1', host: '127.0.0.1', port, unitId: 1 } });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
}
let batchSeq = 0;
/** One telemetry batch observed "now" for edev_harbour_inv1. */
async function send(g: Gw, power: number, energy: number) {
  const now = h.deps.now().toISOString();
  const o = (parameter: string, value: number, unit: string) => ({ equipment: 'edev_harbour_inv1', parameter, value, unit, observedAt: now, collectedAt: now, profile: 'synthetic.inverter@1', quality: 'good' });
  const payload = { protocol: 1, agent: { version: '0.1.0-alpha.1', hardware: 'SYNTHETIC lab' }, configRevision: 1, batch: { id: `bat_c9ef_${String(++batchSeq).padStart(4, '0')}`, sequence: batchSeq, createdAt: now },
    observations: [o('ac_active_power', power, 'kW'), o('ac_energy_total_kwh', energy, 'kWh'), o('inverter_temperature', 41, '°C')] };
  const raw = JSON.stringify(payload), nonce = randomBytes(12).toString('hex');
  const sig = sign(null, Buffer.from(canonicalRequest('POST', '/v1/edge/telemetry', now, nonce, raw)), g.key).toString('base64');
  const r = await app.request('/v1/edge/telemetry', { method: 'POST', headers: { 'content-type': 'application/json', [H.gateway]: g.id, [H.timestamp]: now, [H.nonce]: nonce, [H.signature]: sig }, body: raw });
  expect(r.status, await r.clone().text()).toBe(200);
}
const req = (method: string, path: string, as: string, body?: unknown) => h.req(method, path, { as, body });
const act = (id: string, as: string, action: string, extra: Record<string, unknown> = {}) => req('POST', `/v1/field/visits/${id}/transition`, as, { action, ...extra });
const start = (visit: string, as: string, body: Record<string, unknown>) => req('POST', `/v1/field/visits/${visit}/diagnostic-sessions`, as, body);
const diag = (visit: string, as: string) => req('GET', `/v1/field/visits/${visit}/diagnostics`, as);

let G: Gw, GOther: Gw;
async function workOrder(id: string, site = 'esite_harbour_cold') {
  await sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title, state, created_by) VALUES ($1,'ten_harbour',$2,'corrective','SYNTHETIC C.9EF work order','open','usr_energymgr')`, [id, site]);
}
async function startedVisit(wo: string, by = SVC, provider = 'ten_reap', assignee = 'usr_c9ef_t1', tech = T1) {
  await workOrder(wo);
  const r = await req('POST', '/v1/field/visits', by, { workOrderId: wo, activity: 'corrective_maintenance', providerTenantId: provider, assigneeUserId: assignee });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  expect((await act(r.json.id, tech, 'accept')).status).toBe(200);
  expect((await act(r.json.id, tech, 'start')).status).toBe(200);
  return r.json.id as string;
}
async function delegate(provider: string, by: string, activities: string[]) {
  const p = await req('POST', '/v1/service-delegations', by, { providerTenantId: provider, customerTenantId: 'ten_harbour', energySiteIds: ['esite_harbour_cold'], activities, effectiveFrom: at(-1), expiresAt: at(30) });
  expect(p.status, JSON.stringify(p.json)).toBe(201);
  expect((await h.req('POST', `/v1/service-delegations/${p.json.id}/decision`, { as: U.harbour, body: { decision: 'approve' } })).status).toBe(200);
  return p.json.id as string;
}

beforeAll(async () => {
  h = await harness(); seen = describedAnswers(h, '/v1/field'); app = createApp(h.deps, h.svc);
  for (const [id, email, tenant, role] of [
    ['usr_c9ef_svc', SVC, 'ten_reap', 'service_manager'], ['usr_c9ef_sup', SUP, 'ten_reap', 'field_supervisor'],
    ['usr_c9ef_t1', T1, 'ten_reap', 'field_technician'], ['usr_c9ef_t2', T2, 'ten_reap', 'field_technician'],
    ['usr_c9ef_gsvc', GSVC, 'ten_green', 'service_manager'], ['usr_c9ef_gt', GT, 'ten_green', 'field_technician'],
  ]) {
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC C.9EF user',false)`, [id, email]);
    await sys('INSERT INTO memberships (user_id,tenant_id,role) VALUES ($1,$2,$3)', [id, tenant, role]);
  }
  await delegate('ten_reap', SVC, ['corrective_maintenance', 'diagnostic_session']);
  await delegate('ten_green', GSVC, ['corrective_maintenance']);
  const s = await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { id: 'esite_c9ef_other', tenantId: 'ten_harbour', portfolio: 'C9EF', name: 'SYNTHETIC C.9EF second installation', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 20 } });
  expect(s.status, JSON.stringify(s.json)).toBe(201);
  await sys(`INSERT INTO energy_devices (id, tenant_id, energy_site_id, kind, manufacturer, model, serial, adapter) VALUES ('edev_c9ef_other','ten_harbour','esite_c9ef_other','inverter','SYNTHETIC','Lab','C9EF-1','none')`);
  G = await gateway('esite_harbour_cold');
  await map(G, 'edev_harbour_inv1', 15020);
  GOther = await gateway('esite_c9ef_other');
  await map(GOther, 'edev_c9ef_other', 15021);
});
afterAll(async () => { await h.close(); });

describe('a diagnostic session in a visit', () => {
  let V = '', S = '';
  it('the assignee sees usable gateways and starts one session; nobody else can', async () => {
    V = await startedVisit('wo_c9ef_a');
    const gws = await req('GET', `/v1/field/visits/${V}/diagnostic-gateways`, T1);
    expect(gws.status).toBe(200);
    expect(gws.json.data.map((g: any) => g.id)).toEqual([G.id]); // only the visit's installation
    expect(gws.json.data[0].devices.map((d: any) => d.id)).toEqual(['edev_harbour_inv1']);
    expect((await start(V, SUP, { gatewayId: G.id })).status).toBe(403);  // reviewer, not the assignee
    expect((await start(V, T2, { gatewayId: G.id })).status).toBe(404);   // not assigned: cannot even see the visit
    expect((await start(V, GT, { gatewayId: G.id })).status).toBe(404);   // another provider
    expect((await start(V, T1, { gatewayId: GOther.id })).status).toBe(422); // a gateway at another installation
    expect((await start(V, T1, { gatewayId: G.id, deviceIds: ['edev_c9ef_other'] })).status).toBe(422); // not mapped there
    await send(G, 9.9, 99); // before the session: never part of it
    h.advance(MIN);
    const r = await start(V, T1, { gatewayId: G.id });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    S = r.json.id;
    expect(r.json.deviceIds).toEqual(['edev_harbour_inv1']);
    expect((await start(V, T1, { gatewayId: G.id })).status).toBe(409); // one open session per visit
  });

  it('readings before and after the marked intervention are compared descriptively', async () => {
    for (const [p, e] of [[2, 100], [2.2, 100.5], [1.8, 101]] as const) { h.advance(MIN); await send(G, p, e); }
    h.advance(MIN);
    const mark = (body: Record<string, unknown>, as = T1) => req('POST', `/v1/field/visits/${V}/diagnostic-sessions/${S}/intervention`, as, body);
    expect((await mark({ note: 'x' })).status).toBe(400);                                            // a reason is required
    expect((await mark({ note: 'SYNTHETIC string fuse replaced', at: at(1) })).status).toBe(422);    // not in the future
    expect((await mark({ note: 'SYNTHETIC string fuse replaced' }, SUP)).status).toBe(403);
    expect((await mark({ note: 'SYNTHETIC string fuse replaced' })).status).toBe(200);
    expect((await mark({ note: 'SYNTHETIC second mark' })).status).toBe(409);                        // marked once
    for (const [p, e] of [[4, 102], [4.2, 103], [3.8, 104]] as const) { h.advance(MIN); await send(G, p, e); }
    h.advance(MIN);
    expect((await act(V, T1, 'submit')).status).toBe(409); // the window must be closed before review
    expect((await req('POST', `/v1/field/visits/${V}/diagnostic-sessions/${S}/end`, T1, { note: 'SYNTHETIC done' })).status).toBe(200);
    expect((await req('POST', `/v1/field/visits/${V}/diagnostic-sessions/${S}/end`, T1, {})).status).toBe(409);
    h.advance(MIN);
    await send(G, 7.7, 105); // after the session: never part of it

    const d = await diag(V, T1);
    expect(d.status).toBe(200);
    expect(d.json.basis).toMatch(/not a diagnosis, an acceptance result or proof of improvement/);
    const [ses] = d.json.sessions;
    expect(ses).toMatchObject({ id: S, open: false, source: 'edge', truncated: false, intervention: { note: 'SYNTHETIC string fuse replaced' }, gateway: { id: G.id } });
    const p = ses.parameters.find((x: any) => x.parameter === 'ac_active_power');
    expect(p).toMatchObject({ deviceId: 'edev_harbour_inv1', unit: 'kW', kind: 'instantaneous' });
    expect(p.whole.good).toBe(6); // the readings before and after the session are excluded
    expect(p.prePost).toMatchObject({ before: { good: 3, mean: 2 }, after: { good: 3, mean: 4 }, meanChange: 2, note: null });
    const e = ses.parameters.find((x: any) => x.parameter === 'ac_energy_total_kwh');
    expect(e.prePost.before.energyKwh).toBe(1);
    expect(e.prePost.after.energyKwh).toBe(2);
    expect(e.prePost.meanChange).toBeNull();
    const st = ses.parameters.find((x: any) => x.parameter === 'device_status');
    expect(st.whole).toMatchObject({ readings: 0, good: 0, mean: null }); // never sent: empty, not zero
  });

  it('the people who may see the visit see the telemetry; others do not', async () => {
    expect((await diag(V, SUP)).json.sessions).toHaveLength(1);
    expect((await diag(V, U.harbour)).json.sessions).toHaveLength(1); // the owner organisation
    expect((await diag(V, T2)).status).toBe(404);
    expect((await diag(V, GT)).status).toBe(404);
    expect((await diag(V, U.host)).status).toBe(404); // another customer
    expect((await act(V, T1, 'submit')).status).toBe(200);
    expect((await start(V, T1, { gatewayId: G.id })).status).toBe(409); // only while in progress
  });

  it('a provider whose delegation has ended keeps the visit but loses the telemetry', async () => {
    h.advance(31 * DAY); // past the delegation's expiry (a delegation's period itself never changes)
    try {
      const r = await diag(V, SUP);
      expect(r.status).toBe(200);
      expect(r.json).toMatchObject({ recordsVisible: false, sessions: [] });
      expect((await diag(V, U.harbour)).json.sessions).toHaveLength(1); // the owner still sees it
    } finally { h.advance(-31 * DAY); }
  });
  it('a verified visit becomes a controlled diagnostic report through the normal lifecycle', async () => {
    const create = (as: string, body: Record<string, unknown> = { kind: 'diagnostic', visitId: V }) => req('POST', '/v1/energy/sites/esite_harbour_cold/reports', as, body);
    expect((await create(U.energyMgr)).status).toBe(422);              // submitted, not yet verified by a supervisor
    expect((await act(V, SUP, 'verify', { note: 'SYNTHETIC recorded activity checked' })).status).toBe(200);
    expect((await create(U.energyMgr, { kind: 'diagnostic' })).status).toBe(400);   // names the visit
    expect((await create(U.harbour)).status).toBe(403);                // the customer reads and acknowledges; it does not prepare
    expect((await create(SVC)).status).toBe(404);                      // the provider cannot prepare the customer's controlled reports
    expect((await req('POST', '/v1/energy/sites/esite_c9ef_other/reports', U.energyMgr, { kind: 'diagnostic', visitId: V })).status).toBe(422); // another installation
    const r = await create(U.energyMgr);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json.reference).toMatch(/^TRP-DIAG-/);
    expect((await create(U.energyMgr)).status).toBe(409);              // one diagnostic report per visit
    const rv = r.json.revisionId as string;
    const html = await h.req('GET', `/v1/energy/report-revisions/${rv}/document`, { as: U.energyMgr });
    expect(html.status).toBe(200);
    const text = html.json as string;
    expect(text).toContain('Edge diagnostic summary');
    expect(text).toContain('not a diagnosis, a test certificate, an acceptance result or proof of improvement');
    expect(text).toContain('2 kW → 4 kW (+2 kW)');
    expect(text).toContain('SYNTHETIC string fuse replaced');
    const csv = (await h.req('GET', `/v1/energy/report-revisions/${rv}/document?format=csv`, { as: U.energyMgr })).json as string;
    expect(csv).toMatch(/ac_active_power,kW,instantaneous,6,6,3,1\.8,4\.2,,3,2,,3,4,,2,,edge/);
    expect((await req('POST', `/v1/energy/report-revisions/${rv}/submit`, U.energyMgr, {})).status).toBe(200);
    expect((await approveReport(h, rv, U.energyMgr)).status).toBe(403);   // two-person rule: not the preparer
    expect((await approveReport(h, rv, U.reviewer)).status).toBe(200);
    expect((await req('POST', `/v1/energy/report-revisions/${rv}/issue`, U.reviewer, {})).status).toBe(200);
    const list = await req('GET', '/v1/energy/sites/esite_harbour_cold/reports', U.harbour);
    const mine = list.json.data.find((x: any) => x.id === r.json.id);
    expect(mine).toMatchObject({ kind: 'diagnostic', serviceVisitId: V, revisions: [{ state: 'issued', containsFinancial: false }] });
  });
});

describe('boundaries', () => {
  it('a delegation that does not cover diagnostic sessions does not admit the customer gateway', async () => {
    const v = await startedVisit('wo_c9ef_green', GSVC, 'ten_green', 'usr_c9ef_gt', GT);
    expect((await start(v, GT, { gatewayId: G.id })).status).toBe(403);
    expect((await req('GET', `/v1/field/visits/${v}/diagnostic-gateways`, GT)).status).toBe(403);
  });

  it('cancelling a visit ends its open session; a revoked gateway cannot start one', async () => {
    const v = await startedVisit('wo_c9ef_b');
    const r = await start(v, T1, { gatewayId: G.id });
    expect(r.status).toBe(201);
    h.advance(MIN);
    expect((await act(v, SVC, 'cancel', { note: 'SYNTHETIC no longer needed' })).status).toBe(200);
    const [ses] = await sys('SELECT ended_at, end_note FROM edge_diagnostic_sessions WHERE id=$1', [r.json.id]);
    expect(ses.ended_at).not.toBeNull();
    expect(ses.end_note).toMatch(/cancelled/);
    const v2 = await startedVisit('wo_c9ef_c');
    const g2 = await gateway('esite_harbour_cold');
    await map(g2, 'edev_harbour_inv1', 15022);
    expect((await h.req('POST', `/v1/edge/gateways/${g2.id}/revoke`, { as: U.energyMgr, body: { reason: 'SYNTHETIC lost in transit' } })).status).toBe(200);
    expect((await start(v2, T1, { gatewayId: g2.id })).status).toBe(422);
  });

  it('the database refuses what the API never does', async () => {
    const [row] = await sys(`SELECT id, visit_id FROM edge_diagnostic_sessions WHERE ended_at IS NOT NULL LIMIT 1`);
    await expect(sys(`UPDATE edge_diagnostic_sessions SET end_note='rewritten' WHERE id=$1`, [row.id])).rejects.toThrow(/ended diagnostic session cannot change/);
    await expect(sys(`DELETE FROM edge_diagnostic_sessions WHERE id=$1`, [row.id])).rejects.toThrow(/never deleted|permission denied/);
    const v = await startedVisit('wo_c9ef_d');
    await expect(sys(`INSERT INTO edge_diagnostic_sessions (id, visit_id, tenant_id, energy_site_id, gateway_id, device_ids, actor_tenant_id, started_by, started_at)
      VALUES ('eds_c9efdirect1', $1, 'ten_harbour', 'esite_harbour_cold', $2, ARRAY['edev_c9ef_other'], 'ten_reap', 'usr_c9ef_t1', now())`, [v, G.id])).rejects.toThrow(/mapped on the gateway/);
    await expect(sys(`INSERT INTO edge_diagnostic_sessions (id, visit_id, tenant_id, energy_site_id, gateway_id, device_ids, actor_tenant_id, started_by, started_at)
      VALUES ('eds_c9efdirect2', $1, 'ten_harbour', 'esite_harbour_cold', $2, ARRAY['edev_c9ef_other'], 'ten_reap', 'usr_c9ef_t1', now())`, [v, GOther.id])).rejects.toThrow(/not active at this installation/);
    await sys(`INSERT INTO edge_diagnostic_sessions (id, visit_id, tenant_id, energy_site_id, gateway_id, device_ids, actor_tenant_id, started_by, started_at)
      VALUES ('eds_c9efdirect3', $1, 'ten_harbour', 'esite_harbour_cold', $2, ARRAY['edev_harbour_inv1'], 'ten_reap', 'usr_c9ef_t1', $3)`, [v, G.id, h.deps.now()]);
    const ver = (await sys('SELECT version FROM service_visits WHERE id=$1', [v]))[0].version;
    await expect(sys(`UPDATE service_visits SET state='submitted', version=version+1 WHERE id=$1 AND version=$2`, [v, ver])).rejects.toThrow(/end the diagnostic session/);
  });

  it('every diagnostic operation answered in this file, as the API document describes it', () => {
    expect(operationsOf('/v1/field').filter((o) => /diagnostic/.test(o) && !seen.has(o))).toEqual([]);
  });
});
