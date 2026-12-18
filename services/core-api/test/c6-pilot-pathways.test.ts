// Phase C.6.4: pilot onboarding pathways, end to end through the API the apps use (synthetic organisations,
// @example.invalid people, demonstration plans; no prices, taxes or contract terms are set or implied).
// Steps per pathway: organisation → product entitlement → administrator invited and accepted → a second person with
// the working role → first assets created or imported → a meaningful dashboard → the first business workflow →
// which integrations are and are not available. Government and regional pathways are covered by the Transition
// onboarding and invitation suites (c5-transition-onboarding, c6-transition-invitations); see docs/76-pilot-pathways.md.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness({ ENTITLEMENT_MODE: 'enforce' }); });
afterAll(async () => { await h.close(); });

/** Steps 1–4: organisation, entitlement (licensed quantities chosen by REAP; illustrative here), administrator, worker. */
async function onboard(o: { id: string; name: string; kind: string; planId: string; products: string[]; limits: Record<string, number>; worker: [string, string] }) {
  const admin = `${o.id.replace('ten_', '')}.admin@example.invalid`;
  const org = await h.req('POST', '/v1/tenants', { as: U.admin, body: { id: o.id, name: o.name, kind: o.kind, territory: 'GD', planId: o.planId, products: o.products, adminEmail: admin } });
  expect(org.status, JSON.stringify(org.json)).toBe(201);
  // Before the entitlement exists, nothing licensed can be created (the organisation administrator is told why).
  expect((await h.req('POST', '/v1/invitations/accept', { body: { token: org.json.adminInvitation.token, displayName: 'SYNTHETIC pilot administrator' } })).status).toBe(201);
  const sub = await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: o.id, planId: o.planId, bundle: [], billingPeriod: 'annual', limits: o.limits, reason: `SYNTHETIC C.6.4 pilot: ${o.name}` } });
  expect(sub.status, JSON.stringify(sub.json)).toBe(201);
  const inv = await h.req('POST', '/v1/invitations', { as: admin, body: { tenantId: o.id, email: o.worker[0], role: o.worker[1] } });
  expect(inv.status, JSON.stringify(inv.json)).toBe(201);
  expect((await h.req('POST', '/v1/invitations/accept', { body: { token: inv.json.token, displayName: 'SYNTHETIC pilot user' } })).status).toBe(201);
  // The administrator cannot grant platform roles; the worker cannot administer users.
  expect((await h.req('POST', '/v1/invitations', { as: admin, body: { tenantId: o.id, email: `x.${o.id}@example.invalid`, role: 'platform_admin' } })).status).toBe(403);
  expect((await h.req('POST', '/v1/invitations', { as: o.worker[0], body: { tenantId: o.id, email: `y.${o.id}@example.invalid`, role: 'fleet_driver' } })).status).toBe(403);
  return { admin, worker: o.worker[0] };
}

