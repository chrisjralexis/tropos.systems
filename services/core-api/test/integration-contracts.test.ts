// C.10.4: what every adapter of a kind must do, whoever writes it. To test a new one, call the contract below with your
// adapter and a stand-in for the other side (docs/handbook/08-integrations.md §8.3). Energy connectors have their own
// contract in connectors-contract.test.ts. Everything here is synthetic: no network, account, card or equipment.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Profile, READ_FUNCTION_CODES, registerCount } from '@tropos/edge-protocol';
import { harness } from './helpers';
import type { PaymentProvider, WebhookEvent } from '../src/integrations/payments/types';
import { createPaymentSandbox, signWebhook } from '../src/integrations/payments/sandbox';
import type { ChargerRef, ChargingAdapter } from '../src/integrations/charging/types';
import { createChargingSimulator } from '../src/integrations/charging/simulator';
import { createCitrineOsAdapter } from '../src/integrations/charging/citrineos';

const NOW = new Date('2026-12-22T15:00:00Z');

// ── Payment provider ──
interface PaymentCase {
  make(): PaymentProvider;
  /** Headers as the provider sends them for this body, signed at `at`. */
  sign(body: string, secret: string, at: Date): Record<string, string>;
  /** The provider's own message for a captured payment. */
  capturedMessage(e: { id: string; providerRef: string; amountMinor: number; currency: string }): string;
}
function paymentProviderContract(name: string, k: PaymentCase) {
  describe(`payment provider contract: ${name}`, () => {
    const secret = 'synthetic-webhook-secret-0123456789abcdef';
    const message = k.capturedMessage({ id: 'evt_1', providerRef: 'ref_1', amountMinor: 1250, currency: 'XCD' });
    it('reads a message only when it is signed with our secret and recent', () => {
      const p = k.make();
      const e = p.verifyWebhook(message, k.sign(message, secret, NOW), secret, NOW) as WebhookEvent;
      expect(e).toMatchObject({ id: 'evt_1', type: 'payment.captured', providerRef: 'ref_1', amountMinor: 1250, currency: 'XCD' });
      expect(p.verifyWebhook(message, {}, secret, NOW), 'unsigned').toBeNull();
      expect(p.verifyWebhook(message, k.sign(message, 'another-secret-0123456789abcdef-xxxx', NOW), secret, NOW), 'other secret').toBeNull();
      expect(p.verifyWebhook(message.replace('1250', '9950'), k.sign(message, secret, NOW), secret, NOW), 'changed amount').toBeNull();
      expect(p.verifyWebhook(message, k.sign(message, secret, new Date(NOW.getTime() - 3_600_000)), secret, NOW), 'an hour old').toBeNull();
      expect(p.verifyWebhook('not json', k.sign('not json', secret, NOW), secret, NOW), 'unreadable').toBeNull();
    });
    it('never sends card data to Tropos: checkout happens at the provider, for whole cents and a currency', async () => {
      const c = await k.make().createCheckout({ amountMinor: 1250, currency: 'XCD', reference: 'pay_1', returnUrl: 'https://app.example.invalid/back', description: 'Top-up' });
      expect(c.providerRef).toBeTruthy(); expect(c.checkoutUrl).toMatch(/^[a-z]+:\/\//); expect(Date.parse(c.expiresAt)).toBeGreaterThan(0);
      expect(Object.keys(c).join(' ')).not.toMatch(/pan|cvv|card/i);
    });
    it('reports what it settled in whole cents with a currency, and answers for an unknown reference "not found", not "declined"', async () => {
      const p = k.make();
      const r = await p.capture({ amountMinor: 1200, currency: 'XCD', reference: 'pay_2', method: 'card_sandbox' });
      expect(['authorised', 'captured', 'declined', 'failed']).toContain(r.status);
      for (const l of await p.settlement(new Date().toISOString().slice(0, 10))) { expect(Number.isInteger(l.amountMinor)).toBe(true); expect(l.currency).toMatch(/^[A-Z]{3}$/); }
      if (p.lookup) expect(await p.lookup('pay_never_sent')).toMatchObject({ found: false, status: 'not_found', amountMinor: null });
    });
  });
}
paymentProviderContract('sandbox', {
  make: () => createPaymentSandbox(),
  sign: (body, secret, at) => ({ 'x-tropos-signature': signWebhook(secret, body, at) }),
  capturedMessage: (e) => JSON.stringify({ ...e, type: 'payment.captured', occurredAt: NOW.toISOString() }),
});

// ── Charging ──
const charger: ChargerRef = { chargerId: 'chg_1', ocppId: 'SYN-1', connectorNo: 1, lastSeenAt: NOW.toISOString(), connectorStatus: 'available', powerKw: 22, mode: 'AC' };
function chargingAdapterContract(name: string, k: { answering(): ChargingAdapter; silent(): ChargingAdapter; silentCharger?: ChargerRef }) {
  describe(`charging adapter contract: ${name}`, () => {
    it('accepts an order the other side confirmed', async () => {
      expect((await k.answering().remoteStart(charger, 'ses_1')).state).toBe('accepted');
    });
    it('no answer is "timeout", never "accepted": the charger may or may not have acted', async () => {
      const a = k.silent(), ref = k.silentCharger ?? charger;
      for (const r of [await a.remoteStart(ref, 'ses_1'), await a.remoteStop(ref, 'ses_1'), await a.command(ref, 'hard_reset')]) {
        expect(r.state).toBe('timeout'); expect(r.detail.length).toBeGreaterThan(5);
      }
    });
    it('says whether it is a simulation', () => { expect(typeof k.answering().simulated).toBe('boolean'); expect(k.answering().key).toMatch(/^[a-z0-9.]+$/); });
  });
}
chargingAdapterContract('simulator', {
  answering: () => createChargingSimulator({ now: () => NOW }), silent: () => createChargingSimulator({ now: () => NOW }),
  silentCharger: { ...charger, connectorStatus: 'offline', lastSeenAt: null },
});
const citrine = (f: typeof fetch) => createCitrineOsAdapter({ baseUrl: 'http://csms.example.invalid', tenantId: 1, callbackBase: null, callbackToken: null,
  version: async () => '2.0.1', csmsTransactionId: async () => 'tx1', idTag: async () => 'TR1', fetch: f });
chargingAdapterContract('CitrineOS (stand-in server)', {
  answering: () => citrine((async () => new Response(JSON.stringify([{ success: true }]), { status: 200 })) as unknown as typeof fetch),
  silent: () => citrine((async () => { throw new TypeError('fetch failed'); }) as unknown as typeof fetch),
});

// ── Equipment profiles (Edge) ──
describe('equipment profile contract: every profile in the database', () => {
  let h: Awaited<ReturnType<typeof harness>>;
  let rows: Record<string, any>[] = [];
  beforeAll(async () => { h = await harness(); rows = await h.deps.db.sys(async (q) => (await q.query<Record<string, any>>('SELECT * FROM edge_profiles')).rows); });
  afterAll(async () => { await h.close(); });
  it('is complete, reads only, names its source document, and claims no more than its evidence', () => {
    expect(rows.length).toBeGreaterThan(0);
    for (const r of rows) {
      const ref = `${r.key}@${r.version}`;
      const p = Profile.parse({ key: r.key, version: r.version, manufacturer: r.manufacturer, model: r.model, firmware: r.firmware, verification: r.verification,
        sourceDocument: r.source_document, minPollSeconds: r.min_poll_seconds, parameters: r.definition.parameters });
      expect(new Set(p.parameters.map((x) => x.name)).size, `${ref}: a parameter is named twice`).toBe(p.parameters.length);
      for (const x of p.parameters) {
        expect(READ_FUNCTION_CODES, `${ref} ${x.name}`).toContain(x.functionCode);
        expect(x.register + registerCount(x.type), `${ref} ${x.name}`).toBeLessThanOrEqual(65536);
        // A counter of energy and a power now are different things; a wrong kind would add up instantaneous values.
        if (/^k?Wh$/.test(x.unit)) expect(x.kind, `${ref} ${x.name}`).toBe('cumulative');
        if (/^k?W$/.test(x.unit)) expect(x.kind, `${ref} ${x.name}`).toBe('instantaneous');
      }
      if (/synthetic/i.test(r.key + r.manufacturer)) expect(p.verification, ref).toBe('synthetic');
      else {
        // A real product: the firmware the document covers must be stated. No bench or site test has taken place yet.
        expect(p.firmware, `${ref}: firmware range of the source document`).toBeTruthy();
        expect(p.verification, `${ref}: evidence for a higher level belongs in docs/100`).toBe('documentation_reviewed');
      }
    }
  });
});
