-- 0023 — A payer can read their own payment records (Phase 5.5 finding).
-- payments and refunds carried only tenant isolation, and a charging payment belongs to the OPERATOR's tenant.
-- Under row-level security a driver therefore saw none of their own payments: session lists returned no payment
-- status or receipt number, so "unpaid" could never be shown and spending totals could not distinguish captured
-- from unpaid. Read-only, and only rows whose payer is the caller; writes remain tenant-isolated.
CREATE POLICY payments_payer_read ON payments FOR SELECT USING (user_id = tropos_user());
CREATE POLICY refunds_payer_read ON refunds FOR SELECT USING (
  EXISTS (SELECT 1 FROM payments p WHERE p.id = refunds.payment_id AND p.user_id = tropos_user())
);
