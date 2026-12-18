// Phase 4 hardening (docs/41-engineering-audit.md): rotation, per-account limits, provider webhook
// secrets, site-host small-count suppression, export throttling.
import { afterEach, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { createSessionService } from '../src/auth/sessions';
import { signWebhook } from '../src/integrations/payments/sandbox';

const strong = 'x'.repeat(40);
const harnesses: Awaited<ReturnType<typeof harness>>[] = [];
const make = async (env: Record<string, string> = {}) => { const h = await harness(env); harnesses.push(h); return h; };
afterEach(async () => { while (harnesses.length) await harnesses.pop()!.close(); });

describe('A-04 session-secret rotation without signing users out', () => {
  it('tokens signed with the previous secret stay valid during rotation; unknown secrets are refused', async () => {
    const h = await make({ SESSION_SECRET: 'old-secret-' + strong });
    const issued = await h.deps.sessions.start('usr_driver', 'dev', false);
    // Rotate: new primary, old secret kept as previous.
    const rotated = createSessionService({ ...h.deps.cfg, SESSION_SECRET: 'new-secret-' + strong, SESSION_SECRET_PREVIOUS: 'old-secret-' + strong }, h.deps.db, h.deps.now);
    expect(await rotated.verifyAccess(issued.accessToken)).toMatchObject({ userId: 'usr_driver' });
    const fresh = await rotated.start('usr_driver', 'dev', false);
    expect(JSON.parse(Buffer.from(fresh.accessToken.split('.')[0]!, 'base64url').toString()).kid).toMatch(/^[0-9a-f]{12}$/);
    // After the previous secret is removed, old tokens no longer verify.
    const after = createSessionService({ ...h.deps.cfg, SESSION_SECRET: 'new-secret-' + strong, SESSION_SECRET_PREVIOUS: undefined }, h.deps.db, h.deps.now);
    expect(await after.verifyAccess(issued.accessToken)).toBeNull();
    expect(await after.verifyAccess(fresh.accessToken)).toMatchObject({ userId: 'usr_driver' });
  });
});

describe('A-05 per-account rate limit', () => {
  it('one account is limited across addresses', async () => {
    const h = await make({ RATE_LIMIT_PER_USER_PER_MIN: '10' });
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) codes.push((await h.req('GET', '/v1/wallet', { as: U.driver, headers: { 'x-forwarded-for': `203.0.113.${i}` } })).status);
    expect(codes.slice(0, 10).every((c) => c === 200)).toBe(true);
    expect(codes.slice(10)).toEqual([429, 429]);
    // Another account is unaffected.
    expect((await h.req('GET', '/v1/wallet', { as: U.synth1 })).status).toBe(200);
    expect((await h.req('GET', '/v1/wallet', { as: U.synth1 })).headers.get('cache-control')).toBe('no-store');
  });
});

describe('A-06 provider-specific webhook secrets with rotation', () => {
  it('verifies with the provider secret (current or previous) and refuses the generic fallback once a provider secret is set', async () => {
    const h = await make();
    const ev = (id: string) => ({ id, type: 'payment.captured', providerRef: 'SBX-none', amountMinor: 100, currency: 'XCD', occurredAt: h.deps.now().toISOString() });
    const post = (body: object, secret: string) => h.req('POST', '/v1/payments/webhooks/pay.sandbox', { headers: { 'x-tropos-signature': signWebhook(secret, JSON.stringify(body), h.deps.now()) }, body });
    process.env.PAYMENT_WEBHOOK_SECRET_PAY_SANDBOX = `current-${strong},previous-${strong}`;
    try {
      expect((await post(ev('evt_cur'), `current-${strong}`)).status).toBe(200);
      expect((await post(ev('evt_prev'), `previous-${strong}`)).status).toBe(200);
      expect((await post(ev('evt_generic'), h.deps.cfg.PAYMENT_WEBHOOK_SECRET)).status).toBe(401);
    } finally { delete process.env.PAYMENT_WEBHOOK_SECRET_PAY_SANDBOX; }
  });
});

describe('A-07 site-host small-count suppression (provisional threshold, REAP to approve)', () => {
  it('suppresses sessions, energy and utilisation below the threshold but keeps the host\'s money', async () => {
    const h = await make({ HOST_REPORT_MIN_SESSIONS: '50' });
    const st = await h.req('GET', '/v1/reports/host-statement', { as: U.host });
    const ga = st.json.sites.find((x: any) => x.siteId === 'reap-grand-anse');
    expect(ga).toMatchObject({ suppressed: true, sessions: null, energyKwh: null, utilisation: null, suppressionThreshold: 50 });
    expect(ga.hostShare.amountMinor).toBeGreaterThan(0);
    const csv = await h.req('GET', '/v1/reports/host-statement?format=csv', { as: U.host });
    expect(String(csv.json)).toContain('<50');
    const ev = await h.req('GET', '/v1/energy/sites/esite_coral_resort/ev-balance', { as: U.host });
    expect(ev.json.evChargingKwh).toMatchObject({ value: null, source: 'suppressed' });
    expect(ev.json.solarShareOfEv.source).toBe('suppressed');
    // With the default threshold, the same site (many sessions) is not suppressed.
    const d = await make();
    expect((await d.req('GET', '/v1/reports/host-statement', { as: U.host })).json.sites.find((x: any) => x.siteId === 'reap-grand-anse').suppressed).toBe(false);
  });
});

describe('A-08 data export controls', () => {
  it('limits a person\'s full exports per day and records each as a security event', async () => {
    const h = await make();
    for (let i = 0; i < 5; i++) expect((await h.req('POST', '/v1/me/export', { as: U.synth1, body: {} })).status).toBe(200);
    expect((await h.req('POST', '/v1/me/export', { as: U.synth1, body: {} })).status).toBe(429);
    const n = (await h.deps.db.sys((q) => q.query<any>(`SELECT count(*)::int n FROM security_events WHERE kind='data.export'`))).rows[0].n;
    expect(n).toBe(5);
  });
});
