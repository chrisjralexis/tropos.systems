// C.9.6.2 (B31; C962-01, C962-02, C962-10): the controlled report lifecycle. A report is prepared as a draft with an
// immutable material snapshot, reviewed and approved by a DIFFERENT person, issued (artifacts stored once, nothing
// sent), acknowledged or disputed by the customer for that exact revision, and corrected only by a new revision that
// supersedes it. Permissions, financial visibility and the two-person rule are enforced on the server; the database
// refuses changes to issued content. Synthetic data only.
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { canonical, restrictSnapshot } from '../src/modules/energy-reports';
import { runScheduledReports } from '../src/modules/maintenance';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const SITE = 'esite_harbour_cold';
const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
const sql = <T = Record<string, unknown>>(text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<T & Record<string, unknown>>(text, params));
const doc = async (as: string, rv: string, format: 'html' | 'csv' = 'html') => {
  const r = await h.req('GET', `/v1/energy/report-revisions/${rv}/document?format=${format}`, { as });
  return r;
};
const rawDoc = async (as: string, rv: string, format: 'html' | 'csv' = 'html') => {
  const { createApp } = await import('../src/http/app');
  const app = createApp(h.deps, h.svc);
  const r = await app.request(`/v1/energy/report-revisions/${rv}/document?format=${format}`, { headers: { authorization: `Bearer ${await h.token(as)}` } });
  return { status: r.status, headers: r.headers, bytes: Buffer.from(await r.arrayBuffer()) };
};
async function issued(from: string, to: string, kind = 'performance') {
  const d = await h.req('POST', `/v1/energy/sites/${SITE}/reports`, { as: U.energyMgr, body: { kind, from, to } });
  expect(d.status, JSON.stringify(d.json)).toBe(201);
  const rv = d.json.revisionId as string;
  expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/submit`, { as: U.energyMgr })).status).toBe(200);
  expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/decision`, { as: U.reviewer, body: { decision: 'approved' } })).status).toBe(200);
  const i = await h.req('POST', `/v1/energy/report-revisions/${rv}/issue`, { as: U.energyMgr });
  expect(i.status, JSON.stringify(i.json)).toBe(200);
  return { reportId: d.json.id as string, rv, reference: d.json.reference as string };
}

