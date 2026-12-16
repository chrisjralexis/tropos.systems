// C.9.6 §15.1–15.4: commissioning lifecycle integrity. Each block first reproduces the 0059 weakness, then pins the
// 0060 rule. Runs on PGlite and, with TEST_DATABASE_URL, on PostgreSQL 16 with RLS as a non-superuser, where the
// concurrency cases race on real row locks across pooled connections.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const post = (path: string, as: string, body: object) => h.req('POST', path, { as, body });
const get = (path: string, as: string) => h.req('GET', path, { as });
const ALL_PASS = ['documentation', 'visual_inspection', 'earthing_bonding', 'polarity', 'string_voc', 'string_current', 'insulation_resistance', 'inverter_function', 'labelling', 'monitoring', 'handover']
  .map((key) => ({ key, result: 'pass' })).concat([{ key: 'battery_safety', result: 'not_applicable' }]);
const site = async (id: string) => (await sys(`SELECT commissioned_on::text c, commissioning_basis b FROM energy_sites WHERE id=$1`, [id]))[0];
const yesterday = () => new Date(h.deps.now().getTime() - 86_400_000).toISOString().slice(0, 10);
const run = `${Date.now().toString(36)}`;
let n = 0;
// A fresh facility in Harbour Foods: the energy manager prepares, the owner representative (facilities@) decides.
const newSite = async () => {
  const id = `esite_c96_${run}_${++n}`;
  const r = await post('/v1/energy/sites', U.energyMgr, { id, tenantId: 'ten_harbour', portfolio: 'C96', name: `C96 facility ${n}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 20 });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  return id;
};
const doc = async (siteId: string, state: string, scan: string, extra: { deleted?: boolean; owner?: string } = {}) => {
  const id = `doc_c96_${run}_${++n}`;
  await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, state, scan_status, deleted_at) VALUES ($1,'ten_harbour','energy_site',$2,'inspection_report',$3,$4,$5,$6,$7)`,
    [id, extra.owner ?? siteId, `t/${id}`, 'a'.repeat(64), state, scan, extra.deleted ? new Date().toISOString() : null]);
  return id;
};
const commission = async (siteId: string) => {
  const d = await post(`/v1/energy/sites/${siteId}/commissioning`, U.energyMgr, { items: ALL_PASS });
  expect(d.status, JSON.stringify(d.json)).toBe(201);
  expect((await post(`/v1/energy/commissioning/${d.json.id}/submit`, U.energyMgr, {})).status).toBe(200);
  const a = await post(`/v1/energy/commissioning/${d.json.id}/decision`, U.harbour, { decision: 'accepted', operationalAcceptanceDate: yesterday() });
  expect(a.status, JSON.stringify(a.json)).toBe(200);
  return d.json.id as string;
};

beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('§15.1 commissioning date and decided records are immutable', () => {
  it('reproduced: clearing the date and basis together is now refused for every writer', async () => {
    const s = await newSite();
    await commission(s);
    expect(await site(s)).toMatchObject({ c: yesterday(), b: 'commissioning_record' });
    await expect(sys(`UPDATE energy_sites SET commissioned_on=NULL, commissioning_basis=NULL WHERE id=$1`, [s])).rejects.toThrow(/approved correction/);
    await expect(sys(`UPDATE energy_sites SET commissioned_on='2020-01-01' WHERE id=$1`, [s])).rejects.toThrow(/never moved/);
    expect((await site(s)).c).toBe(yesterday());
  });

  it('reproduced: an accepted or rejected record cannot be rewritten, even by system code', async () => {
    const s = await newSite();
    const rec = await commission(s);
    await expect(sys(`UPDATE energy_commissioning_records SET status='draft', decided_by=NULL, decided_at=NULL, operational_acceptance_date=NULL WHERE id=$1`, [rec])).rejects.toThrow(/immutable/);
    await expect(sys(`UPDATE energy_commissioning_records SET checklist='[]'::jsonb WHERE id=$1`, [rec])).rejects.toThrow(/immutable/);
    await expect(sys(`UPDATE energy_commissioning_records SET decision_note='edited later' WHERE id=$1`, [rec])).rejects.toThrow(/immutable/);
  });

  it('a submitted record only receives a decision; a draft cannot be decided directly', async () => {
    const s = await newSite();
    const d = (await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items: ALL_PASS })).json;
    await expect(sys(`UPDATE energy_commissioning_records SET status='accepted', decided_by='usr_harbour', decided_at=now(), operational_acceptance_date='2026-01-01' WHERE id=$1`, [d.id])).rejects.toThrow(/not decided/);
    expect((await post(`/v1/energy/commissioning/${d.id}/submit`, U.energyMgr, {})).status).toBe(200);
    await expect(sys(`UPDATE energy_commissioning_records SET checklist='[]'::jsonb WHERE id=$1`, [d.id])).rejects.toThrow(/only receives a decision/);
  });

  it('the auditable correction: requested by one acceptor, applied by another; never by the requester', async () => {
    const s = await newSite();
    await commission(s);
    expect((await post(`/v1/energy/sites/${s}/commissioning-corrections`, U.tech, { reason: 'Technician should not be able to request this.' })).status).toBe(404); // tech is scoped to another facility
    expect((await post(`/v1/energy/sites/${s}/commissioning-corrections`, U.energyMgr, { reason: 'too short' })).status).toBe(400);
    const k = await post(`/v1/energy/sites/${s}/commissioning-corrections`, U.energyMgr, { reason: 'Acceptance date entered against the wrong facility; re-commission correctly.' });
    expect(k.status, JSON.stringify(k.json)).toBe(201);
    expect(k.json).toMatchObject({ status: 'requested', fromCommissionedOn: yesterday(), fromBasis: 'commissioning_record' });
    expect((await post(`/v1/energy/sites/${s}/commissioning-corrections`, U.harbour, { reason: 'A second open correction must be refused here.' })).status).toBe(409);
    expect((await post(`/v1/energy/commissioning-corrections/${k.json.id}/decision`, U.energyMgr, { decision: 'applied', note: 'self approval' })).status).toBe(403);
    const ok = await post(`/v1/energy/commissioning-corrections/${k.json.id}/decision`, U.harbour, { decision: 'applied', note: 'Confirmed with the installer.' });
    expect(ok.status, JSON.stringify(ok.json)).toBe(200);
    expect(await site(s)).toMatchObject({ c: null, b: null });
    // History is kept: the accepted record and the applied correction remain; the correction is now immutable.
    const g = (await get(`/v1/energy/sites/${s}/commissioning`, U.energyMgr)).json;
    expect(g.data[0].status).toBe('accepted');
    expect(g.corrections[0]).toMatchObject({ status: 'applied', decidedBy: 'usr_harbour' });
    await expect(sys(`UPDATE energy_commissioning_corrections SET reason='rewritten afterwards for the record' WHERE id=$1`, [k.json.id])).rejects.toThrow(/immutable/);
    // A forged "applied" correction from an earlier transaction does not unlock a later clear.
    await commission(s);
    await expect(sys(`UPDATE energy_sites SET commissioned_on=NULL, commissioning_basis=NULL WHERE id=$1`, [s])).rejects.toThrow(/approved correction/);
    const audit = await sys(`SELECT action FROM audit_events WHERE target_id=$1 AND action LIKE 'energy.commissioning.correction_%' ORDER BY occurred_at, id`, [s]);
    expect(audit.map((a: any) => a.action)).toEqual(['energy.commissioning.correction_requested', 'energy.commissioning.correction_applied']);
  });

  it('cross-tenant callers cannot request or decide corrections (negative)', async () => {
    const s = await newSite();
    await commission(s);
    for (const who of [U.operator, U.fleetMgr, U.driver, U.greenOp]) {
      expect((await post(`/v1/energy/sites/${s}/commissioning-corrections`, who, { reason: 'Not my facility at all, should be hidden.' })).status).toBe(404);
    }
    const k = (await post(`/v1/energy/sites/${s}/commissioning-corrections`, U.energyMgr, { reason: 'Cross-tenant negative test request for decision.' })).json;
    for (const who of [U.operator, U.host, U.greenOp]) {
      expect((await post(`/v1/energy/commissioning-corrections/${k.id}/decision`, who, { decision: 'applied', note: 'not mine' })).status).toBe(404);
      expect((await post(`/v1/energy/legacy-commissioning/elc_none/decision`, who, { decision: 'confirmed' })).status).toBe(404);
    }
    expect((await h.req('POST', `/v1/energy/commissioning-corrections/${k.id}/decision`, { body: {} })).status).toBe(401);
  });
});

