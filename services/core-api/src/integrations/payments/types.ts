// Payment provider contract — provider-neutral, shaped for Caribbean gateways (WiPay, PowerTranz /
// First Atlantic Commerce, acquiring-bank gateways) as well as global ones.
//
// Rules every implementation must follow:
//  • Card data never touches Tropos: hosted checkout (redirect / hosted fields) or provider tokens only
//    (PCI DSS SAQ-A scope). Tropos stores provider references, never PANs or CVVs.
//  • Every state change the provider reports asynchronously arrives as a SIGNED webhook, verified with
//    verifyWebhook() before anything is read from the body; replays outside the tolerance are refused.
//  • capture/refund are idempotent on `reference` (the provider must de-duplicate on it).
//  • settlement() feeds daily reconciliation against the Tropos ledger.
export interface PaymentResult { status: 'authorised' | 'captured' | 'declined' | 'failed'; providerRef: string; detail: string }

export interface CheckoutSession { providerRef: string; checkoutUrl: string; expiresAt: string }

export type WebhookEventType = 'payment.captured' | 'payment.failed' | 'refund.processed' | 'refund.failed' | 'chargeback.opened' | 'chargeback.won' | 'chargeback.lost';
export interface WebhookEvent { id: string; type: WebhookEventType; providerRef: string; amountMinor: number; currency: string; occurredAt: string; detail?: string }

export interface SettlementLine { providerRef: string; kind: 'capture' | 'refund'; amountMinor: number; currency: string; settledAt: string }

export interface PaymentProvider {
  key: string;
  simulated: boolean;
  capture(input: { amountMinor: number; currency: string; reference: string; method: string }): Promise<PaymentResult>;
  refund(input: { providerRef: string; amountMinor: number; currency: string; reference: string }): Promise<{ status: 'processed' | 'failed'; providerRef: string }>;
  /** Hosted checkout: the payer enters card details on the provider's page, never in Tropos. */
  createCheckout(input: { amountMinor: number; currency: string; reference: string; returnUrl: string; description: string }): Promise<CheckoutSession>;
  /** Verify a webhook's signature and freshness, then parse it. Returns null when it must be rejected. */
  verifyWebhook(rawBody: string, headers: Record<string, string | undefined>, secret: string, now: Date): WebhookEvent | null;
  /** Provider's settled transactions for one UTC day (for reconciliation). */
  settlement(dayUtc: string): Promise<SettlementLine[]>;
  /**
   * Look up what the provider recorded for OUR reference (the Tropos payment id sent as `reference`). Optional: a
   * real provider's lookup is implemented only against its verified documentation. The result is provider EVIDENCE
   * for a reconciliation case; it never changes a payment by itself.
   */
  lookup?(reference: string): Promise<ProviderLookup>;
}
export interface ProviderLookup { found: boolean; status: 'captured' | 'declined' | 'not_found' | 'unknown'; providerRef: string | null; amountMinor: number | null; currency: string | null; recordedAt: string | null }

/**
 * Webhook signing secrets for one provider, newest first. Each provider has its own secret:
 * PAYMENT_WEBHOOK_SECRET_<PROVIDER> (e.g. PAYMENT_WEBHOOK_SECRET_PAY_SANDBOX), as "current" or
 * "current,previous" while rotating. PAYMENT_WEBHOOK_SECRET is the fallback for the simulator.
 */
export function webhookSecrets(env: NodeJS.ProcessEnv, provider: string, fallback: string): string[] {
  const v = env[`PAYMENT_WEBHOOK_SECRET_${provider.toUpperCase().replace(/[^A-Z0-9]/g, '_')}`];
  const list = (v ?? '').split(',').map((x) => x.trim()).filter(Boolean);
  return list.length ? list.slice(0, 2) : [fallback];
}
