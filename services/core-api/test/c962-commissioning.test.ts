// C.9.6.2 (B32; C962-03, C962-04, C962-05): commissioning acceptance summary reports through the controlled lifecycle,
// database-enforced checklist completeness, retention of accepted commissioning evidence, and re-attestation after an
// applied correction. Each finding is first reproduced against the C.9.6.1 behaviour in its comment, then pinned.
// Synthetic facilities and people only; no IEC compliance, certificate or statutory approval is ever claimed.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { COMMISSIONING_ITEMS } from '../src/modules/energy-commissioning';
import { commissioningReportHtml, type CommissioningReportInput } from '../src/services/commissioning-report';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const post = (path: string, as: string, body: object = {}) => h.req('POST', path, { as, body });
const ALL_PASS = COMMISSIONING_ITEMS.map((i) => ({ key: i.key, result: i.key === 'battery_safety' ? 'not_applicable' : 'pass', note: i.key === 'battery_safety' ? 'No battery installed.' : undefined }));
const yesterday = () => new Date(h.deps.now().getTime() - 86_400_000).toISOString().slice(0, 10);
const run = Date.now().toString(36);
let n = 0;
const newSite = async () => {
  const id = `esite_c962_${run}_${++n}`;
  const r = await post('/v1/energy/sites', U.energyMgr, { id, tenantId: 'ten_harbour', portfolio: 'C962', name: `SYNTHETIC C962 facility ${n}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 20 });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  return id;
};
const doc = async (siteId: string) => {
  const id = `doc_c962_${run}_${++n}`;
  await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, filename, state, scan_status) VALUES ($1,'ten_harbour','energy_site',$2,'inspection_report',$3,$4,$5,'stored','clean')`,
    [id, siteId, `t/${id}`, 'c'.repeat(64), `${id}.pdf`]);
  return id;
};
const commission = async (siteId: string, items = ALL_PASS) => {
  const d = await post(`/v1/energy/sites/${siteId}/commissioning`, U.energyMgr, { items });
  expect(d.status, JSON.stringify(d.json)).toBe(201);
  expect((await post(`/v1/energy/commissioning/${d.json.id}/submit`, U.energyMgr)).status).toBe(200);
  const a = await post(`/v1/energy/commissioning/${d.json.id}/decision`, U.harbour, { decision: 'accepted', operationalAcceptanceDate: yesterday() });
  expect(a.status, JSON.stringify(a.json)).toBe(200);
  return d.json.id as string;
};

describe('C962-04 · the database refuses an incomplete commissioning checklist', () => {
  it('the database definition matches the application checklist exactly', async () => {
    const rows = await sys(`SELECT key FROM energy_commissioning_checklist_items ORDER BY position`);
    expect(rows.map((r) => r.key)).toEqual(COMMISSIONING_ITEMS.map((i) => i.key));
  });

  // Reproduced (C.9.6.1): a direct write could submit or accept a record whose checklist was empty or partial.
  it.each([
    ['empty', [], /every checklist item needs a result \(0 of 12/],
    ['partial', [{ key: 'handover', result: 'pass' }], /1 of 12/],
    ['unknown key', [...ALL_PASS.slice(1), { key: 'made_up', result: 'pass' }], /unknown|not a checklist item/],
    ['duplicate key', [...ALL_PASS.slice(1), ALL_PASS[2]], /duplicate|more than once/],
    ['not tested', ALL_PASS.map((i, k) => (k === 0 ? { ...i, result: 'not_tested' } : i)), /has not been tested/],
    ['invalid result', ALL_PASS.map((i, k) => (k === 0 ? { ...i, result: 'ok' } : i)), /no valid result/],
    ['not an array', { documentation: 'pass' }, /not a list|cannot extract elements/],
  ])('direct submission with a %s checklist is refused', async (_l, checklist, msg) => {
    const s = await newSite();
    const d = await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items: ALL_PASS });
    // Refused at the latest on submission (a non-list is refused already when the draft is written).
    const attempt = sys(`UPDATE energy_commissioning_records SET checklist=$2::jsonb WHERE id=$1`, [d.json.id, JSON.stringify(checklist)])
      .then(() => sys(`UPDATE energy_commissioning_records SET status='submitted', submitted_at=now() WHERE id=$1`, [d.json.id]));
    await expect(attempt).rejects.toThrow(msg);
    expect((await sys(`SELECT status FROM energy_commissioning_records WHERE id=$1`, [d.json.id]))[0].status).toBe('draft');
  });

  it('acceptance with a failed item is refused by the database even after a valid submission', async () => {
    const s = await newSite();
    const items = ALL_PASS.map((i) => (i.key === 'polarity' ? { key: 'polarity', result: 'fail', note: 'String 3 reversed.' } : i));
    const d = await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items });
    expect((await post(`/v1/energy/commissioning/${d.json.id}/submit`, U.energyMgr)).status).toBe(200);
    await expect(sys(`UPDATE energy_commissioning_records SET status='accepted', decided_by='usr_harbour', decided_at=now(), operational_acceptance_date=$2 WHERE id=$1`, [d.json.id, yesterday()])).rejects.toThrow(/failed or untested item cannot be accepted|polarity failed/);
    // Through the API: refused with a reason; the facility stays uncommissioned.
    const r = await post(`/v1/energy/commissioning/${d.json.id}/decision`, U.harbour, { decision: 'accepted', operationalAcceptanceDate: yesterday() });
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect((await sys(`SELECT commissioned_on FROM energy_sites WHERE id=$1`, [s]))[0].commissioned_on).toBeNull();
  });

  it('a partial draft can be saved, but not submitted', async () => {
    const s = await newSite();
    const d = await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items: [{ key: 'handover', result: 'pass' }] });
    expect(d.status).toBe(201);
    const sub = await post(`/v1/energy/commissioning/${d.json.id}/submit`, U.energyMgr);
    expect([409, 422]).toContain(sub.status);
  });
});

