import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { signWebhook } from '../src/integrations/payments/sandbox';
import { splitLike } from '../src/modules/accounting';

const SECRET = 'dev-only-webhook-secret-change-me-0000';
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });
let n = 0;
const hook = (type: string, providerRef: string, amountMinor: number, extra: Record<string, unknown> = {}) => {
  const event = { id: `evt_cb_${++n}`, type, providerRef, amountMinor, currency: 'XCD', occurredAt: h.deps.now().toISOString(), ...extra };
  return h.req('POST', '/v1/payments/webhooks/pay.sandbox', { headers: { 'x-tropos-signature': signWebhook(SECRET, JSON.stringify(event), h.deps.now()) }, body: event });
};

describe('chargebacks (provider-neutral)', () => {
  it('opened → alert + dispute record; lost → closed and booked as a loss; customer never auto-debited', async () => {
    const pay = (await h.deps.db.sys((q) => q.query<any>(`SELECT id, provider_ref, amount_minor, user_id FROM payments WHERE tenant_id='ten_reap' AND provider='pay.sandbox' AND status='captured' ORDER BY created_at DESC LIMIT 1`))).rows[0];
    const wallet = async () => (await h.deps.db.sys((q) => q.query<any>('SELECT balance_minor FROM wallets WHERE user_id=$1', [pay.user_id]))).rows[0]?.balance_minor ?? null;
    const before = await wallet();
    expect((await hook('chargeback.opened', pay.provider_ref, Number(pay.amount_minor), { detail: 'fraudulent' })).json.outcome).toBe('applied');
    expect((await hook('chargeback.opened', pay.provider_ref, Number(pay.amount_minor))).json.outcome).toBe('already_applied');
    expect((await hook('chargeback.opened', pay.provider_ref, Number(pay.amount_minor) + 1)).json.outcome).toBe('amount_mismatch');
    expect((await h.req('GET', '/v1/accounting/journal?tenantId=ten_reap&from=2026-11-01&to=2026-11-21', { as: U.operator })).json.lines.some((l: any) => l.account === '6100')).toBe(false);
    expect((await hook('chargeback.lost', pay.provider_ref, Number(pay.amount_minor))).json.outcome).toBe('applied');
    expect(await wallet()).toEqual(before);
    const d = (await h.deps.db.sys((q) => q.query<any>('SELECT state FROM payment_disputes WHERE payment_id=$1', [pay.id]))).rows;
    expect(d.map((x: any) => x.state)).toEqual(['lost']);
    expect((await hook('chargeback.won', pay.provider_ref, Number(pay.amount_minor))).json.outcome).toBe('needs_review'); // nothing open
  });
});

describe('accounting journal export', () => {
  it('is balanced per currency, splits VAT, and books lost chargebacks', async () => {
    const r = await h.req('GET', '/v1/accounting/journal?tenantId=ten_reap&from=2026-09-01&to=2026-11-21', { as: U.operator });
    expect(r.status).toBe(200);
    expect(r.json.balanced).toBe(true);
    expect(r.json.lines.length).toBeGreaterThan(100);
    const accounts = new Set(r.json.lines.map((l: any) => l.account));
    for (const a of ['1100', '1200', '2100', '2200', '4000', '6100']) expect(accounts.has(a)).toBe(true);
    for (const l of r.json.lines) expect(Number.isInteger(l.debitMinor) && Number.isInteger(l.creditMinor)).toBe(true);
    const csv = String((await h.req('GET', '/v1/accounting/journal?tenantId=ten_reap&from=2026-09-01&to=2026-11-21&format=csv', { as: U.operator })).json);
    expect(csv.split('\r\n')[0]).toContain('date,reference,account,account_name,debit,credit,currency,memo');
  });
  it('refund VAT split matches the sale proportion', () => {
    expect(splitLike(1150, 1150, 150)).toEqual({ net: 1000, tax: 150 });
    expect(splitLike(575, 1150, 150)).toEqual({ net: 500, tax: 75 });
    expect(splitLike(100, 0, 0)).toEqual({ net: 100, tax: 0 });
  });
  it('is restricted to finance roles of the organisation (cross-tenant negative)', async () => {
    expect((await h.req('GET', '/v1/accounting/journal?tenantId=ten_reap&from=2026-09-01&to=2026-11-21', { as: U.greenOp })).status).toBe(403);
    expect((await h.req('GET', '/v1/accounting/journal?tenantId=ten_reap&from=2026-09-01&to=2026-11-21', { as: U.host })).status).toBe(403);
    expect((await h.req('GET', '/v1/accounting/journal?tenantId=ten_reap&from=2026-09-01&to=2026-11-21', { as: U.admin })).status).toBe(403);
    expect((await h.req('GET', '/v1/accounting/journal?tenantId=ten_reap&from=2024-01-01&to=2026-11-21', { as: U.operator })).status).toBe(400);
  });
});
