// C.9.6.3: hardening of controlled engineering reports and commissioning evidence. One block per finding:
// C963-02 explicit report authority · C963-03 no full-variant metadata for restricted viewers · C963-04 approval bound to
// the reviewed rendering, also across an application upgrade · C963-05 schedules re-check their preparer's authority ·
// C963-07 acknowledgement names the stored document opened · C963-08 withdrawn and superseded revisions stay visible
// with their status · C963-10 site-local periods · B9 database refusals for the application role · C1 evidence bytes.
// Synthetic organisations and people only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { permissionsFor } from '@tropos/shared';
import { ackReport, approveReport, disposeEvidenceAsCustodian, harness, U } from './helpers';
import { reportRendering } from '../src/modules/energy-reports';
import { periodDays } from '../src/services/energy-report';
import { localStart } from '../src/modules/common';
import { runScheduledReports } from '../src/modules/maintenance';

let h: Awaited<ReturnType<typeof harness>>;
const alerts: string[] = [];
beforeAll(async () => {
  h = await harness();
  const orig = h.deps.alerts.alert.bind(h.deps.alerts);
  h.deps.alerts.alert = (k, s, d) => { alerts.push(k); orig(k, s, d); };
});
afterAll(async () => { await h.close(); });

const SITE = 'esite_harbour_cold';
const sys = <T = any>(text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows as T[]);
// C.9V VG-04: owner-level steps (simulated upgrades, tampering) use the schema owner's connection, not the runtime login.
const osys = async <T = any>(sql: string, args: unknown[] = []) => (await h.owner()).sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
/** A write as the application role (tropos_app, row-level security), as the API makes it. */
const app = (text: string, params: unknown[] = [], tenant = 'ten_harbour') => h.deps.db.tx({ tenantIds: [tenant], userId: 'usr_energymgr' }, (q) => q.query(text, params));
const post = (path: string, as: string, body: object = {}) => h.req('POST', path, { as, body });
let month = 0;
const nextPeriod = () => { month++; const f = new Date(Date.UTC(2025, month - 1, 1)).toISOString().slice(0, 10); const t = new Date(Date.UTC(2025, month, 1)).toISOString().slice(0, 10); return { from: f, to: t }; };
async function draft(kind = 'performance') {
  const d = await post(`/v1/energy/sites/${SITE}/reports`, U.energyMgr, { kind, ...nextPeriod() });
  expect(d.status, JSON.stringify(d.json)).toBe(201);
  return { rid: d.json.id as string, rv: d.json.revisionId as string };
}
async function issued(kind = 'performance') {
  const x = await draft(kind);
  expect((await post(`/v1/energy/report-revisions/${x.rv}/submit`, U.energyMgr)).status).toBe(200);
  expect((await approveReport(h, x.rv, U.reviewer)).status).toBe(200);
  expect((await post(`/v1/energy/report-revisions/${x.rv}/issue`, U.energyMgr)).status).toBe(200);
  return x;
}