describe('report lifecycle: preparation, review and the two-person rule', () => {
  let rid = ''; let rv = '';
  it('a manager prepares a draft with a permanent reference; duplicates and bad periods are refused', async () => {
    const d = await h.req('POST', `/v1/energy/sites/${SITE}/reports`, { as: U.energyMgr, body: { kind: 'performance', from: '2026-10-01', to: '2026-11-01' } });
    expect(d.status, JSON.stringify(d.json)).toBe(201);
    expect(d.json.reference).toMatch(/^TRP-PERF-202610-[A-Z0-9]{6}$/);
    rid = d.json.id; rv = d.json.revisionId;
    const dup = await h.req('POST', `/v1/energy/sites/${SITE}/reports`, { as: U.energyMgr, body: { kind: 'performance', from: '2026-10-01', to: '2026-11-01' } });
    expect(dup.status).toBe(409);
    expect(dup.json.error.message).toContain(rid);
    expect((await h.req('POST', `/v1/energy/sites/${SITE}/reports`, { as: U.energyMgr, body: { kind: 'performance', from: '2026-11-01', to: '2026-10-01' } })).status).toBe(400);
    expect((await h.req('POST', `/v1/energy/sites/${SITE}/reports`, { as: U.energyMgr, body: { kind: 'commissioning' } })).status).toBe(400);
    const rev = (await sql('SELECT * FROM energy_report_revisions WHERE id=$1', [rv])).rows[0]!;
    expect(rev).toMatchObject({ state: 'draft', revision: 1, prepared_by: 'usr_energymgr', contains_financial: true, renderer_version: 'tropos.energy.report/2.0' });
  });

  it('only people with energy.write on the site prepare; customers and technicians never see drafts', async () => {
    expect((await h.req('POST', `/v1/energy/sites/${SITE}/reports`, { as: U.tech, body: { kind: 'maintenance', from: '2026-10-01', to: '2026-11-01' } })).status).toBe(403);
    expect((await h.req('POST', `/v1/energy/sites/${SITE}/reports`, { as: U.harbour, body: { kind: 'maintenance', from: '2026-10-01', to: '2026-11-01' } })).status).toBe(403);
    const list = await h.req('GET', `/v1/energy/sites/${SITE}/reports`, { as: U.harbour });
    expect(list.status).toBe(200);
    expect(list.json.data.find((r: { id: string }) => r.id === rid)).toBeUndefined();
    expect((await h.req('GET', `/v1/energy/reports/${rid}`, { as: U.harbour })).status).toBe(404);
    expect((await doc(U.harbour, rv)).status).toBe(404);
    expect((await doc(U.tech, rv)).status).toBe(404);
    const draft = await doc(U.energyMgr, rv);
    expect(draft.status).toBe(200);
    expect(String(draft.json)).toMatch(/Draft/);
  });

  it('the preparer cannot approve; a return needs a reason; the reviewer approves; anything else is refused by state', async () => {
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/decision`, { as: U.reviewer, body: { decision: 'approved' } })).status).toBe(409); // not submitted
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/issue`, { as: U.energyMgr })).status).toBe(409);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/submit`, { as: U.energyMgr })).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/submit`, { as: U.energyMgr })).status).toBe(409);
    const self = await h.req('POST', `/v1/energy/report-revisions/${rv}/decision`, { as: U.energyMgr, body: { decision: 'approved' } });
    expect(self.status).toBe(403);
    expect(self.json.error.message).toMatch(/different person/);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/decision`, { as: U.tech, body: { decision: 'approved' } })).status).toBe(404);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/decision`, { as: U.reviewer, body: { decision: 'changes_requested' } })).status).toBe(422);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/decision`, { as: U.reviewer, body: { decision: 'changes_requested', note: 'Explain the October export dip.' } })).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/comments`, { as: U.energyMgr, body: { note: 'Export dip was a metering outage; noted.' } })).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/regenerate`, { as: U.energyMgr })).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/submit`, { as: U.energyMgr })).status).toBe(200);
    const ok = await h.req('POST', `/v1/energy/report-revisions/${rv}/decision`, { as: U.reviewer, body: { decision: 'approved', note: 'Checked.' } });
    expect(ok.status).toBe(200);
    expect(ok.json).toMatchObject({ state: 'approved', approvedBy: 'usr_reviewer', preparedBy: 'usr_energymgr' });
    // The database enforces the same rule if the API is bypassed.
    await expect(sql(`UPDATE energy_report_revisions SET approved_by=prepared_by WHERE id=$1`, [rv])).rejects.toThrow();
  });

  it('a person who regenerates becomes the preparer, and so cannot then approve (no self-approval by regeneration)', async () => {
    const d = await h.req('POST', `/v1/energy/sites/${SITE}/reports`, { as: U.energyMgr, body: { kind: 'maintenance', from: '2026-10-01', to: '2026-11-01' } });
    const v = d.json.revisionId;
    expect((await h.req('POST', `/v1/energy/report-revisions/${v}/regenerate`, { as: U.reviewer })).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/report-revisions/${v}/submit`, { as: U.reviewer })).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/report-revisions/${v}/decision`, { as: U.reviewer, body: { decision: 'approved' } })).status).toBe(403);
    expect((await h.req('POST', `/v1/energy/report-revisions/${v}/decision`, { as: U.energyMgr, body: { decision: 'approved' } })).status).toBe(200);
  });

  it('issuing stores four artifacts with their digests, sends nothing, and records the history', async () => {
    const before = (await sql<{ n: string }>(`SELECT count(*) AS n FROM documents WHERE kind='client_report'`)).rows[0]!.n;
    const i = await h.req('POST', `/v1/energy/report-revisions/${rv}/issue`, { as: U.energyMgr });
    expect(i.status, JSON.stringify(i.json)).toBe(200);
    expect(i.json.state).toBe('issued');
    const arts = (await sql('SELECT variant, format, content, sha256 FROM energy_report_artifacts WHERE revision_id=$1 ORDER BY variant, format', [rv])).rows;
    expect(arts.map((a) => `${a.variant}/${a.format}`)).toEqual(['full/csv', 'full/html', 'restricted/csv', 'restricted/html']);
    for (const a of arts) expect(a.sha256).toBe(sha(a.content as string));
    // Stored without a byte-order mark: PostgreSQL drivers differ on whether they strip one when reading text.
    for (const a of arts) expect((a.content as string).charCodeAt(0)).not.toBe(0xfeff);
    expect((await sql<{ n: string }>(`SELECT count(*) AS n FROM documents WHERE kind='client_report'`)).rows[0]!.n).toBe(before);
    const rep = await h.req('GET', `/v1/energy/reports/${rid}`, { as: U.energyMgr });
    const actions = rep.json.revisions[0].events.map((e: { action: string }) => e.action);
    expect(actions).toEqual(['created', 'submitted', 'changes_requested', 'comment', 'regenerated', 'submitted', 'approved', 'issued']);
    expect(rep.json.revisions[0].events.at(-1).note).toMatch(/nothing was sent/);
    const html = (await rawDoc(U.harbour, rv)).bytes.toString('utf8');
    expect(html).toMatch(/Issued/);
    expect(html).toContain('REAP Engineering Reviewer (synthetic)');
    expect(html).not.toMatch(/digitally signed|certified by|professional engineer stamp/i);
  });

  it('C962-01: the issued document is immutable: later data changes do not alter it, and the database refuses edits', async () => {
    const a = await rawDoc(U.harbour, rv);
    await sql(`UPDATE energy_sites SET import_tariff_minor_per_kwh = import_tariff_minor_per_kwh + 10 WHERE id=$1`, [SITE]);
    await sql(`UPDATE work_orders SET title = title || ' (edited later)' WHERE energy_site_id=$1`, [SITE]);
    const b = await rawDoc(U.harbour, rv);
    expect(b.bytes.equals(a.bytes)).toBe(true);
    expect(b.headers.get('x-report-artifact-sha256')).toBe(sha(b.bytes));
    await expect(sql(`UPDATE energy_report_revisions SET snapshot='{}'::jsonb WHERE id=$1`, [rv])).rejects.toThrow();
    await expect(sql(`UPDATE energy_report_revisions SET content_sha256=$2 WHERE id=$1`, [rv, 'b'.repeat(64)])).rejects.toThrow();
    await expect(sql(`UPDATE energy_report_artifacts SET content='tampered' WHERE revision_id=$1`, [rv])).rejects.toThrow();
    await expect(sql(`DELETE FROM energy_report_artifacts WHERE revision_id=$1`, [rv])).rejects.toThrow();
    await expect(sql(`DELETE FROM energy_report_events WHERE revision_id=$1`, [rv])).rejects.toThrow();
    await expect(sql(`UPDATE energy_report_revisions SET state='draft' WHERE id=$1`, [rv])).rejects.toThrow();
    await expect(sql(`INSERT INTO energy_report_artifacts (revision_id, tenant_id, variant, format, content, sha256, created_at) VALUES ($1,'ten_harbour','full','html','x',$2,now())`, [rv, sha('x')])).rejects.toThrow();
    await sql(`UPDATE energy_sites SET import_tariff_minor_per_kwh = import_tariff_minor_per_kwh - 10 WHERE id=$1`, [SITE]);
  });

  it('C962-02: the digest covers all material content (alarms, work orders, inspections, devices, tariffs, methodology)', async () => {
    const snap = (await sql('SELECT snapshot, content_sha256 FROM energy_report_revisions WHERE id=$1', [rv])).rows[0]!;
    expect(snap.content_sha256).toBe(sha(canonical(snap.snapshot)));
    const s = snap.snapshot as Record<string, any>;
    expect(s).toHaveProperty('alarms'); expect(s).toHaveProperty('workOrders'); expect(s).toHaveProperty('financial'); expect(s.methodology).toBe('tropos.energy.v1');
    const mutate = (f: (x: any) => void) => { const c = structuredClone(s); f(c); return sha(canonical(c)); };
    const base = sha(canonical(s));
    expect(mutate((x) => { x.workOrders.push({ kind: 'corrective', title: 'x', state: 'open', dueOn: null, findings: null }); })).not.toBe(base);
    expect(mutate((x) => { x.alarms.push({ severity: 'major', message: 'x', raisedAt: '2026-10-02T00:00:00Z', clearedAt: null }); })).not.toBe(base);
    expect(mutate((x) => { x.financial.importTariffMinorPerKwh = 1; })).not.toBe(base);
    expect(mutate((x) => { x.methodology = 'other'; })).not.toBe(base);
    expect(mutate((x) => { x.site.devices = []; })).not.toBe(base);
    // Key order does not matter (canonical form).
    expect(canonical({ b: 1, a: { d: 2, c: 3 } })).toBe(canonical({ a: { c: 3, d: 2 }, b: 1 }));
  });

  it('C962-10: a viewer without financial visibility receives the restricted variant and its digest only', async () => {
    const row = (await sql('SELECT snapshot, content_sha256, content_sha256_restricted FROM energy_report_revisions WHERE id=$1', [rv])).rows[0]!;
    expect(row.content_sha256_restricted).toBe(sha(canonical(restrictSnapshot(row.snapshot as never))));
    expect(row.content_sha256_restricted).not.toBe(row.content_sha256);
    const t = await rawDoc(U.tech, rv, 'csv');
    expect(t.status).toBe(200);
    expect(t.headers.get('x-report-variant')).toBe('restricted');
    expect(t.headers.get('x-report-content-sha256')).toBe(row.content_sha256_restricted);
    const text = t.bytes.toString('utf8');
    expect(text).not.toContain(row.content_sha256 as string);
    expect(text).not.toMatch(/import_tariff|estimated_savings,\s*"?[0-9]/);
    const list = await h.req('GET', `/v1/energy/sites/${SITE}/reports`, { as: U.tech });
    expect(JSON.stringify(list.json)).not.toContain(row.content_sha256 as string);
    expect(list.json.financialVisible).toBe(false);
    const o = await rawDoc(U.harbour, rv, 'csv');
    expect(o.headers.get('x-report-variant')).toBe('full');
    expect(o.headers.get('x-report-content-sha256')).toBe(row.content_sha256);
  });

  it('the customer accepts or disputes that exact issued revision; others cannot acknowledge', async () => {
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/acknowledgements`, { as: U.energyMgr, body: { status: 'accepted' } })).status).toBe(403);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/acknowledgements`, { as: U.tech, body: { status: 'accepted' } })).status).toBe(403);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/acknowledgements`, { as: U.harbour, body: { status: 'disputed' } })).status).toBe(422);
    const d = await h.req('POST', `/v1/energy/report-revisions/${rv}/acknowledgements`, { as: U.harbour, body: { status: 'disputed', note: 'October export looks low.' } });
    expect(d.status).toBe(201);
    const row = (await sql('SELECT * FROM report_acknowledgements WHERE id=$1', [d.json.id])).rows[0]!;
    const rev = (await sql('SELECT content_sha256 FROM energy_report_revisions WHERE id=$1', [rv])).rows[0]!;
    expect(row).toMatchObject({ revision_id: rv, status: 'disputed', report_sha256: rev.content_sha256 });
  });

  it('a correction is a new revision: issuing it supersedes the old one, which can no longer be acknowledged', async () => {
    expect((await h.req('POST', `/v1/energy/reports/${rid}/revisions`, { as: U.energyMgr, body: { reason: 'short' } })).status).toBe(400);
    const n = await h.req('POST', `/v1/energy/reports/${rid}/revisions`, { as: U.energyMgr, body: { reason: 'Customer dispute: export meter outage clarified.' } });
    expect(n.status, JSON.stringify(n.json)).toBe(201);
    expect((await h.req('POST', `/v1/energy/reports/${rid}/revisions`, { as: U.energyMgr, body: { reason: 'A second concurrent revision attempt.' } })).status).toBe(409);
    const v2 = n.json.id;
    // While revision 2 is prepared, revision 1 stays issued and visible to the customer.
    expect((await h.req('GET', `/v1/energy/reports/${rid}`, { as: U.harbour })).json.revisions.map((r: { state: string }) => r.state)).toEqual(['issued']);
    expect((await h.req('POST', `/v1/energy/report-revisions/${v2}/submit`, { as: U.energyMgr })).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/report-revisions/${v2}/decision`, { as: U.reviewer, body: { decision: 'approved' } })).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/report-revisions/${v2}/issue`, { as: U.reviewer })).status).toBe(200);
    const states = (await h.req('GET', `/v1/energy/reports/${rid}`, { as: U.harbour })).json.revisions.map((r: { revision: number; state: string }) => `${r.revision}:${r.state}`);
    expect(states).toEqual(['1:superseded', '2:issued']);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/acknowledgements`, { as: U.harbour, body: { status: 'accepted' } })).status).toBe(409);
    expect((await h.req('POST', `/v1/energy/report-revisions/${v2}/acknowledgements`, { as: U.harbour, body: { status: 'accepted' } })).status).toBe(201);
    // The superseded document is still served exactly as issued.
    expect((await rawDoc(U.harbour, rv)).bytes.toString('utf8')).toMatch(/Superseded|Issued/);
    await expect(sql(`UPDATE energy_report_revisions SET state='issued', superseded_at=NULL WHERE id=$1`, [rv])).rejects.toThrow();
  });

  it('withdrawal needs a reason and is final', async () => {
    const d = await h.req('POST', `/v1/energy/sites/${SITE}/reports`, { as: U.energyMgr, body: { kind: 'inspection', from: '2026-10-01', to: '2026-11-01' } });
    const v = d.json.revisionId;
    expect((await h.req('POST', `/v1/energy/report-revisions/${v}/withdraw`, { as: U.energyMgr, body: { reason: 'no' } })).status).toBe(400);
    expect((await h.req('POST', `/v1/energy/report-revisions/${v}/withdraw`, { as: U.energyMgr, body: { reason: 'Prepared for the wrong period.' } })).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/report-revisions/${v}/submit`, { as: U.energyMgr })).status).toBe(409);
    await expect(sql(`UPDATE energy_report_revisions SET state='draft', withdrawn_by=NULL, withdrawn_at=NULL, withdrawn_reason=NULL WHERE id=$1`, [v])).rejects.toThrow();
  });
});

describe('report lifecycle: isolation and automation', () => {
  it('cross-tenant: another organisation cannot list, read, decide, issue or acknowledge', async () => {
    const { rid, rv } = await (async () => { const x = await issued('2026-09-01', '2026-10-01'); return { rid: x.reportId, rv: x.rv }; })();
    expect((await h.req('GET', `/v1/energy/sites/${SITE}/reports`, { as: U.host })).status).toBe(404);
    expect((await h.req('GET', `/v1/energy/reports/${rid}`, { as: U.host })).status).toBe(404);
    expect((await doc(U.host, rv)).status).toBe(404);
    for (const a of ['submit', 'issue', 'regenerate']) expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/${a}`, { as: U.host })).status).toBe(404);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/acknowledgements`, { as: U.host, body: { status: 'accepted' } })).status).toBe(404);
    expect((await h.req('POST', `/v1/energy/reports/${rid}/revisions`, { as: U.host, body: { reason: 'cross-tenant attempt here' } })).status).toBe(404);
    expect((await h.req('GET', `/v1/energy/reports/${rid}`, { as: U.driver })).status).toBe(404);
    // A platform administrator has no customer data by role alone.
    expect((await h.req('GET', `/v1/energy/reports/${rid}`, { as: U.admin })).status).toBe(404);
  });

  it('a scheduled report only prepares a draft (never approved, issued or sent)', async () => {
    await sql(`INSERT INTO report_schedules (id, tenant_id, energy_site_id, cadence, next_run_on, created_by) VALUES ('rsch_c962', 'ten_harbour', $1, 'monthly', '2026-11-01', 'usr_energymgr')`, [SITE]);
    const docsBefore = (await sql<{ n: string }>(`SELECT count(*) AS n FROM documents WHERE kind='client_report'`)).rows[0]!.n;
    await runScheduledReports(h.deps);
    const s = (await sql('SELECT last_report_id FROM report_schedules WHERE id=$1', ['rsch_c962'])).rows[0]!;
    const revs = (await sql('SELECT state, prepared_by FROM energy_report_revisions WHERE report_id=$1', [s.last_report_id])).rows;
    if (s.last_report_id) {
      expect(revs).toEqual([{ state: 'draft', prepared_by: 'usr_energymgr' }]);
    } else {
      // The period already had a report (created by an earlier test): the schedule is skipped, never duplicated.
      expect((await sql(`SELECT 1 FROM audit_events WHERE action='report.scheduled.skipped' AND target_id='rsch_c962'`)).rows.length).toBe(1);
    }
    expect((await sql<{ n: string }>(`SELECT count(*) AS n FROM documents WHERE kind='client_report'`)).rows[0]!.n).toBe(docsBefore);
    expect((await sql(`SELECT 1 FROM energy_report_revisions v JOIN energy_reports r ON r.id=v.report_id WHERE r.created_by='usr_energymgr' AND v.state='issued' AND v.issued_by IS NULL`)).rows.length).toBe(0);
  });
});
