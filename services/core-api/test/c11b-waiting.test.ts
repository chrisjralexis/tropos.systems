// C.11B: "waiting for you" names what only this person can answer, and nothing else. Synthetic people and facilities.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { approveReport, harness, U } from './helpers';
import { describedAnswers } from './openapi';

let h: Awaited<ReturnType<typeof harness>>;
const SITE = 'esite_harbour_cold', SM = 'service.manager@example.invalid';
const ok = async (as: string, path: string, body?: unknown) => { const r = await h.req('POST', path, { as, body }); expect(r.status, `${path} ${JSON.stringify(r.json).slice(0, 200)}`).toBeLessThan(300); return r.json; };
/** Who has no access to energy data is refused, as everywhere in Energy. */
const OUTSIDE = [U.driver, U.admin];
const waits = async (as: string) => { const r = await h.req('GET', '/v1/energy/waiting', { as }); expect(r.status, as).toBe(OUTSIDE.includes(as) ? 403 : 200); return (r.json.data ?? []) as { kind: string; id: string; siteId: string; title: string }[]; };
const of = async (as: string, kind: string) => (await waits(as)).filter((x) => x.kind === kind);
beforeAll(async () => { h = await harness(); describedAnswers(h, '/v1/energy/waiting'); });
afterAll(async () => { await h.close(); });

describe('waiting for you', () => {
  it('a request of a service company waits for the customer until it is answered', async () => {
    const now = h.deps.now().getTime(), before = (await of(U.harbour, 'approval')).length;
    const d = await ok(SM, '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: [SITE], activities: ['service_visit'], effectiveFrom: new Date(now).toISOString(), expiresAt: new Date(now + 9e8).toISOString() });
    expect((await of(U.harbour, 'approval')).map((x) => x.id)).toContain(d.id); expect((await of(U.harbour, 'approval')).find((x) => x.id === d.id)!.title).toMatch(/REAP/);
    for (const other of [SM, U.host, U.driver, U.admin, U.reviewer]) expect((await waits(other)).some((x) => x.id === d.id), other).toBe(other === U.reviewer && (await h.req('GET', '/v1/me', { as: other })).json.memberships.some((m: any) => m.tenantId === 'ten_harbour' && m.role === 'energy_manager'));
    await ok(U.harbour, `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' }); expect((await of(U.harbour, 'approval')).length).toBe(before);
  });
  it('an access that ends soon is named to both sides, until a longer one is asked for (Stage 6A)', async () => {
    const DAY = 864e5, t0 = h.deps.now().getTime(), real = h.deps.now;
    const access = async (from: number, to: number, activities = ['energy_audit']) => { const d = await ok(SM, '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: [SITE], activities, effectiveFrom: new Date(from).toISOString(), expiresAt: new Date(to).toISOString() }); return d.id as string; };
    const long = await access(t0, t0 + 90 * DAY), short = await access(t0, t0 + 8 * DAY, ['uav_inspection']), open = await access(t0, t0 + 8 * DAY, ['measurement']);
    for (const id of [long, short]) await ok(U.harbour, `/v1/service-delegations/${id}/decision`, { decision: 'approve' });
    const mine = async (as: string) => (await of(as, 'access_ending')).map((x) => x.id).filter((id) => [long, short, open].includes(id)).sort();
    try {
      for (const [days, expected] of [[0, []], [5.9, []], [6.1, [short]], [8.1, []], [75.9, []], [76.1, [long]], [90.1, []]] as [number, string[]][]) {
        h.deps.now = () => new Date(t0 + days * DAY);
        expect(await mine(U.harbour), `customer, day ${days}`).toEqual(expected); expect(await mine(SM), `service company, day ${days}`).toEqual(expected); expect(await mine(U.host), 'a stranger').toEqual([]);
      }
      h.deps.now = () => new Date(t0 + 80 * DAY);
      const said = (await of(U.harbour, 'access_ending')).find((x) => x.id === long)! as unknown as { siteName: string; title: string; since: string };
      expect(said.title).toMatch(/REAP/); expect(new Date(said.since).getTime()).toBe(t0 + 90 * DAY); expect(said.siteName).toMatch(/Harbour/);
      const other = await access(t0 + 80 * DAY, t0 + 200 * DAY, ['service_visit']); expect(await mine(U.harbour), 'one for other work changes nothing').toEqual([long]);
      const next = await access(t0 + 80 * DAY, t0 + 200 * DAY, ['energy_audit', 'inspection']); expect(await mine(U.harbour)).toEqual([]); expect(await mine(SM)).toEqual([]);
      await ok(U.harbour, `/v1/service-delegations/${next}/decision`, { decision: 'decline' }); expect(await mine(SM), 'declined: it ends after all').toEqual([long]); expect(other).toBeTruthy();
    } finally { h.deps.now = real; }
  });
  it('a report waits for the second person, never for the one who prepared it, and then for the customer', async () => {
    const r = await ok(U.energyMgr, `/v1/energy/sites/${SITE}/reports`, { kind: 'performance', from: '2026-07-01', to: '2026-08-01' }), rv = r.revisionId as string;
    expect(await of(U.reviewer, 'review')).toEqual([]); await ok(U.energyMgr, `/v1/energy/report-revisions/${rv}/submit`);
    expect((await of(U.reviewer, 'review')).map((x) => x.id)).toEqual([rv]); expect(await of(U.energyMgr, 'review')).toEqual([]); expect(await of(U.harbour, 'report')).toEqual([]);
    expect((await approveReport(h, rv, U.reviewer)).status).toBe(200); expect(await of(U.reviewer, 'review')).toEqual([]); await ok(U.energyMgr, `/v1/energy/report-revisions/${rv}/issue`);
    expect((await of(U.harbour, 'report')).map((x) => x.id)).toEqual([rv]); for (const other of [U.energyMgr, U.host, U.tech, U.admin]) expect(await of(other, 'report'), other).toEqual([]);
  });
  it('finished work waits for the customer; what another organisation has never appears; nobody without an account sees anything', async () => {
    const wo = await ok(U.energyMgr, '/v1/work-orders', { energySiteId: SITE, kind: 'preventive', title: 'SYNTHETIC waiting job' }), before = (await of(U.harbour, 'work')).map((x) => x.id); expect(before).not.toContain(wo.id);
    await h.deps.db.sys((q) => q.query(`UPDATE work_orders SET state='done', findings='SYNTHETIC', completed_at=now() WHERE id=$1`, [wo.id]));
    expect((await of(U.harbour, 'work')).map((x) => x.id).sort()).toEqual([...before, wo.id].sort()); expect((await waits(U.host)).some((x) => x.siteId === SITE)).toBe(false); expect(await waits(U.admin)).toEqual([]);
    await ok(U.harbour, `/v1/work-orders/${wo.id}/customer-acknowledgement`, { status: 'accepted' }); expect((await of(U.harbour, 'work')).map((x) => x.id)).toEqual(before);
    expect((await h.req('GET', '/v1/energy/waiting')).status).toBe(401);
  });
});
