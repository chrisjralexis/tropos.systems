// C.9FE shared Field/Edge foundation (migration 0069): service delegations, asset references (QR labels) and acquisition
// source precedence. All organisations, people and equipment below are synthetic; no customer is contacted.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { delegationState } from '@tropos/shared';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const DAY = 86_400_000;
const at = (days: number) => new Date(h.deps.now().getTime() + days * DAY).toISOString();

const SVC = 'c9fe.service@example.invalid';       // service_manager, provider ten_reap
const FTECH = 'c9fe.tech@example.invalid';        // field_technician, provider ten_reap
const SUB = 'c9fe.sub@example.invalid';           // field_technician in another provider (ten_green)
const NOFIELD = 'c9fe.nofield@example.invalid';   // provider member without a field permission (charge operator)

async function propose(over: Record<string, unknown> = {}, as = SVC) {
  return h.req('POST', '/v1/service-delegations', { as, body: {
    providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: ['esite_harbour_cold'],
    activities: ['inspection', 'corrective_maintenance'], effectiveFrom: at(-1), expiresAt: at(30), reference: 'SYNTHETIC SLA-001', ...over } });
}
async function activeDelegation(over: Record<string, unknown> = {}) {
  const p = await propose(over);
  expect(p.status, JSON.stringify(p.json)).toBe(201);
  const d = await h.req('POST', `/v1/service-delegations/${p.json.id}/decision`, { as: U.harbour, body: { decision: 'approve' } });
  expect(d.status, JSON.stringify(d.json)).toBe(200);
  return p.json.id as string;
}
const refOf = async (deviceId: string) => (await sys('SELECT asset_ref FROM energy_devices WHERE id=$1', [deviceId]))[0].asset_ref as string;
const resolve = (ref: string, as: string) => h.req('GET', `/v1/assets/resolve?ref=${encodeURIComponent(ref)}`, { as });

beforeAll(async () => {
  h = await harness();
  for (const [id, email, tenant, role] of [
    ['usr_c9fe_svc', SVC, 'ten_reap', 'service_manager'], ['usr_c9fe_tech', FTECH, 'ten_reap', 'field_technician'],
    ['usr_c9fe_sub', SUB, 'ten_green', 'field_technician'], ['usr_c9fe_nofield', NOFIELD, 'ten_reap', 'charge_operator'],
  ]) {
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC C.9FE user',false)`, [id, email]);
    await sys('INSERT INTO memberships (user_id,tenant_id,role) VALUES ($1,$2,$3)', [id, tenant, role]);
  }
  const s = await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { id: 'esite_c9fe_other', tenantId: 'ten_harbour', portfolio: 'C9FE', name: 'SYNTHETIC C.9FE second installation', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 20 } });
  expect(s.status, JSON.stringify(s.json)).toBe(201);
  await sys(`INSERT INTO energy_devices (id, tenant_id, energy_site_id, kind, manufacturer, model, serial, adapter) VALUES ('edev_c9fe_other','ten_harbour','esite_c9fe_other','inverter','SYNTH','INV-20','C9FE-SN-1','none')`);
});
afterAll(async () => { await h.close(); });