describe('C963-02 · explicit report authority', () => {
  it('the role matrix: managers prepare, approve and issue; customers acknowledge; technicians and administrators none', () => {
    const has = (role: string, perm: string) => (permissionsFor([role as never]) as Set<string>).has(perm);
    expect(['reports.prepare', 'reports.approve', 'reports.issue'].every((p) => has('energy_manager', p))).toBe(true);
    expect(has('energy_manager', 'reports.acknowledge')).toBe(false);
    for (const r of ['energy_owner', 'site_owner']) { expect(has(r, 'reports.acknowledge')).toBe(true); expect(has(r, 'reports.approve')).toBe(false); expect(has(r, 'reports.prepare')).toBe(false); }
    for (const r of ['om_technician', 'org_admin', 'charge_operator', 'fleet_manager']) for (const p of ['reports.prepare', 'reports.approve', 'reports.issue', 'reports.acknowledge']) expect(has(r, p), `${r} ${p}`).toBe(false);
  });

  it('a customer cannot approve or issue, a technician cannot see drafts, and an administrator of the platform sees nothing', async () => {
    const { rv } = await draft();
    expect((await post(`/v1/energy/report-revisions/${rv}/submit`, U.energyMgr)).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/decision`, { as: U.harbour, body: { decision: 'approved', reviewedSha256: 'a'.repeat(64) } })).status).toBe(404);
    expect((await post(`/v1/energy/report-revisions/${rv}/decision`, U.tech, { decision: 'approved', reviewedSha256: 'a'.repeat(64) })).status).toBe(404);
    expect((await post(`/v1/energy/report-revisions/${rv}/decision`, U.admin, { decision: 'approved', reviewedSha256: 'a'.repeat(64) })).status).toBe(404);
  });

  it('report staff restricted to other sites have no authority on this one', async () => {
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ('usr_c963_scoped','c963.scoped@example.invalid','SYNTHETIC scoped manager',false)`);
    await sys(`INSERT INTO memberships (user_id,tenant_id,role,site_ids) VALUES ('usr_c963_scoped','ten_harbour','energy_manager',ARRAY['esite_elsewhere'])`);
    const { rv } = await draft();
    expect((await post(`/v1/energy/report-revisions/${rv}/submit`, 'c963.scoped@example.invalid')).status).toBe(404);
    expect((await post(`/v1/energy/sites/${SITE}/reports`, 'c963.scoped@example.invalid', { kind: 'performance', ...nextPeriod() })).status).toBe(404);
  });
});

describe('C963-03 · restricted viewers never receive full-variant metadata', () => {
  it('after a full-access customer acknowledges, a restricted viewer sees no full digest in lists, details or legacy acknowledgements', async () => {
    const { rid, rv } = await issued();
    expect((await ackReport(h, rv, U.harbour, 'accepted')).status).toBe(201);
    const [rev] = await sys('SELECT content_sha256, content_sha256_restricted FROM energy_report_revisions WHERE id=$1', [rv]);
    const [ack] = await sys('SELECT artifact_sha256 FROM report_acknowledgements WHERE revision_id=$1', [rv]);
    const forbidden = [rev.content_sha256, ack.artifact_sha256];
    const seen = [
      await h.req('GET', `/v1/energy/sites/${SITE}/reports`, { as: U.tech }),
      await h.req('GET', `/v1/energy/reports/${rid}`, { as: U.tech }),
      await h.req('GET', `/v1/energy/sites/${SITE}/report/acknowledgements`, { as: U.tech }),
      await h.req('GET', `/v1/energy/report-revisions/${rv}/document?format=csv`, { as: U.tech }),
    ];
    for (const r of seen) {
      expect(r.status).toBe(200);
      const all = JSON.stringify(r.json) + JSON.stringify([...r.headers.entries()]);
      for (const f of forbidden) expect(all).not.toContain(f);
    }
    const detail = seen[1]!.json;
    expect(detail.financialVisible).toBe(false);
    expect(detail.revisions.at(-1).acknowledgements[0]).toMatchObject({ status: 'accepted', variant: 'full', contentSha256: null, artifactSha256: null });
    expect(detail.revisions.at(-1).events).toEqual([]); // internal review history is report staff only
    // The full-access customer sees their own digest.
    const own = (await h.req('GET', `/v1/energy/reports/${rid}`, { as: U.harbour })).json;
    expect(own.revisions.at(-1).acknowledgements[0].contentSha256).toBe(rev.content_sha256);
  });

  it('financial visibility is evaluated at each request: revoked after issue, the full variant is no longer served', async () => {
    const { rv } = await issued();
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ('usr_c963_owner','c963.owner@example.invalid','SYNTHETIC customer',false)`);
    await sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ('usr_c963_owner','ten_harbour','energy_owner')`);
    const before = await h.req('GET', `/v1/energy/report-revisions/${rv}/document`, { as: 'c963.owner@example.invalid' });
    expect(before.headers.get('x-report-variant')).toBe('full');
    // Access removed entirely: refused (404), not a stale copy.
    await sys(`DELETE FROM memberships WHERE user_id='usr_c963_owner'`);
    expect((await h.req('GET', `/v1/energy/report-revisions/${rv}/document`, { as: 'c963.owner@example.invalid' })).status).toBe(404);
  });
});

