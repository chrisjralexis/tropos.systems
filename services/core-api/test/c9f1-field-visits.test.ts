// C.9F.1 Tropos Field (migration 0071): visits, lifecycle, work packages, offline sync (applied / duplicate / conflict /
// rejected / quarantined), evidence, review, time and instruments. All people, organisations and equipment are synthetic.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { VISIT_ACTIONS } from '@tropos/shared';
import { harness, U } from './helpers';
import { describedAnswers, operationsOf } from './openapi';
import { createApp } from '../src/http/app';

let h: Awaited<ReturnType<typeof harness>>;
let seen: Set<string>; // every answer of this area is held against docs/api/openapi.yaml (C.10.6)
let app: ReturnType<typeof createApp>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const DAY = 86_400_000;
const at = (days: number) => new Date(h.deps.now().getTime() + days * DAY).toISOString();
let seq = 0;
const opId = () => `op_c9f1_${String(++seq).padStart(4, '0')}`;

const SVC = 'c9f1.service@example.invalid';      // service_manager, REAP
const SUP = 'c9f1.supervisor@example.invalid';   // field_supervisor, REAP
const T1 = 'c9f1.tech1@example.invalid';         // field_technician, REAP
const T2 = 'c9f1.tech2@example.invalid';         // field_technician, REAP (not assigned)
const SUB = 'c9f1.sub@example.invalid';          // field_technician, another provider (ten_green)
const GDISP = 'c9f1.gdisp@example.invalid';      // dispatcher, another provider (ten_green)

let delegationId = '';
const req = h_req;
function h_req(method: string, path: string, as: string, body?: unknown) { return h.req(method, path, { as, body }); }
const visit = (id: string, as: string) => req('GET', `/v1/field/visits/${id}`, as);
const act = (id: string, as: string, action: string, extra: Record<string, unknown> = {}) => req('POST', `/v1/field/visits/${id}/transition`, as, { action, ...extra });
const sync = (as: string, operations: unknown[]) => req('POST', '/v1/field/sync', as, { protocol: 1, operations });
const op = (kind: string, visitId: string, payload: Record<string, unknown>, baseVersion?: number | null) => ({ opId: opId(), kind, visitId, payload, baseVersion, createdAt: h.deps.now().toISOString() });
const obs = (visitId: string, text = 'SYNTHETIC soiling on string 3') => op('observation.create', visitId, { kind: 'defect', severity: 'low', text, recordedAt: h.deps.now().toISOString() });

async function newWorkOrder(id: string, site = 'esite_harbour_cold') {
  await sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title, state, created_by) VALUES ($1,'ten_harbour',$2,'preventive',$3,'open','usr_energymgr')`, [id, site, `SYNTHETIC ${id}`]);
}
async function providerVisit(wo: string, extra: Record<string, unknown> = {}) {
  const r = await req('POST', '/v1/field/visits', SVC, { workOrderId: wo, activity: 'preventive_maintenance', providerTenantId: 'ten_reap', assigneeUserId: 'usr_c9f1_t1', ...extra });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  return r.json.id as string;
}
async function startedVisit(wo: string, extra: Record<string, unknown> = {}) {
  const id = await providerVisit(wo, extra);
  expect((await act(id, T1, 'accept')).status).toBe(200);
  expect((await act(id, T1, 'start')).status).toBe(200);
  return id;
}
const version = async (id: string) => (await sys('SELECT version FROM service_visits WHERE id=$1', [id]))[0].version as number;

beforeAll(async () => {
  h = await harness(); seen = describedAnswers(h, '/v1/field'); app = createApp(h.deps, h.svc);
  for (const [id, email, tenant, role] of [
    ['usr_c9f1_svc', SVC, 'ten_reap', 'service_manager'], ['usr_c9f1_sup', SUP, 'ten_reap', 'field_supervisor'],
    ['usr_c9f1_t1', T1, 'ten_reap', 'field_technician'], ['usr_c9f1_t2', T2, 'ten_reap', 'field_technician'],
    ['usr_c9f1_sub', SUB, 'ten_green', 'field_technician'], ['usr_c9f1_gdisp', GDISP, 'ten_green', 'dispatcher'],
  ]) {
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC C.9F.1 user',false)`, [id, email]);
    await sys('INSERT INTO memberships (user_id,tenant_id,role) VALUES ($1,$2,$3)', [id, tenant, role]);
  }
  const s = await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { id: 'esite_c9f1_other', tenantId: 'ten_harbour', portfolio: 'C9F1', name: 'SYNTHETIC C.9F.1 second installation', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 20 } });
  expect(s.status, JSON.stringify(s.json)).toBe(201);
  const p = await h.req('POST', '/v1/service-delegations', { as: SVC, body: { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: ['esite_harbour_cold'],
    activities: ['preventive_maintenance', 'inspection', 'corrective_maintenance'], effectiveFrom: at(-1), expiresAt: at(60) } });
  expect(p.status, JSON.stringify(p.json)).toBe(201);
  delegationId = p.json.id;
  expect((await h.req('POST', `/v1/service-delegations/${delegationId}/decision`, { as: U.harbour, body: { decision: 'approve' } })).status).toBe(200);
  for (const wo of ['wo_c9f1_a', 'wo_c9f1_b', 'wo_c9f1_c', 'wo_c9f1_d', 'wo_c9f1_e', 'wo_c9f1_f', 'wo_c9f1_g', 'wo_c9f1_h']) await newWorkOrder(wo);
  await newWorkOrder('wo_c9f1_other', 'esite_c9f1_other');
});
afterAll(async () => { await h.close(); });

