// C.9R RC-02 / RC-03 / RC-04: report free text is classified (internal, customer notice, acknowledgement note) and
// every viewer of an earlier issued document can see its current status, while the original artifact stays unchanged.
// Personas (all synthetic): REAP report staff (energy.manager, reviewer), customer with financial visibility
// (facilities), REAP technician without financial visibility (restricted), another tenant, a revoked user.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ackReport, approveReport, harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const SITE = 'esite_harbour_cold';
const sys = <T = any>(text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows as T[]);
const post = (path: string, as: string, body: object = {}) => h.req('POST', path, { as, body });
const get = (path: string, as: string) => h.req('GET', path, { as });
let month = 0;
async function issue(rv: string) {
  expect((await post(`/v1/energy/report-revisions/${rv}/submit`, U.energyMgr)).status).toBe(200);
  expect((await approveReport(h, rv, U.reviewer)).status).toBe(200);
  expect((await post(`/v1/energy/report-revisions/${rv}/issue`, U.reviewer)).status).toBe(200);
}
async function issued() {
  month++;
  const d = await post(`/v1/energy/sites/${SITE}/reports`, U.energyMgr, { kind: 'performance', from: `2024-${String(month).padStart(2, '0')}-01`, to: month === 12 ? '2025-01-01' : `2024-${String(month + 1).padStart(2, '0')}-01` });
  expect(d.status, JSON.stringify(d.json)).toBe(201);
  await issue(d.json.revisionId);
  return { rid: d.json.id as string, rv: d.json.revisionId as string };
}
const INTERNAL = 'SYNTHETIC INTERNAL: tariff EC$0.91/kWh mis-keyed by engineer; margin impact under review';

describe('RC-03 · free-text classification', () => {
  it('correction reasons are internal; customer notices reach financial viewers only; restricted viewers get the status sentence', async () => {
    const { rid, rv } = await issued();
    const n = await post(`/v1/energy/reports/${rid}/revisions`, U.energyMgr, { reason: INTERNAL, customerNotice: 'SYNTHETIC: corrected after a tariff check; figures updated.' });
    expect(n.status, JSON.stringify(n.json)).toBe(201);
    await issue(n.json.id);

    for (const path of [`/v1/energy/reports/${rid}`, `/v1/energy/sites/${SITE}/reports`]) {
      const staff = (await get(path, U.energyMgr)).json;
      const cust = (await get(path, U.harbour)).json;
      const tech = (await get(path, U.tech)).json;
      const pick = (j: any) => (j.revisions ?? j.data.find((x: any) => x.id === rid).revisions).find((v: any) => v.id === n.json.id);
      expect(pick(staff).reason).toBe(INTERNAL);
      expect(pick(cust).reason).toBeNull();
      expect(pick(cust).customerNotices).toEqual([expect.objectContaining({ kind: 'correction', body: expect.stringMatching(/tariff check/) })]);
      expect(pick(tech).reason).toBeNull();
      expect(pick(tech).customerNotices).toEqual([]);
      expect(JSON.stringify(cust)).not.toContain('mis-keyed');
      expect(JSON.stringify(tech)).not.toContain('mis-keyed');
      expect(JSON.stringify(tech)).not.toContain('tariff check');
    }
    // The superseded original carries its status for every viewer, including the restricted one.
    const old = (await get(`/v1/energy/reports/${rid}`, U.tech)).json.revisions.find((v: any) => v.id === rv);
    expect(old.statusNotice).toMatch(/^Superseded on \d{1,2} [A-Z][a-z]{2} \d{4} by revision 2\. .*Use revision 2\./);
  });

  it('the internal reason is not copied into the audit log a customer administrator can read', async () => {
    const { rid } = await issued();
    const n = await post(`/v1/energy/reports/${rid}/revisions`, U.energyMgr, { reason: INTERNAL });
    expect(n.status).toBe(201);
    const rows = await sys(`SELECT detail FROM audit_events WHERE action='energy.report.revision_started' AND target_id=$1`, [rid]);
    expect(rows.length).toBe(1);
    expect(JSON.stringify(rows[0].detail)).not.toContain('mis-keyed');
  });

  it('acknowledgement notes: the author, staff and financial viewers see them; a restricted viewer does not', async () => {
    const { rid, rv } = await issued();
    expect((await ackReport(h, rv, U.harbour, 'disputed', 'SYNTHETIC: our internal budget assumed EC$12,000 savings, not this figure.')).status).toBe(201);
    const by = async (as: string) => (await get(`/v1/energy/reports/${rid}`, as)).json.revisions.find((v: any) => v.id === rv).acknowledgements[0];
    expect((await by(U.harbour)).note).toMatch(/budget/);
    expect((await by(U.energyMgr)).note).toMatch(/budget/);
    const t = await by(U.tech);
    expect(t).toMatchObject({ status: 'disputed', note: null, noteWithheld: true });
  });

  it('withdrawal: internal reason for staff, notice for financial viewers, standard sentence for everyone', async () => {
    const { rid, rv } = await issued();
    expect((await post(`/v1/energy/report-revisions/${rv}/withdraw`, U.energyMgr, { reason: INTERNAL, customerNotice: 'SYNTHETIC: withdrawn pending a metering check.' })).status).toBe(200);
    const tech = (await get(`/v1/energy/reports/${rid}`, U.tech)).json.revisions[0];
    expect(tech).toMatchObject({ state: 'withdrawn', withdrawnReason: null, customerNotices: [] });
    expect(tech.statusNotice).toMatch(/^Withdrawn on .*do not rely on it/);
    // A notice is permanent.
    await expect(sys(`UPDATE energy_report_notices SET body='SYNTHETIC rewritten notice text' WHERE revision_id=$1`, [rv])).rejects.toThrow(/permanent/);
  });
});