describe('C963-04 · approval is bound to the rendering reviewed', () => {
  it('approval needs the digest of the opened rendering; a stale or invented digest is refused', async () => {
    const { rv } = await draft();
    expect((await post(`/v1/energy/report-revisions/${rv}/submit`, U.energyMgr)).status).toBe(200);
    expect((await post(`/v1/energy/report-revisions/${rv}/decision`, U.reviewer, { decision: 'approved' })).status).toBe(422);
    expect((await post(`/v1/energy/report-revisions/${rv}/decision`, U.reviewer, { decision: 'approved', reviewedSha256: 'a'.repeat(64) })).status).toBe(409);
    const doc = await h.req('GET', `/v1/energy/report-revisions/${rv}/document`, { as: U.reviewer });
    expect(doc.headers.get('x-report-material-sha256')).toMatch(/^[a-f0-9]{64}$/);
    // A customer never receives the material digest.
    expect((await approveReport(h, rv, U.reviewer)).status).toBe(200);
    const [r] = await sys('SELECT approved_rendering_sha256 FROM energy_report_revisions WHERE id=$1', [rv]);
    expect(r.approved_rendering_sha256).toBe(doc.headers.get('x-report-material-sha256'));
  });

  it('an application upgrade that changes the rendering between approval and issue blocks the issue; nothing is stored', async () => {
    const { rv } = await draft();
    expect((await post(`/v1/energy/report-revisions/${rv}/submit`, U.energyMgr)).status).toBe(200);
    expect((await approveReport(h, rv, U.reviewer)).status).toBe(200);
    const original = reportRendering.render;
    reportRendering.render = (snap, ctl, f) => original(snap, ctl, f).replace('Recommendations', 'Recommendations (new wording)');
    try {
      const i = await post(`/v1/energy/report-revisions/${rv}/issue`, U.energyMgr);
      expect(i.status).toBe(409);
      expect(i.json.error.message).toMatch(/presentation has changed since approval/);
      expect((await sys('SELECT count(*)::int AS n FROM energy_report_artifacts WHERE revision_id=$1', [rv]))[0].n).toBe(0);
      expect((await sys('SELECT state FROM energy_report_revisions WHERE id=$1', [rv]))[0].state).toBe('approved');
    } finally { reportRendering.render = original; }
    // A change that only affects document control (issue details) is not a material change: issue proceeds.
    expect((await post(`/v1/energy/report-revisions/${rv}/issue`, U.energyMgr)).status).toBe(200);
  });

  it('the database refuses an approval without a recorded rendering and any later change to it', async () => {
    const { rv } = await draft();
    await post(`/v1/energy/report-revisions/${rv}/submit`, U.energyMgr);
    await expect(app(`UPDATE energy_report_revisions SET state='approved', approved_by='usr_reviewer', approved_at=now(), reviewed_by='usr_reviewer', reviewed_at=now() WHERE id=$1`, [rv])).rejects.toThrow(/rendering that was reviewed/);
    await approveReport(h, rv, U.reviewer);
    await expect(app(`UPDATE energy_report_revisions SET approved_rendering_sha256=$2 WHERE id=$1`, [rv, 'b'.repeat(64)])).rejects.toThrow(/approved rendering is recorded/);
  });
});