describe('asset references', () => {
  it('every device has a well-formed, unique reference, also when inserted without one', async () => {
    const rows = await sys('SELECT asset_ref FROM energy_devices');
    expect(rows.length).toBeGreaterThan(10);
    for (const r of rows) expect(r.asset_ref).toMatch(/^TA-[0-9A-F]{16}$/);
    expect(new Set(rows.map((r: any) => r.asset_ref)).size).toBe(rows.length);
    await expect(sys(`UPDATE energy_devices SET asset_ref='not-a-ref' WHERE id='edev_c9fe_other'`)).rejects.toThrow();
  });

  it('the device list carries the reference', async () => {
    const r = await h.req('GET', '/v1/energy/devices?energySiteId=esite_harbour_cold', { as: U.harbour });
    expect(r.status).toBe(200);
    const inv3 = r.json.data.find((d: any) => d.id === 'edev_harbour_inv3');
    expect(inv3.assetRef).toBe(await refOf('edev_harbour_inv3'));
  });

  it('a member of the organisation resolves a label to the equipment passport', async () => {
    const ref = await refOf('edev_harbour_inv3');
    const r = await resolve(ref.toLowerCase(), U.harbour);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ assetRef: ref, deviceId: 'edev_harbour_inv3', tenantId: 'ten_harbour', energySiteId: 'esite_harbour_cold', access: 'organisation', delegationId: null, serial: 'SIM-SG-0503' });
  });

  it('a malformed label is a 400; an unknown one and a foreign one are the same 404', async () => {
    expect((await resolve('https://example.invalid/x', U.harbour)).status).toBe(400);
    const unknown = await resolve('TA-0000000000000000', U.harbour);
    const foreign = await resolve(await refOf('edev_coral_inv1'), U.harbour);
    expect(unknown.status).toBe(404);
    expect(foreign.status).toBe(404);
    expect(foreign.json.error.message).toBe(unknown.json.error.message);
  });

  it('a site-restricted member cannot resolve equipment at another installation of the same organisation', async () => {
    expect((await resolve(await refOf('edev_harbour_inv1'), U.tech)).status).toBe(200);
    expect((await resolve(await refOf('edev_c9fe_other'), U.tech)).status).toBe(404);
  });

  it('a provider field technician without a delegation sees nothing', async () => {
    expect((await resolve(await refOf('edev_harbour_inv3'), FTECH)).status).toBe(404);
  });

  it('reissuing a label stops the old one resolving; it needs energy.write and is cross-tenant safe', async () => {
    const old = await refOf('edev_harbour_inv2');
    expect((await h.req('POST', '/v1/energy/devices/edev_harbour_inv2/asset-ref/reissue', { as: U.tech })).status).toBe(403);
    expect((await h.req('POST', '/v1/energy/devices/edev_coral_inv1/asset-ref/reissue', { as: U.tech })).status).toBe(404);
    expect((await h.req('POST', '/v1/energy/devices/edev_harbour_inv2/asset-ref/reissue', { as: FTECH })).status).toBe(404);
    expect((await h.req('POST', '/v1/energy/devices/edev_harbour_inv2/asset-ref/reissue', { as: U.harbour })).status).toBe(403); // energy_owner: read-only
    const r = await h.req('POST', '/v1/energy/devices/edev_harbour_inv2/asset-ref/reissue', { as: U.energyMgr });
    expect(r.status).toBe(200);
    expect(r.json.assetRef).toMatch(/^TA-[0-9A-F]{16}$/);
    expect(r.json.assetRef).not.toBe(old);
    expect((await resolve(old, U.harbour)).status).toBe(404);
    expect((await resolve(r.json.assetRef, U.harbour)).status).toBe(200);
    expect((await sys(`SELECT count(*)::int AS n FROM audit_events WHERE action='energy.device.asset_ref_reissued' AND target_id='edev_harbour_inv2'`))[0].n).toBe(1);
  });
});