describe('§15.3 evidence eligibility', () => {
  it('rejected, deleted and foreign documents are never evidence; awaiting-scan is allowed only in a draft', async () => {
    const s = await newSite();
    const other = await newSite();
    const infected = await doc(s, 'rejected', 'infected');
    const deleted = await doc(s, 'stored', 'clean', { deleted: true });
    const foreign = await doc(s, 'stored', 'clean', { owner: other });
    const pending = await doc(s, 'quarantined', 'pending');
    for (const [ref, msg] of [[infected, /rejected by the malware scan/], [deleted, /deleted/], [foreign, /not a document of this facility/]] as const) {
      const r = await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items: [{ key: 'handover', result: 'pass', evidenceDocumentId: ref }] });
      expect(r.status, ref).toBe(422);
      expect(r.json.error.message).toMatch(msg);
    }
    const d = await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items: ALL_PASS.map((i) => i.key === 'handover' ? { ...i, evidenceDocumentId: pending } : i) });
    expect(d.status, JSON.stringify(d.json)).toBe(201);
    const g = (await get(`/v1/energy/sites/${s}/commissioning`, U.energyMgr)).json;
    expect(g.evidence[pending]).toMatchObject({ state: 'quarantined', scanStatus: 'pending', eligibleForSubmission: false });
    const sub = await post(`/v1/energy/commissioning/${d.json.id}/submit`, U.energyMgr, {});
    expect(sub.status).toBe(422);
    expect(sub.json.error.message).toMatch(/not available yet/);
    // Scanner error keeps it quarantined: still refused.
    await sys(`UPDATE documents SET scan_status='error' WHERE id=$1`, [pending]);
    expect((await post(`/v1/energy/commissioning/${d.json.id}/submit`, U.energyMgr, {})).status).toBe(422);
    // The scan passes: submission succeeds.
    await sys(`UPDATE documents SET state='stored', scan_status='clean' WHERE id=$1`, [pending]);
    expect((await post(`/v1/energy/commissioning/${d.json.id}/submit`, U.energyMgr, {})).status).toBe(200);
    // C.9.6.2 (C962-03): evidence of a submitted record cannot be deleted at all; the database refuses it.
    await expect(sys(`UPDATE documents SET deleted_at=now() WHERE id=$1`, [pending])).rejects.toThrow(/retained/);
    expect((await post(`/v1/documents/${pending}/delete`, U.energyMgr, {})).status).toBe(409);
    // Defence in depth: if a reviewed disposal procedure removes it anyway, acceptance is still refused, with the reason.
    await h.deps.db.sys(async (q) => { await q.query(`SELECT set_config('tropos.evidence_disposal', $1, true), set_config('tropos.evidence_disposal_reason', 'SYNTHETIC reviewed disposal for the test', true)`, [pending]); await q.query(`UPDATE documents SET deleted_at=now() WHERE id=$1`, [pending]); });
    const acc = await post(`/v1/energy/commissioning/${d.json.id}/decision`, U.harbour, { decision: 'accepted', operationalAcceptanceDate: yesterday() });
    expect(acc.status).toBe(422);
    expect(acc.json.error.message).toMatch(/no longer eligible/);
    expect((await site(s)).c).toBeNull();
    // The database is the backstop even when the API check is skipped.
    await expect(sys(`UPDATE energy_commissioning_records SET status='accepted', decided_by='usr_harbour', decided_at=now(), operational_acceptance_date=$2 WHERE id=$1`, [d.json.id, yesterday()])).rejects.toThrow(/commissioning evidence/);
    // Rejection is still possible so the preparer can correct the record.
    expect((await post(`/v1/energy/commissioning/${d.json.id}/decision`, U.harbour, { decision: 'rejected', note: 'Evidence was withdrawn; re-attach.' })).status).toBe(200);
  });

  it('legacy attestation evidence must be stored and clean; records_on_file needs a document', async () => {
    const s = await newSite();
    const pending = await doc(s, 'quarantined', 'pending');
    const body = { inServiceOn: '2019-03-01', statement: 'Commissioned in 2019 by the original installer; acceptance certificate scanned.' };
    expect((await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, { ...body, evidenceDocumentId: pending })).status).toBe(422);
    const clean = await doc(s, 'stored', 'clean');
    const r = await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, { ...body, evidenceDocumentId: clean });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect(r.json.evidenceLevel).toBe('records_on_file');
    await sys(`UPDATE documents SET state='rejected', scan_status='infected' WHERE id=$1`, [clean]);
    expect((await post(`/v1/energy/legacy-commissioning/${r.json.id}/decision`, U.harbour, { decision: 'confirmed' })).status).toBe(422);
    expect((await site(s)).c).toBeNull();
    await expect(sys(`INSERT INTO energy_legacy_commissioning (id, tenant_id, energy_site_id, in_service_on, statement, evidence_level, attested_by, attested_at) VALUES ('elc_bad_${run}','ten_harbour',$1,'2019-01-01','statement long enough to pass the check','records_on_file','usr_energymgr',now())`, [await newSite()])).rejects.toThrow();
  });
});

