// C.9.5 F1: the site create/update endpoints accepted `commissionedOn` and wrote energy_sites.commissioned_on
// directly, so one energy.write user could make a planned facility "operating" without the two-person
// commissioning acceptance. These tests reproduce the bypass and pin the fix:
//   • a planned facility carries only a TARGET date; the actual date comes from an accepted record
//     (basis commissioning_record) or an audited legacy attestation (basis legacy_attested);
//   • the database refuses any other route to commissioned_on, even from reviewed system code;
//   • submit/decision validate the record they transition, under the same row lock.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { clearCommissioningForTest, harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const post = (path: string, as: string, body: object) => h.req('POST', path, { as, body });
const PLANNED = 'esite_reap_200kwac';
const LEGACY = 'esite_c95_legacy';
const HIST = 'esite_c96_hist';
// The O&M technician is scoped to Harbour Foods; treat that facility as planned for the workflow tests.
const HARBOUR = 'esite_harbour_cold';
const ALL_PASS = ['documentation', 'visual_inspection', 'earthing_bonding', 'polarity', 'string_voc', 'string_current', 'insulation_resistance', 'inverter_function', 'labelling', 'monitoring', 'handover']
  .map((key) => ({ key, result: 'pass' })).concat([{ key: 'battery_safety', result: 'not_applicable' }]);
const site = async (id: string) => (await sys(`SELECT commissioned_on::text c, target_commissioning_on::text t, commissioning_basis b FROM energy_sites WHERE id=$1`, [id]))[0];
const tenantOf = async (id: string) => (await sys(`SELECT tenant_id FROM energy_sites WHERE id=$1`, [id]))[0].tenant_id as string;

beforeAll(async () => {
  h = await harness();
  await clearCommissioningForTest(h, HARBOUR);
});
afterAll(async () => { await h.close(); });

describe('F1 · no direct commissioning date through the site endpoints', () => {
  it('update cannot set an actual commissioning date (the reproduced bypass)', async () => {
    const r = await post(`/v1/energy/sites/${PLANNED}/update`, U.energyMgr, { commissionedOn: '2026-11-01' });
    expect(r.status).toBe(400);
    expect(JSON.stringify(r.json)).toMatch(/commissioning record|legacy/i);
    expect((await site(PLANNED)).c).toBeNull();
    const list = (await h.req('GET', '/v1/energy/sites', { as: U.energyMgr })).json;
    expect((list.data ?? list).find((s: any) => s.id === PLANNED).lifecycle).toBe('planned');
  });

  it('create cannot register an operating facility; a target date is a plan only', async () => {
    const tenantId = await tenantOf(PLANNED);
    const base = { tenantId, portfolio: 'C95 test', name: 'C95 planned rooftop', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 30 };
    const bad = await post('/v1/energy/sites', U.energyMgr, { ...base, id: 'esite_c95_bad', commissionedOn: '2025-01-01' });
    expect(bad.status).toBe(400);
    expect(await site('esite_c95_bad')).toBeUndefined();
    const ok = await post('/v1/energy/sites', U.energyMgr, { ...base, id: LEGACY, targetCommissioningOn: '2027-03-01' });
    expect(ok.status, JSON.stringify(ok.json)).toBe(201);
    expect(await site(LEGACY)).toMatchObject({ c: null, t: '2027-03-01', b: null });
    const upd = await post(`/v1/energy/sites/${LEGACY}/update`, U.energyMgr, { targetCommissioningOn: '2027-04-15' });
    expect(upd.status).toBe(200);
    expect((await site(LEGACY)).t).toBe('2027-04-15');
  });

  it('the database refuses a commissioning date without a matching acceptance or attestation, even from system code', async () => {
    await expect(sys(`UPDATE energy_sites SET commissioned_on='2026-01-01', commissioning_basis='commissioning_record' WHERE id=$1`, [PLANNED])).rejects.toThrow(/accepted commissioning record/);
    await expect(sys(`UPDATE energy_sites SET commissioned_on='2026-01-01', commissioning_basis='legacy_attested' WHERE id=$1`, [PLANNED])).rejects.toThrow(/legacy attestation/);
    await expect(sys(`UPDATE energy_sites SET commissioned_on='2026-01-01' WHERE id=$1`, [PLANNED])).rejects.toThrow();
    await expect(sys(`UPDATE energy_sites SET commissioned_on='2026-01-01', commissioning_basis='legacy_unverified' WHERE id=$1`, [PLANNED])).rejects.toThrow(/synthetic/);
    expect((await site(PLANNED)).c).toBeNull();
  });
});

