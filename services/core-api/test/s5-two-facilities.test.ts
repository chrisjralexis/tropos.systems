// Stage 5: two facilities of two customers, side by side (docs/pilot/two-facility-kit.md). The files are docs/samples/energy/two-facilities, and every figure
// expected here is worked out by hand in the README beside them. Their readings, people, reports and the access of a service company stay apart. Synthetic.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { bench } from './s1-site';
import { ackReport, U } from './helpers';
// @ts-expect-error a script without types
import { parseCsv, reconcile } from '../../../scripts/pilot-reconcile.mjs';

const file = (n: string) => readFileSync(path.resolve(__dirname, '../../../docs/samples/energy/two-facilities', n), 'utf8');
const A = 'esite_s5_packing', B = 'esite_s5_guest', CA = 'ten_harbour', CB = 'ten_s5_guest', PERIOD = 'from=2026-10-12&to=2026-10-15';
const OWN_A = U.harbour, OWN_B = 's5.owner.b@example.invalid', SVC = 's5.service@example.invalid', TECH = 's5.tech@example.invalid', MGR = U.energyMgr;
let b: Awaited<ReturnType<typeof bench>>; const report: Record<string, { id: string; rv: string }> = {}, access: Record<string, string> = {}, visit: Record<string, string> = {};
const get = (as: string, p: string) => b.h.req('GET', p, { as }), post = (as: string, p: string, body: unknown = {}) => b.h.req('POST', p, { as, body });
const at = (d: number) => new Date(b.h.deps.now().getTime() + d * 86_400_000).toISOString();