describe('§15.2 legacy attestation cannot bypass new-facility acceptance', () => {
  it('the database refuses a pending, self-confirmed or post-registration attestation as the basis of a date', async () => {
    const s = await newSite();
    const r = (await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2020-05-01', statement: 'Historic facility documented in the owner records.' })).json;
    await expect(sys(`UPDATE energy_sites SET commissioned_on='2020-05-01', commissioning_basis='legacy_attested' WHERE id=$1`, [s])).rejects.toThrow(/confirmed legacy attestation/);
    await expect(sys(`UPDATE energy_legacy_commissioning SET status='confirmed', confirmed_by='usr_energymgr', confirmed_at=now() WHERE id=$1`, [r.id])).rejects.toThrow();
    await expect(sys(`INSERT INTO energy_legacy_commissioning (id, tenant_id, energy_site_id, in_service_on, statement, attested_by, attested_at) VALUES ('elc_late_${run}','ten_harbour',$1,'2999-01-01','statement long enough to pass the check','usr_energymgr',now())`, [await newSite()])).rejects.toThrow(/precede/);
    await expect(sys(`INSERT INTO energy_legacy_commissioning (id, tenant_id, energy_site_id, in_service_on, statement, attested_by, attested_at, status) VALUES ('elc_conf_${run}','ten_harbour',$1,'2010-01-01','statement long enough to pass the check','usr_energymgr',now(),'confirmed')`, [await newSite()])).rejects.toThrow(/pending confirmation/);
  });

  it('an in-service date on or after registration in Tropos is a new installation: refused', async () => {
    const s = await newSite();
    await sys(`UPDATE energy_sites SET created_at='2020-01-15T00:00:00Z' WHERE id=$1`, [s]);
    const r = await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2020-05-01', statement: 'Registered first, built later: must use the commissioning record.' });
    expect(r.status).toBe(422);
    expect(r.json.error.message).toMatch(/precede the facility's registration/);
    expect((await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2019-12-01', statement: 'Built before it was registered in Tropos; genuine history.' })).status).toBe(201);
  });

  it('a pending attestation blocks a commissioning draft, and an open draft blocks an attestation', async () => {
    const a = await newSite();
    await post(`/v1/energy/sites/${a}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2020-05-01', statement: 'Historic facility documented in the owner records.' });
    expect((await post(`/v1/energy/sites/${a}/commissioning`, U.energyMgr, { items: [{ key: 'documentation', result: 'pass' }] })).status).toBe(409);
    const b = await newSite();
    await post(`/v1/energy/sites/${b}/commissioning`, U.energyMgr, { items: [{ key: 'documentation', result: 'pass' }] });
    expect((await post(`/v1/energy/sites/${b}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2020-05-01', statement: 'Historic facility documented in the owner records.' })).status).toBe(409);
  });
});

describe('§15.4 concurrent lifecycle operations', () => {
  it('attestation and draft creation race: exactly one workflow owns the facility', async () => {
    for (let i = 0; i < 3; i++) {
      const s = await newSite();
      const [att, draft] = await Promise.all([
        post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2020-05-01', statement: 'Historic facility documented in the owner records.' }),
        post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items: [{ key: 'documentation', result: 'pass' }] }),
      ]);
      expect([att.status, draft.status].sort()).toEqual([201, 409]);
      const recs = await sys(`SELECT 1 FROM energy_commissioning_records WHERE energy_site_id=$1`, [s]);
      const legs = await sys(`SELECT 1 FROM energy_legacy_commissioning WHERE energy_site_id=$1`, [s]);
      expect(recs.length + legs.length).toBe(1);
    }
  });

  it('concurrent confirm and reject of one attestation: one decision, consistent site', async () => {
    const s = await newSite();
    const r = (await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2020-05-01', statement: 'Historic facility documented in the owner records.' })).json;
    const [x, y] = await Promise.all([
      post(`/v1/energy/legacy-commissioning/${r.id}/decision`, U.harbour, { decision: 'confirmed' }),
      post(`/v1/energy/legacy-commissioning/${r.id}/decision`, U.harbour, { decision: 'rejected', note: 'Concurrent rejection' }),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const st = (await sys(`SELECT status FROM energy_legacy_commissioning WHERE id=$1`, [r.id]))[0].status;
    expect((await site(s)).c).toBe(st === 'confirmed' ? '2020-05-01' : null);
  });

  it('duplicate acceptance requests: one acceptance, one audit event', async () => {
    const s = await newSite();
    const d = (await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items: ALL_PASS })).json;
    await post(`/v1/energy/commissioning/${d.id}/submit`, U.energyMgr, {});
    const res = await Promise.all([0, 1, 2].map(() => post(`/v1/energy/commissioning/${d.id}/decision`, U.harbour, { decision: 'accepted', operationalAcceptanceDate: yesterday() })));
    expect(res.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(await sys(`SELECT 1 FROM audit_events WHERE target_id=$1 AND action='energy.commissioning.accepted'`, [s])).toHaveLength(1);
  });

  it('a correction and a second correction decision race: one outcome', async () => {
    const s = await newSite();
    await commission(s);
    const k = (await post(`/v1/energy/sites/${s}/commissioning-corrections`, U.energyMgr, { reason: 'Concurrency test: wrong facility acceptance date.' })).json;
    const [x, y] = await Promise.all([
      post(`/v1/energy/commissioning-corrections/${k.id}/decision`, U.harbour, { decision: 'applied', note: 'apply' }),
      post(`/v1/energy/commissioning-corrections/${k.id}/decision`, U.harbour, { decision: 'rejected', note: 'reject' }),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 409]);
    const st = (await sys(`SELECT status FROM energy_commissioning_corrections WHERE id=$1`, [k.id]))[0].status;
    expect((await site(s)).c).toBe(st === 'applied' ? null : yesterday());
  });
});
