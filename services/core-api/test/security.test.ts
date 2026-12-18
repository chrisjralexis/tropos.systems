import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { loadConfig } from '../src/config';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('authentication', () => {
  it('rejects unknown and non-sandbox accounts', async () => {
    expect((await h.req('POST', '/v1/auth/dev-login', { body: { email: 'nobody@example.invalid' } })).status).toBe(401);
    expect((await h.req('POST', '/v1/auth/dev-login', { body: { email: 'not-an-email' } })).status).toBe(400);
  });
  it('rejects forged tokens', async () => {
    const r = await h.req('GET', '/v1/me', { headers: { authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1c3JfYWRtaW4ifQ.x' } });
    expect(r.status).toBe(401);
  });
  it('/v1/me returns memberships and derived permissions', async () => {
    const r = await h.req('GET', '/v1/me', { as: U.ministry });
    expect(r.json.memberships[0].role).toBe('gov_analyst');
    expect(r.json.permissions).toContain('reports.aggregate');
    expect(r.json.permissions).not.toContain('sessions.read');
  });
  it('config refuses dev auth and simulation in production', () => {
    expect(() => loadConfig({ TROPOS_ENV: 'production', DEPLOYMENT_PROFILE: 'energy_production', AUTH_MODE: 'dev', DATABASE_URL: 'postgres://x/tropos?sslmode=verify-full' } as never)).toThrow(/AUTH_MODE=dev/);
    expect(() => loadConfig({ TROPOS_ENV: 'production', DEPLOYMENT_PROFILE: 'energy_production', AUTH_MODE: 'oidc', OIDC_ISSUER: 'x', OIDC_JWKS_URL: 'https://x', SIMULATION: 'on', DATABASE_URL: 'postgres://x/tropos?sslmode=verify-full', SESSION_SECRET: 'y'.repeat(40), RATE_LIMIT_STORE: 'postgres' } as never)).toThrow(/SIMULATION/);
    expect(() => loadConfig({ TROPOS_ENV: 'staging', AUTH_MODE: 'dev' } as never)).toThrow(/AUTH_MODE=dev/);
  });
});

describe('multi-tenant isolation (API layer)', () => {
  it('a CPO cannot command another CPO\'s charger (404, existence not disclosed)', async () => {
    const r = await h.req('POST', '/v1/chargers/chg_reap_grand_anse/commands', { as: U.greenOp, body: { command: 'soft_reset', idempotencyKey: 'x-tenant-0001' } });
    expect(r.status).toBe(404);
  });
  it('a CPO cannot refund another CPO\'s payment', async () => {
    const pay = (await h.deps.db.sys((q) => q.query<{ id: string }>(`SELECT id FROM payments WHERE tenant_id='ten_reap' LIMIT 1`))).rows[0]!;
    const r = await h.req('POST', `/v1/payments/${pay.id}/refunds`, { as: U.greenOp, body: { amountMinor: 100, reason: 'steal', idempotencyKey: 'x-tenant-0002' } });
    expect(r.status).toBe(404);
  });
  it('operator session lists only contain their own tenant', async () => {
    const r = await h.req('GET', '/v1/sessions?scope=tenant&limit=200', { as: U.greenOp });
    expect(r.status).toBe(200);
    expect(r.json.data.length).toBeGreaterThan(0);
    expect(r.json.data.every((s: any) => s.siteId.startsWith('gp-'))).toBe(true);
  });
  it('audit log is tenant scoped', async () => {
    await h.req('POST', '/v1/chargers/chg_reap_grand_anse/commands', { as: U.operator, body: { command: 'soft_reset', idempotencyKey: 'audit-0001' } });
    const g = await h.req('GET', '/v1/audit-events', { as: U.greenOp });
    expect(g.json.data.every((e: any) => e.tenant_id === 'ten_green')).toBe(true);
  });
  it('fleet manager sees GoG fleet only; drivers see only own/assigned vehicles', async () => {
    const fm = await h.req('GET', '/v1/vehicles?scope=tenant', { as: U.fleetMgr });
    expect(fm.json.data.length).toBe(12);
    expect(fm.json.data.every((v: any) => v.id.startsWith('veh_gog_'))).toBe(true);
    const fd = await h.req('GET', '/v1/vehicles', { as: U.fleetDriver });
    expect(fd.json.data.map((v: any) => v.id)).toEqual(['veh_gog_001']);
    expect((await h.req('GET', '/v1/vehicles?scope=tenant', { as: U.driver })).status).toBe(403);
  });
  it('anonymous discovery hides restricted government sites; fleet members see them', async () => {
    const anon = await h.req('GET', '/v1/sites');
    expect(anon.json.data.some((s: any) => s.access === 'restricted')).toBe(false);
    const member = await h.req('GET', '/v1/sites', { as: U.fleetDriver });
    expect(member.json.data.filter((s: any) => s.access === 'restricted').length).toBe(4);
  });
});

describe('row-level security (database layer, defence in depth)', () => {
  const ctx = (tenantIds: string[]) => ({ tenantIds, userId: null });
  it('a query without any WHERE clause still returns only the caller\'s tenants', async () => {
    const rows = (await h.deps.db.tx(ctx(['ten_green']), (q) => q.query<{ tenant_id: string }>('SELECT tenant_id FROM charging_sessions'))).rows;
    expect(rows.length).toBeGreaterThan(0);
    expect(new Set(rows.map((r) => r.tenant_id))).toEqual(new Set(['ten_green']));
    const energy = (await h.deps.db.tx(ctx(['ten_harbour']), (q) => q.query<{ id: string }>('SELECT id FROM energy_sites'))).rows;
    expect(energy.map((r) => r.id)).toEqual(['esite_harbour_cold']);
    const intervals = (await h.deps.db.tx(ctx(['ten_harbour']), (q) => q.query<{ n: number }>('SELECT count(DISTINCT energy_site_id)::int n FROM energy_intervals'))).rows[0]!;
    expect(intervals.n).toBe(1);
  });
  it('cannot write into another tenant', async () => {
    await expect(h.deps.db.tx(ctx(['ten_green']), (q) => q.query(`INSERT INTO work_orders (id,tenant_id,kind,title) VALUES ('wo_x','ten_reap','corrective','x')`))).rejects.toThrow(/row-level security/);
  });
  it('audit trail is append-only for the application role', async () => {
    await expect(h.deps.db.tx(ctx(['*']), (q) => q.query(`DELETE FROM audit_events`))).rejects.toThrow(/permission denied/);
    await expect(h.deps.db.tx(ctx(['*']), (q) => q.query(`UPDATE audit_events SET action='x'`))).rejects.toThrow(/permission denied/);
  });
  it('the application role cannot read identity tables directly', async () => {
    await expect(h.deps.db.tx(ctx(['*']), (q) => q.query('SELECT email FROM users'))).rejects.toThrow(/permission denied/);
  });
});

describe('government reporting privacy', () => {
  it('national report contains aggregates only — no personal or vehicle identifiers', async () => {
    const r = await h.req('GET', '/v1/reports/national', { as: U.ministry });
    expect(r.status).toBe(200);
    const text = JSON.stringify(r.json);
    for (const leak of ['usr_', 'veh_', 'ses_', 'G 4182', 'GOV 1', '@example']) expect(text).not.toContain(leak);
    expect(r.json.disclosure.minGroupSize).toBe(5);
    expect(r.json.emissions.source).toBe('estimated');
    expect(r.json.emissions.factorStatus).toBe('verify');
  });
  it('small groups are suppressed', async () => {
    const r = await h.req('GET', '/v1/reports/national?from=2026-11-19&to=2026-11-20', { as: U.ministry });
    const small = [...r.json.byParish, ...r.json.byNetwork].filter((g: any) => g.suppressed);
    for (const g of small) expect(g.sessions).toBeNull();
  });
  it('ministry cannot read sessions, vehicles or chargers', async () => {
    for (const p of ['/v1/sessions?scope=tenant', '/v1/vehicles?scope=tenant', '/v1/chargers', '/v1/audit-events']) {
      expect((await h.req('GET', p, { as: U.ministry })).status).toBe(403);
    }
  });
});

describe('consent and vehicle data', () => {
  it('manual vehicles never show a state of charge', async () => {
    const r = await h.req('GET', '/v1/vehicles', { as: U.driver });
    const leaf = r.json.data.find((v: any) => v.id === 'veh_leaf');
    expect(leaf.soc.value).toBeNull();
    expect(leaf.soc.quality).toBe('missing');
    expect(leaf.telematics.linked).toBe(false);
  });
  it('revoking consent stops display and erases collected telemetry', async () => {
    const before = await h.req('GET', '/v1/vehicles', { as: U.driver });
    expect(before.json.data.find((v: any) => v.id === 'veh_kona').soc.value).toBe(42);
    const r = await h.req('POST', '/v1/consents/cns_kona/revoke', { as: U.driver });
    expect(r.json.telemetryRowsErased).toBe(1);
    const after = await h.req('GET', '/v1/vehicles', { as: U.driver });
    const kona = after.json.data.find((v: any) => v.id === 'veh_kona');
    expect(kona.soc.value).toBeNull();
    expect(kona.telematics.linked).toBe(false);
    const audit = (await h.deps.db.sys((q) => q.query<{ action: string }>(`SELECT action FROM audit_events WHERE category='consent'`))).rows;
    expect(audit.map((a) => a.action)).toContain('consent.revoked');
  });
  it('another user cannot revoke someone else\'s consent', async () => {
    expect((await h.req('POST', '/v1/consents/cns_kona/revoke', { as: U.fleetDriver })).status).toBe(404);
  });
});

describe('input hardening', () => {
  it('validates bodies and rejects oversize payloads', async () => {
    const bad = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'x', connectorNo: 99, idempotencyKey: '!' } });
    expect(bad.status).toBe(400);
    expect(bad.json.error.details.length).toBeGreaterThan(0);
    const big = await h.req('POST', '/v1/support/cases', { as: U.driver, body: { category: 'other', description: 'x'.repeat(70_000) } });
    expect([400, 413]).toContain(big.status);
  });
  it('sets security headers and a correlation id', async () => {
    const r = await h.req('GET', '/healthz');
    expect(r.headers.get('x-content-type-options')).toBe('nosniff');
    expect(r.headers.get('x-correlation-id')).toBeTruthy();
  });
  it('rate-limits sign-in attempts', async () => {
    let last = 0;
    for (let i = 0; i < 25; i++) last = (await h.req('POST', '/v1/auth/dev-login', { body: { email: 'nobody@example.invalid' }, headers: { 'x-forwarded-for': '203.0.113.9' } })).status;
    expect(last).toBe(429);
  });
});
