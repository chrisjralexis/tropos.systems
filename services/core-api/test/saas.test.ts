import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { measureUsage } from '../src/modules/saas';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness({ ENTITLEMENT_MODE: 'enforce' }); });
afterAll(async () => { await h.close(); });
const site = (id: string) => ({ tenantId: 'ten_harbour', portfolio: 'Harbour Foods', id, name: `Harbour ${id}`, segment: 'industrial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 30 });

describe('SaaS subscriptions, entitlements and usage (no prices, no billing)', () => {
  it('plans carry no prices; organisations see plan, features and usage even before a subscription record', async () => {
    const cat = await h.req('GET', '/v1/plans/catalogue');
    expect(cat.json.data.every((p: any) => p.priced === false && !('price' in p))).toBe(true);
    const r = await h.req('GET', '/v1/subscription', { as: U.harbour });
    expect(r.json).toMatchObject({ tenantId: 'ten_harbour', subscription: null });
    expect(r.json.features).toContain('energy.monitoring');
    expect(r.json.usage.find((u: any) => u.unit === 'site')).toMatchObject({ licensed: null });
  });

  it('platform admins set a trial subscription with a bundle and licensed quantities; limits are enforced', async () => {
    expect((await h.req('POST', '/v1/platform/subscriptions', { as: U.energyMgr, body: {} })).status).toBe(403);
    const used = (await h.req('GET', '/v1/subscription', { as: U.harbour })).json.usage.find((u: any) => u.unit === 'site').used;
    const r = await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: 'ten_harbour', planId: 'energy_per_site', bundle: ['fleet_per_vehicle'], billingPeriod: 'annual', trialDays: 30, agreementRef: 'EA-TEST-001 (fictional)', limits: { site: used + 1, charger: 'unlimited' }, reason: 'Pilot trial for the cold-store client' } });
    expect(r.status).toBe(201);
    expect(r.json.status).toBe('trial');
    const v = (await h.req('GET', '/v1/subscription', { as: U.harbour })).json;
    expect(v.subscription).toMatchObject({ status: 'trial', billingPeriod: 'annual', trialDaysLeft: 30, priced: false, agreementRef: 'EA-TEST-001 (fictional)' });
    expect(v.features).toEqual(expect.arrayContaining(['energy.monitoring', 'ops.fleet']));
    expect((await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: site('esite_harbour_lim1') })).status).toBe(201);
    const over = await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: site('esite_harbour_lim2') });
    expect(over.status).toBe(409);
    expect(over.json.error.message).toMatch(/licensed limit reached/);
    expect(over.json.error.details.reason).toBe('limit_reached');
    expect((await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: 'ten_harbour', planId: 'internal', billingPeriod: 'annual', reason: 'Trying to sell the internal plan' } })).status).toBe(422);
  });

  it('usage is measured daily; over-limit and ended trials alert but never suspend automatically', async () => {
    await h.deps.db.sys((q) => q.query(`UPDATE subscription_limits SET quantity=0 WHERE unit='site'`));
    await h.deps.db.sys((q) => q.query(`UPDATE subscriptions SET trial_ends_on='2026-11-01' WHERE tenant_id='ten_harbour' AND status='trial'`));
    const alerts: string[] = [];
    const orig = h.deps.alerts.alert;
    h.deps.alerts.alert = ((key: string, ...rest: unknown[]) => { alerts.push(key); return (orig as any)(key, ...rest); }) as typeof orig;
    expect(await measureUsage(h.deps)).toBeGreaterThan(3);
    h.deps.alerts.alert = orig;
    expect(alerts).toEqual(expect.arrayContaining(['saas.over_limit.ten_harbour.site', 'saas.trial_ended.ten_harbour']));
    const snap = (await h.deps.db.sys((q) => q.query<any>(`SELECT unit, quantity FROM usage_snapshots WHERE tenant_id='ten_reap'`))).rows;
    expect(snap.map((s: any) => s.unit)).toEqual(expect.arrayContaining(['site', 'charger', 'session', 'energy_kwh']));
    const t = (await h.deps.db.sys((q) => q.query<any>(`SELECT status FROM tenants WHERE id='ten_harbour'`))).rows[0];
    expect(t.status).toBe('active');
  });

  it('status changes are audited; suspension is not possible here; other tenants cannot read subscriptions', async () => {
    const list = await h.req('GET', '/v1/platform/subscriptions', { as: U.admin });
    const sub = list.json.data.find((x: any) => x.tenantId === 'ten_harbour').subscription;
    expect((await h.req('POST', `/v1/platform/subscriptions/${sub.id}/status`, { as: U.admin, body: { status: 'suspended', reason: 'not via this endpoint' } })).status).toBe(400);
    const r = await h.req('POST', `/v1/platform/subscriptions/${sub.id}/status`, { as: U.admin, body: { status: 'active', reason: 'Trial converted under the signed agreement' } });
    expect(r.json.note).toMatch(/two-person/);
    expect((await h.req('GET', '/v1/platform/subscriptions', { as: U.operator })).status).toBe(403);
    expect([403, 404]).toContain((await h.req('GET', '/v1/subscription', { as: U.operator, headers: { 'x-tropos-tenant': 'ten_harbour' } })).status);
    const rows = (await h.deps.db.tx({ tenantIds: ['ten_reap'], userId: 'usr_operator' }, (q) => q.query<any>(`SELECT * FROM subscriptions WHERE tenant_id='ten_harbour'`))).rows;
    expect(rows).toHaveLength(0); // RLS
  });
});