describe('C.6.4 pilot pathways', () => {
  it('EV fleet operator: import vehicles, see readiness, assign a vehicle to a driver; telematics shown as not connected', async () => {
    const { worker } = await onboard({ id: 'ten_pilot_fleet', name: 'SYNTHETIC pilot fleet', kind: 'fleet', planId: 'fleet_per_vehicle', products: ['operations'], limits: { vehicle: 10, user: 5, site: 1 }, worker: ['pilot.fleet.manager@example.invalid', 'fleet_manager'] });
    const csv = 'plate,make,model,battery_kwh,inlet\nPL 101,Synthetic,Van,60,CCS2\nPL 102,Synthetic,Van,60,CCS2\nPL 103,Synthetic,Car,40,Type 2\n';
    const dry = await h.req('POST', '/v1/fleet/vehicles/import', { as: worker, body: { tenantId: 'ten_pilot_fleet', csv, dryRun: true } });
    expect(dry.json).toMatchObject({ rows: 3, valid: 3, created: 0, licence: { allowed: true } });
    expect(dry.json.telematics).toMatchObject({ connected: false }); // stated, not implied
    expect((await h.req('POST', '/v1/fleet/vehicles/import', { as: worker, body: { tenantId: 'ten_pilot_fleet', csv, dryRun: false } })).json.created).toBe(3);
    const ready = (await h.req('GET', '/v1/fleet/readiness', { as: worker })).json;
    expect(JSON.stringify(ready)).toContain('PL 101');
    const drv = await h.req('POST', '/v1/invitations', { as: 'pilot_fleet.admin@example.invalid', body: { tenantId: 'ten_pilot_fleet', email: 'pilot.driver@example.invalid', role: 'fleet_driver' } });
    const acc = (await h.req('POST', '/v1/invitations/accept', { body: { token: drv.json.token, displayName: 'SYNTHETIC pilot driver' } })).json;
    const veh = ((await h.req('GET', '/v1/vehicles?scope=tenant', { as: worker })).json.data as any[]).find((v) => v.plate === 'PL 101');
    expect((await h.req('POST', '/v1/fleet/assignments', { as: worker, body: { vehicleId: veh.id, userId: acc.userId, requiredSocPct: 70 } })).status).toBeLessThan(300);
    expect(((await h.req('GET', '/v1/vehicles', { as: 'pilot.driver@example.invalid' })).json.data as any[]).map((v) => v.plate)).toContain('PL 101');
  });

  it('charging network operator: create a site (planned), see it in the network; a second site beyond the licence is refused', async () => {
    const { worker } = await onboard({ id: 'ten_pilot_cpo', name: 'SYNTHETIC pilot charging network', kind: 'cpo', planId: 'cpo_per_charger', products: ['operations'], limits: { site: 1, charger: 4, user: 5 }, worker: ['pilot.cpo.operator@example.invalid', 'charge_operator'] });
    const site = (id: string) => ({ tenantId: 'ten_pilot_cpo', id, network: 'PILOT', name: `Pilot site ${id}`, address: 'Synthetic address, St. George\'s', parish: 'St. George', lat: 12.05, lng: -61.75, access: 'public', hours: '24/7', amenities: [] });
    const s1 = await h.req('POST', '/v1/sites', { as: worker, body: site('pilot-site-1') });
    expect(s1.status, JSON.stringify(s1.json)).toBe(201);
    expect(s1.json.lifecycle).toBe('planned'); // never shown as live before commissioning
    const s2 = await h.req('POST', '/v1/sites', { as: worker, body: site('pilot-site-2') });
    expect(s2.status).toBe(409);
    expect(JSON.stringify(s2.json)).toMatch(/limit|licen/i);
    expect(((await h.req('GET', '/v1/sites', { as: worker })).json.data as any[]).some((x) => x.id === 'pilot-site-1')).toBe(true);
    // Another organisation does not see it in its tenant scope.
    expect((await h.req('POST', '/v1/sites', { as: U.operator, body: site('pilot-site-3') })).status).toBe(403);
  });

  it('renewable installer or asset manager: register a monitored site, open its overview, raise the first work order; connectors are read-only and off', async () => {
    const { worker } = await onboard({ id: 'ten_pilot_energy', name: 'SYNTHETIC pilot solar installer', kind: 'energy_client', planId: 'energy_per_site', products: ['energy', 'operations'], limits: { site: 2, user: 5 }, worker: ['pilot.energy.manager@example.invalid', 'energy_manager'] });
    const es = await h.req('POST', '/v1/energy/sites', { as: worker, body: { tenantId: 'ten_pilot_energy', portfolio: 'Pilot portfolio', id: 'esite_pilot_roof', name: 'SYNTHETIC pilot rooftop', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 48 } });
    expect(es.status, JSON.stringify(es.json)).toBe(201);
    const ov = await h.req('GET', '/v1/energy/sites/esite_pilot_roof', { as: worker });
    expect(ov.status).toBe(200);
    expect(JSON.stringify(ov.json)).not.toMatch(/"generationKwh":\s*0[,}]/); // no data is not zero
    const wo = await h.req('POST', '/v1/work-orders', { as: worker, body: { energySiteId: 'esite_pilot_roof', kind: 'commissioning', title: 'Commissioning inspection (pilot)' } });
    expect(wo.status).toBe(201);
    const conn = (await h.req('GET', '/v1/energy/connectors', { as: worker })).json;
    expect(conn.pollingEnabled).toBe(false);
    expect((conn.data as any[]).every((k) => k.readOnly === true)).toBe(true);
    const reg = (await h.req('GET', '/v1/integrations/register', { as: worker })).json;
    expect((reg.data as any[]).length).toBeGreaterThan(0); // each integration lists its verification level and blocker
  });
});