beforeAll(async () => {
  b = await bench(); const { sys, ok, send } = b;
  await sys(`INSERT INTO tenants (id, slug, name, kind, territory, products, plan_id, timezone, currency) SELECT $1,'s5-guest','SYNTHETIC guest house',kind,territory,products,plan_id,timezone,currency FROM tenants WHERE id=$2`, [CB, CA]);
  for (const [id, email, tenant, role] of [['usr_s5_owner', OWN_B, CB, 'energy_owner'], ['usr_s5_svc', SVC, 'ten_reap', 'service_manager'], ['usr_s5_tech', TECH, 'ten_reap', 'field_technician']]) {
    await sys(`INSERT INTO users (id, email, display_name, mfa_enrolled) VALUES ($1,$2,'SYNTHETIC person of stage 5',false)`, [id, email]); await sys('INSERT INTO memberships (user_id, tenant_id, role) VALUES ($1,$2,$3)', [id, tenant, role]); }
  for (const u of [MGR, U.reviewer]) await sys(`INSERT INTO memberships (user_id, tenant_id, role) SELECT id, $1, 'energy_manager' FROM users WHERE email=$2`, [CB, u]);
  for (const [id, tenantId, name, dcKwp, own] of [[A, CA, 'SYNTHETIC packing house', 40, OWN_A], [B, CB, 'SYNTHETIC guest house', 10, OWN_B]] as const) {
    ok(await post(MGR, '/v1/energy/sites', { tenantId, portfolio: 'Pilot', id, name, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp, refYieldPerDay: 4.4 }));
    const l = ok(await post(MGR, `/v1/energy/sites/${id}/legacy-commissioning`, { inServiceOn: '2026-01-01', statement: 'SYNTHETIC: in operation before Tropos, shown by the connection letter.' }));
    ok(await post(own, `/v1/energy/legacy-commissioning/${l.id}/decision`, { decision: 'confirmed' }));
  }
  expect((await send(A, file('facility-a-15min.csv'))).json).toMatchObject({ written: 284, report: { rows: 284, days: { covered: 3, complete: 2 } } });
  expect((await send(B, file('facility-b-hourly.csv'), '?interval=60')).json).toMatchObject({ written: 288, report: { rows: 72, days: { covered: 3, complete: 3 } } });
  for (const [id, own] of [[A, OWN_A], [B, OWN_B]] as const) {
    const d = ok(await post(MGR, `/v1/energy/sites/${id}/reports`, { kind: 'performance', from: '2026-10-12', to: '2026-10-15' }));
    ok(await b.step(d.revisionId, 'submit')); ok(await b.approve(d.revisionId)); ok(await b.step(d.revisionId, 'issue')); report[id] = { id: d.id, rv: d.revisionId }; await ackReport(b.h, d.revisionId, own, 'accepted');
  }
  // Both customers let REAP's field team in, each for its own facility.
  for (const [id, customer, own] of [[A, CA, OWN_A], [B, CB, OWN_B]] as const) {
    const d = ok(await post(SVC, '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: customer, energySiteIds: [id], activities: ['corrective_maintenance'], effectiveFrom: at(-1), expiresAt: at(30) }));
    ok(await post(own, `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' })); access[id] = d.id;
    const w = ok(await post(MGR, '/v1/work-orders', { energySiteId: id, kind: 'corrective', title: `SYNTHETIC: look at ${id}` }));
    visit[id] = ok(await post(SVC, '/v1/field/visits', { workOrderId: w.id, activity: 'corrective_maintenance', providerTenantId: 'ten_reap', assigneeUserId: 'usr_s5_tech' })).id;
  }
}, 120_000);
afterAll(async () => { await b.close(); });

describe('the figures of both files', () => {
  it('facility A: 190 kWh, with an hour that nobody knows and that is not zero', async () => {
    const k = await b.kpis(A, MGR, PERIOD); expect(k.generation.value).toBeCloseTo(190, 3); expect(k.data_completeness.value).toBeCloseTo((284 / 288) * 100, 1);
    expect((await b.sys(`SELECT count(*)::int AS n FROM energy_intervals WHERE energy_site_id=$1 AND interval_start >= '2026-10-13T14:00Z' AND interval_start < '2026-10-13T15:00Z'`, [A]))[0].n).toBe(0);
  });
  it('facility B: 64 kWh, and the third day is a real zero, not a missing one', async () => {
    const k = await b.kpis(B, MGR, PERIOD); expect(k.generation.value).toBeCloseTo(64, 3); expect(k.data_completeness.value).toBeCloseTo(100, 3);
    const third = await b.kpis(B, MGR, 'from=2026-10-14&to=2026-10-15'); expect(third.generation.value).toBe(0); expect(third.data_completeness.value).toBeCloseTo(100, 3);
    // An hour of the portal, divided into quarters, is a calculated value and never a reading of a quarter of an hour.
    expect((await b.sys('SELECT DISTINCT source FROM energy_intervals WHERE energy_site_id=$1', [B])).map((r: any) => r.source)).toEqual(['calculated']);
  });
  it('against the reference meter: two days agree within 2 %, the day with the missing hour is open until a person explains it', async () => {
    const out = await b.raw('GET', `/v1/energy/sites/${A}/intervals.csv?${PERIOD}`, MGR), input = { tropos: parseCsv(out.text), reference: parseCsv(file('reference-meter-a.csv')), zone: 'America/Grenada', from: '2026-10-12', days: 3 };
    const r = reconcile(input); expect([r.within, r.open]).toEqual([2, 1]); expect(r.rows[1].notes.join()).toMatch(/4 of 96 intervals missing in Tropos/);
    const said = reconcile({ ...input, explanations: [{ local_date: '2026-10-13', explanation: 'SYNTHETIC: an hour is missing in the file', reviewer: 'engineer' }] }); expect([said.open, said.rows[1].status]).toEqual([0, 'explained']);
  });
  it('the file as a portal may write it is refused with what to do, and nothing of it is stored', async () => {
    const before = await b.stored(B), r = await b.send(B, file('facility-b-as-a-portal-may-write-it.csv'), '?interval=60&dryRun=1'); expect(r.status).toBe(422);
    expect(JSON.stringify(r.json.report.errors)).toMatch(/separated by semicolons; save the file with commas/); expect(await b.stored(B)).toEqual(before);
  });
});

describe('each customer sees its own facility, and nothing of the other', () => {
  const paths = (id: string) => [`/v1/energy/sites/${id}`, `/v1/energy/sites/${id}/performance?${PERIOD}`, `/v1/energy/sites/${id}/reports`, `/v1/energy/sites/${id}/output-check`, `/v1/energy/sites/${id}/intervals.csv?${PERIOD}`, `/v1/energy/sites/${id}/lifecycle`,
    `/v1/energy/reports/${report[id]!.id}`, `/v1/energy/report-revisions/${report[id]!.rv}/document?format=html`, `/v1/energy/report-revisions/${report[id]!.rv}/document?format=csv`, `/v1/field/visits/${visit[id]}`, `/v1/intelligence/evidence/energy.current:${id}`];
  it.each([[OWN_A, A, B], [OWN_B, B, A]])('%s', async (who, own, other) => {
    for (const p of paths(own)) expect((await b.raw('GET', p, who)).status, p).toBe(200);
    for (const p of paths(other)) expect((await b.raw('GET', p, who)).status, p).toBe(404);
    expect((await get(who, '/v1/energy/sites')).json.data.map((s: any) => s.id)).not.toContain(other);
    const seen = JSON.stringify([(await get(who, '/v1/energy/sites')).json, (await get(who, '/v1/work-orders')).json, (await get(who, '/v1/service-delegations')).json]); expect(seen).toContain(own); expect(seen).not.toContain(other);
  });
  it('neither can act for the other: no import, no order, no decision about a report or about access', async () => {
    for (const [who, other] of [[OWN_A, B], [OWN_B, A]] as const) {
      expect((await b.raw('POST', `/v1/energy/sites/${other}/import`, who, 'timestamp,generation_kwh\n2026-10-15 08:00,1\n')).status).toBe(404);
      expect((await post(who, '/v1/work-orders', { energySiteId: other, kind: 'corrective', title: 'SYNTHETIC x' })).status).toBe(404);
      expect((await post(who, `/v1/energy/report-revisions/${report[other]!.rv}/acknowledgements`, { status: 'disputed', format: 'html', artifactSha256: '0'.repeat(64) })).status).toBe(404);
      expect((await post(who, `/v1/service-delegations/${access[other]}/revoke`, { reason: 'SYNTHETIC' })).status).toBe(404);
    }
  });
  it('each report holds its own figure and not a word of the other facility', async () => {
    const [a, g] = await Promise.all([b.document(report[A]!.rv, 'csv'), b.document(report[B]!.rv, 'csv')]); expect(a).toMatch(/^generation,190(\.0+)?,kWh/m); expect(g).toMatch(/^generation,64(\.0+)?,kWh/m);
    expect(a).not.toMatch(/guest/i); expect(g).not.toMatch(/packing/i);
  });
});

describe('the access of the service company is a decision of each customer', () => {
  it('when A takes it back, the visit at A ends, and the visit at B goes on', async () => {
    for (const id of [A, B]) b.ok(await post(TECH, `/v1/field/visits/${visit[id]}/transition`, { action: 'accept' }));
    const pkg = async (id: string) => (await get(TECH, `/v1/field/work-packages/${visit[id]}`)).status; expect([await pkg(A), await pkg(B)]).toEqual([200, 200]);
    b.ok(await post(OWN_A, `/v1/service-delegations/${access[A]}/revoke`, { reason: 'SYNTHETIC: the end' }));
    const now = await pkg(A); expect(now).toBeGreaterThanOrEqual(400); expect(await pkg(B)).toBe(200);
    const op = (id: string, n: number) => ({ opId: `op_s5_0000${n}`, kind: 'visit.transition', visitId: visit[id], payload: { action: 'start' }, baseVersion: 2, createdAt: at(0) });
    const r = b.ok(await post(TECH, '/v1/field/sync', { protocol: 1, operations: [op(A, 1), op(B, 2)] })).results.map((x: any) => x.result); expect(r).toEqual(['quarantined', 'applied']);
  });
});
