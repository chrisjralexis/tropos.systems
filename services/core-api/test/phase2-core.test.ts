import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const wait = (s: { id: string }) => s.id;

describe('organisation selection (x-tropos-tenant)', () => {
  it('narrows a multi-org user to one organisation; refuses non-member orgs', async () => {
    const all = await h.req('GET', '/v1/me', { as: U.energyMgr });
    expect(new Set(all.json.memberships.map((m: any) => m.tenantId)).size).toBe(3);
    const one = await h.req('GET', '/v1/energy/sites', { as: U.energyMgr, tenant: 'ten_harbour' });
    expect(one.json.data.map((s: any) => s.id)).toEqual(['esite_harbour_cold']);
    expect((await h.req('GET', '/v1/me', { as: U.energyMgr, tenant: 'ten_gog' })).status).toBe(403);
    expect((await h.req('GET', '/v1/me', { as: U.energyMgr, tenant: 'bad tenant' })).status).toBe(400);
  });
});

describe('onboarding, deactivation and sessions', () => {
  let token = '';
  it('org admin invites a fleet driver; acceptance creates the account and membership', async () => {
    const inv = await h.req('POST', '/v1/invitations', { as: U.orgAdmin, body: { tenantId: 'ten_gog', email: 'new.driver@example.invalid', role: 'fleet_driver' } });
    expect(inv.status).toBe(201);
    expect(inv.json.token).toBeTruthy();
    const acc = await h.req('POST', '/v1/invitations/accept', { body: { token: inv.json.token, displayName: 'New Fleet Driver' } });
    expect(acc.status).toBe(201);
    token = acc.json.token;
    const me = await h.req('GET', '/v1/me', { headers: { authorization: `Bearer ${token}` } });
    expect(me.json.memberships).toEqual([expect.objectContaining({ tenantId: 'ten_gog', role: 'fleet_driver' })]);
    expect((await h.req('POST', '/v1/invitations/accept', { body: { token: inv.json.token, displayName: 'Again' } })).status).toBe(422);
    const drivers = await h.req('GET', '/v1/fleet/drivers', { as: U.fleetMgr });
    expect(drivers.json.data.some((d: any) => d.displayName === 'New Fleet Driver')).toBe(true);
  });
  it('org admins cannot grant platform or government roles, nor change their own access', async () => {
    expect((await h.req('POST', '/v1/invitations', { as: U.orgAdmin, body: { tenantId: 'ten_gog', email: 'x@example.invalid', role: 'platform_admin' } })).status).toBe(403);
    expect((await h.req('POST', '/v1/invitations', { as: U.orgAdmin, body: { tenantId: 'ten_reap', email: 'x@example.invalid', role: 'fleet_driver' } })).status).toBe(403);
    expect((await h.req('POST', '/v1/memberships', { as: U.orgAdmin, body: { userId: 'usr_orgadmin', tenantId: 'ten_gog', role: 'fleet_manager' } })).status).toBe(403);
    expect((await h.req('POST', '/v1/invitations', { as: U.driver, body: { tenantId: 'ten_public', email: 'x@example.invalid', role: 'driver' } })).status).toBe(403);
  });
  it('deactivation takes effect immediately for existing tokens', async () => {
    const me = await h.req('GET', '/v1/me', { headers: { authorization: `Bearer ${token}` } });
    const id = me.json.user.id;
    expect((await h.req('POST', `/v1/users/${id}/deactivate`, { as: U.orgAdmin, body: { reason: 'left department' } })).status).toBe(200);
    expect((await h.req('GET', '/v1/me', { headers: { authorization: `Bearer ${token}` } })).status).toBe(401);
    // an org admin may not deactivate someone who also belongs to another organisation
    expect((await h.req('POST', '/v1/users/usr_fleetdriver/deactivate', { as: U.orgAdmin })).status).toBe(403);
  });
  it('sign out everywhere invalidates previously issued tokens', async () => {
    const old = await h.token(U.synth1);
    expect((await h.req('POST', '/v1/auth/logout-all', { as: U.synth1 })).status).toBe(200);
    expect((await h.req('GET', '/v1/me', { headers: { authorization: `Bearer ${old}` } })).status).toBe(401);
    h.forget(U.synth1);
    expect((await h.req('GET', '/v1/me', { as: U.synth1 })).status).toBe(200);
  });
});