describe('service delegations', () => {
  it('a provider proposes; only the provider manager may; the customer sees it as proposed', async () => {
    expect((await propose({}, FTECH)).status).toBe(403);
    expect((await propose({}, U.harbour)).status).toBe(403); // customer cannot propose on the provider's behalf
    const p = await propose();
    expect(p.status).toBe(201);
    const list = await h.req('GET', '/v1/service-delegations', { as: U.harbour });
    expect(list.status).toBe(200);
    expect(list.json.data.find((d: any) => d.id === p.json.id)).toMatchObject({ status: 'proposed', state: 'proposed', providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour' });
    // Not in force yet: the technician still sees nothing.
    expect((await resolve(await refOf('edev_harbour_inv3'), FTECH)).status).toBe(404);
  });

  it('validation: other organisation sites, same organisation, period limits, unknown activity', async () => {
    expect((await propose({ energySiteIds: ['esite_coral_resort'] })).status).toBe(422);
    expect((await propose({ energySiteIds: ['esite_does_not_exist'] })).status).toBe(422);
    expect((await propose({ customerTenantId: 'ten_reap', energySiteIds: ['esite_reap_office'] })).status).toBe(422);
    expect((await propose({ expiresAt: at(-2) })).status).toBe(422);
    expect((await propose({ effectiveFrom: at(0), expiresAt: at(3 * 366 + 10) })).status).toBe(422);
    expect((await propose({ activities: ['equipment_control'] })).status).toBe(400);
  });

  it('only the customer decides; a provider cannot approve its own proposal', async () => {
    const p = await propose();
    expect((await h.req('POST', `/v1/service-delegations/${p.json.id}/decision`, { as: SVC, body: { decision: 'approve' } })).status).toBe(403);
    expect((await h.req('POST', `/v1/service-delegations/${p.json.id}/decision`, { as: FTECH, body: { decision: 'approve' } })).status).toBe(404);
    expect((await h.req('POST', `/v1/service-delegations/${p.json.id}/decision`, { as: U.orgAdmin, body: { decision: 'approve' } })).status).toBe(404); // another organisation
    // The REAP asset manager is energy_manager in both REAP and Harbour: holding the customer permission is not enough.
    const self = await h.req('POST', `/v1/service-delegations/${p.json.id}/decision`, { as: U.energyMgr, body: { decision: 'approve' } });
    expect(self.status).toBe(403);
    expect(self.json.error.message).toMatch(/member of the provider/);
    const ok = await h.req('POST', `/v1/service-delegations/${p.json.id}/decision`, { as: U.harbour, body: { decision: 'decline', note: 'SYNTHETIC not now' } });
    expect(ok.json).toEqual({ id: p.json.id, status: 'declined' });
    expect((await h.req('POST', `/v1/service-delegations/${p.json.id}/decision`, { as: U.harbour, body: { decision: 'approve' } })).status).toBe(409);
  });

  it('an active delegation lets the provider technician resolve equipment at the delegated installation only, audited', async () => {
    const id = await activeDelegation();
    const r = await resolve(await refOf('edev_harbour_inv3'), FTECH);
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ access: 'delegation', delegationId: id, deviceId: 'edev_harbour_inv3' });
    expect((await resolve(await refOf('edev_c9fe_other'), FTECH)).status).toBe(404);       // site outside the delegation
    expect((await resolve(await refOf('edev_harbour_inv3'), SUB)).status).toBe(404);        // a different provider
    expect((await resolve(await refOf('edev_harbour_inv3'), NOFIELD)).status).toBe(404);    // provider member without a field role
    expect((await resolve(await refOf('edev_reap_inv'), U.harbour)).status).toBe(404);      // delegation is one-way
    const a = await sys(`SELECT tenant_id, actor_user_id FROM audit_events WHERE action='field.asset.resolved_under_delegation' AND target_id='edev_harbour_inv3'`);
    expect(a.length).toBeGreaterThan(0);
    expect(a[0].tenant_id).toBe('ten_harbour');
    // The delegation grants no organisation membership: device lists, reissue and settings stay closed.
    expect((await h.req('GET', '/v1/energy/devices?energySiteId=esite_harbour_cold', { as: FTECH })).json.data ?? []).toEqual([]);
    expect((await h.req('POST', '/v1/energy/devices/edev_harbour_inv3/asset-ref/reissue', { as: FTECH })).status).toBe(404);
    await h.req('POST', `/v1/service-delegations/${id}/revoke`, { as: U.harbour, body: { reason: 'SYNTHETIC test cleanup' } });
  });

  it('revocation by either side ends access immediately and cannot be undone', async () => {
    const id = await activeDelegation();
    expect((await resolve(await refOf('edev_harbour_inv3'), FTECH)).status).toBe(200);
    expect((await h.req('POST', `/v1/service-delegations/${id}/revoke`, { as: FTECH, body: { reason: 'SYNTHETIC reason' } })).status).toBe(404);
    expect((await h.req('POST', `/v1/service-delegations/${id}/revoke`, { as: SVC, body: { reason: 'no' } })).status).toBe(400);
    const r = await h.req('POST', `/v1/service-delegations/${id}/revoke`, { as: SVC, body: { reason: 'SYNTHETIC contract ended' } });
    expect(r.json).toEqual({ id, status: 'revoked' });
    expect((await resolve(await refOf('edev_harbour_inv3'), FTECH)).status).toBe(404);
    expect((await h.req('POST', `/v1/service-delegations/${id}/revoke`, { as: U.harbour, body: { reason: 'SYNTHETIC again' } })).status).toBe(409);
    expect((await h.req('POST', `/v1/service-delegations/${id}/decision`, { as: U.harbour, body: { decision: 'approve' } })).status).toBe(409);
  });

  it('expiry is derived: access ends at expiresAt and an expired proposal cannot be approved', async () => {
    const id = await activeDelegation({ expiresAt: at(2) });
    const stale = await propose({ expiresAt: at(1) });
    expect((await resolve(await refOf('edev_harbour_inv3'), FTECH)).status).toBe(200);
    h.advance(3 * DAY);
    try {
      expect((await resolve(await refOf('edev_harbour_inv3'), FTECH)).status).toBe(404);
      const list = await h.req('GET', '/v1/service-delegations', { as: SVC });
      expect(list.json.data.find((d: any) => d.id === id)).toMatchObject({ status: 'active', state: 'expired' });
      expect((await h.req('POST', `/v1/service-delegations/${stale.json.id}/decision`, { as: U.harbour, body: { decision: 'approve' } })).status).toBe(409);
    } finally { h.advance(-3 * DAY); }
    await h.req('POST', `/v1/service-delegations/${id}/revoke`, { as: U.harbour, body: { reason: 'SYNTHETIC test cleanup' } });
  });

  it('a scheduled delegation is not yet in force', async () => {
    const id = await activeDelegation({ effectiveFrom: at(5), expiresAt: at(10) });
    expect((await resolve(await refOf('edev_harbour_inv3'), FTECH)).status).toBe(404);
    const list = await h.req('GET', '/v1/service-delegations', { as: U.harbour });
    expect(list.json.data.find((d: any) => d.id === id).state).toBe('scheduled');
    expect(delegationState({ status: 'active', effectiveFrom: at(5), expiresAt: at(10) }, h.deps.now())).toBe('scheduled');
    await h.req('POST', `/v1/service-delegations/${id}/revoke`, { as: U.harbour, body: { reason: 'SYNTHETIC test cleanup' } });
  });

  it('the list is cross-tenant safe and needs a delegation permission', async () => {
    expect((await h.req('GET', '/v1/service-delegations', { as: FTECH })).status).toBe(403);
    const other = await h.req('GET', '/v1/service-delegations', { as: U.orgAdmin }); // ten_gog admin: neither party
    expect(other.status).toBe(200);
    expect(other.json.data).toEqual([]);
  });

  it('the database refuses deletion, scope changes, rewriting a decision and inserts that skip the proposal', async () => {
    const id = await activeDelegation();
    await expect(sys('DELETE FROM service_delegations WHERE id=$1', [id])).rejects.toThrow();
    await expect(sys(`UPDATE service_delegations SET energy_site_ids=ARRAY['esite_harbour_cold','esite_c9fe_other'] WHERE id=$1`, [id])).rejects.toThrow();
    await expect(sys(`UPDATE service_delegations SET expires_at=expires_at + interval '1 day' WHERE id=$1`, [id])).rejects.toThrow();
    await expect(sys(`UPDATE service_delegations SET decided_by='usr_energymgr' WHERE id=$1`, [id])).rejects.toThrow();
    await expect(sys(`UPDATE service_delegations SET status='proposed' WHERE id=$1`, [id])).rejects.toThrow();
    await expect(sys(`INSERT INTO service_delegations (id, provider_tenant_id, customer_tenant_id, energy_site_ids, activities, effective_from, expires_at, status, requested_by, requested_at)
      VALUES ('sdl_c9fe_direct','ten_reap','ten_harbour',ARRAY['esite_harbour_cold'],ARRAY['inspection'],now(),now()+interval '1 day','active','usr_c9fe_svc',now())`)).rejects.toThrow();
    await h.req('POST', `/v1/service-delegations/${id}/revoke`, { as: U.harbour, body: { reason: 'SYNTHETIC test cleanup' } });
  });
});