describe('dispatch', () => {
  it('a provider service manager creates a visit under a delegation in force; others cannot', async () => {
    const r = await req('POST', '/v1/field/visits', SVC, { workOrderId: 'wo_c9f1_a', activity: 'preventive_maintenance', providerTenantId: 'ten_reap', assigneeUserId: 'usr_c9f1_t1', formKey: 'pv_preventive_maintenance' });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json).toMatchObject({ state: 'assigned', version: 1 });
    const v = (await sys('SELECT tenant_id, provider_tenant_id, delegation_id FROM service_visits WHERE id=$1', [r.json.id]))[0];
    expect(v).toEqual({ tenant_id: 'ten_harbour', provider_tenant_id: 'ten_reap', delegation_id: delegationId }); // owned by the customer
    const base = { workOrderId: 'wo_c9f1_a', activity: 'preventive_maintenance', providerTenantId: 'ten_reap' };
    expect((await req('POST', '/v1/field/visits', T1, base)).status).toBe(404);                                        // no field.dispatch
    expect((await req('POST', '/v1/field/visits', GDISP, { ...base, providerTenantId: 'ten_green' })).status).toBe(404); // another provider, no delegation
    expect((await req('POST', '/v1/field/visits', SVC, { ...base, workOrderId: 'wo_c9f1_other' })).status).toBe(404);   // installation not delegated
    expect((await req('POST', '/v1/field/visits', SVC, { ...base, activity: 'energy_audit' })).status).toBe(404);       // activity not delegated
    expect((await req('POST', '/v1/field/visits', SVC, { ...base, workOrderId: 'wo_does_not_exist' })).status).toBe(404);
    expect((await req('POST', '/v1/field/visits', SVC, { ...base, assigneeUserId: 'usr_c9f1_sub' })).status).toBe(422); // not a provider worker
    expect((await req('POST', '/v1/field/visits', SVC, { ...base, formKey: 'corrective_fault_report' })).status).toBe(422); // form not for this activity
  });

  it('only the people involved see a visit', async () => {
    const id = await providerVisit('wo_c9f1_b');
    expect((await visit(id, T1)).status).toBe(200);
    expect((await visit(id, SUP)).status).toBe(200);        // provider team
    expect((await visit(id, U.harbour)).status).toBe(200);  // the owner organisation
    expect((await visit(id, T2)).status).toBe(404);         // same provider, not assigned
    expect((await visit(id, SUB)).status).toBe(404);        // another provider
    expect((await visit(id, U.host)).status).toBe(404);     // another customer
    const mine = await req('GET', '/v1/field/visits', T1);
    expect(mine.json.data.some((v: any) => v.id === id)).toBe(true);
    expect((await req('GET', '/v1/field/visits', T2)).json.data.some((v: any) => v.id === id)).toBe(false);
    expect((await req('GET', '/v1/field/visits?scope=team', T2)).json.data.some((v: any) => v.id === id)).toBe(false);
    expect((await req('GET', '/v1/field/visits?scope=team', SUP)).json.data.some((v: any) => v.id === id)).toBe(true);
    expect((await req('GET', '/v1/field/visits?scope=team', SUB)).json.data.some((v: any) => v.id === id)).toBe(false);
  });
});

