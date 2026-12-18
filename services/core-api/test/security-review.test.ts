// Regression tests for findings of the Phase 3 security review (docs/25-security-review.md).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { redact, redactString } from '../src/obs/log';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const ctx = (tenantIds: string[]) => ({ tenantIds, userId: null });

describe('SR-01 credentials in URLs and fields are redacted from logs and error reports', () => {
  it('redacts api_key-style query parameters, webhook signatures and key-named fields', () => {
    expect(redactString('GET https://monitoringapi.example.invalid/site/1/energy?timeUnit=QUARTER_OF_AN_HOUR&api_key=ABCDEF123456')).not.toContain('ABCDEF123456');
    expect(redactString('?token=abc123&x=1')).toBe('?token=[redacted]&x=1');
    expect(redactString(`sig t=1764500000,v1=${'a'.repeat(64)}`)).toContain('[webhook-signature]');
    expect(redact({ apiKey: 'k1', client_secret: 'c1', 'x-tropos-signature': 's', nested: { api_key: 'k2' } })).toEqual({ apiKey: '[redacted]', client_secret: '[redacted]', 'x-tropos-signature': '[redacted]', nested: { api_key: '[redacted]' } });
  });
});

describe('SR-02 integration and payment tables are not readable by the application role', () => {
  it('payment webhooks (raw provider payloads) are privileged-only', async () => {
    await expect(h.deps.db.tx(ctx(['*']), (q) => q.query('SELECT * FROM payment_webhooks'))).rejects.toThrow(/permission denied/);
  });
  it('integration connections are tenant-isolated by row-level security', async () => {
    await h.deps.db.sys((q) => q.query(`INSERT INTO integration_connections (id,tenant_id,adapter,scope_ref,secret_ref,status,energy_site_id,mode) VALUES ('int_sr02','ten_harbour','solaredge.monitoring','42','env://SR02_KEY','pending_authorisation','esite_harbour_cold','live_readonly')`));
    const other = (await h.deps.db.tx(ctx(['ten_coral']), (q) => q.query<{ id: string }>(`SELECT id FROM integration_connections WHERE id='int_sr02'`))).rows;
    expect(other).toEqual([]);
    await expect(h.deps.db.tx(ctx(['ten_coral']), (q) => q.query(`UPDATE integration_connections SET enabled=true WHERE id='int_sr02' RETURNING id`))).resolves.toMatchObject({ rows: [] });
  });
  it('a raw key can never be stored as a secret reference', async () => {
    await expect(h.deps.db.sys((q) => q.query(`UPDATE integration_connections SET secret_ref='L4QLVQ1LOKCQX2193VSEICXW61NP6B1O' WHERE id='int_sr02'`))).rejects.toThrow(/integration_secret_ref_shape/);
  });
});

describe('SR-03 injection via whitelisted SQL fragments', () => {
  it('an unexpected bucket value falls back to daily and never reaches SQL', async () => {
    const r = await h.req('GET', `/v1/energy/sites/esite_harbour_cold?bucket=${encodeURIComponent("day', now()); DROP TABLE users; --")}`, { as: U.energyMgr });
    expect(r.status).toBe(200);
    expect((await h.deps.db.sys((q) => q.query<{ n: number }>('SELECT count(*)::int n FROM users'))).rows[0]!.n).toBeGreaterThan(0);
  });
});

describe('SR-04 simulator-only payment paths', () => {
  it('the sandbox checkout completion is refused when the provider is not simulated', async () => {
    const real = { ...h.deps.payments, simulated: false };
    const saved = h.deps.payments;
    (h.deps as any).payments = real;
    try {
      const r = await h.req('POST', '/v1/payments/sandbox/complete', { as: U.driver, body: { paymentId: 'pay_x', outcome: 'captured' } });
      expect(r.status).toBe(404);
    } finally { (h.deps as any).payments = saved; }
  });
  it('the webhook endpoint ignores bearer tokens: a signed-in user cannot post provider events', async () => {
    const r = await h.req('POST', '/v1/payments/webhooks/pay.sandbox', { as: U.admin, body: { id: 'evt_admin', type: 'payment.captured', providerRef: 'x', amountMinor: 1, currency: 'XCD', occurredAt: new Date().toISOString() } });
    expect(r.status).toBe(401);
  });
});

describe('SR-05 aggregate energy views do not expose individuals', () => {
  it('the EV balance for a host contains no driver, vehicle or session identifiers', async () => {
    const r = await h.req('GET', '/v1/energy/sites/esite_coral_resort/ev-balance', { as: U.host });
    expect(JSON.stringify(r.json)).not.toMatch(/usr_|veh_|ses_|@|"plate"|"lat"|"lng"/);
  });
});

describe('SR-06 rate limits cannot be dodged with a spoofed X-Forwarded-For', () => {
  it('ignores the header unless trusted proxy hops are configured, then reads from the right', async () => {
    const { clientIp } = await import('../src/http/app');
    const c = (xff?: string, sock?: string) => ({ req: { header: (n: string) => (n === 'x-forwarded-for' ? xff : undefined) }, env: sock ? { incoming: { socket: { remoteAddress: sock } } } : undefined });
    expect(clientIp(c('1.2.3.4', '10.0.0.9'), 0)).toBe('10.0.0.9');
    expect(clientIp(c('6.6.6.6, 203.0.113.7', '10.0.0.9'), 1)).toBe('203.0.113.7'); // the proxy's view of the client
    expect(clientIp(c('6.6.6.6, 203.0.113.7, 10.1.1.1', '10.0.0.9'), 2)).toBe('203.0.113.7');
    expect(clientIp(c(undefined, undefined), 1)).toBe('local');
  });
  it('rotating the header does not reset the sign-in limit', async () => {
    const tight = await harness({ AUTH_RATE_LIMIT_PER_MIN: '3' });
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 5; i++) {
        statuses.push((await tight.req('POST', '/v1/auth/dev-login', { headers: { 'x-forwarded-for': `198.51.100.${i}` }, body: { email: U.driver } })).status);
      }
      expect(statuses.slice(0, 3)).toEqual([200, 200, 200]);
      expect(statuses.slice(3)).toEqual([429, 429]);
    } finally { await tight.close(); }
  });
});
