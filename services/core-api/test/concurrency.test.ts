// Phase 5.5 priority zero: concurrent mutations must not duplicate charging or financial side effects,
// in one application instance or across two instances on the same PostgreSQL database.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, secondInstance, U } from './helpers';

const PG = !!process.env.TEST_DATABASE_URL;
let h: Awaited<ReturnType<typeof harness>>;
let h2: Awaited<ReturnType<typeof secondInstance>> | null = null;
beforeAll(async () => { h = await harness(); if (PG) h2 = await secondInstance(h); });
afterAll(async () => { await h2?.close(); await h.close(); });

/** Alternate requests between the two instances when available. */
const on = (i: number) => (h2 && i % 2 ? h2 : h);
const balance = async (as: string) => (await h.req('GET', '/v1/wallet', { as })).json.balance.amountMinor as number;
const activeFor = async (as: string) => (await h.req('GET', '/v1/sessions?scope=mine&state=active', { as })).json.data as { id: string; state: string }[];

describe('idempotency under concurrency', () => {
  it('identical concurrent top-ups with one key credit the wallet once', async () => {
    const before = await balance(U.synth1);
    const rs = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => on(i).req('POST', '/v1/wallet/topups', { as: U.synth1, body: { amountMinor: 5000, idempotencyKey: 'conc-top-0001' } })));
    expect(rs.every((r) => r.status === 201 || r.status === 409)).toBe(true);
    expect(rs.some((r) => r.status === 201)).toBe(true);
    expect(await balance(U.synth1)).toBe(before + 5000);
    const ledger = (await h.req('GET', '/v1/wallet', { as: U.synth1 })).json.ledger.filter((e: any) => e.kind === 'topup' && e.amountMinor === 5000);
    expect(ledger.length).toBe(1);
  });

  it('a key reused with a different payload is refused, even while the first is in flight', async () => {
    const [a, b] = await Promise.all([
      h.req('POST', '/v1/wallet/topups', { as: U.synth1, body: { amountMinor: 2000, idempotencyKey: 'conc-top-0002' } }),
      on(1).req('POST', '/v1/wallet/topups', { as: U.synth1, body: { amountMinor: 3000, idempotencyKey: 'conc-top-0002' } }),
    ]);
    expect([a.status, b.status].sort()).toEqual([201, 409]);
  });

  it('a request that failed before completing can be retried with the same key', async () => {
    const bad = await h.req('POST', '/v1/sessions', { as: U.synth1, body: { siteId: 'no-such-site', connectorNo: 1, idempotencyKey: 'conc-fail-0001' } });
    expect(bad.status).toBe(404);
    const again = await h.req('POST', '/v1/sessions', { as: U.synth1, body: { siteId: 'no-such-site', connectorNo: 1, idempotencyKey: 'conc-fail-0001' } });
    expect(again.status).toBe(404); // re-executed (not a stored replay of a half-done attempt), same deterministic answer
  });
});