describe('C962-03 · accepted commissioning evidence is retained', () => {
  // Reproduced (C.9.6.1): after acceptance, POST /v1/documents/{id}/delete soft-deleted the evidence the acceptance relied on.
  it('evidence of an accepted record cannot be deleted or re-assigned, through the API or directly', async () => {
    const s = await newSite();
    const ev = await doc(s);
    await commission(s, ALL_PASS.map((i) => (i.key === 'handover' ? { ...i, evidenceDocumentId: ev } : i)));
    const del = await post(`/v1/documents/${ev}/delete`, U.energyMgr);
    expect(del.status).toBe(409);
    expect(del.json.error.message).toMatch(/commissioning evidence/);
    await expect(sys(`UPDATE documents SET deleted_at=now() WHERE id=$1`, [ev])).rejects.toThrow(/retained/);
    await expect(sys(`UPDATE documents SET owner_id='esite_harbour_cold' WHERE id=$1`, [ev])).rejects.toThrow(/retained/);
    await expect(sys(`DELETE FROM documents WHERE id=$1`, [ev])).rejects.toThrow();
    expect((await sys(`SELECT deleted_at FROM documents WHERE id=$1`, [ev]))[0].deleted_at).toBeNull();
    // Ordinary documents, and scan-state updates of evidence, are unaffected.
    const other = await doc(s);
    expect((await post(`/v1/documents/${other}/delete`, U.energyMgr)).status).toBe(200);
    await sys(`UPDATE documents SET scan_status='clean' WHERE id=$1`, [ev]);
  });

  it('evidence of a confirmed legacy attestation is retained too', async () => {
    const s = await newSite();
    const ev = await doc(s);
    const a = await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2019-05-01', statement: 'SYNTHETIC historic facility; installer certificate on file.', evidenceDocumentId: ev });
    expect(a.status, JSON.stringify(a.json)).toBe(201);
    expect((await post(`/v1/energy/legacy-commissioning/${a.json.id}/decision`, U.harbour, { decision: 'confirmed' })).status).toBe(200);
    expect((await post(`/v1/documents/${ev}/delete`, U.energyMgr)).status).toBe(409);
  });
});