describe('RC-04 · current status beside the unchanged original', () => {
  it('the status endpoint names the replacement and the original digests; the stored artifact is unchanged', async () => {
    const { rid, rv } = await issued();
    const doc0 = await get(`/v1/energy/report-revisions/${rv}/document`, U.harbour);
    const sha0 = doc0.headers.get('x-report-artifact-sha256');
    const live = (await get(`/v1/energy/report-revisions/${rv}/status`, U.harbour)).json;
    expect(live).toMatchObject({ state: 'issued', reliable: true, statusNotice: 'Issued and current.', currentIssuedRevisionId: rv });
    const n = await post(`/v1/energy/reports/${rid}/revisions`, U.energyMgr, { reason: 'SYNTHETIC correction for the status test.' });
    await issue(n.json.id);
    const st = (await get(`/v1/energy/report-revisions/${rv}/status`, U.harbour)).json;
    expect(st).toMatchObject({ state: 'superseded', reliable: false, currentIssuedRevisionId: n.json.id, currentIssuedRevision: 2, variant: 'full' });
    expect(st.statusNotice).toMatch(/Superseded .* by revision 2/);
    expect(st.originalArtifacts.find((a: any) => a.format === 'html').sha256).toBe(sha0);
    expect(st.note).toMatch(/cannot be changed remotely/);
    const doc1 = await get(`/v1/energy/report-revisions/${rv}/document`, U.harbour);
    expect(doc1.headers.get('x-report-artifact-sha256')).toBe(sha0);
    expect(doc1.headers.get('x-report-state')).toBe('superseded');
    // Restricted viewer: restricted digests only.
    const t = (await get(`/v1/energy/report-revisions/${rv}/status`, U.tech)).json;
    expect(t.variant).toBe('restricted');
    expect(t.originalArtifacts.map((a: any) => a.sha256)).not.toContain(sha0);
  });

  it('another tenant and a revoked user are refused; drafts are not visible to customers', async () => {
    const { rv } = await issued();
    expect((await get(`/v1/energy/report-revisions/${rv}/status`, U.host)).status).toBe(404);
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ('usr_c9r_gone','c9r.gone@example.invalid','SYNTHETIC leaver',false)`);
    await sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ('usr_c9r_gone','ten_harbour','energy_owner')`);
    expect((await get(`/v1/energy/report-revisions/${rv}/status`, 'c9r.gone@example.invalid')).status).toBe(200);
    await sys(`DELETE FROM memberships WHERE user_id='usr_c9r_gone'`);
    expect((await get(`/v1/energy/report-revisions/${rv}/status`, 'c9r.gone@example.invalid')).status).toBe(404);
    month++;
    const d = await post(`/v1/energy/sites/${SITE}/reports`, U.energyMgr, { kind: 'performance', from: '2023-01-01', to: '2023-02-01' });
    expect((await get(`/v1/energy/report-revisions/${d.json.revisionId}/status`, U.harbour)).status).toBe(404);
  });
});

describe('RC-02 · acknowledgement wording', () => {
  it('the API states what an acknowledgement records and what it does not', async () => {
    const { rv } = await issued();
    const a = await ackReport(h, rv, U.harbour, 'accepted');
    expect(a.status).toBe(201);
    expect(a.json.note).toMatch(/not an engineering approval/);
    expect(a.json.note).toMatch(/does not show that the document was read/);
  });
});