describe('C963-05 · schedules follow their preparer\'s current authority', () => {
  it('a revoked preparer pauses the schedule with a reason and an alert; resuming makes the caller the preparer explicitly', async () => {
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ('usr_c963_prep','c963.prep@example.invalid','SYNTHETIC preparer',false)`);
    await sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ('usr_c963_prep','ten_harbour','energy_manager')`);
    const s = await post('/v1/reports/schedules', 'c963.prep@example.invalid', { energySiteId: SITE, cadence: 'annual', kind: 'annual' });
    expect(s.status, JSON.stringify(s.json)).toBe(201);
    await sys(`UPDATE report_schedules SET next_run_on='2026-01-01' WHERE id=$1`, [s.json.id]);
    // Role changed to a customer role: no longer a preparer.
    await sys(`UPDATE memberships SET role='energy_owner' WHERE user_id='usr_c963_prep'`);
    await runScheduledReports(h.deps);
    const [row] = await sys('SELECT paused_at, paused_reason, last_report_id FROM report_schedules WHERE id=$1', [s.json.id]);
    expect(row.paused_at).not.toBeNull();
    expect(row.paused_reason).toMatch(/no longer holds report preparation authority/);
    expect(row.last_report_id).toBeNull();
    expect(alerts.some((k) => k.includes(s.json.id))).toBe(true);
    // Shown to report staff with its reason; not silently re-assigned.
    const list = (await h.req('GET', `/v1/reports/schedules?energySiteId=${SITE}`, { as: U.energyMgr })).json.data.find((x: any) => x.id === s.json.id);
    expect(list).toMatchObject({ status: 'paused', preparer: { id: 'usr_c963_prep' } });
    expect((await post(`/v1/reports/schedules/${s.json.id}/resume`, U.harbour)).status).toBe(403);
    expect((await post(`/v1/reports/schedules/${s.json.id}/resume`, U.reviewer)).status).toBe(200);
    expect((await sys('SELECT created_by, paused_at FROM report_schedules WHERE id=$1', [s.json.id]))[0]).toEqual({ created_by: 'usr_reviewer', paused_at: null });
  });

  it('a disabled account pauses its schedules', async () => {
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ('usr_c963_gone','c963.gone@example.invalid','SYNTHETIC leaver',false)`);
    await sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ('usr_c963_gone','ten_harbour','energy_manager')`);
    const s = await post('/v1/reports/schedules', 'c963.gone@example.invalid', { energySiteId: SITE, cadence: 'monthly' });
    await sys(`UPDATE report_schedules SET next_run_on='2026-01-01' WHERE id=$1`, [s.json.id]);
    await sys(`UPDATE users SET disabled_at=now(), disabled_reason='left the organisation' WHERE id='usr_c963_gone'`);
    await runScheduledReports(h.deps);
    expect((await sys('SELECT paused_reason FROM report_schedules WHERE id=$1', [s.json.id]))[0].paused_reason).toMatch(/no longer has an active account/);
  });

  it('only report preparers create schedules; customers cannot', async () => {
    expect((await post('/v1/reports/schedules', U.harbour, { energySiteId: SITE, cadence: 'monthly' })).status).toBe(403);
    expect((await post('/v1/reports/schedules', U.tech, { energySiteId: SITE, cadence: 'monthly' })).status).toBe(403);
  });
});

