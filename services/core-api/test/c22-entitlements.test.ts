// Phase C.2.2B: licensing enforced at every authoritative mutation (COMM-01, COMM-02, COMM-03, C2-LIC-01, C2-LIC-02,
// C2-LIC-03). Each case reproduces the C.1/C.2 runner finding through the API in ENFORCE mode on a fresh synthetic
// customer, then checks the refusal, the concurrency boundary, the alternative route and that existing records
// and access survive. SYNTHETIC organisations only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness({ ENTITLEMENT_MODE: 'enforce' }); });
afterAll(async () => { await h.close(); });

const sys = (sql: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, p)).then((r) => r.rows);
const owners = new Map<string, string>();

async function customer(id: string, kind: string, planId: string, products: string[]) {
  const email = `${id}.owner@example.invalid`;
  const org = await h.req('POST', '/v1/tenants', { as: U.admin, body: { id, name: `SYNTHETIC C.2.2 ${kind}`, kind, territory: 'GD', planId, products, adminEmail: email } });
  expect(org.status, JSON.stringify(org.json)).toBe(201);
  expect((await h.req('POST', '/v1/invitations/accept', { body: { token: org.json.adminInvitation.token, displayName: 'SYNTHETIC owner' } })).status).toBe(201);
  owners.set(id, email);
}
const subscribe = (tenantId: string, planId: string, limits: Record<string, number>, bundle: string[] = []) =>
  h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId, planId, bundle, billingPeriod: 'annual', limits, reason: 'SYNTHETIC C.2.2 licence test' } })
    .then((r) => { expect(r.status, JSON.stringify(r.json)).toBe(201); return r; });
