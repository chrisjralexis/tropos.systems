import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { signWebhook, verifySignedBody } from '../src/integrations/payments/sandbox';
import { reconcile } from '../src/modules/payments';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const SECRET = 'dev-only-webhook-secret-change-me-0000';
async function hook(event: Record<string, unknown>, sig?: string) {
  const raw = JSON.stringify(event);
  return h.req('POST', '/v1/payments/webhooks/pay.sandbox', { headers: { 'content-type': 'application/json', 'x-tropos-signature': sig ?? signWebhook(SECRET, raw, h.deps.now()) }, body: event });
}
const balance = async () => (await h.req('GET', '/v1/wallet', { as: U.driver })).json.balance.amountMinor as number;

describe('hosted checkout + signed webhooks', () => {
  it('credits the wallet only after a verified capture webhook, exactly once', async () => {
    const before = await balance();
    const co = await h.req('POST', '/v1/wallet/topups/checkout', { as: U.driver, body: { amountMinor: 5000, idempotencyKey: 'checkout-0001-abcd' } });
    expect(co.status).toBe(201);
    expect(co.json.checkoutUrl).toMatch(/^sandbox:\/\/checkout\//);
    expect(await balance()).toBe(before); // nothing credited yet
    const pay = (await h.deps.db.sys((q) => q.query<any>('SELECT * FROM payments WHERE id=$1', [co.json.paymentId]))).rows[0];
    expect(pay.status).toBe('authorised');
    const ev = { id: 'evt_capture_0001', type: 'payment.captured', providerRef: pay.provider_ref, amountMinor: 5000, currency: 'XCD', occurredAt: h.deps.now().toISOString() };
    const r1 = await hook(ev);
    expect(r1.json.outcome).toBe('applied');
    expect(await balance()).toBe(before + 5000);
    // Duplicate delivery (same event id) is ignored.
    expect((await hook(ev)).json.outcome).toBe('duplicate');
    // A different event for the same capture does not credit twice.
    expect((await hook({ ...ev, id: 'evt_capture_0002' })).json.outcome).toBe('already_applied');
    expect(await balance()).toBe(before + 5000);
    const st = await h.req('GET', `/v1/payments/${co.json.paymentId}/status`, { as: U.driver });
    expect(st.json.status).toBe('captured');
    expect(st.json.receiptNumber).toMatch(/^R-PUBLIC-/);
    // Another user cannot read the payment.
    expect((await h.req('GET', `/v1/payments/${co.json.paymentId}/status`, { as: U.synth1 })).status).toBe(404);
    const inbox = await h.req('GET', '/v1/notifications', { as: U.driver });
    expect(inbox.json.data.some((n: any) => n.title === 'Top-up received')).toBe(true);
  });

  it('rejects unsigned, mis-signed, replayed and tampered webhooks', async () => {
    const ev = { id: 'evt_forged_0001', type: 'payment.captured', providerRef: 'SBX-x', amountMinor: 100, currency: 'XCD', occurredAt: h.deps.now().toISOString() };
    const raw = JSON.stringify(ev);
    expect((await h.req('POST', '/v1/payments/webhooks/pay.sandbox', { body: ev })).status).toBe(401);
    expect((await hook(ev, signWebhook('wrong-secret-wrong-secret-0000', raw, h.deps.now()))).status).toBe(401);
    expect((await hook(ev, signWebhook(SECRET, raw, new Date(h.deps.now().getTime() - 10 * 60_000)))).status).toBe(401);
    expect((await hook({ ...ev, amountMinor: 999_999 }, signWebhook(SECRET, raw, h.deps.now()))).status).toBe(401);
    expect((await hook(ev, 't=abc,v1=zz')).status).toBe(401);
    expect((await h.req('POST', '/v1/payments/webhooks/pay.other', { body: ev })).status).toBe(404);
    expect(verifySignedBody(raw, signWebhook(SECRET, raw, h.deps.now()), SECRET, h.deps.now())).toBe(true);
    // Rejected events are not recorded.
    const n = (await h.deps.db.sys((q) => q.query<any>(`SELECT count(*)::int n FROM payment_webhooks WHERE event_id='evt_forged_0001'`))).rows[0].n;
    expect(n).toBe(0);
  });

  it('a failed payment is marked failed, credits nothing and tells the payer; amount mismatches are held', async () => {
    const before = await balance();
    const co = await h.req('POST', '/v1/wallet/topups/checkout', { as: U.driver, body: { amountMinor: 2000, idempotencyKey: 'checkout-0002-abcd' } });
    const pay = (await h.deps.db.sys((q) => q.query<any>('SELECT * FROM payments WHERE id=$1', [co.json.paymentId]))).rows[0];
    expect((await hook({ id: 'evt_mismatch_1', type: 'payment.captured', providerRef: pay.provider_ref, amountMinor: 2001, currency: 'XCD', occurredAt: h.deps.now().toISOString() })).json.outcome).toBe('amount_mismatch');
    expect((await hook({ id: 'evt_fail_1', type: 'payment.failed', providerRef: pay.provider_ref, amountMinor: 2000, currency: 'XCD', occurredAt: h.deps.now().toISOString() })).json.outcome).toBe('applied');
    expect(await balance()).toBe(before);
    expect((await h.req('GET', `/v1/payments/${co.json.paymentId}/status`, { as: U.driver })).json.status).toBe('failed');
    // A later "captured" for a failed payment is not applied, and (Phase 6.4) is flagged for review and alerted
    // rather than silently treated as already handled: the provider may have taken the money.
    expect((await hook({ id: 'evt_late_cap', type: 'payment.captured', providerRef: pay.provider_ref, amountMinor: 2000, currency: 'XCD', occurredAt: h.deps.now().toISOString() })).json.outcome).toBe('needs_review');
    expect(await balance()).toBe(before);
    expect((await h.req('GET', '/v1/notifications', { as: U.driver })).json.data.some((n: any) => n.title === 'Top-up failed')).toBe(true);
  });

  it('the sandbox checkout completion goes through the same signed path', async () => {
    const before = await balance();
    const co = await h.req('POST', '/v1/wallet/topups/checkout', { as: U.driver, body: { amountMinor: 1500, idempotencyKey: 'checkout-0003-abcd' } });
    expect((await h.req('POST', '/v1/payments/sandbox/complete', { as: U.synth1, body: { paymentId: co.json.paymentId, outcome: 'captured' } })).status).toBe(404);
    const r = await h.req('POST', '/v1/payments/sandbox/complete', { as: U.driver, body: { paymentId: co.json.paymentId, outcome: 'captured' } });
    expect(r.json.outcome).toBe('applied');
    expect(await balance()).toBe(before + 1500);
  });
});

describe('reconciliation', () => {
  it('balances when the provider report matches, and flags drift', async () => {
    // A fresh day with only payments made through the simulator (seeded history was never "settled" by it).
    h.advance(3 * 86_400_000);
    const date = h.deps.now().toISOString().slice(0, 10);
    expect((await h.req('POST', '/v1/wallet/topups', { as: U.driver, body: { amountMinor: 2500, idempotencyKey: 'recon-topup-0001' } })).status).toBe(201);
    const co = await h.req('POST', '/v1/wallet/topups/checkout', { as: U.driver, body: { amountMinor: 1200, idempotencyKey: 'recon-checkout-0001' } });
    await h.req('POST', '/v1/payments/sandbox/complete', { as: U.driver, body: { paymentId: co.json.paymentId, outcome: 'captured' } });
    const ok = await reconcile(h.deps, date);
    expect(ok.missingAtProvider).toEqual([]);
    expect(ok.matched).toBe(2);
    expect(ok.balanced).toBe(true);
    const ledger = (h.deps.payments as any).ledger as any[];
    ledger.push({ providerRef: 'SBX-ORPHAN', kind: 'capture', amountMinor: 700, currency: 'XCD', settledAt: h.deps.now().toISOString() });
    const line = ledger.find((l) => l.kind === 'capture' && l.providerRef !== 'SBX-ORPHAN' && l.settledAt.startsWith(date));
    line.amountMinor += 1;
    const bad = await reconcile(h.deps, date);
    expect(bad.balanced).toBe(false);
    expect(bad.missingInTropos.map((x) => x.providerRef)).toContain('SBX-ORPHAN');
    expect(bad.amountMismatches.length).toBe(1);
    line.amountMinor -= 1;
    ledger.splice(ledger.findIndex((l) => l.providerRef === 'SBX-ORPHAN'), 1);
  });

  it('is limited to operators of the requested organisation (cross-tenant negative)', async () => {
    const date = h.deps.now().toISOString().slice(0, 10);
    expect((await h.req('GET', `/v1/payments/reconciliation?date=${date}&tenantId=ten_reap`, { as: U.operator })).status).toBe(200);
    expect((await h.req('GET', `/v1/payments/reconciliation?date=${date}&tenantId=ten_green`, { as: U.operator })).status).toBe(403);
    expect((await h.req('GET', `/v1/payments/reconciliation?date=${date}&tenantId=ten_reap`, { as: U.driver })).status).toBe(403);
    expect((await h.req('GET', `/v1/payments/reconciliation?date=bad&tenantId=ten_reap`, { as: U.operator })).status).toBe(400);
    expect((await h.req('GET', `/v1/payments/reconciliation?date=${date}&tenantId=ten_reap`)).status).toBe(401);
  });
});