describe('lifecycle, work package and sync', () => {
  // C.10.6: no test had ever decided on an entry of time; only the refusals were covered.
  it('time: a supervisor of the same organisation confirms it or returns it with a reason, once, and never their own', async () => {
    const id = await startedVisit('wo_c9f1_h');
    const record = async (as: string, visitId: string, from: number) => (await sync(as, [op('time.record', visitId, { kind: 'work', startedAt: at(from), endedAt: at(from + 0.05) })])).json.results[0].entityId as string;
    const decide = (as: string, entry: string, body: unknown) => req('POST', `/v1/field/time-entries/${entry}/decision`, as, body);
    const first = await record(T1, id, -0.4), second = await record(T1, id, -0.3);
    expect((await decide(T1, first, { decision: 'approve' })).status).toBe(404);          // the technician has no field.review
    expect((await decide(GDISP, first, { decision: 'approve' })).status).toBe(404);       // another provider
    expect((await decide(U.harbour, first, { decision: 'approve' })).status).toBe(404);   // the customer: hours belong to the provider
    expect((await decide(SUP, second, { decision: 'reject' })).status).toBe(422);         // a reason is needed
    expect((await decide(SUP, first, { decision: 'approve' })).json).toEqual({ id: first, status: 'approved' });
    expect((await decide(SUP, second, { decision: 'reject', note: 'SYNTHETIC: this was travel' })).json).toEqual({ id: second, status: 'rejected' });
    expect((await decide(SUP, first, { decision: 'reject', note: 'SYNTHETIC second thoughts' })).status).toBe(409);
    const mine = (await req('GET', '/v1/field/time-entries', T1)).json.data as { id: string; status: string; decidedBy: string; decisionNote: string | null }[];
    expect(mine.find((t) => t.id === second)).toMatchObject({ status: 'rejected', decidedBy: 'usr_c9f1_sup', decisionNote: 'SYNTHETIC: this was travel' });
    // A supervisor who worked on a visit: another one confirms those hours.
    await sys(`INSERT INTO field_time_entries (id, tenant_id, visit_id, user_id, kind, started_at, ended_at, client_op_id, created_at)
      SELECT 'fte_c9f1_own', tenant_id, visit_id, 'usr_c9f1_sup', kind, started_at, ended_at, 'op_c9f1_own_time', created_at FROM field_time_entries WHERE id=$1`, [first]);
    expect((await decide(SUP, 'fte_c9f1_own', { decision: 'approve' })).status).toBe(403);
  });

  let V = '';
  it('the assignee accepts and starts; the work package holds the minimum and expires with the delegation at the latest', async () => {
    V = await providerVisit('wo_c9f1_c', { formKey: 'pv_preventive_maintenance' });
    expect((await act(V, T2, 'accept')).status).toBe(404);
    expect((await act(V, SUP, 'accept')).status).toBe(403);
    expect((await act(V, T1, 'start')).status).toBe(409); // must accept first
    expect((await act(V, T1, 'accept')).json).toMatchObject({ state: 'accepted', version: 2 });
    expect((await act(V, T1, 'start')).json).toMatchObject({ state: 'in_progress', version: 3 });
    const wp = await req('GET', `/v1/field/work-packages/${V}`, T1);
    expect(wp.status).toBe(200);
    expect(wp.json.equipment.some((e: any) => e.id === 'edev_harbour_inv3' && /^TA-/.test(e.assetRef))).toBe(true);
    expect(wp.json.form.key).toBe('pv_preventive_maintenance');
    expect(wp.json.form.approvalStatus).toBe('draft_not_approved');
    expect(Date.parse(wp.json.expiresAt)).toBeLessThanOrEqual(Date.parse(at(60)));
    const { notIncluded, ...pkg } = wp.json;
    expect(notIncluded).toContain('prices, rates and costs');
    const keys: string[] = [];
    JSON.stringify(pkg, (k, v) => { if (k) keys.push(k); return v; });
    expect(keys.filter((k) => /^(price|prices|tariff|tariffs|rate|rates|labourRate|margin|cost|costs|amount|currency)$/i.test(k))).toEqual([]); // no financial keys
    expect((await req('GET', `/v1/field/work-packages/${V}`, T2)).status).toBe(404);
    expect((await req('GET', `/v1/field/work-packages/${V}`, SUP)).status).toBe(404);
    // Starting a visit does not change the work order.
    expect((await sys(`SELECT state FROM work_orders WHERE id='wo_c9f1_c'`))[0].state).toBe('open');
  });

  it('applies offline operations once; a replay returns the original result', async () => {
    const o = obs(V);
    const r1 = await sync(T1, [o]);
    expect(r1.status, JSON.stringify(r1.json)).toBe(200);
    expect(r1.json.results[0]).toMatchObject({ result: 'applied', entityId: expect.stringMatching(/^fob_/) });
    const r2 = await sync(T1, [o]);
    expect(r2.json.results[0]).toMatchObject({ result: 'duplicate', original: { result: 'applied', entityId: r1.json.results[0].entityId } });
    expect((await sys('SELECT count(*)::int AS n FROM field_observations WHERE client_op_id=$1', [o.opId]))[0].n).toBe(1);
    // Someone else re-using the id learns nothing and changes nothing.
    expect((await sync(T2, [o])).json.results[0]).toMatchObject({ result: 'rejected', reason: 'operation id already used' });
  });

  let W = '';
  it('the same operation sent twice at once is applied once and both callers get its result', async () => {
    W = await startedVisit('wo_c9f1_h');
    const o = obs(W);
    const rs = await Promise.all([sync(T1, [o]), sync(T1, [o]), sync(T1, [o])]);
    expect(rs.map((r) => r.status), JSON.stringify(rs.map((r) => r.json))).toEqual([200, 200, 200]);
    expect(rs.map((r) => r.json.results[0].result).sort()).toEqual(['applied', 'duplicate', 'duplicate']);
    expect((await sys('SELECT count(*)::int AS n FROM field_observations WHERE client_op_id=$1', [o.opId]))[0].n).toBe(1);
    // A visit action too: a second copy is the same action, never a false conflict for the technician.
    const v0 = (await sys('SELECT version FROM service_visits WHERE id=$1', [W]))[0].version;
    const t = { ...op('visit.transition', W, { action: 'pause' }), baseVersion: v0 };
    const ts = await Promise.all([sync(T1, [t]), sync(T1, [t])]);
    expect(ts.map((r) => r.json.results[0].result).sort(), JSON.stringify(ts.map((r) => r.json))).toEqual(['applied', 'duplicate']);
    expect((await sys('SELECT count(*)::int AS n FROM service_visit_events WHERE client_op_id=$1', [t.opId]))[0].n).toBe(1);
    expect((await sync(T1, [{ ...op('visit.transition', W, { action: 'resume' }), baseVersion: v0 + 1 }])).json.results[0].result).toBe('applied');
  });

  it('an applied visit action and its sync record are one transaction: if the record fails, nothing changed', async () => {
    const v0 = (await sys('SELECT version, state FROM service_visits WHERE id=$1', [W]))[0];
    const t = { ...op('visit.transition', W, { action: 'pause' }), baseVersion: v0.version };
    // Fail exactly the statement that records the operation, inside its transaction.
    const db = h.deps.db as { tx: (ctx: unknown, f: (q: any) => Promise<unknown>) => Promise<unknown> };
    const real = db.tx;
    db.tx = (ctx, f) => real.call(db, ctx, (q: any) => f({ ...q, query: (text: string, params?: unknown[]) => (/INSERT INTO field_sync_operations/.test(text) ? Promise.reject(new Error('SYNTHETIC failure')) : q.query(text, params)) }));
    try { expect((await sync(T1, [t])).status).toBe(500); } finally { db.tx = real; }
    expect((await sys('SELECT version, state FROM service_visits WHERE id=$1', [W]))[0]).toEqual(v0);
    expect((await sync(T1, [t])).json.results[0].result).toBe('applied'); // the retry succeeds instead of conflicting with itself
    expect((await sync(T1, [{ ...op('visit.transition', W, { action: 'resume' }), baseVersion: v0.version + 1 }])).json.results[0].result).toBe('applied');
  });

  it('validates records: provenance, equipment at the installation, instrument identity', async () => {
    const res = (await sync(T1, [
      op('measurement.create', V, { parameter: 'dc_string_voltage', value: 612.4, unit: 'V', provenance: 'instrument', observedAt: h.deps.now().toISOString() }),
      op('measurement.create', V, { parameter: 'dc_string_voltage', value: 612.4, unit: 'V', provenance: 'manual', deviceId: 'edev_coral_inv1', observedAt: h.deps.now().toISOString() }),
      op('measurement.create', V, { parameter: 'dc_string_voltage', value: 612.4, unit: 'V', provenance: 'manual', deviceId: 'edev_harbour_inv3', method: 'SYNTHETIC display reading', observedAt: h.deps.now().toISOString() }),
    ])).json.results;
    expect(res.map((r: any) => r.result)).toEqual(['rejected', 'rejected', 'applied']);
    expect(res[1].reason).toMatch(/not at this installation/);
  });

  it('a measurement is corrected by a superseding record, once; never edited', async () => {
    const m = (await sync(T1, [op('measurement.create', V, { parameter: 'irradiance_poa', value: 820, unit: 'W/m2', provenance: 'manual', observedAt: h.deps.now().toISOString() })])).json.results[0];
    const fix = (await sync(T1, [op('measurement.create', V, { parameter: 'irradiance_poa', value: 802, unit: 'W/m2', provenance: 'manual', observedAt: h.deps.now().toISOString(), supersedesId: m.entityId, correctionReason: 'SYNTHETIC transcription error' })])).json.results[0];
    expect(fix.result).toBe('applied');
    const again = (await sync(T1, [op('measurement.create', V, { parameter: 'irradiance_poa', value: 801, unit: 'W/m2', provenance: 'manual', observedAt: h.deps.now().toISOString(), supersedesId: m.entityId, correctionReason: 'SYNTHETIC second attempt' })])).json.results[0];
    expect(again.result).toBe('conflict');
    await expect(sys(`UPDATE field_measurements SET value=1 WHERE id=$1`, [m.entityId])).rejects.toThrow();
    const d = (await visit(V, U.harbour)).json;
    expect(d.measurements.find((x: any) => x.id === m.entityId)).toMatchObject({ superseded: true });
    expect(d.measurements.find((x: any) => x.id === fix.entityId)).toMatchObject({ supersedesId: m.entityId, correctionReason: 'SYNTHETIC transcription error' });
  });

  it('form saves are versioned: a stale save becomes a conflict, not an overwrite', async () => {
    const a = (await sync(T1, [op('form.save', V, { formKey: 'pv_preventive_maintenance', answers: { array_visual: 'done' } }, 0)])).json.results[0];
    expect(a).toMatchObject({ result: 'applied', version: 1 });
    const stale = (await sync(T1, [op('form.save', V, { formKey: 'pv_preventive_maintenance', answers: { array_visual: 'not_done' } }, 0)])).json.results[0];
    expect(stale.result).toBe('conflict');
    expect((await sys(`SELECT answers FROM field_form_responses WHERE visit_id=$1`, [V]))[0].answers).toEqual({ array_visual: 'done' });
    expect((await sync(T1, [op('form.save', V, { formKey: 'pv_preventive_maintenance', answers: { array_visual: 'maybe' } }, 1)])).json.results[0].result).toBe('rejected');
    expect((await sync(T1, [op('form.save', V, { formKey: 'pv_preventive_maintenance', answers: { extra_field: 'x' } }, 1)])).json.results[0].result).toBe('rejected');
  });

  it('submit needs a complete form; an offline submit with a stale version is a conflict', async () => {
    expect((await act(V, T1, 'submit')).status).toBe(422);
    const full = { array_visual: 'done', mounting: 'done', cabling: 'done', inverter_display: 'done', summary: 'SYNTHETIC routine visit; no defects beyond soiling' };
    expect((await sync(T1, [op('form.save', V, { formKey: 'pv_preventive_maintenance', answers: full }, 1)])).json.results[0].result).toBe('applied');
    expect((await sync(T1, [op('visit.transition', V, { action: 'submit' }, 1)])).json.results[0]).toMatchObject({ result: 'conflict' });
    const r = (await sync(T1, [op('visit.transition', V, { action: 'submit' }, await version(V))])).json.results[0];
    expect(r).toMatchObject({ result: 'applied', version: (await version(V)) });
    expect((await sys('SELECT state FROM service_visits WHERE id=$1', [V]))[0].state).toBe('submitted');
    // Offline approval is impossible: only start, pause, resume and submit are accepted from the queue.
    expect((await sync(T1, [op('visit.transition', V, { action: 'verify' }, await version(V))])).json.results[0].result).toBe('rejected');
    // Records after submission go to a supervisor, not into the visit.
    expect((await sync(T1, [obs(V, 'SYNTHETIC late note')])).json.results[0].result).toBe('conflict');
  });

  it('a supervisor verifies; the worker cannot; verification is not commissioning acceptance', async () => {
    expect((await act(V, T1, 'verify')).status).toBe(403);
    expect((await act(V, SUP, 'request_changes', { note: 'no' })).status).toBe(422);
    const r = await act(V, SUP, 'verify', { note: 'SYNTHETIC checked against photos' });
    expect(r.json.state).toBe('verified');
    const d = (await visit(V, U.harbour)).json;
    expect(d.visit.verificationMeaning).toMatch(/not commissioning acceptance/);
    expect(d.events.map((e: any) => e.action)).toEqual(['create', 'accept', 'start', 'submit', 'verify']);
    expect(d.events.find((e: any) => e.action === 'submit').offline).toBe(true);
    await expect(sys(`UPDATE service_visits SET verified_by='usr_c9f1_t1', version=version+1 WHERE id=$1`, [V])).rejects.toThrow();
    expect((await act(V, SUP, 'close')).json.state).toBe('closed');
    expect((await sys(`SELECT state FROM work_orders WHERE id='wo_c9f1_c'`))[0].state).toBe('open'); // the work order is not closed by the visit
  });

  // Stage 4: this rule had no test. A technician is refused by the role alone, so removing the rule for one's own visit went unnoticed.
  it('a supervisor who made the visit does not verify it; another supervisor does', async () => {
    await newWorkOrder('wo_c9f1_own_sup');
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ('usr_c9f1_sup2','c9f1.supervisor2@example.invalid','SYNTHETIC C.9F.1 user',false)`);
    await sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ('usr_c9f1_sup2','ten_reap','field_supervisor')`);
    const id = await providerVisit('wo_c9f1_own_sup', { assigneeUserId: 'usr_c9f1_sup' });
    for (const a of ['accept', 'start', 'submit']) expect((await act(id, SUP, a)).status, a).toBe(200);
    expect((await visit(id, SUP)).json.visit.can.review).toBe(false);
    const own = await act(id, SUP, 'verify', { note: 'SYNTHETIC my own work' });
    expect(own.status).toBe(403); expect(JSON.stringify(own.json)).toContain('a person cannot verify their own visit');
    expect((await sys('SELECT state FROM service_visits WHERE id=$1', [id]))[0].state).toBe('submitted');
    expect((await act(id, 'c9f1.supervisor2@example.invalid', 'verify', { note: 'SYNTHETIC checked' })).json.state).toBe('verified');
  });
});