describe('versioned tariffs', () => {
  it('a new version closes the old one and changes the price drivers see', async () => {
    const before = await h.req('GET', '/v1/sites/reap-true-blue');
    expect(before.json.priceDisplay.amountMinor).toBe(175);
    const r = await h.req('POST', '/v1/sites/reap-true-blue/tariffs', { as: U.operator, body: { energyPriceMinorPerKwh: 179, idleFeeMinorPerMin: 50, reason: 'Utility fuel surcharge pass-through' } });
    expect(r.status).toBe(201);
    expect(r.json.taxRate).toBe(0.15);
    const after = await h.req('GET', '/v1/sites/reap-true-blue');
    expect(after.json.priceDisplay.amountMinor).toBe(179);
    const hist = await h.req('GET', '/v1/tariffs?siteId=reap-true-blue', { as: U.operator });
    expect(hist.json.data).toHaveLength(2);
    expect(hist.json.data.filter((t: any) => t.current)).toHaveLength(1);
    expect(hist.json.data.find((t: any) => !t.current).effectiveTo).toBeTruthy();
  });
  it('cannot be back-dated, cannot be published by another operator, and rows are immutable to the app role', async () => {
    expect((await h.req('POST', '/v1/sites/reap-true-blue/tariffs', { as: U.operator, body: { energyPriceMinorPerKwh: 150, effectiveFrom: '2025-01-01T00:00:00Z', reason: 'oops' } })).status).toBe(422);
    expect((await h.req('POST', '/v1/sites/reap-true-blue/tariffs', { as: U.greenOp, body: { energyPriceMinorPerKwh: 1, reason: 'hostile' } })).status).toBe(404);
    await expect(h.deps.db.tx({ tenantIds: ['ten_reap'], userId: null }, (q) => q.query(`UPDATE tariff_versions SET energy_price_minor_per_kwh=1`))).rejects.toThrow(/permission denied/);
  });
});

describe('charger registration and commissioning', () => {
  it('site → charger → (tariff required) → commissioned → chargeable', async () => {
    const site = await h.req('POST', '/v1/sites', { as: U.operator, body: { tenantId: 'ten_reap', id: 'reap-test-depot', network: 'reap', name: 'REAP Charge · Test Depot', address: 'Test Road', parish: 'St. George', lat: 12.03, lng: -61.75, access: 'public', hours: '24/7' } });
    expect(site.status).toBe(201);
    expect((await h.req('POST', '/v1/sites', { as: U.operator, body: { tenantId: 'ten_reap', id: 'x-bad', network: 'reap', name: 'Bad', address: 'x', parish: "St. George's", lat: 12, lng: -61.7, access: 'public', hours: '24/7' } })).status).toBe(400);
    const ch = await h.req('POST', '/v1/sites/reap-test-depot/chargers', { as: U.operator, body: { ocppId: 'GND-REAP-TEST-01', vendor: 'Sim', model: 'DC 60', connectors: [{ standard: 'CCS2', powerKw: 60, mode: 'DC' }] } });
    expect(ch.status).toBe(201);
    expect((await h.req('POST', `/v1/chargers/${ch.json.id}/commission`, { as: U.operator })).status).toBe(422);
    await h.req('POST', '/v1/sites/reap-test-depot/tariffs', { as: U.operator, body: { energyPriceMinorPerKwh: 185, reason: 'Launch tariff' } });
    const com = await h.req('POST', `/v1/chargers/${ch.json.id}/commission`, { as: U.operator });
    expect(com.json.lifecycle).toBe('live');
    const pub = await h.req('GET', '/v1/sites/reap-test-depot');
    expect(pub.json.lifecycle).toBe('live');
    expect(pub.json.chargers[0].connectors[0].status).toBe('available');
    const audit = await h.req('GET', '/v1/audit-events?category=config', { as: U.operator });
    expect(audit.json.data.map((e: any) => e.action)).toEqual(expect.arrayContaining(['site.created', 'charger.registered', 'tariff.version.created']));
  });
});