describe('C963-07 / C963-08 · acknowledgement binding, withdrawal and supersession', () => {
  it('the acknowledgement names a stored document; an unknown document, a repeat or a second decision are refused', async () => {
    const { rv } = await issued();
    expect((await post(`/v1/energy/report-revisions/${rv}/acknowledgements`, U.harbour, { status: 'accepted', format: 'html', artifactSha256: 'c'.repeat(64) })).status).toBe(409);
    const ok = await ackReport(h, rv, U.harbour, 'accepted', undefined, 'csv');
    expect(ok.status).toBe(201);
    const [a] = await sys('SELECT variant, artifact_format, artifact_sha256 FROM report_acknowledgements WHERE id=$1', [ok.json.id]);
    const [art] = await sys(`SELECT sha256 FROM energy_report_artifacts WHERE revision_id=$1 AND variant='full' AND format='csv'`, [rv]);
    expect(a).toEqual({ variant: 'full', artifact_format: 'csv', artifact_sha256: art.sha256 });
    const again = await ackReport(h, rv, U.harbour, 'disputed', 'Changed my mind.');
    expect(again.status).toBe(409);
    expect(again.json.error.message).toMatch(/already recorded a decision/);
    // C.11E: the answer says whose it is, so that the screen does not offer a second one. Staff see it as somebody else's.
    const seen = async (as: string) => { const [r] = await sys('SELECT report_id FROM energy_report_revisions WHERE id=$1', [rv]); return (await h.req('GET', `/v1/energy/reports/${r.report_id}`, { as })).json.revisions.find((x: any) => x.id === rv).acknowledgements; };
    expect(await seen(U.harbour)).toMatchObject([{ status: 'accepted', mine: true }]);
    expect(await seen(U.energyMgr)).toMatchObject([{ status: 'accepted', mine: false }]);
    await expect(app(`UPDATE report_acknowledgements SET status='disputed' WHERE id=$1`, [ok.json.id])).rejects.toThrow(/permission denied/); // no grant
    await expect(sys(`UPDATE report_acknowledgements SET status='disputed' WHERE id=$1`, [ok.json.id])).rejects.toThrow(/permanent/); // and a trigger
  });

  it('a withdrawn issued revision stays visible to the customer, marked withdrawn with a status notice, and cannot be acknowledged', async () => {
    const { rid, rv } = await issued();
    const before = (await h.req('GET', `/v1/energy/report-revisions/${rv}/document`, { as: U.harbour }));
    expect((await post(`/v1/energy/report-revisions/${rv}/withdraw`, U.energyMgr, { reason: 'SYNTHETIC: meter data for the period was found to be duplicated.', customerNotice: 'SYNTHETIC: withdrawn while metering data is checked.' })).status).toBe(200);
    const d = (await h.req('GET', `/v1/energy/reports/${rid}`, { as: U.harbour })).json;
    // C.9R RC-03: the internal reason stays with report staff; the customer sees the notice written for them.
    expect(d.revisions.at(-1)).toMatchObject({ state: 'withdrawn', withdrawnReason: null, statusNotice: expect.stringMatching(/^Withdrawn on .*do not rely on it/), customerNotices: [{ kind: 'withdrawal', body: expect.stringMatching(/metering data is checked/) }] });
    expect((await h.req('GET', `/v1/energy/reports/${rid}`, { as: U.energyMgr })).json.revisions.at(-1).withdrawnReason).toMatch(/duplicated/);
    expect(d.currentIssuedRevisionId).toBeNull();
    const after = await h.req('GET', `/v1/energy/report-revisions/${rv}/document`, { as: U.harbour });
    expect(after.headers.get('x-report-state')).toBe('withdrawn');
    expect(after.headers.get('x-report-artifact-sha256')).toBe(before.headers.get('x-report-artifact-sha256')); // history preserved
    const ack = await ackReport(h, rv, U.harbour, 'accepted');
    expect(ack.status).toBe(409);
    expect(ack.json.error.message).toMatch(/withdrawn/);
  });

  it('a superseded revision names its replacement', async () => {
    const { rid, rv } = await issued();
    const n = await post(`/v1/energy/reports/${rid}/revisions`, U.energyMgr, { reason: 'SYNTHETIC correction after a customer query.' });
    await post(`/v1/energy/report-revisions/${n.json.id}/submit`, U.energyMgr);
    await approveReport(h, n.json.id, U.reviewer);
    await post(`/v1/energy/report-revisions/${n.json.id}/issue`, U.energyMgr);
    const d = (await h.req('GET', `/v1/energy/reports/${rid}`, { as: U.harbour })).json;
    expect(d.revisions[0]).toMatchObject({ id: rv, state: 'superseded', replacedBy: n.json.id });
    expect(d.currentIssuedRevisionId).toBe(n.json.id);
  });
});

