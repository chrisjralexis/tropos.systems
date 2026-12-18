// Local payment simulator. SIMULATION ONLY — no network, no card data, no real money.
//  • capture: amounts ending in 13 cents decline (test hook); everything else captures.
//  • createCheckout: returns a sandbox URL; the payer "pays" by POST /v1/payments/sandbox/complete,
//    which emits a signed webhook exactly like a real provider would.
//  • Webhooks: `x-tropos-signature: t=<unix>,v1=<hex HMAC-SHA256(secret, "<t>.<body>")>`, 300 s tolerance.
//  • settlement: everything the simulator captured/refunded that day (tests can inject drift).
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { PaymentProvider, SettlementLine, WebhookEvent } from './types';

export const WEBHOOK_TOLERANCE_S = 300;

export function signWebhook(secret: string, body: string, at: Date): string {
  const t = Math.floor(at.getTime() / 1000);
  return `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`;
}

export function verifySignedBody(rawBody: string, header: string | undefined, secret: string, now: Date): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(',').map((kv) => kv.trim().split('=') as [string, string]));
  const t = Number(parts.t);
  if (!Number.isFinite(t) || !parts.v1 || !/^[0-9a-f]{64}$/.test(parts.v1)) return false;
  if (Math.abs(now.getTime() / 1000 - t) > WEBHOOK_TOLERANCE_S) return false; // replay / clock-skew guard
  const want = createHmac('sha256', secret).update(`${t}.${rawBody}`).digest();
  return timingSafeEqual(want, Buffer.from(parts.v1, 'hex'));
}

export interface PaymentSandbox extends PaymentProvider {
  /** Test hook: settlement lines the "provider" reports (mutable to simulate drift). */
  ledger: SettlementLine[];
}

export function createPaymentSandbox(opts: { now?: () => Date } = {}): PaymentSandbox {
  let n = 0;
  const ledger: SettlementLine[] = [];
  /** What the simulated provider did per Tropos reference (for lookup). */
  const byReference = new Map<string, { status: 'captured' | 'declined'; providerRef: string; amountMinor: number; currency: string; at: string }>();
  const day = () => (opts.now?.() ?? new Date()).toISOString();
  return {
    key: 'pay.sandbox',
    simulated: true,
    ledger,
    async capture({ amountMinor, method, currency, reference }) {
      n++;
      if (method === 'card_sandbox' && amountMinor % 100 === 13) { byReference.set(reference, { status: 'declined', providerRef: `SBX-D${n}`, amountMinor, currency, at: day() }); return { status: 'declined', providerRef: `SBX-D${n}`, detail: 'Card declined (sandbox test amount)' }; }
      const providerRef = `SBX-${Date.now()}-${n}`;
      ledger.push({ providerRef, kind: 'capture', amountMinor, currency, settledAt: day() });
      byReference.set(reference, { status: 'captured', providerRef, amountMinor, currency, at: day() });
      return { status: 'captured', providerRef, detail: 'Captured (sandbox)' };
    },
    async refund({ providerRef, amountMinor, currency }) {
      const ref = `${providerRef}-R${++n}`;
      ledger.push({ providerRef, kind: 'refund', amountMinor, currency, settledAt: day() });
      return { status: 'processed', providerRef: ref };
    },
    async createCheckout({ reference, returnUrl }) {
      const providerRef = `SBX-CO-${++n}-${reference.slice(-8)}`;
      return { providerRef, checkoutUrl: `sandbox://checkout/${providerRef}?return=${encodeURIComponent(returnUrl)}`, expiresAt: new Date(Date.now() + 30 * 60_000).toISOString() };
    },
    verifyWebhook(rawBody, headers, secret, now) {
      if (!verifySignedBody(rawBody, headers['x-tropos-signature'], secret, now)) return null;
      let e: WebhookEvent;
      try { e = JSON.parse(rawBody) as WebhookEvent; } catch { return null; }
      const types = ['payment.captured', 'payment.failed', 'refund.processed', 'refund.failed', 'chargeback.opened', 'chargeback.won', 'chargeback.lost'];
      if (typeof e?.id !== 'string' || !types.includes(e.type) || typeof e.providerRef !== 'string' || !Number.isInteger(e.amountMinor) || typeof e.currency !== 'string') return null;
      return e;
    },
    async settlement(dayUtc) { return ledger.filter((l) => l.settledAt.slice(0, 10) === dayUtc); },
    async lookup(reference) {
      const r = byReference.get(reference);
      return r ? { found: true, status: r.status, providerRef: r.providerRef, amountMinor: r.amountMinor, currency: r.currency, recordedAt: r.at }
        : { found: false, status: 'not_found', providerRef: null, amountMinor: null, currency: null, recordedAt: null };
    },
  };
}
