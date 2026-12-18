import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('organisation onboarding and administration', () => {
  it('platform admin onboards an organisation; its first admin accepts and can only administer it', async () => {
    const plan = (await h.req('GET', '/v1/plans')).json.data[0].id;
    expect((await h.req('POST', '/v1/tenants', { as: U.orgAdmin, body: { id: 'ten_spice_isle', name: 'Spice Isle Logistics (fictional)', kind: 'fleet', planId: plan, products: ['operations'], adminEmail: 'boss@example.invalid' } })).status).toBe(403);
    const t = await h.req('POST', '/v1/tenants', { as: U.admin, body: { id: 'ten_spice_isle', name: 'Spice Isle Logistics (fictional)', kind: 'fleet', planId: plan, products: ['operations', 'driver'], adminEmail: 'boss@example.invalid' } });
    expect(t.status).toBe(201);
    expect((await h.req('POST', '/v1/tenants', { as: U.admin, body: { id: 'ten_spice_isle', name: 'Again', kind: 'fleet', planId: plan, products: ['operations'], adminEmail: 'x@example.invalid' } })).status).toBe(409);
    const acc = await h.req('POST', '/v1/invitations/accept', { body: { token: t.json.adminInvitation.token, displayName: 'Spice Isle Admin' } });
    expect(acc.status).toBe(201);
    const boss = { headers: { authorization: `Bearer ${acc.json.token}` } };
    const dep = await h.req('POST', '/v1/departments', { ...boss, body: { tenantId: 'ten_spice_isle', name: 'Deliveries', budgetMinor: 500000 } });
    expect(dep.status).toBe(201);
    // Cannot create departments or invite in another organisation.
    expect((await h.req('POST', '/v1/departments', { ...boss, body: { tenantId: 'ten_gog', name: 'Hijack' } })).status).toBe(403);
    expect((await h.req('POST', '/v1/invitations', { ...boss, body: { tenantId: 'ten_gog', email: 'x@example.invalid', role: 'fleet_driver' } })).status).toBe(403);
    // Can invite a driver into its own organisation, but never a platform role.
    expect((await h.req('POST', '/v1/invitations', { ...boss, body: { tenantId: 'ten_spice_isle', email: 'van1@example.invalid', role: 'fleet_driver' } })).status).toBe(201);
    expect((await h.req('POST', '/v1/invitations', { ...boss, body: { tenantId: 'ten_spice_isle', email: 'van2@example.invalid', role: 'platform_admin' } })).status).toBe(403);
    const audit = (await h.deps.db.sys((q) => q.query<{ action: string }>(`SELECT action FROM audit_events WHERE tenant_id='ten_spice_isle' ORDER BY id`))).rows.map((r) => r.action);
    expect(audit).toEqual(expect.arrayContaining(['tenant.onboarded', 'user.invitation.accepted', 'department.created', 'user.invited']));
  });
});
