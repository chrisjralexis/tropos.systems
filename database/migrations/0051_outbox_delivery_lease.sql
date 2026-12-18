-- Phase C.8.2B: outbox delivery fencing (defects C8-02..C8-05, docs/qa/c8-security-disclosure-assurance.md).
--
-- Before: a message stayed `queued` while its provider call was in flight, so a second worker (a job whose 5-minute
-- lease expired, or a duplicate job) could claim the same message and send it again.
--
-- Now: delivery CLAIMS the message by moving it to `sending` with a random lease token and a lease expiry. Only the
-- holder of the current token may record the outcome. A message found in `sending` after its lease expired has an
-- UNKNOWN outcome (the worker stopped mid-call): it is resent only through a provider that de-duplicates on the
-- message's idempotency key; otherwise it is marked `unknown` for an administrator, never resent blindly.
-- `unknown` is also used when a provider's answer is ambiguous (for example a timeout after the request was sent).
ALTER TABLE outbound_messages ADD COLUMN lease_token TEXT, ADD COLUMN lease_until TIMESTAMPTZ;

ALTER TABLE outbound_messages DROP CONSTRAINT outbound_messages_state_check;
ALTER TABLE outbound_messages ADD CONSTRAINT outbound_messages_state_check
  CHECK (state IN ('queued','sending','sent','failed','unknown','not_configured','rate_limited','cancelled','delivered','bounced'));

-- A secret may only be held while the message can still be sent (queued, or being sent under a lease).
ALTER TABLE outbound_messages DROP CONSTRAINT outbound_messages_check;
ALTER TABLE outbound_messages ADD CONSTRAINT outbound_messages_secret_state CHECK (secret_ciphertext IS NULL OR state IN ('queued','sending'));

-- A lease exists exactly while a message is being sent.
ALTER TABLE outbound_messages ADD CONSTRAINT outbound_messages_lease CHECK ((state = 'sending') = (lease_token IS NOT NULL AND lease_until IS NOT NULL));