describe('explicit entitlement policy (enforce mode)', () => {
  const site = (id: string, tenantId = 'ten_coral') => ({ tenantId, portfolio: 'Ent test', id, name: `Ent ${id}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 10 });
  it('no subscription → new licensed units refused; internal organisations are explicitly unlimited', async () => {
    const r = await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: site('esite_ent_nosub') });
    expect(r.status).toBe(409);
    expect(r.json.error.details.reason).toBe('no_subscription');
    expect((await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: site('esite_ent_internal', 'ten_reap') })).status).toBe(201);
    expect((await h.req('GET', '/v1/subscription', { as: U.operator })).json).toMatchObject({ billingClass: 'internal' });
  });
  it('a unit absent from the subscription is not licensed; explicit unlimited is allowed', async () => {
    await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: 'ten_coral', planId: 'energy_per_site', billingPeriod: 'monthly', limits: { charger: 'unlimited' }, reason: 'Coral Cove pilot, chargers only' } });
    expect((await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: site('esite_ent_unlic') })).json.error.details.reason).toBe('not_licensed');
  });
  it('concurrent creations cannot exceed the licence (transaction-scoped lock)', async () => {
    const used = Number((await h.deps.db.sys((q) => q.query<any>(`SELECT (SELECT count(*) FROM sites WHERE tenant_id='ten_coral') + (SELECT count(*) FROM energy_sites WHERE tenant_id='ten_coral') AS n`))).rows[0].n);
    await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: 'ten_coral', planId: 'energy_per_site', billingPeriod: 'monthly', limits: { site: used + 2 }, reason: 'Two more sites licensed for the pilot' } });
    const tries = await Promise.all([1, 2, 3, 4, 5].map((i) => h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: site(`esite_ent_c${i}`) })));
    expect(tries.filter((r) => r.status === 201)).toHaveLength(2);
    expect(tries.filter((r) => r.status === 409).every((r) => r.json.error.details.reason === 'limit_reached')).toBe(true);
  });
  it('past due: grace period for new units, then refused; existing units untouched', async () => {
    const created = await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: 'ten_coral', planId: 'energy_per_site', billingPeriod: 'monthly', limits: { site: 1000 }, reason: 'Past-due grace scenario for the pilot' } });
    const sub = { id: created.json.id };
    await h.deps.db.sys((q) => q.query(`UPDATE subscriptions SET status='past_due', current_period_start=($2::date - 60), current_period_end=$2 WHERE id=$1`, [sub.id, new Date(h.deps.now().getTime() - 5 * 86_400_000).toISOString().slice(0, 10)]));
    expect((await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: site('esite_ent_grace') })).status).toBe(201);
    await h.deps.db.sys((q) => q.query(`UPDATE subscriptions SET current_period_start=($2::date - 60), current_period_end=$2 WHERE id=$1`, [sub.id, new Date(h.deps.now().getTime() - 30 * 86_400_000).toISOString().slice(0, 10)]));
    expect((await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: site('esite_ent_late') })).json.error.details.reason).toBe('past_due_grace_ended');
    expect((await h.req('GET', '/v1/energy/sites/esite_ent_grace', { as: U.host })).status).toBe(200); // existing access kept
  });
});

describe('report mode (sandbox default)', () => {
  it('allows and alerts instead of refusing', async () => {
    const r = await harness();
    expect(r.deps.cfg.ENTITLEMENT_MODE).toBe('report');
    const alerts: string[] = [];
    const orig = r.deps.alerts.alert;
    r.deps.alerts.alert = ((k: string, ...x: unknown[]) => { alerts.push(k); return (orig as any)(k, ...x); }) as typeof orig;
    const res = await r.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { tenantId: 'ten_coral', portfolio: 'Rep', id: 'esite_rep_1', name: 'Report-mode site', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 5 } });
    expect(res.status).toBe(201);
    expect(alerts).toContain('saas.entitlement.ten_coral.site');
    await r.close();
  });
});
