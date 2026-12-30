// Stage 5: what the examination of the recovery rehearsal found in the product itself. An issued report whose document was lost was written anew without a
// word, and the check of a restored system passed although the role of the requests could ignore row-level security. Everything is synthetic.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { inspectRuntimeIdentity } from '../src/db/identity';
import type { Db } from '../src/db/db';
import { verifyEnvironment } from '../src/ops/verify-env';
import { approveReport, harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>, rid = '', draft = '';
const SITE = 'esite_harbour_cold', alerts: string[] = [];
const post = async (as: string, path: string, body?: unknown) => { const r = await h.req('POST', path, { as, body }); expect(r.status, `${path} ${JSON.stringify(r.json)}`).toBeLessThan(300); return r.json; };
const open = async (id: string, format: string, as: string = U.energyMgr) => { const r = await h.app.request(`/v1/energy/report-revisions/${id}/document?format=${format}`, { headers: { authorization: `Bearer ${await h.token(as)}` } }); return { status: r.status, text: await r.text(), stored: r.headers.get('x-report-stored') }; };
/** As the owner of the schema, who is the only one that can: the triggers forbid it to everybody else. */
const damage = async (sql: string) => (await h.owner()).exec(`ALTER TABLE energy_report_artifacts DISABLE TRIGGER USER; ${sql}; ALTER TABLE energy_report_artifacts ENABLE TRIGGER USER;`);
const checks = async () => Object.fromEntries((await verifyEnvironment({ ...h.deps }, { now: h.deps.now() })).checks.map((c) => [c.name, c]));

beforeAll(async () => {
  h = await harness();
  const alert = h.deps.alerts.alert.bind(h.deps.alerts); h.deps.alerts.alert = (key, text, detail) => { alerts.push(`${key} ${text}`); return alert(key, text, detail); };
  const make = async (from: string, to: string) => (await post(U.energyMgr, `/v1/energy/sites/${SITE}/reports`, { kind: 'performance', from, to })).revisionId as string;
  rid = await make('2026-07-01', '2026-08-01'); draft = await make('2026-06-01', '2026-07-01');
  await post(U.energyMgr, `/v1/energy/report-revisions/${rid}/submit`); expect((await approveReport(h, rid, U.reviewer)).status).toBe(200); await post(U.energyMgr, `/v1/energy/report-revisions/${rid}/issue`);
});
afterAll(async () => { await h.close(); });

describe('the document of an issued report', () => {
  it('is the stored one; a draft has none and is written when it is opened', async () => {
    expect(await open(rid, 'csv')).toMatchObject({ status: 200, stored: 'yes' }); expect(await open(draft, 'csv')).toMatchObject({ status: 200, stored: 'no' });
    expect((await checks())['issued reports']).toMatchObject({ status: 'pass' });
  });
  it('that was lost is not made again: an error, an alert, and the check of the system fails; the other documents stay', async () => {
    await damage(`DELETE FROM energy_report_artifacts WHERE revision_id='${rid}' AND format='csv' AND variant='full'`);
    const r = await open(rid, 'csv'); expect(r.status).toBe(500); expect(r.text).toContain('is missing in the storage'); expect(r.text).not.toMatch(/generation|kWh/i);
    expect(alerts.filter((a) => a.startsWith(`energy.report_document.${rid}`))).toHaveLength(1);
    expect(await open(rid, 'html')).toMatchObject({ status: 200, stored: 'yes' });
    expect((await checks())['issued reports']).toMatchObject({ status: 'fail', detail: expect.stringContaining('1 issued revision') });
  });
  it('that was altered is not shown', async () => {
    await damage(`UPDATE energy_report_artifacts SET content = content || ' ' WHERE revision_id='${rid}' AND format='html' AND variant='full'`);
    const r = await open(rid, 'html'); expect(r.status).toBe(500); expect(r.text).toContain('integrity check'); expect(alerts.at(-1)).toContain('integrity check');
  });
});

describe('the check of a restored system', () => {
  it('fails when a table with policies has its row-level security switched off, or a trigger is switched off', async () => {
    expect((await checks())['row-level security']!.status).toBe('pass'); expect((await checks())['protecting triggers']!.status).toBe('pass');
    const o = await h.owner();
    await o.exec('ALTER TABLE service_visits DISABLE ROW LEVEL SECURITY; ALTER TABLE audit_events DISABLE TRIGGER USER;');
    try { const c = await checks(); expect(c['row-level security']).toMatchObject({ status: 'fail', detail: expect.stringContaining('service_visits') }); expect(c['protecting triggers']).toMatchObject({ status: 'fail', detail: expect.stringContaining('audit_events.') }); }
    finally { await o.exec('ALTER TABLE service_visits ENABLE ROW LEVEL SECURITY; ALTER TABLE audit_events ENABLE TRIGGER USER;'); }
    expect((await checks())['row-level security']!.status).toBe('pass');
  });
  it('names a role of the requests that may pass row-level security, although the login may not', async () => {
    // The attribute can only be given by a superuser, which no test has: the answer of the database is replaced here, and scripts/db-verify.sh asks the real one.
    const row = { login: 'tropos_runtime', rolsuper: false, rolbypassrls: false, rolcreaterole: false, owned: 0, owns_schema: false, owns_db: false, can_create: false, custodian: false, system: true, app: true, passing: null as string | null };
    const db = (passing: string | null) => ({ kind: 'pg', query: async () => ({ rows: [{ ...row, passing }] }) }) as unknown as Db;
    expect((await inspectRuntimeIdentity(db(null)))!.problems).toEqual([]);
    expect((await inspectRuntimeIdentity(db('tropos_app')))!.problems).toEqual([expect.stringMatching(/tropos_app.*may pass row-level security/)]);
  });
});
