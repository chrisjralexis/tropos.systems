-- Tropos Core — 0007 closed-beta readiness.
-- Sessions & refresh tokens, background jobs, shared rate limits, privacy (preferences,
-- exports, erasure, retention), notifications, object-stored documents, payment webhooks,
-- maintenance schedules, and deletion protection for financial and audit records.
-- Additive only.

-- ── Sessions (Tropos-issued after IdP / dev sign-in) ─────────────────
CREATE TABLE auth_sessions (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id),
  family_id     TEXT NOT NULL,                 -- all rotations of one sign-in
  refresh_hash  TEXT NOT NULL UNIQUE,          -- sha256 of the current refresh token
  method        TEXT NOT NULL CHECK (method IN ('oidc','dev')),
  mfa           BOOLEAN NOT NULL DEFAULT false,
  user_agent    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_used_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at    TIMESTAMPTZ NOT NULL,
  revoked_at    TIMESTAMPTZ,
  revoked_reason TEXT,
  replaced_by   TEXT
);
CREATE INDEX auth_sessions_user_idx ON auth_sessions(user_id) WHERE revoked_at IS NULL;
CREATE INDEX auth_sessions_family_idx ON auth_sessions(family_id);
-- Rotated-out refresh tokens are kept (hash only) to detect reuse of a stolen token.
CREATE TABLE auth_refresh_history (
  refresh_hash  TEXT PRIMARY KEY,
  family_id     TEXT NOT NULL,
  rotated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE users ADD COLUMN IF NOT EXISTS erased_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locale TEXT NOT NULL DEFAULT 'en-GD';

-- ── Shared fixed-window rate limits (multi-instance safe) ───────────
CREATE TABLE rate_limit_buckets (
  bucket_key    TEXT NOT NULL,
  window_start  TIMESTAMPTZ NOT NULL,
  hits          INT NOT NULL DEFAULT 0,
  PRIMARY KEY (bucket_key, window_start)
);

-- ── Background jobs with retry/backoff and dead-lettering ───────────
CREATE TABLE jobs (
  id            BIGSERIAL PRIMARY KEY,
  kind          TEXT NOT NULL,
  payload       JSONB NOT NULL DEFAULT '{}'::jsonb,
  dedupe_key    TEXT UNIQUE,
  state         TEXT NOT NULL DEFAULT 'queued' CHECK (state IN ('queued','running','done','dead')),
  attempts      INT NOT NULL DEFAULT 0,
  max_attempts  INT NOT NULL DEFAULT 5,
  run_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  locked_until  TIMESTAMPTZ,
  last_error    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX jobs_due_idx ON jobs(run_at) WHERE state = 'queued';

-- ── Privacy ─────────────────────────────────────────────────────────
CREATE TABLE privacy_preferences (
  user_id       TEXT PRIMARY KEY REFERENCES users(id),
  notice_version TEXT,                         -- privacy notice last acknowledged
  notice_acknowledged_at TIMESTAMPTZ,
  product_updates BOOLEAN NOT NULL DEFAULT false,
  research_contact BOOLEAN NOT NULL DEFAULT false,
  notify_session BOOLEAN NOT NULL DEFAULT true,
  notify_receipts BOOLEAN NOT NULL DEFAULT true,
  notify_support BOOLEAN NOT NULL DEFAULT true,
  notify_fleet  BOOLEAN NOT NULL DEFAULT true,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE data_requests (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id),
  kind          TEXT NOT NULL CHECK (kind IN ('export','erasure')),
  state         TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','completed','rejected')),
  requested_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at  TIMESTAMPTZ,
  result        JSONB,                          -- export bundle or erasure summary (no secrets)
  decided_by    TEXT,
  note          TEXT
);
-- Retention per data class. Values are PROPOSALS pending counsel review (docs/19-privacy.md).
CREATE TABLE retention_policies (
  data_class    TEXT PRIMARY KEY,
  retain_days   INT,                            -- NULL = keep (legal/financial record)
  action        TEXT NOT NULL CHECK (action IN ('delete','anonymise','keep')),
  basis         TEXT NOT NULL,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO retention_policies (data_class, retain_days, action, basis) VALUES
  ('vehicle_telemetry', 395, 'delete', 'Consent; operational analysis (proposal: 13 months)'),
  ('telemetry_raw', 395, 'delete', 'Vendor payload audit trail (proposal: 13 months)'),
  ('auth_sessions', 90, 'delete', 'Security; expired/revoked sessions'),
  ('rate_limit_buckets', 1, 'delete', 'Abuse prevention'),
  ('notifications', 180, 'delete', 'Service messages'),
  ('jobs', 30, 'delete', 'Completed background jobs'),
  ('data_exports', 30, 'delete', 'Export bundles are short-lived'),
  ('payments', NULL, 'keep', 'Financial records (tax law: confirm period with accountant)'),
  ('ledger_entries', NULL, 'keep', 'Financial records'),
  ('audit_events', NULL, 'keep', 'Security and accountability (proposal: 7 years)')
ON CONFLICT DO NOTHING;

-- ── Notifications (in-app history; push delivery via job queue) ─────
CREATE TABLE notifications (
  id            TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id),
  tenant_id     TEXT,
  kind          TEXT NOT NULL,                  -- session | receipt | support | fleet | system
  title         TEXT NOT NULL,
  body          TEXT NOT NULL,
  ref_type      TEXT,
  ref_id        TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  read_at       TIMESTAMPTZ
);
CREATE INDEX notifications_user_idx ON notifications(user_id, created_at DESC);
CREATE TABLE push_tokens (
  token_hash    TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL REFERENCES users(id),
  platform      TEXT NOT NULL CHECK (platform IN ('ios','android','web')),
  token_ref     TEXT NOT NULL,                  -- provider token (Expo push token); not a secret
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at    TIMESTAMPTZ
);

-- ── Documents in object storage ─────────────────────────────────────
ALTER TABLE documents ADD COLUMN IF NOT EXISTS filename TEXT;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS content_type TEXT;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS size_bytes BIGINT;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS uploaded_by TEXT;
ALTER TABLE documents ADD COLUMN IF NOT EXISTS state TEXT NOT NULL DEFAULT 'registered';  -- registered | stored | quarantined
ALTER TABLE documents ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

-- ── Preventive maintenance schedules & technician assignment ────────
CREATE TABLE maintenance_plans (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id TEXT REFERENCES energy_sites(id),
  site_id       TEXT REFERENCES sites(id),
  device_id     TEXT,
  kind          TEXT NOT NULL,                  -- preventive | inspection | thermal_drone | power_quality
  title         TEXT NOT NULL,
  every_days    INT NOT NULL CHECK (every_days BETWEEN 7 AND 1825),
  next_due_on   DATE NOT NULL,
  assignee_user_id TEXT,
  active        BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE work_orders ADD COLUMN IF NOT EXISTS plan_id TEXT;
ALTER TABLE work_orders ADD COLUMN IF NOT EXISTS assignee_user_id TEXT;
ALTER TABLE alarms ADD COLUMN IF NOT EXISTS acknowledged_at TIMESTAMPTZ;
ALTER TABLE alarms ADD COLUMN IF NOT EXISTS acknowledged_by TEXT;

-- ── Scheduled client reports ────────────────────────────────────────
CREATE TABLE report_schedules (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id TEXT NOT NULL REFERENCES energy_sites(id),
  cadence       TEXT NOT NULL CHECK (cadence IN ('monthly','quarterly')),
  format        TEXT NOT NULL DEFAULT 'html' CHECK (format IN ('html','csv')),
  next_run_on   DATE NOT NULL,
  created_by    TEXT,
  active        BOOLEAN NOT NULL DEFAULT true,
  last_document_id TEXT
);

-- ── Payment provider webhooks (signed, idempotent) ──────────────────
CREATE TABLE payment_webhooks (
  id            BIGSERIAL PRIMARY KEY,
  provider      TEXT NOT NULL,
  event_id      TEXT NOT NULL,
  event_type    TEXT NOT NULL,
  payload       JSONB NOT NULL,
  received_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at  TIMESTAMPTZ,
  outcome       TEXT,
  UNIQUE (provider, event_id)                   -- duplicate deliveries are ignored
);

-- ── Fleet charging schedules & depot capacity ───────────────────────
CREATE TABLE depots (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  name          TEXT NOT NULL,
  site_id       TEXT REFERENCES sites(id),
  capacity_kw   NUMERIC(10,2),                  -- NULL = not known (no utility/site data)
  bays          INT
);
CREATE TABLE charging_plans (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  vehicle_id    TEXT NOT NULL REFERENCES vehicles(id),
  depot_id      TEXT REFERENCES depots(id),
  window_start  TIMESTAMPTZ NOT NULL,
  window_end    TIMESTAMPTZ NOT NULL,
  planned_kw    NUMERIC(8,2) NOT NULL,
  energy_kwh    NUMERIC(8,2) NOT NULL,
  basis         TEXT NOT NULL,                  -- how the plan was derived (advisory)
  created_by    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (window_end > window_start)
);

-- ── RLS for new tenant tables ───────────────────────────────────────
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['maintenance_plans','report_schedules','depots','charging_plans'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO tropos_app', t);
  END LOOP;
END $$;
-- User-owned tables: visible to the user themself only (privileged paths use the owner role).
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['notifications','privacy_preferences','data_requests','push_tokens'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY own_rows ON %I USING (user_id = tropos_user()) WITH CHECK (user_id = tropos_user())', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO tropos_app', t);
  END LOOP;
END $$;
-- Infrastructure tables are not reachable by the application role at all.
REVOKE ALL ON auth_sessions, auth_refresh_history, rate_limit_buckets, jobs, payment_webhooks, retention_policies FROM tropos_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO tropos_app;

-- ── Deletion protection for financial and audit records ─────────────
-- Applies to every role (including the owner) unless an operator deliberately sets
-- `tropos.allow_record_deletion = on` inside a reviewed maintenance transaction.
CREATE OR REPLACE FUNCTION tropos_block_delete() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF coalesce(current_setting('tropos.allow_record_deletion', true), 'off') <> 'on' THEN
    RAISE EXCEPTION 'deleting % rows is not permitted (financial/audit record)', TG_TABLE_NAME USING ERRCODE = '42501';
  END IF;
  RETURN OLD;
END $$;
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['payments','refunds','ledger_entries','audit_events','receipt_sequences','case_events','tariff_versions','payment_operations','payment_webhooks'] LOOP
    EXECUTE format('CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH ROW EXECUTE FUNCTION tropos_block_delete()', t || '_no_delete', t);
  END LOOP;
END $$;