describe('engine, receipts and payment integrity', () => {
  it('the background engine progresses and completes sessions without client polling', async () => {
    const s = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-test-depot', connectorNo: 1, vehicleId: 'veh_kona', idempotencyKey: 'engine-0001' } });
    expect(s.json.state).toBe('authorising');
    h.advance(6_000);
    expect(await h.svc.tick()).toBeGreaterThan(0);
    const row = (await h.deps.db.sys((q) => q.query<{ state: string }>('SELECT state FROM charging_sessions WHERE id=$1', [wait(s.json)]))).rows[0]!;
    expect(row.state).toBe('charging');
    h.advance(30_000);
    const stop = await h.req('POST', `/v1/sessions/${s.json.id}/stop`, { as: U.driver });
    expect(stop.json.state).toBe('completed');
    expect(stop.json.receiptNumber).toMatch(/^R-REAP-\d{4}-\d{6}$/);
    expect(stop.json.paymentStatus).toBe('captured');
  });
  it('receipt numbers are unique and gap-free per operator and year', async () => {
    const rows = (await h.deps.db.sys((q) => q.query<{ receipt_number: string }>(`SELECT receipt_number FROM payments WHERE tenant_id='ten_reap' AND receipt_number IS NOT NULL ORDER BY receipt_number`))).rows;
    const byYear = new Map<string, number[]>();
    for (const r of rows) { const [, , y, n] = r.receipt_number.split('-'); byYear.set(y!, [...(byYear.get(y!) ?? []), Number(n)]); }
    for (const ns of byYear.values()) expect(ns).toEqual(ns.map((_, i) => i + 1));
  });
  it('dispute: driver request → operator refund via outbox → wallet credited, case resolved', async () => {
    const cases = await h.req('GET', '/v1/support/cases?kind=disputes', { as: U.operator });
    const d = cases.json.data.find((x: any) => x.state === 'open' && x.requestedAmountMinor && x.paymentStatus === 'captured');
    expect(d.evidence.source).toBe('measured');
    const before = await h.deps.db.sys((q) => q.query<{ balance_minor: string; user_id: string }>(`SELECT w.balance_minor, w.user_id FROM wallets w JOIN support_cases s ON s.reporter_user_id=w.user_id WHERE s.id=$1`, [d.id]));
    const r = await h.req('POST', `/v1/support/cases/${d.id}/decision`, { as: U.operator, body: { decision: 'refund', reason: 'Meter shows the session stopped early' } });
    expect(r.status).toBe(200);
    const pay = (await h.deps.db.sys((q) => q.query<{ status: string }>('SELECT status FROM payments WHERE id=(SELECT payment_id FROM support_cases WHERE id=$1)', [d.id]))).rows[0]!;
    expect(['refunded', 'partially_refunded']).toContain(pay.status);
    const op = (await h.deps.db.sys((q) => q.query<{ state: string }>(`SELECT state FROM payment_operations WHERE payment_id=(SELECT payment_id FROM support_cases WHERE id=$1)`, [d.id]))).rows[0]!;
    expect(op.state).toBe('done');
    const after = await h.deps.db.sys((q) => q.query<{ balance_minor: string }>(`SELECT balance_minor FROM wallets WHERE user_id=$1`, [before.rows[0]!.user_id]));
    expect(Number(after.rows[0]!.balance_minor) - Number(before.rows[0]!.balance_minor)).toBe(d.requestedAmountMinor);
    expect((await h.req('POST', `/v1/support/cases/${d.id}/decision`, { as: U.operator, body: { decision: 'decline', reason: 'second decision' } })).status).toBe(409);
    expect((await h.req('POST', `/v1/support/cases/${d.id}/decision`, { as: U.greenOp, body: { decision: 'decline', reason: 'not mine' } })).status).toBe(404);
  });
  it('decline records a reason and moves no money', async () => {
    const cases = await h.req('GET', '/v1/support/cases?kind=disputes', { as: U.operator });
    const d = cases.json.data.find((x: any) => x.state !== 'resolved' && x.requestedAmountMinor);
    const r = await h.req('POST', `/v1/support/cases/${d.id}/decision`, { as: U.operator, body: { decision: 'decline', reason: 'Idle fee applied correctly per tariff' } });
    expect(r.json.decision).toBe('decline');
    const ev = await h.req('GET', `/v1/support/cases/${d.id}/events`, { as: U.operator });
    expect(ev.json.data.at(-1).kind).toBe('decision');
  });
  it('drivers can dispute only their own completed sessions, once', async () => {
    const mine = await h.req('GET', '/v1/sessions?state=completed', { as: U.driver });
    const s = mine.json.data[0];
    expect((await h.req('POST', `/v1/sessions/${s.id}/refund-request`, { as: U.driver, body: { amountMinor: 100, reason: 'Charged but car shows less energy' } })).status).toBe(201);
    expect((await h.req('POST', `/v1/sessions/${s.id}/refund-request`, { as: U.driver, body: { amountMinor: 100, reason: 'again please' } })).status).toBe(409);
    expect((await h.req('POST', `/v1/sessions/${s.id}/refund-request`, { as: U.synth1, body: { amountMinor: 100, reason: 'not my session' } })).status).toBe(404);
    expect((await h.req('POST', `/v1/sessions/${s.id}/refund-request`, { as: U.driver, body: { amountMinor: 10_000_000, reason: 'too much money' } })).status).toBe(422);
    const own = await h.req('GET', '/v1/support/cases/mine', { as: U.driver });
    expect(own.json.data.some((c: any) => c.sessionId === s.id && c.requestedAmountMinor === 100)).toBe(true);
  });
  it('declined top-up is reported as a payment failure, not success', async () => {
    const r = await h.req('POST', '/v1/wallet/topups', { as: U.driver, body: { amountMinor: 5000, method: 'card_sandbox_decline', idempotencyKey: 'topup-decline-01' } });
    expect(r.status).toBe(422);
    expect(r.json.error.details.reason).toBe('card_declined');
  });
});

