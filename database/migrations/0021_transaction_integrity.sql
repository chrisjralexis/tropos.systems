-- 0021 — Transaction integrity under concurrency (Phase 5.5, priority zero).
-- Reproduced on PostgreSQL 16 with two application instances before this change (test/concurrency.test.ts):
-- one idempotency key credited a wallet six times; one driver held two active sessions.

-- 1. Idempotency keys are CLAIMED before the mutation runs (state 'pending'), then completed with the response.
--    A concurrent duplicate sees the claim and does not execute. A failed attempt is marked 'failed' and may be
--    claimed again with the same key (the application role has no DELETE on this table).
ALTER TABLE idempotency_keys ALTER COLUMN response DROP NOT NULL;
ALTER TABLE idempotency_keys ALTER COLUMN status_code DROP NOT NULL;
ALTER TABLE idempotency_keys ADD COLUMN state TEXT NOT NULL DEFAULT 'completed' CHECK (state IN ('pending', 'completed', 'failed'));
ALTER TABLE idempotency_keys ADD COLUMN updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

-- 2. One session per driver that still occupies a charger (per connector already exists:
--    sessions_active_connector_uq). 'finishing' is excluded: the charger has confirmed the end and Tropos is
--    only pricing it, so the driver may start again. The session row is now inserted (reserved) BEFORE the
--    remote start is sent, so these indexes stop a second start from ever reaching a charger, on any number
--    of API instances.
CREATE UNIQUE INDEX sessions_active_user_uq ON charging_sessions (user_id)
  WHERE state IN ('requested','authorising','handshake','charging','suspended');

-- 3. Financial backstops (the application already guards these; the database now enforces them):
--    one payment per charging session, one wallet debit per session, one wallet credit per top-up payment.
CREATE UNIQUE INDEX payments_one_per_session ON payments (session_id) WHERE session_id IS NOT NULL;
CREATE UNIQUE INDEX ledger_one_charge_per_session ON ledger_entries (session_id) WHERE kind = 'charge' AND session_id IS NOT NULL;
CREATE UNIQUE INDEX ledger_one_topup_per_payment ON ledger_entries (payment_id) WHERE kind = 'topup' AND payment_id IS NOT NULL;
