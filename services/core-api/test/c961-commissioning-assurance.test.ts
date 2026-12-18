// C.9.6.1 independent-audit findings C961-02, C961-03 and C961-04 (commissioning provenance and evidence).
// Each test first exercises the route the audit described, then pins the rule. PGlite and PostgreSQL 16.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const post = (path: string, as: string, body: object) => h.req('POST', path, { as, body });
const run = Date.now().toString(36);
let n = 0;
const newSite = async (extra: object = {}) => {
  const id = `esite_c961_${run}_${++n}`;
  const r = await post('/v1/energy/sites', U.energyMgr, { id, tenantId: 'ten_harbour', portfolio: 'C961', name: `C961 facility ${n}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 20, ...extra });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  return id;
};
const ALL_PASS = ['documentation', 'visual_inspection', 'earthing_bonding', 'polarity', 'string_voc', 'string_current', 'insulation_resistance', 'inverter_function', 'labelling', 'monitoring', 'handover']
  .map((key) => ({ key, result: 'pass' })).concat([{ key: 'battery_safety', result: 'not_applicable' }]);
const attest = (s: string, as = U.energyMgr) => post(`/v1/energy/sites/${s}/legacy-commissioning`, as, { inServiceOn: '2019-05-01', statement: 'Historic facility, installer certificate held by the owner.' });

beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('C961-02 · planned registration is permanent and re-checked at confirmation', () => {
  it('clearing the target date by a direct write does not reopen the legacy route', async () => {
    const s = await newSite({ targetCommissioningOn: '2027-06-01' });
    await sys(`UPDATE energy_sites SET target_commissioning_on = NULL WHERE id=$1`, [s]); // the audit's suspected route
    expect((await sys(`SELECT registered_as_planned FROM energy_sites WHERE id=$1`, [s]))[0].registered_as_planned).toBe(true);
    await expect(sys(`UPDATE energy_sites SET registered_as_planned = false WHERE id=$1`, [s])).rejects.toThrow(/permanent/);
    const r = await attest(s);
    expect(r.status).toBe(409);
    expect(r.json.error.message).toMatch(/registered as planned/);
    await expect(sys(`INSERT INTO energy_legacy_commissioning (id, tenant_id, energy_site_id, in_service_on, statement, attested_by, attested_at) VALUES ($1,'ten_harbour',$2,'2010-01-01','statement long enough to pass the check','usr_energymgr',now())`, [`elc_c961_${run}`, s])).rejects.toThrow(/planned/);
  });

  it('a target date recorded while an attestation is pending blocks the confirmation (rejection still possible)', async () => {
    const s = await newSite();
    const a = await attest(s);
    expect(a.status, JSON.stringify(a.json)).toBe(201);
    expect((await post(`/v1/energy/sites/${s}/update`, U.energyMgr, { targetCommissioningOn: '2027-09-01' })).status).toBe(200);
    const c = await post(`/v1/energy/legacy-commissioning/${a.json.id}/decision`, U.harbour, { decision: 'confirmed' });
    expect(c.status).toBe(409);
    expect((await sys(`SELECT commissioned_on FROM energy_sites WHERE id=$1`, [s]))[0].commissioned_on).toBeNull();
    // The database is the backstop for system code too.
    await expect(sys(`UPDATE energy_legacy_commissioning SET status='confirmed', confirmed_by='usr_harbour', confirmed_at=now() WHERE id=$1`, [a.json.id])).rejects.toThrow(/no longer eligible/);
    expect((await post(`/v1/energy/legacy-commissioning/${a.json.id}/decision`, U.harbour, { decision: 'rejected', note: 'Registered as a planned build after all.' })).status).toBe(200);
  });

  it('concurrent target-date update and confirmation: never a legacy date on a planned facility', async () => {
    const s = await newSite();
    const a = (await attest(s)).json;
    await Promise.all([
      post(`/v1/energy/sites/${s}/update`, U.energyMgr, { targetCommissioningOn: '2027-09-01' }),
      post(`/v1/energy/legacy-commissioning/${a.id}/decision`, U.harbour, { decision: 'confirmed' }),
    ]);
    const [row] = await sys(`SELECT commissioning_basis b, registered_as_planned p FROM energy_sites WHERE id=$1`, [s]);
    // Either the confirmation won before the target date (a genuine historical facility later given a target), or it
    // was refused. A planned registration recorded first can never end with a legacy date.
    if (row.b === 'legacy_attested') expect((await sys(`SELECT status FROM energy_legacy_commissioning WHERE id=$1`, [a.id]))[0].status).toBe('confirmed');
    else expect(row.b).toBeNull();
  });
});

describe('C961-03 · never-scanned documents are not final evidence outside a development profile', () => {
  it('the database refuses unscanned final evidence unless the transaction declares a development profile', async () => {
    const s = await newSite();
    const doc = `doc_c961_${run}`;
    await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, state, scan_status) VALUES ($1,'ten_harbour','energy_site',$2,'inspection_report',$3,repeat('a',64),'stored','not_scanned')`, [doc, s, `t/${doc}`]);
    const d = (await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items: ALL_PASS.map((i) => (i.key === 'handover' ? { ...i, evidenceDocumentId: doc } : i)) })).json;
    // As staging/production would: no development declaration in the transaction.
    await expect(sys(`UPDATE energy_commissioning_records SET status='submitted', submitted_at=now() WHERE id=$1`, [d.id])).rejects.toThrow(/never malware-scanned/);
    // The test harness is a development profile without a scanner, so the API declares it and submission works.
    expect(h.deps.cfg.TROPOS_ENV).toBe('test');
    expect((await post(`/v1/energy/commissioning/${d.id}/submit`, U.energyMgr, {})).status).toBe(200);
    // A document restored or imported as not_scanned cannot be accepted by a production-like writer either.
    await expect(sys(`UPDATE energy_commissioning_records SET status='accepted', decided_by='usr_harbour', decided_at=now(), operational_acceptance_date='2026-11-01' WHERE id=$1`, [d.id])).rejects.toThrow(/never malware-scanned/);
  });

  it('a scanned-clean document is accepted in every profile; pending and quarantined still block', async () => {
    const s = await newSite();
    const clean = `doc_c961c_${run}`, pending = `doc_c961p_${run}`;
    await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, state, scan_status) VALUES ($1,'ten_harbour','energy_site',$2,'inspection_report',$3,repeat('a',64),'stored','clean'), ($4,'ten_harbour','energy_site',$2,'inspection_report',$5,repeat('a',64),'quarantined','pending')`, [clean, s, `t/${clean}`, pending, `t/${pending}`]);
    const d = (await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items: ALL_PASS.map((i) => (i.key === 'handover' ? { ...i, evidenceDocumentId: clean } : i.key === 'labelling' ? { ...i, evidenceDocumentId: pending } : i)) })).json;
    await expect(sys(`UPDATE energy_commissioning_records SET status='submitted', submitted_at=now() WHERE id=$1`, [d.id])).rejects.toThrow(/not available yet/);
    await sys(`UPDATE documents SET state='stored', scan_status='clean' WHERE id=$1`, [pending]);
    await sys(`UPDATE energy_commissioning_records SET status='submitted', submitted_at=now() WHERE id=$1`, [d.id]);
  });
});

describe('C961-04 · lifecycle invariants for direct writes', () => {
  it('a record with a failed or untested item cannot be accepted, even by system code', async () => {
    const s = await newSite();
    const items = ALL_PASS.map((i) => (i.key === 'polarity' ? { ...i, result: 'fail' } : i));
    const d = (await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items })).json;
    expect((await post(`/v1/energy/commissioning/${d.id}/submit`, U.energyMgr, {})).status).toBe(200);
    await expect(sys(`UPDATE energy_commissioning_records SET status='accepted', decided_by='usr_harbour', decided_at=now(), operational_acceptance_date='2026-11-01' WHERE id=$1`, [d.id])).rejects.toThrow(/failed or untested/);
  });

  it('relabelling a synthetic facility as real data while it keeps a synthetic-only date is refused', async () => {
    const [s] = await sys(`SELECT id FROM energy_sites WHERE commissioning_basis='legacy_unverified' AND record_kind='synthetic' LIMIT 1`);
    expect(s).toBeDefined();
    await expect(sys(`UPDATE energy_sites SET record_kind='client' WHERE id=$1`, [s.id])).rejects.toThrow(/synthetic demonstration assets/);
  });

  it('a corrected legacy-attested facility keeps its history and is re-commissioned through a record', async () => {
    const s = await newSite();
    const a = (await attest(s)).json;
    expect((await post(`/v1/energy/legacy-commissioning/${a.id}/decision`, U.harbour, { decision: 'confirmed' })).status).toBe(200);
    const k = (await post(`/v1/energy/sites/${s}/commissioning-corrections`, U.energyMgr, { reason: 'In-service date was attested for the wrong roof.' })).json;
    expect((await post(`/v1/energy/commissioning-corrections/${k.id}/decision`, U.harbour, { decision: 'applied', note: 'Confirmed with the owner.' })).status).toBe(200);
    expect((await sys(`SELECT commissioned_on FROM energy_sites WHERE id=$1`, [s]))[0].commissioned_on).toBeNull();
    // C.9.6.2 (C962-05): the confirmed attestation is kept, marked superseded by the applied correction (its attestation
    // and confirmation are unchanged), so the facility can be re-commissioned or re-attested.
    const [old] = await sys(`SELECT status, superseded_by_correction, confirmed_by FROM energy_legacy_commissioning WHERE id=$1`, [a.id]);
    expect(old).toMatchObject({ status: 'superseded', superseded_by_correction: k.id });
    expect(old.confirmed_by).toBeTruthy();
    const d = (await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items: ALL_PASS })).json;
    expect((await post(`/v1/energy/commissioning/${d.id}/submit`, U.energyMgr, {})).status).toBe(200);
    const day = new Date(h.deps.now().getTime() - 86_400_000).toISOString().slice(0, 10);
    expect((await post(`/v1/energy/commissioning/${d.id}/decision`, U.harbour, { decision: 'accepted', operationalAcceptanceDate: day })).status).toBe(200);
    expect((await sys(`SELECT commissioning_basis b FROM energy_sites WHERE id=$1`, [s]))[0].b).toBe('commissioning_record');
  });

  it('evidence on another tenant\'s facility is never accepted', async () => {
    const s = await newSite();
    const [foreign] = await sys(`SELECT id FROM documents WHERE tenant_id <> 'ten_harbour' AND deleted_at IS NULL LIMIT 1`);
    if (!foreign) return;
    const r = await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items: [{ key: 'handover', result: 'pass', evidenceDocumentId: foreign.id }] });
    expect(r.status).toBe(422);
  });
});