describe('fleet & enterprise', () => {
  it('readiness reflects consented telemetry freshness and assignment requirements; access is audited', async () => {
    const r = await h.req('GET', '/v1/fleet/readiness', { as: U.fleetMgr });
    expect(r.status).toBe(200);
    const byId = new Map(r.json.data.map((v: any) => [v.id, v]));
    expect((byId.get('veh_gog_002') as any).readiness).toBe('DATA STALE');
    expect((byId.get('veh_gog_009') as any).readiness).toBe('NO DATA'); // no telematics — never a guessed SoC
    expect((byId.get('veh_gog_009') as any).soc.value).toBeNull();
    expect((byId.get('veh_gog_001') as any).assignment.requiredSocPct).toBe(80);
    expect(r.json.data.every((v: any) => v.id.startsWith('veh_gog_'))).toBe(true);
    const audit = (await h.deps.db.sys((q) => q.query<{ n: number }>(`SELECT count(*)::int n FROM audit_events WHERE action='fleet.telemetry.viewed'`))).rows[0]!;
    expect(audit.n).toBeGreaterThan(0);
  });
  it('assignment made in Operations is what the fleet driver sees in Driver', async () => {
    const r = await h.req('POST', '/v1/fleet/assignments', { as: U.fleetMgr, body: { vehicleId: 'veh_gog_004', userId: 'usr_fleetdriver', departureAt: new Date(Date.now() + 86_400_000).toISOString(), requiredSocPct: 75 } });
    expect(r.status).toBe(201);
    const mine = await h.req('GET', '/v1/vehicles', { as: U.fleetDriver });
    const v = mine.json.data.find((x: any) => x.id === 'veh_gog_004');
    expect(v.assignment.requiredSocPct).toBe(75);
    expect((await h.req('POST', '/v1/fleet/assignments', { as: U.fleetMgr, body: { vehicleId: 'veh_gog_004', userId: 'usr_driver' } })).status).toBe(422);
    expect((await h.req('POST', '/v1/fleet/assignments', { as: U.host, body: { vehicleId: 'veh_gog_004', userId: 'usr_fleetdriver' } })).status).toBe(404);
  });
  it('costs, departments and statements derive from the same session records', async () => {
    const costs = await h.req('GET', '/v1/fleet/costs?from=2026-09-01&to=2026-11-21', { as: U.fleetMgr });
    const deps = await h.req('GET', '/v1/departments?from=2026-09-01&to=2026-11-21', { as: U.orgAdmin });
    const sumCosts = costs.json.data.reduce((a: number, v: any) => a + v.cost.amountMinor, 0);
    const sumDeps = deps.json.data.reduce((a: number, d: any) => a + d.spend.amountMinor, 0);
    expect(sumCosts).toBeGreaterThan(0);
    expect(sumDeps).toBe(sumCosts); // every GoG fleet vehicle belongs to a department
    const b = await h.req('POST', '/v1/departments/dep_gog_health/budget', { as: U.orgAdmin, body: { budgetMinor: 1000, reason: 'test over-budget flag' } });
    expect(b.status).toBe(200);
    const deps2 = await h.req('GET', '/v1/departments?from=2026-09-01&to=2026-11-21', { as: U.orgAdmin });
    expect(deps2.json.data.find((d: any) => d.id === 'dep_gog_health').overBudget).toBe(true);
    const st = await h.req('GET', '/v1/billing/statements', { as: U.orgAdmin });
    for (const r of st.json.data) expect(r.net.amountMinor + r.tax.amountMinor).toBe(r.gross.amountMinor);
  });
});

describe('site owner statement', () => {
  it('host share is the agreed % of net revenue at hosted sites only', async () => {
    const r = await h.req('GET', '/v1/reports/host-statement?from=2026-09-01&to=2026-11-21', { as: U.host });
    expect(r.json.sites.map((s: any) => s.siteId)).toEqual(['reap-grand-anse']);
    const s = r.json.sites[0];
    expect(s.net.amountMinor + s.tax.amountMinor).toBe(s.gross.amountMinor);
    expect(s.hostShare.amountMinor).toBe(Math.round(s.net.amountMinor * 0.184));
    const csv = await h.req('GET', '/v1/reports/host-statement?format=csv&from=2026-09-01&to=2026-11-21', { as: U.host });
    expect(String(csv.json)).toContain('reap-grand-anse');
    expect((await h.req('GET', '/v1/reports/host-statement', { as: U.operator })).status).toBe(403);
  });
});
