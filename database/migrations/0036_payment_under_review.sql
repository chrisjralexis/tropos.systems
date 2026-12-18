-- 0036 — A payment's dispute state is recorded on the payment (Phase 6.6).
--
-- Why: Phase 6.5 holds a provider "captured" event for a payment recorded failed/declined as needs_review and lets a
-- person settle it through an exception case. Until settled, the payment's outcome is NOT final, but session views,
-- support cases and receipts read payments.status and showed "failed". The under-review fact lived only in
-- payment_webhooks, which the application role cannot read (and should not). Recording it on the payment lets every
-- view, under the existing row-level security, show "under review" consistently.
--
-- under_review_since: set by the webhook handler when it holds a contradictory capture; cleared when an exception case
-- for the payment is resolved. NULL = no unresolved contradiction.
--
-- Backfill: payments that already have an unresolved contradiction (same rule as the Phase 6.5 exception list).
-- Compatibility: additive; older application code ignores the column. Application rollback is safe.
ALTER TABLE payments ADD COLUMN under_review_since TIMESTAMPTZ;
COMMENT ON COLUMN payments.under_review_since IS 'Set while a provider-reported capture contradicts a failed/declined status and no exception case has settled it (Phase 6.6).';

UPDATE payments p SET under_review_since = w.received_at
FROM (SELECT DISTINCT ON (provider, payload->>'providerRef') provider, payload->>'providerRef' AS ref, received_at
        FROM payment_webhooks WHERE event_type = 'payment.captured' AND outcome = 'needs_review'
        ORDER BY provider, payload->>'providerRef', received_at DESC) w
WHERE p.provider = w.provider AND p.provider_ref = w.ref AND p.status IN ('failed', 'declined')
  AND w.received_at > coalesce((SELECT max(resolved_at) FROM payment_recon_cases k WHERE k.payment_id = p.id AND k.state = 'resolved'), '-infinity'::timestamptz);
