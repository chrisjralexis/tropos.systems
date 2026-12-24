// C.11B: a customer leaves (docs/112 §4). A rehearsal with an invented customer: everything is ended with the functions that exist, the copy is made
// before the last access ends, nothing is deleted, and afterwards nobody of the customer or of the service company gets in.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error a script without types
import { checkCopy } from '../../../scripts/check-organisation-copy.mjs';
import { harness, U } from './helpers';
import { describedAnswers } from './openapi';

let h: Awaited<ReturnType<typeof harness>>;
const ORG = 'ten_harbour', SITE = 'esite_harbour_cold', PATH = `/v1/platform/organisations/${ORG}/offboarding`;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const ok = async (as: string, method: string, path: string, body?: unknown) => { const r = await h.req(method, path, { as, body }); expect(r.status, `${method} ${path} ${JSON.stringify(r.json).slice(0, 300)}`).toBeLessThan(300); return r.json; };
const state = async () => { const j = await ok(U.admin, 'GET', PATH); return { ...j, open: Object.fromEntries(j.toEnd.map((x: any) => [x.key, x.open])), stays: Object.fromEntries(j.kept.map((x: any) => [x.key, x.records])) }; };
beforeAll(async () => { h = await harness({ ORGANISATION_EXPORT: 'synthetic' }); describedAnswers(h, '/v1/platform/organisations'); });
afterAll(async () => { await h.close(); });

describe('a customer leaves', () => {
  it('only a platform administrator sees what is open; the answer holds numbers and no contents', async () => {
    for (const as of [U.harbour, U.energyMgr, U.orgAdmin, U.driver]) expect((await h.req('GET', PATH, { as })).status, as).toBe(403);
    expect((await h.req('GET', PATH)).status).toBe(401); expect((await h.req('GET', '/v1/platform/organisations/ten_nobody/offboarding', { as: U.admin })).status).toBe(404); expect((await h.req('GET', "/v1/platform/organisations/x'%20OR%201=1/offboarding", { as: U.admin })).status).toBe(400);
    const text = JSON.stringify(await state()); expect(text).not.toMatch(/@example\.invalid|cold store|SUN2000/);
  });

  it('the whole way: end what is open, make the copy, end access; the records stay as they were', async () => {
    // Something of each kind is open.
    const now = h.deps.now().getTime(), iso = (d: number) => new Date(now + d * 86_400_000).toISOString();
    const SM = 'service.manager@example.invalid', del = await ok(SM, 'POST', '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: ORG, energySiteIds: [SITE], activities: ['service_visit'], effectiveFrom: iso(-1), expiresAt: iso(60) });
    await ok(U.harbour, 'POST', `/v1/service-delegations/${del.id}/decision`, { decision: 'approve' });
    const wo = (await ok(U.energyMgr, 'POST', '/v1/work-orders', { energySiteId: SITE, kind: 'preventive', title: 'SYNTHETIC last job' })).id as string;
    await ok(U.admin, 'POST', '/v1/invitations', { tenantId: ORG, email: 'c11b.new@example.invalid', role: 'energy_owner' });
    const before = await state(); expect(before.open).toMatchObject({ delegations: expect.any(Number), invitations: 1 }); expect(before.open.delegations).toBeGreaterThan(0); expect(before.open.work).toBeGreaterThan(0); expect(before.open.members).toBeGreaterThan(0);
    expect(before.deletion).toEqual({ available: false, reason: expect.stringContaining('not decided') }); expect(before.copy.lastFinishedAt).toBeNull();

    await ok(U.harbour, 'POST', `/v1/service-delegations/${del.id}/revoke`, { reason: 'SYNTHETIC: the contract ends' });
    for (const w of await sys(`SELECT id, state FROM work_orders WHERE tenant_id=$1 AND state NOT IN ('done','cancelled')`, [ORG])) await ok(U.energyMgr, 'POST', `/v1/work-orders/${w.id}/state`, { state: 'cancelled' });
    const inv = (await ok(U.admin, 'GET', `/v1/invitations?tenantId=${ORG}`)).data.find((i: any) => i.email === 'c11b.new@example.invalid'); await ok(U.admin, 'POST', `/v1/invitations/${inv.id}/revoke`);

    // The copy comes before the last access ends: afterwards nobody could ask for it.
    const r = await h.app.request('/v1/organisation/export', { method: 'POST', headers: { authorization: `Bearer ${await h.token(U.harbour)}`, 'content-type': 'application/json' }, body: JSON.stringify({ organisationId: ORG }) });
    const { manifest, wrong } = checkCopy(Buffer.from(await r.arrayBuffer())); expect(wrong).toEqual([]); expect(manifest.complete).toBe(true); expect(manifest.lists.find((l: any) => l.name === 'workOrders').records).toBe(Number((await sys('SELECT count(*) n FROM work_orders WHERE tenant_id=$1', [ORG]))[0].n)); expect(wo).toBeTruthy();
    for (const m of await sys('SELECT user_id, role FROM memberships WHERE tenant_id=$1', [ORG])) await ok(U.admin, 'POST', '/v1/memberships/revoke', { tenantId: ORG, userId: m.user_id, role: m.role });

    const after = await state(); expect(after.open).toMatchObject({ invitations: 0, delegations: 0, work: 0, members: 0 }); expect(after.copy.lastFinishedAt).not.toBeNull();
    for (const k of ['energy', 'reports', 'documents', 'work', 'payments']) expect(after.stays[k], k).toBeGreaterThanOrEqual(before.stays[k]); expect(after.stays.energy).toBe(manifest.lists.find((l: any) => l.name === 'energy').records);
    expect(after.organisation.status).toBe('active'); // nothing about the organisation itself was changed
    expect((await h.req('GET', '/v1/energy/sites', { as: U.harbour })).status).toBe(401); // the open session ended at once
    for (const as of [U.harbour, U.energyMgr, U.tech]) { h.forget(as); const list = await h.req('GET', '/v1/energy/sites', { as }); expect((list.json.data ?? []).some((s: any) => s.id === SITE), as).toBe(false); expect([403, 404]).toContain((await h.req('GET', `/v1/energy/sites/${SITE}`, { as })).status); }
    expect((await h.req('POST', '/v1/organisation/export', { as: U.harbour, body: { organisationId: ORG } })).status).toBe(404);
    expect((await h.app.request('/v1/platform/organisations/ten_harbour', { method: 'DELETE', headers: { authorization: `Bearer ${await h.token(U.admin)}` } })).status).toBe(404); // there is no function that deletes
  });
});