describe('C963-10 · reporting periods are local calendar days of the site', () => {
  it('the printed period is the first and last local day, inclusive, in the site time zone', () => {
    expect(periodDays({ from: localStart('2026-10-01', 'America/Grenada').toISOString(), to: localStart('2026-11-01', 'America/Grenada').toISOString() }, 'America/Grenada')).toEqual({ first: '2026-10-01', last: '2026-10-31' });
    // East of UTC the start instant is on the previous UTC day; the printed day must still be the local one.
    expect(periodDays({ from: localStart('2026-10-01', 'Asia/Tokyo').toISOString(), to: localStart('2026-11-01', 'Asia/Tokyo').toISOString() }, 'Asia/Tokyo')).toEqual({ first: '2026-10-01', last: '2026-10-31' });
    // Leap year and a daylight-saving month.
    expect(periodDays({ from: localStart('2028-02-01', 'America/Grenada').toISOString(), to: localStart('2028-03-01', 'America/Grenada').toISOString() }, 'America/Grenada').last).toBe('2028-02-29');
    const ny = { from: localStart('2026-03-01', 'America/New_York'), to: localStart('2026-04-01', 'America/New_York') };
    expect((ny.to.getTime() - ny.from.getTime()) / 3_600_000).toBe(31 * 24 - 1); // one hour shorter, nothing double counted
    expect(periodDays({ from: ny.from.toISOString(), to: ny.to.toISOString() }, 'America/New_York')).toEqual({ first: '2026-03-01', last: '2026-03-31' });
  });

  it('a report for a site in another time zone uses that zone for its boundaries and its printed dates', async () => {
    await sys(`UPDATE energy_sites SET timezone='Asia/Tokyo' WHERE id='esite_harbour_cold'`);
    try {
      const d = await post(`/v1/energy/sites/${SITE}/reports`, U.energyMgr, { kind: 'maintenance', from: '2026-09-01', to: '2026-10-01' });
      expect(d.status).toBe(201);
      const csv = String((await h.req('GET', `/v1/energy/report-revisions/${d.json.revisionId}/document?format=csv`, { as: U.energyMgr })).json);
      expect(csv).toContain('period_from,2026-08-31T15:00:00.000Z');
      expect(csv).toContain('period_first_day,2026-09-01');
      expect(csv).toContain('period_last_day,2026-09-30');
    } finally { await sys(`UPDATE energy_sites SET timezone='America/Grenada' WHERE id='esite_harbour_cold'`); }
  });
});

describe('B9 · the database refuses inconsistent report records written by the application role', () => {
  it('cross-tenant links, out-of-sequence revisions, non-member actors and edits are refused', async () => {
    const { rid, rv } = await issued();
    const [r] = await sys('SELECT * FROM energy_report_revisions WHERE id=$1', [rv]);
    const ins = (id: string, revision: number, tenant: string, by = 'usr_energymgr') => app(`INSERT INTO energy_report_revisions (id, report_id, tenant_id, revision, state, snapshot, content_sha256, content_sha256_restricted, contains_financial, renderer_version, prepared_by, prepared_at)
      VALUES ($1,$2,$3,$4,'draft',$5,$6,$6,false,'x',$7,now())`, [id, rid, tenant, revision, JSON.stringify(r.snapshot), 'd'.repeat(64), by], tenant);
    await expect(ins('rrev_c963_x1', 5, 'ten_harbour')).rejects.toThrow(/out of sequence/);
    await expect(ins('rrev_c963_x2', 2, 'ten_coral')).rejects.toThrow();
    await expect(ins('rrev_c963_x3', 2, 'ten_harbour', 'usr_siteowner')).rejects.toThrow(/not a member/);
    await expect(app(`INSERT INTO energy_report_events (id, revision_id, tenant_id, action, actor, note, at) VALUES ('rev_c963_x','${rv}','ten_coral','comment','usr_siteowner','x',now())`, [], 'ten_coral')).rejects.toThrow();
    await expect(app(`INSERT INTO energy_report_events (id, revision_id, tenant_id, action, actor, note, at) VALUES ('rev_c963_y','${rv}','ten_harbour','comment','usr_siteowner','x',now())`)).rejects.toThrow(/not a member/);
    await expect(app(`INSERT INTO energy_reports (id, tenant_id, energy_site_id, kind, period_from, period_to, reference, created_by, created_at) VALUES ('rpt_c963_x','ten_harbour','esite_coral_resort','performance','2020-01-01','2020-02-01','TRP-PERF-202001-C963XX','usr_energymgr',now())`)).rejects.toThrow();
    await expect(app(`UPDATE energy_reports SET reference='TRP-PERF-202001-CHANGED' WHERE id=$1`, [rid])).rejects.toThrow();
    await expect(app(`UPDATE energy_report_revisions SET issued_at=now() WHERE id=$1`, [rv])).rejects.toThrow(/issue is recorded/);
    await expect(app(`INSERT INTO report_acknowledgements (id, tenant_id, energy_site_id, kind, period_from, period_to, status, report_sha256, acknowledged_by, acknowledged_at)
      VALUES ('rack_c963_x','ten_harbour',$1,'performance','2020-01-01','2020-02-01','accepted',$2,'usr_harbour',now())`, [SITE, 'e'.repeat(64)])).rejects.toThrow(/specific issued revision/);
  });
});