describe('evidence through the existing upload pipeline', () => {
  const pdf = `%PDF-1.4\n% SYNTHETIC field evidence\n%%EOF\n`;
  const upload = async (visitId: string, as: string) => {
    const r = await app.request(`/v1/documents/upload?ownerType=service_visit&ownerId=${visitId}&kind=inspection_report`, { method: 'POST',
      headers: { authorization: `Bearer ${await h.token(as)}`, 'content-type': 'application/pdf', 'x-filename': 'evidence.pdf' }, body: pdf });
    const text = await r.text();
    return { status: r.status, json: text ? JSON.parse(text) : null };
  };
  it('only the assignee of an in-progress visit attaches evidence; it belongs to the customer and is not yet accepted', async () => {
    const id = await startedVisit('wo_c9f1_d');
    expect((await upload(id, T2)).status).toBe(404);
    expect((await upload(id, SUB)).status).toBe(404);
    const u = await upload(id, T1);
    expect(u.status, JSON.stringify(u.json)).toBe(201);
    expect((await sys('SELECT tenant_id, owner_type FROM documents WHERE id=$1', [u.json.id]))[0]).toEqual({ tenant_id: 'ten_harbour', owner_type: 'service_visit' });
    const r = await sync(T1, [op('observation.create', id, { kind: 'defect', text: 'SYNTHETIC cracked junction box lid', documentId: u.json.id, recordedAt: h.deps.now().toISOString() })]);
    expect(r.json.results[0].result).toBe('applied');
    const list = await req('GET', `/v1/documents?ownerType=service_visit&ownerId=${id}`, U.harbour);
    expect(list.status).toBe(200);
    expect(list.json.data[0]).toMatchObject({ id: u.json.id, scanStatus: expect.any(String) }); // scan status travels with the evidence
    expect((await req('GET', `/v1/documents?ownerType=service_visit&ownerId=${id}`, T2)).status).toBe(404);
    expect((await act(id, T1, 'pause')).status).toBe(200);
    expect((await upload(id, T1)).status).toBe(404); // only while in progress
  });
});

