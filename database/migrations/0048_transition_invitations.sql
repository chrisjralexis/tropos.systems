-- Phase C.6.2: invitations for institutional (Transition-only) people. Same design as organisation invitations
-- (0006 + C.3 INV-01/02): only a SHA-256 of the single-use token is stored; acceptance locks the row; expiry and
-- revocation are final. An accepted invitation grants exactly one Transition role in one jurisdiction for one agency;
-- it never creates a membership in a commercial organisation. The 0044 trigger enforces separation of duties at
-- acceptance too. No grant to tropos_app: only src/modules/transition-admin.ts reads or writes this table.
CREATE TABLE transition_invitations (
  id               TEXT PRIMARY KEY,
  jurisdiction     TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  agency_id        TEXT NOT NULL REFERENCES transition_agencies(id),
  email            TEXT NOT NULL,
  role             TEXT NOT NULL CHECK (role IN ('viewer','contributor','reviewer','publisher')),
  token_hash       TEXT NOT NULL UNIQUE,
  invited_by       TEXT NOT NULL REFERENCES users(id),
  expires_at       TIMESTAMPTZ NOT NULL,
  accepted_at      TIMESTAMPTZ,
  accepted_user_id TEXT REFERENCES users(id),
  revoked_at       TIMESTAMPTZ,
  revoked_by       TEXT REFERENCES users(id),
  created_at       TIMESTAMPTZ NOT NULL,
  CHECK (accepted_at IS NULL OR revoked_at IS NULL)
);
-- One pending invitation per person, jurisdiction and role.
CREATE UNIQUE INDEX transition_invitations_pending ON transition_invitations (lower(email), jurisdiction, role) WHERE accepted_at IS NULL AND revoked_at IS NULL;
CREATE INDEX transition_invitations_jur ON transition_invitations (jurisdiction, created_at DESC);