describe('F1 · audited legacy onboarding for facilities commissioned before Tropos', () => {
  it('needs an acceptor role, a statement, a past date and a second person; never invents a commissioning record', async () => {
    // C.9.6 §15.2: a facility registered in Tropos as PLANNED (it has a target date) cannot use the legacy route.
    const planned = await post(`/v1/energy/sites/${LEGACY}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2021-06-30', statement: 'Attempt to register a new facility as historical.' });
    expect(planned.status).toBe(409);
    expect(planned.json.error.message).toMatch(/registered as planned/);
    const base = { tenantId: 'ten_harbour', portfolio: 'C96 test', name: 'C96 historical rooftop', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 25 };
    expect((await post('/v1/energy/sites', U.energyMgr, { ...base, id: HIST })).status).toBe(201);
    const path = `/v1/energy/sites/${HIST}/legacy-commissioning`;
    const body = { inServiceOn: '2021-06-30', statement: 'Commissioned by the installer in 2021 before Tropos; certificate on file at the owner office.' };
    // A preparer role on a facility it can see is not enough to attest.
    expect((await post(`/v1/energy/sites/${HARBOUR}/legacy-commissioning`, U.tech, body)).status).toBe(403);
    expect((await post(path, U.energyMgr, { ...body, statement: 'short' })).status).toBe(400);
    expect((await post(path, U.energyMgr, { ...body, inServiceOn: '2099-01-01' })).status).toBe(400);
    const r = await post(path, U.energyMgr, body);
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json).toMatchObject({ siteId: HIST, inServiceOn: '2021-06-30', status: 'pending', evidenceLevel: 'incomplete' });
    expect((await site(HIST)).c).toBeNull(); // nothing set until a second person confirms
    expect(await sys(`SELECT id FROM energy_commissioning_records WHERE energy_site_id=$1`, [HIST])).toHaveLength(0);
    expect((await post(path, U.harbour, body)).status).toBe(409); // one live attestation at a time
    // The attester cannot confirm their own attestation; a second acceptor can.
    expect((await post(`/v1/energy/legacy-commissioning/${r.json.id}/decision`, U.energyMgr, { decision: 'confirmed' })).status).toBe(403);
    const ok = await post(`/v1/energy/legacy-commissioning/${r.json.id}/decision`, U.harbour, { decision: 'confirmed' });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect(await site(HIST)).toMatchObject({ c: '2021-06-30', b: 'legacy_attested' });
    expect((await post(`/v1/energy/legacy-commissioning/${r.json.id}/decision`, U.harbour, { decision: 'rejected', note: 'too late' })).status).toBe(409);
    const ev = await sys(`SELECT action FROM audit_events WHERE action LIKE 'energy.commissioning.legacy_%' AND target_id=$1 ORDER BY occurred_at, id`, [HIST]);
    expect(ev.map((e: any) => e.action)).toEqual(['energy.commissioning.legacy_attested', 'energy.commissioning.legacy_confirmed']);
    const g = (await h.req('GET', `/v1/energy/sites/${HIST}/commissioning`, { as: U.energyMgr })).json;
    expect(g).toMatchObject({ commissionedOn: '2021-06-30', commissioningBasis: 'legacy_attested', legacy: { inServiceOn: '2021-06-30', status: 'confirmed', evidenceLevel: 'incomplete' } });
  });

  it('is refused for a facility with an open commissioning record', async () => {
    const d = await post(`/v1/energy/sites/${HARBOUR}/commissioning`, U.tech, { items: [{ key: 'documentation', result: 'pass' }] });
    expect(d.status).toBe(201);
    const r = await post(`/v1/energy/sites/${HARBOUR}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2024-01-01', statement: 'Attempt to bypass the open commissioning record here.' });
    expect(r.status).toBe(409);
  });

  it('cross-tenant callers cannot attest (negative)', async () => {
    for (const who of [U.operator, U.fleetMgr, U.driver]) {
      expect((await post(`/v1/energy/sites/${PLANNED}/legacy-commissioning`, who, { inServiceOn: '2024-01-01', statement: 'Not my facility at all, should be hidden.' })).status).toBe(404);
    }
    expect((await h.req('POST', `/v1/energy/sites/${PLANNED}/legacy-commissioning`, { body: {} })).status).toBe(401);
  });
});

describe('F1 · submit and decision validate the locked record', () => {
  it('a submit validates the checklist read under the lock, not an earlier snapshot', async () => {
    const open = (await h.req('GET', `/v1/energy/sites/${HARBOUR}/commissioning`, { as: U.tech })).json.data.find((x: any) => x.status === 'draft');
    await post(`/v1/energy/sites/${HARBOUR}/commissioning`, U.tech, { items: ALL_PASS });
    // Another session reverts an item after the client last read the record (simulated directly).
    await sys(`UPDATE energy_commissioning_records SET checklist = jsonb_set(checklist, '{0,result}', '"not_tested"') WHERE id=$1`, [open.id]);
    const s = await post(`/v1/energy/commissioning/${open.id}/submit`, U.tech, {});
    expect(s.status).toBe(422);
    expect((await sys(`SELECT status FROM energy_commissioning_records WHERE id=$1`, [open.id]))[0].status).toBe('draft');
  });

  it('concurrent decisions: exactly one wins and the site date matches the winner', async () => {
    const open = (await h.req('GET', `/v1/energy/sites/${HARBOUR}/commissioning`, { as: U.tech })).json.data.find((x: any) => x.status === 'draft');
    await post(`/v1/energy/sites/${HARBOUR}/commissioning`, U.tech, { items: ALL_PASS });
    expect((await post(`/v1/energy/commissioning/${open.id}/submit`, U.tech, {})).status).toBe(200);
    const day = new Date(h.deps.now().getTime() - 86_400_000).toISOString().slice(0, 10);
    const [a, b] = await Promise.all([
      post(`/v1/energy/commissioning/${open.id}/decision`, U.energyMgr, { decision: 'accepted', operationalAcceptanceDate: day }),
      post(`/v1/energy/commissioning/${open.id}/decision`, U.energyMgr, { decision: 'rejected', note: 'Concurrent rejection attempt' }),
    ]);
    expect([a.status, b.status].sort()).toEqual([200, 409]);
    const rec = (await sys(`SELECT status FROM energy_commissioning_records WHERE id=$1`, [open.id]))[0];
    const s = await site(HARBOUR);
    if (rec.status === 'accepted') expect(s).toMatchObject({ c: day, b: 'commissioning_record' });
    else expect(s.c).toBeNull();
  });
});