describe('loss of authority: quarantine, never applied', () => {
  it('a reassigned technician\'s queued work is quarantined for a supervisor', async () => {
    const id = await startedVisit('wo_c9f1_e');
    expect((await act(id, T1, 'pause')).status).toBe(200);
    expect((await act(id, SVC, 'cancel', { note: 'SYNTHETIC customer rescheduled' })).status).toBe(200);
    // T1 was offline and still holds an operation for this visit: they are no longer assigned? cancellation keeps the
    // assignee, so use a fresh visit for reassignment below; here the record arrives after cancellation → conflict.
    expect((await sync(T1, [obs(id)])).json.results[0].result).toBe('conflict');
    const id2 = await providerVisit('wo_c9f1_f');
    expect((await act(id2, T1, 'accept')).status).toBe(200);
    expect((await act(id2, SVC, 'assign', { assigneeUserId: 'usr_c9f1_t2' })).status).toBe(200);
    const q = (await sync(T1, [op('visit.transition', id2, { action: 'start' }, 2)])).json.results[0];
    expect(q).toMatchObject({ result: 'quarantined', reason: 'no longer assigned to this visit' });
    expect((await sys('SELECT state, assignee_user_id FROM service_visits WHERE id=$1', [id2]))[0]).toEqual({ state: 'assigned', assignee_user_id: 'usr_c9f1_t2' });
  });

  it('after the customer revokes the delegation, nothing more is applied and the records are hidden from the provider', async () => {
    const id = await startedVisit('wo_c9f1_g');
    expect((await sync(T1, [obs(id, 'SYNTHETIC before revocation')])).json.results[0].result).toBe('applied');
    expect((await h.req('POST', `/v1/service-delegations/${delegationId}/revoke`, { as: U.harbour, body: { reason: 'SYNTHETIC contract ended' } })).status).toBe(200);
    const q = (await sync(T1, [obs(id, 'SYNTHETIC after revocation')])).json.results[0];
    expect(q).toMatchObject({ result: 'quarantined', reason: 'the service delegation is not in force' });
    expect((await sys(`SELECT count(*)::int AS n FROM field_observations WHERE visit_id=$1`, [id]))[0].n).toBe(1);
    expect((await sys('SELECT tenant_id FROM field_sync_operations WHERE op_id=$1', [q.opId]))[0].tenant_id).toBe('ten_reap'); // stays with the sender
    expect((await req('GET', `/v1/field/work-packages/${id}`, T1)).status).toBe(404);
    expect((await act(id, T1, 'pause')).status).toBe(403);
    const d = (await visit(id, T1)).json;
    expect(d.recordsVisible).toBe(false);
    expect(d.observations).toEqual([]); // RLS: the delegated installation is no longer in app.delegated_sites
    expect((await visit(id, U.harbour)).json.observations).toHaveLength(1); // the customer keeps its records
    // The provider supervisor sees the exception; the sender cannot resolve their own; resolution applies nothing.
    const ex = await req('GET', '/v1/field/sync/exceptions', SUP);
    expect(ex.json.data.some((e: any) => e.opId === q.opId && e.result === 'quarantined')).toBe(true);
    expect((await req('GET', '/v1/field/sync/exceptions', U.harbour)).status).toBe(403);
    expect((await req('POST', `/v1/field/sync/exceptions/${q.opId}/resolve`, T1, { resolution: 'discarded', note: 'SYNTHETIC mine' })).status).toBe(404);
    const res = await req('POST', `/v1/field/sync/exceptions/${q.opId}/resolve`, SUP, { resolution: 'discarded', note: 'SYNTHETIC delegation ended; customer informed separately' });
    expect(res.json).toMatchObject({ resolution: 'discarded', applied: false });
    expect((await req('POST', `/v1/field/sync/exceptions/${q.opId}/resolve`, SUP, { resolution: 'reentered', note: 'SYNTHETIC again' })).status).toBe(409);
    expect((await sys(`SELECT count(*)::int AS n FROM field_observations WHERE visit_id=$1`, [id]))[0].n).toBe(1);
    // The provider can no longer change the visit; the customer can cancel it.
    expect((await act(id, SVC, 'cancel', { note: 'SYNTHETIC provider cleanup' })).status).toBe(403);
    expect((await act(id, U.energyMgr, 'cancel', { note: 'SYNTHETIC owner cancels after revocation' })).status).toBe(200);
  });

  it('an operation for a visit the sender never held is rejected without detail', async () => {
    const v = (await sys(`SELECT id FROM service_visits LIMIT 1`))[0].id;
    expect((await sync(SUB, [obs(v)])).status).toBe(200);
    expect((await sync(SUB, [obs(v)])).json.results[0]).toMatchObject({ result: 'rejected', reason: 'visit not found' });
    expect((await sync(U.host, [obs(v)])).status).toBe(403); // no field.work at all
  });
});