describe('C962-05 · a corrected attestation can be superseded and the facility re-attested', () => {
  // Reproduced (C.9.6.1): after an applied correction the confirmed attestation stayed confirmed, so a new attestation
  // was refused (409) for ever and the only way back was a full commissioning record.
  it('the applied correction supersedes the attestation; a new attestation then needs a second person again', async () => {
    const s = await newSite();
    const body = { inServiceOn: '2019-05-01', statement: 'SYNTHETIC historic facility; date from the installer.' };
    const a = await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, body);
    expect((await post(`/v1/energy/legacy-commissioning/${a.json.id}/decision`, U.harbour, { decision: 'confirmed' })).status).toBe(200);
    expect((await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, body)).status).toBe(409);
    const k = await post(`/v1/energy/sites/${s}/commissioning-corrections`, U.energyMgr, { reason: 'SYNTHETIC: the in-service year was mistyped.' });
    expect((await post(`/v1/energy/commissioning-corrections/${k.json.id}/decision`, U.harbour, { decision: 'applied', note: 'Confirmed with the owner.' })).status).toBe(200);
    const [old] = await sys(`SELECT status, superseded_by_correction, statement, confirmed_by FROM energy_legacy_commissioning WHERE id=$1`, [a.json.id]);
    expect(old).toMatchObject({ status: 'superseded', superseded_by_correction: k.json.id, statement: body.statement, confirmed_by: 'usr_harbour' });
    const again = await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, { ...body, inServiceOn: '2018-05-01' });
    expect(again.status, JSON.stringify(again.json)).toBe(201);
    expect((await post(`/v1/energy/legacy-commissioning/${again.json.id}/decision`, U.energyMgr, { decision: 'confirmed' })).status).toBeGreaterThanOrEqual(400);
    expect((await post(`/v1/energy/legacy-commissioning/${again.json.id}/decision`, U.harbour, { decision: 'confirmed' })).status).toBe(200);
    expect((await sys(`SELECT commissioned_on::text c FROM energy_sites WHERE id=$1`, [s]))[0].c).toBe('2018-05-01');
  });

  it('a confirmed attestation cannot be superseded without an applied correction, and superseded is final', async () => {
    const s = await newSite();
    const a = await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2019-05-01', statement: 'SYNTHETIC historic facility; date from the installer.' });
    expect((await post(`/v1/energy/legacy-commissioning/${a.json.id}/decision`, U.harbour, { decision: 'confirmed' })).status).toBe(200);
    await expect(sys(`UPDATE energy_legacy_commissioning SET status='superseded', superseded_at=now() WHERE id=$1`, [a.json.id])).rejects.toThrow();
    const [k] = await sys(`SELECT id FROM energy_commissioning_corrections WHERE status='applied' AND energy_site_id <> $1 LIMIT 1`, [s]);
    if (k) await expect(sys(`UPDATE energy_legacy_commissioning SET status='superseded', superseded_at=now(), superseded_by_correction=$2 WHERE id=$1`, [a.json.id, k.id])).rejects.toThrow(/only an applied correction/);
  });
});