describe('charging sessions under concurrency', () => {
  it('simultaneous starts by one driver with different keys open exactly one session', async () => {
    const rs = await Promise.all([0, 1, 2].map((i) => on(i).req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 1, idempotencyKey: `conc-start-a-${i}` } })));
    expect(rs.every((r) => r.status < 500)).toBe(true);
    const open = await activeFor(U.driver);
    expect(open.length).toBe(1);
  });

  it('two drivers racing for one connector: one session, the other refused, no server error', async () => {
    // A free connector at another public site (Grand Anse connector 1 is now in use by the previous test).
    const sites = (await h.req('GET', '/v1/sites')).json.data as any[];
    const site = sites.find((x) => x.id !== 'reap-grand-anse' && x.lifecycle === 'live' && x.access === 'public' && x.chargers.some((c: any) => c.lifecycle !== 'planned' && c.connectors.some((k: any) => k.status === 'available')));
    const ch = site.chargers.find((c: any) => c.lifecycle !== 'planned' && c.connectors.some((k: any) => k.status === 'available'));
    const k = ch.connectors.find((x: any) => x.status === 'available');
    const rs = await Promise.all([U.synth1, 'driver2@example.invalid'].map((as, i) => on(i).req('POST', '/v1/sessions', { as, body: { siteId: site.id, chargerId: ch.id, connectorNo: k.connectorNo, idempotencyKey: `conc-start-b-${i}` } })));
    expect(rs.every((r) => r.status < 500)).toBe(true);
    const live = rs.filter((r) => r.status === 201 && r.json.state !== 'failed');
    expect(live.length).toBe(1);
    const other = rs.find((r) => r !== live[0])!;
    expect(other.status === 409 || (other.status === 201 && other.json.state === 'failed' && /occupied/i.test(other.json.failureReason))).toBe(true);
  });

  it('simultaneous stops reach the charger once and debit the wallet once', async () => {
    const [s] = await activeFor(U.driver);
    h.advance(20_000);
    await h.req('GET', `/v1/sessions/${s!.id}`, { as: U.driver });
    const before = await balance(U.driver);
    const rs = await Promise.all([0, 1, 2, 3].map((i) => on(i).req('POST', `/v1/sessions/${s!.id}/stop`, { as: U.driver })));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    const done = (await h.req('GET', `/v1/sessions/${s!.id}`, { as: U.driver })).json;
    expect(done.state).toBe('completed');
    expect(await balance(U.driver)).toBe(before - done.price.gross.amountMinor);
    const pays = (await h.deps.db.sys((q) => q.query('SELECT count(*)::int AS n FROM payments WHERE session_id=$1', [s!.id]))).rows[0] as { n: number };
    expect(pays.n).toBe(1);
    const stops = (await h.deps.db.sys((q) => q.query(`SELECT count(*)::int AS n FROM audit_events WHERE target_id=$1 AND action LIKE 'session.stop%'`, [s!.id]))).rows[0] as { n: number };
    expect(stops.n).toBeLessThanOrEqual(1);
  });

  it('concurrent polling from two instances never corrupts progress or double-finalises', async () => {
    const r = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo: 1, idempotencyKey: 'conc-poll-0001' } });
    expect(r.status).toBe(201);
    expect(r.json.state).toBe('authorising');
    for (let step = 0; step < 6; step++) {
      h.advance(5_000);
      const polls = await Promise.all([0, 1, 2, 3].map((i) => on(i).req('GET', `/v1/sessions/${r.json.id}`, { as: U.driver })));
      expect(polls.every((p) => p.status === 200)).toBe(true);
    }
    await Promise.all([0, 1].map((i) => on(i).req('POST', `/v1/sessions/${r.json.id}/stop`, { as: U.driver })));
    h.advance(5_000);
    await Promise.all([0, 1, 2].map((i) => on(i).req('GET', `/v1/sessions/${r.json.id}`, { as: U.driver })));
    const done = (await h.req('GET', `/v1/sessions/${r.json.id}`, { as: U.driver })).json;
    expect(done.state).toBe('completed');
    expect(done.price.gross.amountMinor).toBeGreaterThan(0);
    const pays = (await h.deps.db.sys((q) => q.query('SELECT count(*)::int AS n FROM payments WHERE session_id=$1', [r.json.id]))).rows[0] as { n: number };
    expect(pays.n).toBe(1);
    const debits = (await h.deps.db.sys((q) => q.query(`SELECT count(*)::int AS n FROM ledger_entries WHERE session_id=$1 AND kind='charge'`, [r.json.id]))).rows[0] as { n: number };
    expect(debits.n).toBe(1);
  });

  it('a start whose outcome was never recorded is failed as unconfirmed and never re-sent', async () => {
    const id = 'ses_unconfirmed_test';
    await h.deps.db.sys((q) => q.query(`INSERT INTO charging_sessions (id,tenant_id,driver_tenant_id,user_id,site_id,charger_id,connector_no,state,tariff_version_id,payment_method,requested_at,simulated)
      SELECT $1, s.tenant_id, 'ten_public', u.id, s.site_id, s.charger_id, s.connector_no, 'requested', s.tariff_version_id, 'wallet', $2, true
      FROM charging_sessions s, users u WHERE u.email=$3 AND s.state='completed' LIMIT 1`, [id, new Date(h.deps.now().getTime() - 10 * 60_000).toISOString(), 'driver3@example.invalid']));
    await h.svc.failUnconfirmedStarts();
    const row = (await h.deps.db.sys((q) => q.query<{ state: string; failure_reason: string }>('SELECT state, failure_reason FROM charging_sessions WHERE id=$1', [id]))).rows[0]!;
    expect(row.state).toBe('failed');
    expect(row.failure_reason).toMatch(/not confirmed/);
  });
});

describe('dispute decisions under concurrency', () => {
  it('two simultaneous refund decisions on one case issue exactly one refund', async () => {
    const s = (await h.deps.db.sys((q) => q.query<any>(`SELECT s.id FROM charging_sessions s JOIN payments p ON p.session_id=s.id JOIN users u ON u.id=s.user_id
      WHERE u.email=$1 AND p.status='captured' AND NOT EXISTS (SELECT 1 FROM support_cases c WHERE c.session_id=s.id) ORDER BY s.ended_at DESC LIMIT 1`, [U.driver]))).rows[0];
    const rq = await h.req('POST', `/v1/sessions/${s.id}/refund-request`, { as: U.driver, body: { amountMinor: 100, reason: 'Concurrency test' } });
    expect(rq.status).toBeLessThan(300);
    const rs = await Promise.all([0, 1, 2, 3].map((i) => on(i).req('POST', `/v1/support/cases/${rq.json.id}/decision`, { as: U.operator, body: { decision: 'refund', reason: 'Approved after review' } })));
    expect(rs.filter((r) => r.status === 200).length).toBe(1);
    expect(rs.filter((r) => r.status === 409).length).toBe(3);
    const n = (await h.deps.db.sys((q) => q.query<any>(`SELECT count(*)::int n FROM refunds r JOIN payments p ON p.id=r.payment_id WHERE p.session_id=$1`, [s.id]))).rows[0].n;
    expect(n).toBe(1);
  });
});