describe('own staff, time and instruments', () => {
  it('an owner organisation dispatches its own technician, limited to the technician\'s installations', async () => {
    await newWorkOrder('wo_c9f1_own');
    const bad = await req('POST', '/v1/field/visits', U.energyMgr, { workOrderId: 'wo_c9f1_other', activity: 'inspection', assigneeUserId: 'usr_tech' });
    expect(bad.status).toBe(422); // usr_tech is granted esite_harbour_cold only
    const r = await req('POST', '/v1/field/visits', U.energyMgr, { workOrderId: 'wo_c9f1_own', activity: 'inspection', assigneeUserId: 'usr_tech', formKey: 'inverter_inspection' });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect((await sys('SELECT provider_tenant_id FROM service_visits WHERE id=$1', [r.json.id]))[0].provider_tenant_id).toBeNull();
    expect((await act(r.json.id, U.tech, 'accept')).status).toBe(200);
    expect((await act(r.json.id, U.tech, 'start')).status).toBe(200);
    expect((await sync(U.tech, [obs(r.json.id)])).json.results[0].result).toBe('applied');
    expect((await visit(r.json.id, SUP)).status).toBe(404); // REAP's field team has no part in Harbour's own visit
  });

  it('time is recorded by the worker, decided by someone else in the same organisation, and invisible to the customer', async () => {
    const id = (await sys(`SELECT id FROM service_visits WHERE work_order_id='wo_c9f1_d'`))[0].id;
    // The delegation was revoked above, so this technician's time for that visit is quarantined, not recorded.
    const q = (await sync(T1, [op('time.record', id, { kind: 'work', startedAt: at(-0.1), endedAt: at(-0.05) })])).json.results[0];
    expect(q.result).toBe('quarantined');
    const own = (await sys(`SELECT id FROM service_visits WHERE work_order_id='wo_c9f1_own'`))[0].id;
    const t = (await sync(U.tech, [op('time.record', own, { kind: 'work', startedAt: at(-0.1), endedAt: at(-0.05), note: 'SYNTHETIC' })])).json.results[0];
    expect(t.result).toBe('applied');
    expect((await sys('SELECT tenant_id FROM field_time_entries WHERE id=$1', [t.entityId]))[0].tenant_id).toBe('ten_harbour');
    expect((await req('POST', `/v1/field/time-entries/${t.entityId}/decision`, U.tech, { decision: 'approve' })).status).toBe(404); // no field.review
    expect((await req('POST', `/v1/field/time-entries/${t.entityId}/decision`, SUP, { decision: 'approve' })).status).toBe(404);    // another organisation
    expect((await sync(U.tech, [op('time.record', own, { kind: 'work', startedAt: at(-0.05), endedAt: at(-0.1) })])).json.results[0].result).toBe('rejected');
    const mine = await req('GET', '/v1/field/time-entries', U.tech);
    expect(mine.json.data.some((e: any) => e.id === t.entityId && e.minutes === 72)).toBe(true);
    expect((await req('GET', '/v1/field/time-entries?scope=team', U.harbour)).status).toBe(403);
    expect(JSON.stringify(mine.json)).not.toMatch(/rate|cost|pay/i);
  });

  it('an instrument shows "calibrated" only with a stored calibration document and an in-date due date', async () => {
    const r = await req('POST', '/v1/field/instruments', SUP, { tenantId: 'ten_reap', name: 'SYNTHETIC insulation tester', serial: 'SYN-IT-001' });
    expect(r.json).toMatchObject({ calibrationState: 'no_calibration_evidence' });
    expect((await req('POST', '/v1/field/instruments', T1, { tenantId: 'ten_reap', name: 'x' })).status).toBe(403);
    expect((await req('POST', '/v1/field/instruments', SUP, { tenantId: 'ten_harbour', name: 'x' })).status).toBe(403);
    expect((await req('POST', '/v1/field/instruments', SUP, { tenantId: 'ten_reap', name: 'dup', serial: 'SYN-IT-001' })).status).toBe(409);
    const foreign = (await sys(`SELECT id FROM documents WHERE tenant_id='ten_harbour' LIMIT 1`))[0]?.id ?? 'doc_none';
    expect((await req('POST', `/v1/field/instruments/${r.json.id}/calibration`, SUP, { documentId: foreign, dueOn: '2027-06-30' })).status).toBe(422);
    await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, state) VALUES ('doc_c9f1_cal','ten_reap','energy_site','esite_reap_office','statement','local://synthetic', repeat('a',64), 'stored')`);
    const ok = await req('POST', `/v1/field/instruments/${r.json.id}/calibration`, SUP, { documentId: 'doc_c9f1_cal', dueOn: '2027-06-30' });
    expect(ok.json.calibrationState).toBe('calibrated');
    const expired = await req('POST', `/v1/field/instruments/${r.json.id}/calibration`, SUP, { documentId: 'doc_c9f1_cal', dueOn: '2026-01-31' });
    expect(expired.json.calibrationState).toBe('calibration_expired');
    expect((await req('GET', '/v1/field/instruments', U.harbour)).status).toBe(403);
  });

  it('C.10.6: a certificate is attached by a supervisor, read by field staff, and by nobody of another organisation; a retired instrument cannot be chosen', async () => {
    const pdf = Buffer.from('%PDF-1.4\n% SYNTHETIC certificate\n%%EOF\n');
    const upload = async (as: string, id: string) => app.request(`/v1/documents/upload?ownerType=field_instrument&ownerId=${id}&kind=calibration_certificate`, { method: 'POST', headers: { authorization: `Bearer ${await h.token(as)}`, 'content-type': 'application/pdf', 'x-filename': 'SYNTHETIC-certificate.pdf' }, body: pdf });
    const id = (await req('POST', '/v1/field/instruments', SUP, { tenantId: 'ten_reap', name: 'SYNTHETIC clamp meter' })).json.id;
    for (const as of [T1, SUB, GDISP, U.harbour, U.energyMgr]) expect((await upload(as, id)).status, as).toBe(404);
    expect((await upload(SUP, 'fin_unknown')).status).toBe(404);
    const up = await upload(SUP, id); expect(up.status).toBe(201); const doc = ((await up.json()) as { id: string }).id;
    expect((await req('POST', `/v1/field/instruments/${id}/calibration`, SUP, { documentId: doc, dueOn: '2027-06-30' })).json.calibrationState).toBe('calibrated');
    const list = (as: string) => req('GET', `/v1/documents?ownerType=field_instrument&ownerId=${id}`, as);
    expect((await list(T1)).json.data.map((d: any) => d.id)).toEqual([doc]); // the technician may look at it
    for (const as of [SUB, U.harbour, U.host]) expect((await list(as)).status, as).toBe(404);
    expect((await req('GET', `/v1/documents/${doc}/content`, SUB)).status).toBe(404);
    // Out of use.
    expect((await req('POST', `/v1/field/instruments/${id}/retire`, T1, { reason: 'SYNTHETIC lost' })).status).toBe(404);
    expect((await req('POST', `/v1/field/instruments/${id}/retire`, SUP, { reason: 'x' })).status).toBe(400);
    expect((await req('POST', `/v1/field/instruments/${id}/retire`, SUP, { reason: 'SYNTHETIC lost' })).json.retiredAt).not.toBeNull();
    expect((await req('POST', `/v1/field/instruments/${id}/retire`, SUP, { reason: 'SYNTHETIC lost' })).status).toBe(409);
    expect((await req('GET', '/v1/field/instruments', T1)).json.data.find((i: any) => i.id === id)).toMatchObject({ retiredAt: expect.any(String), calibrationState: 'calibrated' }); // its record stays
  });
});

describe('database guards', () => {
  it('the database and the shared table of visit actions allow exactly the same moves (C.10.4)', async () => {
    const def = String((await sys(`SELECT prosrc FROM pg_proc WHERE proname='service_visits_guard'`))[0].prosrc);
    const inDatabase = new Set<string>();
    for (const m of def.matchAll(/OLD\.state = '(\w+)' AND NEW\.state (?:IN \(([^)]*)\)|= '(\w+)')/g))
      for (const to of m[2] ? [...m[2].matchAll(/'(\w+)'/g)].map((x) => x[1]!) : [m[3]!]) if (to !== m[1]) inDatabase.add(`${m[1]} → ${to}`);
    const inCode = new Set(Object.values(VISIT_ACTIONS).flatMap((a) => a.from.filter((f) => f !== a.to).map((f) => `${f} → ${a.to}`)));
    expect(inDatabase.size).toBeGreaterThan(10); // the pattern above still reads the function
    expect([...inDatabase].sort()).toEqual([...inCode].sort());
  });

  it('visits are never deleted, follow the transition graph and keep their identity', async () => {
    const v = (await sys(`SELECT id, version FROM service_visits WHERE work_order_id='wo_c9f1_b'`))[0];
    await expect(sys('DELETE FROM service_visits WHERE id=$1', [v.id])).rejects.toThrow();
    await expect(sys(`UPDATE service_visits SET state='verified', verified_by='usr_c9f1_sup', verified_at=now(), version=version+1 WHERE id=$1`, [v.id])).rejects.toThrow();
    await expect(sys(`UPDATE service_visits SET provider_tenant_id='ten_green', version=version+1 WHERE id=$1`, [v.id])).rejects.toThrow();
    await expect(sys(`UPDATE service_visits SET title='x' WHERE id=$1`, [v.id])).rejects.toThrow(); // version must increment
    await expect(sys(`UPDATE service_visit_events SET note='x'`)).rejects.toThrow();
    await expect(sys(`DELETE FROM field_observations`)).rejects.toThrow();
  });

  it('a visit cannot be inserted under a delegation that does not cover the installation and activity', async () => {
    await expect(sys(`INSERT INTO service_visits (id, tenant_id, energy_site_id, work_order_id, provider_tenant_id, delegation_id, activity, title, state, created_by, created_at, updated_at)
      VALUES ('svv_c9f1_bad','ten_harbour','esite_harbour_cold','wo_c9f1_a','ten_reap',$1,'energy_audit','x','planned','usr_c9f1_svc',now(),now())`, [delegationId])).rejects.toThrow();
    await expect(sys(`INSERT INTO field_observations (id, visit_id, tenant_id, energy_site_id, kind, text, author_user_id, author_tenant_id, recorded_at, received_at)
      SELECT 'fob_c9f1_bad', id, 'ten_harbour', 'esite_coral_resort', 'note', 'x', 'usr_c9f1_t1', 'ten_reap', now(), now() FROM service_visits LIMIT 1`)).rejects.toThrow();
  });

  it('RLS: a provider context without the delegated installation reads no customer records', async () => {
    const asProvider = (delegatedSites: string[]) => h.deps.db.tx({ tenantIds: ['ten_reap'], userId: 'usr_c9f1_t1', delegatedSites }, (q) => q.query<any>(`SELECT count(*)::int AS n FROM field_observations WHERE tenant_id='ten_harbour'`));
    expect((await asProvider([])).rows[0].n).toBe(0);
    expect((await asProvider(['esite_harbour_cold'])).rows[0].n).toBeGreaterThan(0);
    expect((await asProvider(['esite_c9f1_other'])).rows[0].n).toBe(0);
  });

  it('every operation of a visit, of sync, instruments and time answered in this file, as the API document describes it', async () => {
    const forms = (await req('GET', '/v1/field/forms', T1)).json.data;
    expect(forms.length).toBeGreaterThan(0);
    expect(forms.every((f: { approvalStatus: string }) => f.approvalStatus === 'draft_not_approved')).toBe(true);
    const mine = (await req('GET', '/v1/field/visits', T1)).json, team = (await req('GET', '/v1/field/visits?scope=team', SUP)).json;
    expect(mine.data.length).toBeGreaterThan(0);
    expect(mine.data.every((v: { assigneeUserId: string }) => v.assigneeUserId === 'usr_c9f1_t1')).toBe(true);
    expect(team.data.length).toBeGreaterThanOrEqual(mine.data.length);
    // Stage 2: why the visit was ordered. Nothing was found for these; with a finding: s2-journey and s2-access.
    const brief = await req('GET', `/v1/field/visits/${mine.data[0].id}/brief`, T1); expect(brief.status).toBe(200); expect(brief.json.brief).toBeNull();
    expect((await req('POST', `/v1/field/visits/${mine.data[0].id}/brief/ask`, T1, { question: brief.json.questions[0] })).status).toBe(200);
    expect(operationsOf('/v1/field').filter((o) => !/diagnostic|dispatch/.test(o) && !seen.has(o))).toEqual([]);
  });
});
