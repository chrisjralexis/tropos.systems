// C.9.6.2 (B31): the report lifecycle under concurrency, on PostgreSQL with two application instances (PGlite has a
// single connection, so these run only with TEST_DATABASE_URL). Exactly one of concurrent issues, decisions or new
// revisions wins; there is never more than one issued or one open revision; an acknowledgement racing a supersession
// either lands on the revision that was current or is refused.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, secondInstance, U } from './helpers';

const PG = !!process.env.TEST_DATABASE_URL;
let h: Awaited<ReturnType<typeof harness>>;
let h2: Awaited<ReturnType<typeof secondInstance>>;
beforeAll(async () => { if (!PG) return; h = await harness(); h2 = await secondInstance(h); });
afterAll(async () => { if (!PG) return; await h2.deps.db.close(); await h.close(); });

const SITE = 'esite_harbour_cold';
const sql = <T = Record<string, unknown>>(text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<T & Record<string, unknown>>(text, params));
const inst = (i: number) => (i % 2 ? h2 : h);
async function approved(from: string, to: string) {
  const d = await h.req('POST', `/v1/energy/sites/${SITE}/reports`, { as: U.energyMgr, body: { kind: 'performance', from, to } });
  expect(d.status, JSON.stringify(d.json)).toBe(201);
  expect((await h.req('POST', `/v1/energy/report-revisions/${d.json.revisionId}/submit`, { as: U.energyMgr })).status).toBe(200);
  expect((await h.req('POST', `/v1/energy/report-revisions/${d.json.revisionId}/decision`, { as: U.reviewer, body: { decision: 'approved' } })).status).toBe(200);
  return { rid: d.json.id as string, rv: d.json.revisionId as string };
}

describe.skipIf(!PG)('report lifecycle concurrency (PostgreSQL, two instances)', () => {
  it('concurrent issue of one approved revision: exactly one succeeds; four artifacts, one issued event', async () => {
    const { rv } = await approved('2026-08-01', '2026-09-01');
    const rs = await Promise.all([0, 1, 2, 3].map((i) => inst(i).req('POST', `/v1/energy/report-revisions/${rv}/issue`, { as: i % 2 ? U.reviewer : U.energyMgr })));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409, 409]);
    expect((await sql<{ n: string }>('SELECT count(*) AS n FROM energy_report_artifacts WHERE revision_id=$1', [rv])).rows[0]!.n).toBe('4');
    expect((await sql<{ n: string }>(`SELECT count(*) AS n FROM energy_report_events WHERE revision_id=$1 AND action='issued'`, [rv])).rows[0]!.n).toBe('1');
  });

  it('concurrent decisions (approve vs return) on one revision: exactly one is recorded', async () => {
    const d = await h.req('POST', `/v1/energy/sites/${SITE}/reports`, { as: U.energyMgr, body: { kind: 'maintenance', from: '2026-08-01', to: '2026-09-01' } });
    const rv = d.json.revisionId;
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/submit`, { as: U.energyMgr })).status).toBe(200);
    const rs = await Promise.all([
      h.req('POST', `/v1/energy/report-revisions/${rv}/decision`, { as: U.reviewer, body: { decision: 'approved' } }),
      h2.req('POST', `/v1/energy/report-revisions/${rv}/decision`, { as: U.reviewer, body: { decision: 'changes_requested', note: 'Concurrent return.' } }),
    ]);
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    const ev = (await sql<{ action: string }>(`SELECT action FROM energy_report_events WHERE revision_id=$1 AND action IN ('approved','changes_requested')`, [rv])).rows;
    expect(ev).toHaveLength(1);
  });

  it('concurrent new revisions of an issued report: exactly one open revision is created', async () => {
    const { rid, rv } = await approved('2026-07-01', '2026-08-01');
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/issue`, { as: U.energyMgr })).status).toBe(200);
    const rs = await Promise.all([0, 1, 2, 3].map((i) => inst(i).req('POST', `/v1/energy/reports/${rid}/revisions`, { as: U.energyMgr, body: { reason: `Concurrent correction attempt ${i}.` } })));
    expect(rs.map((r) => r.status).sort()).toEqual([201, 409, 409, 409]);
    expect((await sql<{ n: string }>(`SELECT count(*) AS n FROM energy_report_revisions WHERE report_id=$1 AND state NOT IN ('issued','superseded','withdrawn')`, [rid])).rows[0]!.n).toBe('1');
  });

  it('an acknowledgement racing the issue of a correction lands on the then-current revision or is refused', async () => {
    const { rid, rv } = await approved('2026-06-01', '2026-07-01');
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/issue`, { as: U.energyMgr })).status).toBe(200);
    const n = await h.req('POST', `/v1/energy/reports/${rid}/revisions`, { as: U.energyMgr, body: { reason: 'Correction raced by an acknowledgement.' } });
    const v2 = n.json.id;
    expect((await h.req('POST', `/v1/energy/report-revisions/${v2}/submit`, { as: U.energyMgr })).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/report-revisions/${v2}/decision`, { as: U.reviewer, body: { decision: 'approved' } })).status).toBe(200);
    const [iss, ack] = await Promise.all([
      h.req('POST', `/v1/energy/report-revisions/${v2}/issue`, { as: U.energyMgr }),
      h2.req('POST', `/v1/energy/report-revisions/${rv}/acknowledgements`, { as: U.harbour, body: { status: 'accepted' } }),
    ]);
    expect(iss.status).toBe(200);
    expect([201, 409]).toContain(ack.status);
    const acks = (await sql('SELECT revision_id, acknowledged_at FROM report_acknowledgements WHERE revision_id=$1', [rv])).rows;
    if (ack.status === 201) {
      // Accepted only if it committed while revision 1 was still the issued one.
      const sup = (await sql<{ superseded_at: Date }>('SELECT superseded_at FROM energy_report_revisions WHERE id=$1', [rv])).rows[0]!.superseded_at;
      expect(acks).toHaveLength(1);
      expect(new Date(acks[0]!.acknowledged_at as string).getTime()).toBeLessThanOrEqual(new Date(sup).getTime());
    } else expect(acks).toHaveLength(0);
    expect((await sql<{ n: string }>(`SELECT count(*) AS n FROM energy_report_revisions WHERE report_id=$1 AND state='issued'`, [rid])).rows[0]!.n).toBe('1');
  });
});