describe('B32 · commissioning acceptance summary through the controlled lifecycle', () => {
  it('a summary of an accepted record is drafted, approved by a second person, issued and seen by the customer', async () => {
    const s = await newSite();
    const ev = await doc(s);
    const rec = await commission(s, ALL_PASS.map((i) => (i.key === 'string_voc' ? { ...i, evidenceDocumentId: ev } : i)));
    const d = await post(`/v1/energy/sites/${s}/reports`, U.energyMgr, { kind: 'commissioning', commissioningRecordId: rec });
    expect(d.status, JSON.stringify(d.json)).toBe(201);
    expect(d.json.reference).toMatch(/^TRP-COMM-/);
    expect((await post(`/v1/energy/sites/${s}/reports`, U.energyMgr, { kind: 'commissioning', commissioningRecordId: rec })).status).toBe(409);
    const rv = d.json.revisionId;
    expect((await post(`/v1/energy/report-revisions/${rv}/submit`, U.energyMgr)).status).toBe(200);
    expect((await post(`/v1/energy/report-revisions/${rv}/decision`, U.energyMgr, { decision: 'approved' })).status).toBe(403);
    expect((await post(`/v1/energy/report-revisions/${rv}/decision`, U.reviewer, { decision: 'approved' })).status).toBe(200);
    expect((await post(`/v1/energy/report-revisions/${rv}/issue`, U.reviewer)).status).toBe(200);
    const html = String((await h.req('GET', `/v1/energy/report-revisions/${rv}/document`, { as: U.harbour })).json);
    expect(html).toMatch(/Commissioning acceptance summary/);
    expect(html).toMatch(/not a regulatory certificate/);
    expect(html).toContain(`${ev}.pdf`);
    expect(html).toMatch(/No battery installed/);
    expect(html).not.toMatch(/complies with IEC|compliant with IEC|IEC[- ]certified|certificate of compliance|interconnection approved/i);
    expect((await post(`/v1/energy/report-revisions/${rv}/acknowledgements`, U.harbour, { status: 'accepted' })).status).toBe(201);
  });

  it('a summary cannot be prepared from an undecided record, and another organisation sees none of it', async () => {
    const s = await newSite();
    const d = await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items: ALL_PASS });
    expect((await post(`/v1/energy/sites/${s}/reports`, U.energyMgr, { kind: 'commissioning', commissioningRecordId: d.json.id })).status).toBe(422);
    expect((await post(`/v1/energy/sites/${s}/reports`, U.host, { kind: 'commissioning', commissioningRecordId: d.json.id })).status).toBe(404);
  });

  it('a confirmed attestation is summarised as an attestation, never as an inspection', async () => {
    const s = await newSite();
    const a = await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2019-05-01', statement: 'SYNTHETIC historic facility; date from the installer.' });
    expect((await post(`/v1/energy/legacy-commissioning/${a.json.id}/decision`, U.harbour, { decision: 'confirmed' })).status).toBe(200);
    const d = await post(`/v1/energy/sites/${s}/reports`, U.energyMgr, { kind: 'commissioning', legacyAttestationId: a.json.id });
    expect(d.status, JSON.stringify(d.json)).toBe(201);
    const html = String((await h.req('GET', `/v1/energy/report-revisions/${d.json.revisionId}/document`, { as: U.energyMgr })).json);
    expect(html).toMatch(/not the same as a completed commissioning inspection/);
    expect(html).toMatch(/Draft/);
  });

  it('every basis is distinguished, and none claims a certificate or IEC compliance', () => {
    const base: CommissioningReportInput = { kind: 'commissioning', clientName: 'SYNTHETIC client', generatedAt: '2026-12-01T00:00:00Z', basis: 'planned',
      site: { id: 'esite_x', name: 'SYNTHETIC planned facility', portfolio: 'P', parish: 'St. George', dcKwp: 50, acKw: null, recordKind: 'synthetic', lifecycle: 'planned', commissionedOn: null, commissioningBasis: null, targetCommissioningOn: '2027-06-01', devices: [] },
      record: null, legacy: null, corrections: [], history: [] };
    const planned = commissioningReportHtml(base);
    expect(planned).toMatch(/Planned facility: not commissioned/);
    const single = commissioningReportHtml({ ...base, basis: 'legacy_single_person', legacy: { id: 'elc', status: 'confirmed', inServiceOn: '2019-04-30', statement: 'SYNTHETIC', attestedBy: 'A', attestedAt: '2026-01-01T00:00:00Z', confirmedBy: null, confirmedAt: null, singlePersonPre0060: true, evidenceLevel: 'incomplete', evidence: null } });
    expect(single).toMatch(/single-person attestation recorded before two-person confirmation/);
    expect(single).toMatch(/no supporting document/);
    for (const html of [planned, single]) {
      expect(html).toMatch(/PREVIEW|Preview/);
      expect(html).not.toMatch(/complies with IEC|IEC[- ]certified|certificate of compliance/i);
    }
  });
});

describe.skipIf(!process.env.TEST_DATABASE_URL)('C962-03 · acceptance racing evidence deletion (PostgreSQL)', () => {
  it('either the deletion is refused or the acceptance is; never an accepted record without its evidence', async () => {
    for (let i = 0; i < 5; i++) {
      const s = await newSite();
      const ev = await doc(s);
      const d = await post(`/v1/energy/sites/${s}/commissioning`, U.energyMgr, { items: ALL_PASS.map((x) => (x.key === 'handover' ? { ...x, evidenceDocumentId: ev } : x)) });
      expect((await post(`/v1/energy/commissioning/${d.json.id}/submit`, U.energyMgr)).status).toBe(200);
      await Promise.all([
        post(`/v1/energy/commissioning/${d.json.id}/decision`, U.harbour, { decision: 'accepted', operationalAcceptanceDate: yesterday() }),
        post(`/v1/documents/${ev}/delete`, U.energyMgr),
      ]);
      const [r] = await sys(`SELECT status FROM energy_commissioning_records WHERE id=$1`, [d.json.id]);
      const [dd] = await sys(`SELECT deleted_at FROM documents WHERE id=$1`, [ev]);
      // Evidence of a submitted record is already retained, so the deletion always loses; acceptance then succeeds.
      expect(dd.deleted_at).toBeNull();
      expect(r.status).toBe('accepted');
    }
  });
});