describe('C1 · evidence relied on by commissioning keeps its bytes and classification', () => {
  it('digest, storage reference and kind cannot change; a reviewed disposal needs a reason and is logged permanently', async () => {
    const [ev] = await sys(`SELECT d.id FROM documents d JOIN energy_legacy_commissioning l ON l.evidence_document_id = d.id WHERE l.status IN ('pending','confirmed','superseded') LIMIT 1`);
    let id = ev?.id as string | undefined;
    if (!id) {
      const s = 'esite_c963_ev';
      await post('/v1/energy/sites', U.energyMgr, { id: s, tenantId: 'ten_harbour', portfolio: 'C963', name: 'SYNTHETIC C963 evidence facility', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 20 });
      id = 'doc_c963_ev';
      await sys(`INSERT INTO documents (id, tenant_id, owner_type, owner_id, kind, storage_ref, sha256, filename, state, scan_status) VALUES ($1,'ten_harbour','energy_site',$2,'inspection_report','t/x',$3,'ev.pdf','stored','clean')`, [id, s, 'c'.repeat(64)]);
      const a = await post(`/v1/energy/sites/${s}/legacy-commissioning`, U.energyMgr, { inServiceOn: '2019-05-01', statement: 'SYNTHETIC historic facility; certificate on file.', evidenceDocumentId: id });
      expect(a.status, JSON.stringify(a.json)).toBe(201);
    }
    await expect(sys(`UPDATE documents SET sha256=$2 WHERE id=$1`, [id, 'f'.repeat(64)])).rejects.toThrow(/retained/);
    await expect(sys(`UPDATE documents SET kind='other' WHERE id=$1`, [id])).rejects.toThrow(/retained/);
    await expect(sys(`UPDATE documents SET storage_ref='t/replaced' WHERE id=$1`, [id])).rejects.toThrow(/retained/);
    // C.9R RC-01: the former session-setting route is gone; only a custodian disposal with a reference, reason and two people.
    await expect(disposeEvidenceAsCustodian(h, { documentId: id, tenantId: 'ten_harbour', reason: 'short' })).rejects.toThrow();
    await disposeEvidenceAsCustodian(h, { documentId: id, tenantId: 'ten_harbour', reason: 'SYNTHETIC: retention period ended under the approved policy' });
    const [log] = await sys('SELECT reason, held_by FROM evidence_disposals WHERE document_id=$1', [id]);
    expect(log.reason).toMatch(/retention period ended/);
    await expect(osys('DELETE FROM evidence_disposals WHERE document_id=$1', [id])).rejects.toThrow(/permanent/); // even the owner
    await expect(sys('DELETE FROM evidence_disposals WHERE document_id=$1', [id])).rejects.toThrow(/permanent|permission denied/); // runtime: no privilege at all on PostgreSQL
  });
});