const site = (tenantId: string, i: number, access: 'public' | 'restricted' = 'public') => ({
  tenantId, id: `c22-${tenantId.slice(8).replace(/_/g, '-')}-site-${i}`, network: 'C22', name: `SYNTHETIC site ${i}`, address: 'Synthetic address', parish: 'St. George',
  lat: 12.05, lng: -61.75, access, hours: '24/7', amenities: [],
});
const charger = (i: number) => ({ ocppId: `C22-SYN-${i}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`, protocol: 'sim', connectors: [{ standard: 'Type 2', powerKw: 22, mode: 'AC' }] });
const energySite = (tenantId: string, id: string) => ({ tenantId, id, portfolio: 'SYNTHETIC', name: `SYNTHETIC ${id}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 50 });
const device = (i: number) => ({ kind: 'inverter', manufacturer: 'Synthetic', model: 'SYN-50', serial: `C22-SYN-INV-${i}-${Math.random().toString(36).slice(2, 8)}`, ratedKw: 50 });
async function invite(tenantId: string, email: string, role: string) {
  const inv = await h.req('POST', '/v1/invitations', { as: owners.get(tenantId)!, body: { tenantId, email, role } });
  expect(inv.status, JSON.stringify(inv.json)).toBe(201);
  return h.req('POST', '/v1/invitations/accept', { body: { token: inv.json.token, displayName: 'SYNTHETIC person' } });
}

describe('C.2.2B charging network: sites and chargers (C2-LIC-01, C2-LIC-03)', () => {
  const NET = 'ten_c22_net';
  let operator = '';
  let sites: string[] = [];
  beforeAll(async () => {
    await customer(NET, 'cpo', 'cpo_per_charger', ['operations']);
    await subscribe(NET, 'cpo_per_charger', { site: 3, charger: 4, user: 5 });
    operator = 'c22.net.operator@example.invalid';
    expect((await invite(NET, operator, 'charge_operator')).status).toBe(201);
  });

  it('REPRODUCED and fixed: a site beyond the licence is refused (409); concurrent attempts cannot exceed it', async () => {
    for (let i = 0; i < 2; i++) { const r = await h.req('POST', '/v1/sites', { as: operator, body: site(NET, i) }); expect(r.status, JSON.stringify(r.json)).toBe(201); sites.push(r.json.id); }
    const race = await Promise.all([2, 3, 4].map((i) => h.req('POST', '/v1/sites', { as: operator, body: site(NET, i) })));
    expect(race.map((r) => r.status).sort()).toEqual([201, 409, 409]);
    sites.push(race.find((r) => r.status === 201)!.json.id);
    const sixth = await h.req('POST', '/v1/sites', { as: operator, body: site(NET, 9) });
    expect(sixth.status).toBe(409);
    expect(sixth.json.error.message).toMatch(/licensed limit reached \(3 of 3\)/);
    expect((await sys(`SELECT count(*)::int n FROM sites WHERE tenant_id=$1`, [NET]))[0].n).toBe(3);
  });

  it('REPRODUCED and fixed: after a change to a fleet-only plan, a new PUBLIC-network charger is refused (403) and nothing existing changes', async () => {
    const first = await h.req('POST', `/v1/sites/${sites[0]}/chargers`, { as: operator, body: charger(1) });
    expect(first.status).toBe(201);
    await subscribe(NET, 'fleet_per_vehicle', { site: 10, charger: 20, vehicle: 20, user: 20 });
    const r = await h.req('POST', `/v1/sites/${sites[0]}/chargers`, { as: operator, body: charger(2) });
    expect(r.status).toBe(403);
    expect(r.json.error.message).toMatch(/does not include the product or feature this needs \(ops\.charging_network\)/);
    expect((await h.req('POST', '/v1/sites', { as: operator, body: site(NET, 20) })).status).toBe(403); // public site
    // Existing chargers, sites and their history remain readable and in service.
    const list = await h.req('GET', '/v1/chargers', { as: operator });
    expect(list.status).toBe(200);
    expect(list.json.data.map((c: any) => c.id)).toContain(first.json.id);
  });

  it('a private fleet depot (restricted site) and its chargers are licensed by the fleet product', async () => {
    const depot = await h.req('POST', '/v1/sites', { as: operator, body: site(NET, 30, 'restricted') });
    expect(depot.status, JSON.stringify(depot.json)).toBe(201);
    expect((await h.req('POST', `/v1/sites/${depot.json.id}/chargers`, { as: operator, body: charger(3) })).status).toBe(201);
  });
});

describe('C.2.2B Energy: product right and asset quantity (COMM-03, COMM-01)', () => {
  const EN = 'ten_c22_energy';
  let manager = '';
  beforeAll(async () => {
    await customer(EN, 'energy_client', 'energy_per_site', ['energy']);
    await subscribe(EN, 'energy_per_site', { site: 2, asset: 3, user: 5 });
    manager = 'c22.energy.manager@example.invalid';
    expect((await invite(EN, manager, 'energy_manager')).status).toBe(201);
  });

  it('REPRODUCED and fixed: the 4th asset is refused when 3 are licensed; concurrent registrations cannot exceed it', async () => {
    expect((await h.req('POST', '/v1/energy/sites', { as: manager, body: energySite(EN, 'esite_c22_a') })).status).toBe(201);
    expect((await h.req('POST', '/v1/energy/sites/esite_c22_a/devices', { as: manager, body: device(1) })).status).toBe(201);
    const race = await Promise.all([2, 3, 4].map((i) => h.req('POST', '/v1/energy/sites/esite_c22_a/devices', { as: manager, body: device(i) })));
    expect(race.map((r) => r.status).sort()).toEqual([201, 201, 409]);
    const extra = await h.req('POST', '/v1/energy/sites/esite_c22_a/devices', { as: manager, body: device(9) });
    expect(extra.status).toBe(409);
    expect((await sys(`SELECT count(*)::int n FROM energy_devices WHERE tenant_id=$1`, [EN]))[0].n).toBe(3);
  });

  it('REPRODUCED and fixed: under a fleet-only plan with spare site units, a new Energy site is refused (403); existing sites stay', async () => {
    await subscribe(EN, 'fleet_per_vehicle', { site: 10, asset: 10, user: 10 });
    const r = await h.req('POST', '/v1/energy/sites', { as: manager, body: energySite(EN, 'esite_c22_b') });
    expect(r.status).toBe(403);
    expect(r.json.error.message).toMatch(/energy\.monitoring/);
    expect((await h.req('GET', '/v1/energy/sites/esite_c22_a', { as: manager })).status).toBe(200);
  });
});

describe('C.2.2B licensed users (COMM-02, C2-LIC-02)', () => {
  const ORG = 'ten_c22_users';
  beforeAll(async () => {
    await customer(ORG, 'cpo', 'cpo_per_charger', ['operations']);
    await subscribe(ORG, 'cpo_per_charger', { site: 5, charger: 10, user: 2 }); // the owner already holds one seat
  });

  it('REPRODUCED and fixed: a distinct person over the seat limit cannot accept; an extra role for an existing member is not a new seat', async () => {
    expect((await invite(ORG, 'c22.user.one@example.invalid', 'charge_operator')).status).toBe(201); // seat 2 of 2
    const over = await invite(ORG, 'c22.user.two@example.invalid', 'site_owner');
    expect(over.status).toBe(409);
    expect(over.json.error.message).toMatch(/cannot add a user: licensed limit reached \(2 of 2\)/);
    expect((await sys(`SELECT count(*)::int n FROM users WHERE email='c22.user.two@example.invalid'`))[0].n).toBe(0); // nothing half-created
    expect((await invite(ORG, 'c22.user.one@example.invalid', 'site_owner')).status).toBe(201); // same person, second role
    expect((await sys(`SELECT count(DISTINCT user_id)::int n FROM memberships WHERE tenant_id=$1`, [ORG]))[0].n).toBe(2);
  });

  it('the membership-grant route obeys the same seat rule; existing members keep their access', async () => {
    const [outsider] = await sys(`SELECT id FROM users WHERE email=$1`, [U.greenOp]);
    const r = await h.req('POST', '/v1/memberships', { as: owners.get(ORG)!, body: { userId: outsider.id, tenantId: ORG, role: 'charge_operator' } });
    expect([403, 409]).toContain(r.status);
    expect((await sys(`SELECT count(*)::int n FROM memberships WHERE tenant_id=$1 AND user_id=$2`, [ORG, outsider.id]))[0].n).toBe(0);
    expect((await h.req('GET', '/v1/me', { as: 'c22.user.one@example.invalid' })).status).toBe(200);
  });

  it('consumer drivers are not licensed seats; internal organisations are unlimited', async () => {
    const [pub] = await sys(`SELECT kind, billing_class FROM tenants WHERE id='ten_public'`);
    expect(pub.kind).toBe('consumer');
    const { decideEntitlement } = await import('../src/modules/saas');
    const d = await h.deps.db.sys((q) => decideEntitlement(q, 'ten_public', 'user', new Date(), 14));
    expect(d).toMatchObject({ allowed: true });
  });
});
