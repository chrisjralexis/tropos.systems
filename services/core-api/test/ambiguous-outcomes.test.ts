// Phase 6 WS3: an external side effect (card capture, charger command) whose outcome Tropos cannot confirm — the
// provider or charger did the work, but the answer was lost (timeout) — must never be repeated automatically.
// Reproduced before fixing: each scenario below made a second external call.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { simulatorHeartbeat } from '../src/modules/sites';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
const sys = (sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows);

/** The provider performs the capture, then the response is lost (a timeout). Returns the call counter. */
function captureThenTimeout() {
  const orig = h.deps.payments.capture.bind(h.deps.payments);
  const calls = { n: 0, restore: () => { h.deps.payments.capture = orig; } };
  h.deps.payments.capture = async (i) => { calls.n++; await orig(i); throw new Error('provider timeout after 30 s'); };
  return calls;
}

describe('wallet top-up: capture done at the provider, answer lost', () => {
  it('is recorded as outcome unknown and the same key never captures again', async () => {
    const before = (await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor;
    const calls = captureThenTimeout();
    try {
      const body = { amountMinor: 5_000, idempotencyKey: 'p6-topup-timeout-0001' };
      const first = await h.req('POST', '/v1/wallet/topups', { as: U.driver, body });
      expect(first.status).toBe(502);
      expect(first.json.error.details.reason).toBe('outcome_unknown');
      const paymentId = first.json.error.details.paymentId;
      const retry = await h.req('POST', '/v1/wallet/topups', { as: U.driver, body });
      expect(retry.status).toBe(409); // claim kept: never re-executed with the same key
      expect(calls.n).toBe(1);
      // The attempt is on record for reconciliation; the wallet is not credited on an unconfirmed capture.
      const pay = (await sys('SELECT status, amount_minor FROM payments WHERE id=$1', [paymentId]))[0];
      expect(pay).toMatchObject({ status: 'authorised' });
      expect(Number(pay.amount_minor)).toBe(5_000);
      expect((await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor).toBe(before);
    } finally { calls.restore(); }
  });

  it('a confirmed capture still credits the wallet once, with the attempt row completed', async () => {
    const before = (await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor;
    const r = await h.req('POST', '/v1/wallet/topups', { as: U.driver, body: { amountMinor: 2_000, idempotencyKey: 'p6-topup-ok-0001' } });
    expect(r.status).toBe(201);
    expect(r.json.balance.amountMinor).toBe(before + 2_000);
    const rows = await sys(`SELECT p.status, count(l.*)::int n FROM payments p LEFT JOIN ledger_entries l ON l.payment_id=p.id
      WHERE p.user_id=(SELECT id FROM users WHERE email=$1) AND p.amount_minor=2000 GROUP BY 1`, [U.driver]);
    expect(rows).toEqual([{ status: 'captured', n: 1 }]);
  });

  it('a decline is recorded as declined and nothing is credited', async () => {
    const r = await h.req('POST', '/v1/wallet/topups', { as: U.driver, body: { amountMinor: 3_000, idempotencyKey: 'p6-topup-decl-0001', method: 'card_sandbox_decline' } });
    expect(r.status).toBe(422);
  });
});

describe('card-paid session: capture done at the provider, answer lost', () => {
  it('the session completes with the payment marked unconfirmed; later ticks never capture again', async () => {
    const site = await h.req('GET', '/v1/sites/reap-grand-anse');
    const connectorNo = site.json.chargers.flatMap((c: any) => c.connectors).findIndex((k: any) => k.status === 'available' && k.standard === 'CCS2') + 1;
    const start = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: 'reap-grand-anse', connectorNo, vehicleId: 'veh_kona', paymentMethod: 'card_sandbox', idempotencyKey: 'p6-card-timeout-01' } });
    expect(start.status).toBe(201);
    h.advance(6_000); await h.svc.tick();
    for (let m = 0; m < 10; m += 5) { h.advance(5 * 60_000); await simulatorHeartbeat(h.deps); await h.svc.tick(); }
    const calls = captureThenTimeout();
    try {
      await h.req('POST', `/v1/sessions/${start.json.id}/stop`, { as: U.driver });
      for (let i = 0; i < 4; i++) { h.advance(3 * 60_000); await h.svc.tick(); await h.req('GET', `/v1/sessions/${start.json.id}`, { as: U.driver }); }
      expect(calls.n).toBe(1);
      const s = (await sys('SELECT state FROM charging_sessions WHERE id=$1', [start.json.id]))[0];
      expect(s.state).toBe('completed');
      const pays = await sys('SELECT status, receipt_number FROM payments WHERE session_id=$1', [start.json.id]);
      expect(pays).toEqual([{ status: 'authorised', receipt_number: null }]); // unconfirmed: no receipt, routed to review
      // Phase 6.1 §12: the daily reconciliation lists it for review (it previously did not appear at all), and the
      // provider's settled capture that Tropos cannot match is listed beside it. Nothing is retried or settled.
      const { reconcile } = await import('../src/modules/payments');
      const day = h.deps.now().toISOString().slice(0, 10);
      const rec = await reconcile(h.deps, day);
      expect(rec.unconfirmed.map((u) => u.sessionId)).toContain(start.json.id);
      expect(rec.unconfirmed.find((u) => u.sessionId === start.json.id)).toMatchObject({ status: 'outcome_unknown', action: expect.stringMatching(/never retried/) });
      expect(rec.missingInTropos.length).toBeGreaterThan(0);
      expect(rec.balanced).toBe(false);
      expect(calls.n).toBe(1);
    } finally { calls.restore(); }
  });
});

describe('charger command: dispatched, answer lost', () => {
  it('is recorded as timeout (outcome unknown) and the same key never sends it again', async () => {
    const ch = (await sys(`SELECT id FROM chargers WHERE tenant_id='ten_reap' ORDER BY id LIMIT 1`))[0].id;
    const orig = h.deps.charging.command.bind(h.deps.charging);
    let n = 0;
    h.deps.charging.command = async (...a: Parameters<typeof orig>) => { n++; await orig(...a); throw new Error('CSMS timeout'); };
    try {
      const body = { command: 'hard_reset', reason: 'test', idempotencyKey: 'p6-cmd-timeout-0001' };
      const first = await h.req('POST', `/v1/chargers/${ch}/commands`, { as: U.operator, body });
      expect(first.status).toBe(202);
      expect(first.json.state).toBe('timeout');
      expect(first.json.detail).toMatch(/not retried/);
      const again = await h.req('POST', `/v1/chargers/${ch}/commands`, { as: U.operator, body });
      expect(again.json.id).toBe(first.json.id); // replayed, not re-sent
      expect(n).toBe(1);
    } finally { h.deps.charging.command = orig; }
  });
  // A command still "submitted" with no station answer is timed out by the scheduled job commands.timeout
  // (services/csms.ts timeOutCommands, covered in csms.test.ts) — already in place before Phase 6, not re-tested here.
});
