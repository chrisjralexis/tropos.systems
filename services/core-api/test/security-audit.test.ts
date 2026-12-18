// Phase 5.5 security and access-integrity audit: targeted regression tests for cross-account access through
// direct identifiers, client-to-client isolation in Energy, technician scope, revocation, fleet assignment
// end dates and error disclosure. Complements isolation-matrix, security and security-review tests.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);

describe('drivers cannot reach another driver\'s records by identifier', () => {
  it('sessions, receipts, refund requests and payment status of another driver are not found', async () => {
    const theirs = (await sys(`SELECT s.id, p.id AS pay FROM charging_sessions s JOIN users u ON u.id=s.user_id LEFT JOIN payments p ON p.session_id=s.id
      WHERE u.email=$1 AND s.state='completed' AND p.id IS NOT NULL LIMIT 1`, [U.driver]))[0];
    expect(theirs).toBeTruthy();
    expect((await h.req('GET', `/v1/sessions/${theirs.id}`, { as: U.synth1 })).status).toBe(404);
    expect((await h.req('GET', `/v1/sessions/${theirs.id}/receipt`, { as: U.synth1 })).status).toBe(404);
    expect((await h.req('POST', `/v1/sessions/${theirs.id}/stop`, { as: U.synth1 })).status).toBe(404);
    expect([403, 404]).toContain((await h.req('POST', `/v1/sessions/${theirs.id}/refund-request`, { as: U.synth1, body: { amountMinor: 100, reason: 'not mine' } })).status);
    expect((await h.req('GET', `/v1/payments/${theirs.pay}/status`, { as: U.synth1 })).status).toBe(404);
    const list = (await h.req('GET', '/v1/sessions?scope=mine', { as: U.synth1 })).json.data as { id: string }[];
    expect(list.some((s) => s.id === theirs.id)).toBe(false);
    const wallet = (await h.req('GET', '/v1/wallet', { as: U.synth1 })).json.ledger as { sessionId: string | null }[];
    expect(wallet.some((e) => e.sessionId === theirs.id)).toBe(false);
  });

  it('a driver cannot list sessions for a whole tenant', async () => {
    expect((await h.req('GET', '/v1/sessions?scope=tenant', { as: U.driver })).status).toBe(403);
  });
});

describe('Energy clients and technicians see only their own sites', () => {
  it('Harbour Foods cannot read Coral Cove\'s site, report, documents or work orders (and vice versa)', async () => {
    for (const [as, foreign] of [[U.harbour, 'esite_coral_resort'], [U.host, 'esite_harbour_cold']] as const) {
      expect((await h.req('GET', `/v1/energy/sites/${foreign}`, { as })).status, `${as} site`).toBe(404);
      expect((await h.req('GET', `/v1/energy/sites/${foreign}/report`, { as })).status, `${as} report`).toBe(404);
      const docs = await h.req('GET', `/v1/documents?ownerType=energy_site&ownerId=${foreign}`, { as });
      expect(docs.status === 404 || docs.status === 403 || (docs.status === 200 && docs.json.data.length === 0), `${as} documents`).toBe(true);
      const wo = await h.req('GET', `/v1/work-orders?energySiteId=${foreign}`, { as });
      expect(wo.status === 404 || wo.status === 403 || (wo.status === 200 && wo.json.data.length === 0), `${as} work orders`).toBe(true);
    }
    const mine = (await h.req('GET', '/v1/energy/sites', { as: U.harbour })).json.data.map((s: any) => s.tenantId);
    expect(new Set(mine)).toEqual(new Set(['ten_harbour']));
  });

  it('a technician sees only the sites granted to them, and no money', async () => {
    const sites = (await h.req('GET', '/v1/energy/sites', { as: U.tech })).json.data as any[];
    expect(sites.length).toBeGreaterThan(0);
    const granted = new Set(sites.map((s) => s.id));
    expect(granted.has('esite_coral_resort')).toBe(false);
    expect(sites.every((s) => s.estimatedSavings === null)).toBe(true);
    expect((await h.req('GET', '/v1/energy/sites/esite_coral_resort', { as: U.tech })).status).toBe(404);
  });
});

describe('revocation and assignments take effect immediately', () => {
  it('a deactivated user\'s existing token stops working on the next request', async () => {
    const before = await h.req('GET', '/v1/me', { as: 'driver4@example.invalid' });
    expect(before.status).toBe(200);
    const uid = before.json.user.id;
    expect((await h.req('POST', `/v1/users/${uid}/deactivate`, { as: U.admin, body: { reason: 'audit test' } })).status).toBe(200);
    expect((await h.req('GET', '/v1/me', { as: 'driver4@example.invalid' })).status).toBe(401);
    expect((await h.req('GET', '/v1/wallet', { as: 'driver4@example.invalid' })).status).toBe(401);
  });

  it('when a fleet assignment ends, the driver loses the vehicle and cannot charge with it', async () => {
    expect((await h.req('GET', '/v1/vehicles', { as: U.fleetDriver })).json.data.map((v: any) => v.id)).toContain('veh_gog_001');
    expect((await h.req('POST', '/v1/fleet/assignments/veh_gog_001/end', { as: U.fleetMgr, body: {} })).status).toBeLessThan(300);
    expect((await h.req('GET', '/v1/vehicles', { as: U.fleetDriver })).json.data.map((v: any) => v.id)).not.toContain('veh_gog_001');
    const r = await h.req('POST', '/v1/sessions', { as: U.fleetDriver, body: { siteId: 'reap-grand-anse', connectorNo: 1, vehicleId: 'veh_gog_001', paymentMethod: 'fleet_account', idempotencyKey: 'audit-fleet-0001' } });
    expect(r.status).toBe(404);
  });
});

describe('errors do not disclose internals', () => {
  it('an unexpected failure returns a generic message with a correlation id only', async () => {
    const r = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'x'.repeat(10_000), connectorNo: 1, idempotencyKey: 'audit-err-0001' } });
    expect(r.status).toBeLessThan(500);
    const body = JSON.stringify(r.json);
    expect(body).not.toMatch(/at \/|node_modules|SELECT |relation "|stack/i);
  });
});

describe('row-level security: personal vehicles', () => {
  it('a driver\'s unfiltered query returns only their own personal vehicles (no other driver\'s)', async () => {
    const me = (await sys(`SELECT id FROM users WHERE email=$1`, [U.synth1]))[0].id;
    const rows = await h.deps.db.tx({ tenantIds: ['ten_public'], userId: me }, (q) => q.query<any>('SELECT id, owner_user_id FROM vehicles'));
    expect(rows.rows.some((v) => v.id === 'veh_kona')).toBe(false);
    expect(rows.rows.every((v) => v.owner_user_id === me || v.owner_user_id === null)).toBe(true);
  });
});
