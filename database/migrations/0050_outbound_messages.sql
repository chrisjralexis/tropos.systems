-- Phase C.7.3: provider-independent transactional messages (e-mail now, SMS later). An outbox: the business
-- transaction writes the message and its delivery job together, so a message is never lost or sent for an action that
-- rolled back. No grant to tropos_app: only src/services/messages.ts and the platform message routes read or write it.
--
-- Secrets (an invitation's single-use token) are NEVER stored in plain text: `secret_ciphertext` is AES-256-GCM under a
-- key derived from SESSION_SECRET, and it is erased as soon as the message is sent, fails for good, is cancelled, or
-- the secret expires (whichever comes first). `params` holds only non-secret template values.
CREATE TABLE outbound_messages (
  id                 TEXT PRIMARY KEY,
  channel            TEXT NOT NULL CHECK (channel IN ('email','sms')),
  template           TEXT NOT NULL,
  recipient          TEXT NOT NULL,
  tenant_id          TEXT REFERENCES tenants(id),
  jurisdiction       TEXT REFERENCES transition_jurisdictions(code),
  subject_type       TEXT,
  subject_id         TEXT,
  idempotency_key    TEXT NOT NULL UNIQUE,
  params             JSONB NOT NULL DEFAULT '{}'::jsonb,
  secret_ciphertext  TEXT,
  secret_expires_at  TIMESTAMPTZ,
  state              TEXT NOT NULL CHECK (state IN ('queued','sent','failed','not_configured','rate_limited','cancelled','delivered','bounced')),
  provider           TEXT,
  provider_message_id TEXT,
  attempts           INT NOT NULL DEFAULT 0,
  last_error         TEXT,
  created_by         TEXT REFERENCES users(id),
  created_at         TIMESTAMPTZ NOT NULL,
  updated_at         TIMESTAMPTZ NOT NULL,
  sent_at            TIMESTAMPTZ,
  -- Reserved for provider delivery events (webhooks), not yet connected.
  delivered_at       TIMESTAMPTZ,
  bounced_at         TIMESTAMPTZ,
  -- A secret may only be held while the message can still be sent.
  CHECK (secret_ciphertext IS NULL OR state = 'queued')
);
CREATE INDEX outbound_messages_recipient ON outbound_messages (lower(recipient), created_at);
CREATE INDEX outbound_messages_scope ON outbound_messages (coalesce(tenant_id, jurisdiction, ''), created_at);
CREATE INDEX outbound_messages_subject ON outbound_messages (subject_type, subject_id, created_at DESC);
CREATE INDEX outbound_messages_state ON outbound_messages (state, created_at DESC);

-- Operational notifications by e-mail are opt-in per person (off unless they turn it on).
ALTER TABLE privacy_preferences ADD COLUMN notify_email BOOLEAN NOT NULL DEFAULT false;