describe('source precedence', () => {
  it('defaults apply until set; an installation override beats the organisation default', async () => {
    const g0 = await h.req('GET', '/v1/energy/source-precedence?tenantId=ten_harbour&energySiteId=esite_harbour_cold', { as: U.harbour });
    expect(g0.status).toBe(200);
    expect(g0.json.data).toHaveLength(7);
    expect(g0.json.data.every((r: any) => r.origin === 'default')).toBe(true);
    const org = await h.req('POST', '/v1/energy/source-precedence', { as: U.energyMgr, body: { tenantId: 'ten_harbour', parameter: 'export_energy', sources: ['revenue_meter', 'manufacturer_cloud'] } });
    expect(org.status, JSON.stringify(org.json)).toBe(200);
    const site = await h.req('POST', '/v1/energy/source-precedence', { as: U.energyMgr, body: { tenantId: 'ten_harbour', energySiteId: 'esite_harbour_cold', parameter: 'export_energy', sources: ['edge', 'revenue_meter'] } });
    expect(site.status).toBe(200);
    const again = await h.req('POST', '/v1/energy/source-precedence', { as: U.energyMgr, body: { tenantId: 'ten_harbour', energySiteId: 'esite_harbour_cold', parameter: 'export_energy', sources: ['revenue_meter', 'edge'] } });
    expect(again.status).toBe(200);
    const g1 = await h.req('GET', '/v1/energy/source-precedence?tenantId=ten_harbour&energySiteId=esite_harbour_cold', { as: U.harbour });
    expect(g1.json.data.find((r: any) => r.parameter === 'export_energy')).toMatchObject({ sources: ['revenue_meter', 'edge'], origin: 'installation' });
    const g2 = await h.req('GET', '/v1/energy/source-precedence?tenantId=ten_harbour&energySiteId=esite_c9fe_other', { as: U.harbour });
    expect(g2.json.data.find((r: any) => r.parameter === 'export_energy')).toMatchObject({ sources: ['revenue_meter', 'manufacturer_cloud'], origin: 'organisation' });
    expect((await sys(`SELECT count(*)::int AS n FROM energy_source_precedence WHERE tenant_id='ten_harbour'`))[0].n).toBe(2);
  });

  it('rejects duplicates and unknown sources; needs energy.write; cross-tenant is 404', async () => {
    const post = (as: string, body: Record<string, unknown>) => h.req('POST', '/v1/energy/source-precedence', { as, body: { tenantId: 'ten_harbour', parameter: 'ac_power', sources: ['edge'], ...body } });
    expect((await post(U.energyMgr, { sources: ['edge', 'edge'] })).status).toBe(422);
    expect((await post(U.energyMgr, { sources: ['scada_guess'] })).status).toBe(400);
    expect((await post(U.energyMgr, { sources: [] })).status).toBe(400);
    expect((await post(U.harbour, {})).status).toBe(403); // energy_owner reads but does not configure
    expect((await post(U.tech, { energySiteId: 'esite_c9fe_other' })).status).toBe(403);
    expect((await post(U.energyMgr, { energySiteId: 'esite_coral_resort' })).status).toBe(404); // a site of another organisation
    expect((await post(U.harbour, { tenantId: 'ten_coral' })).status).toBe(404);
    expect((await h.req('GET', '/v1/energy/source-precedence?tenantId=ten_coral', { as: U.harbour })).status).toBe(404);
    expect((await h.req('GET', '/v1/energy/source-precedence?tenantId=ten_harbour&energySiteId=esite_coral_resort', { as: U.harbour })).status).toBe(404);
    await expect(sys(`INSERT INTO energy_source_precedence (id, tenant_id, parameter, sources, updated_by, updated_at) VALUES ('esp_c9fe_dup','ten_harbour','irradiance',ARRAY['edge','edge'],'usr_harbour',now())`)).rejects.toThrow();
  });
});
