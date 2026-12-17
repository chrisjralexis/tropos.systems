// C.9R RC-01: who may dispose of retained commissioning evidence. Before C.9R the exception was unlocked by two custom
// session settings (tropos.evidence_disposal / _reason) that ANY database role, including the application role, can set.
// From 0066 the only path is tropos_dispose_evidence(), executable only by members of tropos_evidence_custodian, with an
// authorisation reference, a written reason and two distinct named people. Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { disposeEvidenceAsCustodian, harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const sys = <T = any>(text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows as T[]);
// C.9V VG-04: owner-level steps (simulated upgrades, tampering) use the schema owner's connection, not the runtime login.
const osys = async <T = any>(sql: string, args: unknown[] = []) => (await h.owner()).sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
/** As the API writes: application role tropos_app, row-level security on. */
const asApp = <T>(fn: (q: { query: (t: string, p?: unknown[]) => Promise<any> }) => Promise<T>, tenant = 'ten_harbour') =>
  h.deps.db.tx({ tenantIds: [tenant], userId: 'usr_energymgr' }, fn as never);
const post = (path: string, as: string, body: object = {}) => h.req('POST', path, { as, body });

let n = 0;
async function retainedEvidence() {
  n++;
  const s = `esite_c9r_ev${n}`, id = `doc_c9r_ev${n}`;
  const r = await post('/v1/energy/sites', U.energyMgr, { id: s, tenantId: 'ten_harbour', portfolio: 'C9R', name: `SYNTHETIC C9R evidence facility ${n}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 20 });
  expect(r.status, JSON.stringify(r.json)).toBe(201);
  await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, filename, state, scan_status) VALUES ($1,'ten_harbour','energy_site',$2,'inspection_report','t/x',$3,'ev.pdf','stored','clean')`, [id, s, String(n).repeat(64).slice(0, 64)]);
  const a = await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2019-05-01', statement: 'SYNTHETIC historic facility; certificate on file.', evidenceDocumentId: id });
  expect(a.status, JSON.stringify(a.json)).toBe(201);
  return id;
}

describe('RC-01 · the application role cannot unlock evidence disposal', () => {
  it('setting the former session settings as tropos_app does not dispose of retained evidence', async () => {
    const id = await retainedEvidence();
    await expect(asApp(async (q) => {
      await q.query(`SELECT set_config('tropos.evidence_disposal', $1, true), set_config('tropos.evidence_disposal_reason', 'SYNTHETIC: attempt by the application role', true)`, [id]);
      await q.query(`UPDATE documents SET deleted_at=now() WHERE id=$1`, [id]);
    })).rejects.toThrow(/retained/);
    const [d] = await sys('SELECT deleted_at FROM documents WHERE id=$1', [id]);
    expect(d.deleted_at).toBeNull();
  });
});

describe('RC-01 · only a custodian disposal, with authority recorded', () => {
  it('the application role cannot call the disposal function or write authorisation or log rows', async () => {
    const id = await retainedEvidence();
    await expect(asApp((q) => q.query(`SELECT tropos_dispose_evidence($1,'ten_harbour','REF-1','SYNTHETIC reason long enough','a','b')`, [id]))).rejects.toThrow(/permission denied/);
    await expect(asApp((q) => q.query(`INSERT INTO evidence_disposal_authorisations (document_id, tenant_id, held_by, authorisation_ref, reason, requested_by, approved_by) VALUES ($1,'ten_harbour','x','REF-1','SYNTHETIC reason long enough','a','b')`, [id]))).rejects.toThrow(/permission denied|row-level security/);
    await expect(asApp((q) => q.query(`INSERT INTO evidence_disposals (document_id, tenant_id, held_by, reason) VALUES ($1,'ten_harbour','x','SYNTHETIC forged log row')`, [id]))).rejects.toThrow(/permission denied/);
  });

  it.runIf(!!process.env.TEST_DATABASE_URL)('the application login itself (system path) is refused: it is not a custodian', async () => {
    const id = await retainedEvidence();
    // C.9V VG-04: the runtime login may not even execute the function; the schema owner may, and is refused inside it.
    await expect(sys(`SELECT tropos_dispose_evidence($1,'ten_harbour','REF-1','SYNTHETIC reason long enough','Requester','Approver')`, [id])).rejects.toThrow(/permission denied for function tropos_dispose_evidence/);
    await expect(osys(`SELECT tropos_dispose_evidence($1,'ten_harbour','REF-1','SYNTHETIC reason long enough','Requester','Approver')`, [id])).rejects.toThrow(/tropos_evidence_custodian/);
  });

  it('a custodian disposal needs a reference, a reason and two different people, stays within its organisation, and is permanent', async () => {
    const id = await retainedEvidence();
    await expect(disposeEvidenceAsCustodian(h, { documentId: id, tenantId: 'ten_harbour', requestedBy: 'Same Person', approvedBy: 'same person' })).rejects.toThrow(/check constraint/);
    await expect(disposeEvidenceAsCustodian(h, { documentId: id, tenantId: 'ten_harbour', reason: 'too short' })).rejects.toThrow(/check constraint/);
    await expect(disposeEvidenceAsCustodian(h, { documentId: id, tenantId: 'ten_harbour', reference: '' })).rejects.toThrow(/check constraint/);
    await expect(disposeEvidenceAsCustodian(h, { documentId: id, tenantId: 'ten_coral' })).rejects.toThrow(/does not belong/);
    expect((await sys('SELECT deleted_at FROM documents WHERE id=$1', [id]))[0].deleted_at).toBeNull();

    const auth = await disposeEvidenceAsCustodian(h, { documentId: id, tenantId: 'ten_harbour', reference: 'SYNTHETIC-TICKET-42', reason: 'SYNTHETIC: retention period ended under the approved policy' });
    const [d] = await sys('SELECT deleted_at, sha256 FROM documents WHERE id=$1', [id]);
    expect(d.deleted_at).not.toBeNull();
    const [a] = await sys('SELECT authorisation_ref, requested_by, approved_by, executed_by_login FROM evidence_disposal_authorisations WHERE id=$1', [auth]);
    expect(a.authorisation_ref).toBe('SYNTHETIC-TICKET-42');
    expect(a.requested_by).not.toBe(a.approved_by);
    if (process.env.TEST_DATABASE_URL) expect(a.executed_by_login).toBe('tropos_test_custodian');
    const [log] = await sys('SELECT authorisation_id, actor FROM evidence_disposals WHERE document_id=$1', [id]);
    expect(String(log.authorisation_id)).toBe(String(auth));
    await expect(osys('UPDATE evidence_disposal_authorisations SET reason=$2 WHERE id=$1', [auth, 'SYNTHETIC rewritten reason'])).rejects.toThrow(/permanent/);
    await expect(osys('DELETE FROM evidence_disposal_authorisations WHERE id=$1', [auth])).rejects.toThrow(/permanent/);
    await expect(sys('DELETE FROM evidence_disposal_authorisations WHERE id=$1', [auth])).rejects.toThrow(/permanent|permission denied/);
    // Bytes, identity and classification still cannot change, and hard deletion stays refused, after the disposal.
    await expect(sys(`UPDATE documents SET sha256=$2 WHERE id=$1`, [id, 'e'.repeat(64)])).rejects.toThrow(/retained/);
    await expect(sys(`DELETE FROM documents WHERE id=$1`, [id])).rejects.toThrow(/retained/);
    await expect(disposeEvidenceAsCustodian(h, { documentId: id, tenantId: 'ten_harbour' })).rejects.toThrow(/already disposed/);
  });

  it('a document that is not retained evidence is not disposed of through this path', async () => {
    await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, filename, state, scan_status) VALUES ('doc_c9r_plain','ten_harbour','energy_site','esite_harbour_cold','other','t/p',$1,'p.pdf','stored','clean')`, ['a'.repeat(64)]);
    await expect(disposeEvidenceAsCustodian(h, { documentId: 'doc_c9r_plain', tenantId: 'ten_harbour' })).rejects.toThrow(/not retained evidence/);
    await expect(disposeEvidenceAsCustodian(h, { documentId: 'doc_c9r_missing', tenantId: 'ten_harbour' })).rejects.toThrow(/does not exist/);
  });

  it('no application source calls the disposal function', async () => {
    const { readdirSync, readFileSync, statSync } = await import('node:fs');
    const path = await import('node:path');
    const walk = (d: string): string[] => readdirSync(d).flatMap((f) => { const p = path.join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
    const hits = walk(path.join(__dirname, '../src')).filter((f) => /tropos_dispose_evidence|tropos\.evidence_disposal/.test(readFileSync(f, 'utf8')));
    expect(hits).toEqual([]);
  });
});
