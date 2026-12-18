-- 0035 — Reconciliation events can be attributed to the SYSTEM (Phase 6.5).
--
-- Why: a provider event that contradicts a recorded outcome (for example a signed "captured" webhook for a payment
-- Tropos recorded as failed) is written to the payment's reconciliation history by the webhook handler, not by a
-- person. Until now actor_user_id was NOT NULL, so Phase 6.4 attributed that entry to whoever had opened or resolved
-- the earlier case — a person who did nothing. An audit history must not say that.
--
-- Change: actor_user_id becomes nullable and actor_system (for example 'webhook:pay.sandbox:evt_123') is added.
-- Exactly one of the two is set on every row. Existing rows all have a person and no system actor, so they satisfy
-- the constraint unchanged; the append-only trigger (0033) is not involved (no row is updated).
--
-- Compatibility: older application code never writes actor_system and always writes actor_user_id, which the
-- constraint accepts, so rolling the application back over this migration is safe. Rolling the migration itself back
-- is NOT supported once system rows exist (they have no person to attribute); restore from backup instead.
ALTER TABLE payment_recon_events ALTER COLUMN actor_user_id DROP NOT NULL;
ALTER TABLE payment_recon_events ADD COLUMN actor_system TEXT;
ALTER TABLE payment_recon_events ADD CONSTRAINT payment_recon_events_one_actor
  CHECK ((actor_user_id IS NULL) <> (actor_system IS NULL));
COMMENT ON COLUMN payment_recon_events.actor_system IS 'Set instead of actor_user_id when the system (for example a provider webhook) recorded the event: "webhook:<provider>:<event id>".';
