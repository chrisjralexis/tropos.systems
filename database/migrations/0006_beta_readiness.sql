-- Tropos Core — 0006 beta readiness: onboarding, fleet requirements, disputes,
-- commissioning, financial integrity (receipts, outbox), raw telemetry, territories.

-- ── Territories (Grenada-first, regionally configurable) ─────────────────
CREATE TABLE territories (
  code          CHAR(2) PRIMARY KEY,
  name          TEXT NOT NULL,
  currency      CHAR(3) NOT NULL,
  timezone      TEXT NOT NULL,
  vat_rate_bps  INT NOT NULL CHECK (vat_rate_bps BETWEEN 0 AND 10000),   -- 1500 = 15.00 %
  emission_factor_id TEXT NOT NULL,
  regulatory_notes TEXT,
  status        TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','planned'))
);
INSERT INTO territories VALUES
  ('GD','Grenada','XCD','America/Grenada',1500,'gd-grid-cm-2014','Data Protection Act 2023 commencement to confirm; VAT 15 % to confirm per supply type','active');
GRANT SELECT ON territories TO tropos_app;

-- ── Identity: sessions, invitations ─────────────────────────────────────
ALTER TABLE users ADD COLUMN session_epoch INT NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN last_login_at TIMESTAMPTZ;
ALTER TABLE users ADD COLUMN disabled_reason TEXT;

CREATE TABLE invitations (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  email         TEXT NOT NULL,
  role          TEXT NOT NULL,
  site_ids      TEXT[],
  token_hash    TEXT NOT NULL UNIQUE,          -- sha256 of the token; the token itself is never stored
  invited_by    TEXT NOT NULL REFERENCES users(id),
  expires_at    TIMESTAMPTZ NOT NULL,
  accepted_at   TIMESTAMPTZ,
  accepted_user_id TEXT REFERENCES users(id),
  revoked_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX invitations_tenant_idx ON invitations(tenant_id, created_at DESC);

-- ── Fleet ───────────────────────────────────────────────────────────────
ALTER TABLE vehicles ADD COLUMN department_id TEXT REFERENCES departments(id);
ALTER TABLE vehicle_assignments ADD COLUMN departure_at TIMESTAMPTZ;
ALTER TABLE vehicle_assignments ADD COLUMN required_soc_pct NUMERIC(5,2) CHECK (required_soc_pct BETWEEN 0 AND 100);
ALTER TABLE vehicle_assignments ADD COLUMN note TEXT;
ALTER TABLE vehicle_assignments ADD COLUMN assigned_by TEXT REFERENCES users(id);
CREATE UNIQUE INDEX vehicle_assignment_open_uq ON vehicle_assignments(vehicle_id) WHERE valid_to IS NULL;

-- ── Charging network: commissioning, host agreements, maintenance ────────
ALTER TABLE chargers ADD COLUMN lifecycle TEXT NOT NULL DEFAULT 'live' CHECK (lifecycle IN ('registered','commissioning','live','retired'));
ALTER TABLE chargers ADD COLUMN commissioned_at TIMESTAMPTZ;
CREATE TABLE site_agreements (
  site_id           TEXT PRIMARY KEY REFERENCES sites(id),
  tenant_id         TEXT NOT NULL REFERENCES tenants(id),      -- operator
  host_tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  host_share_bps    INT NOT NULL CHECK (host_share_bps BETWEEN 0 AND 10000),
  agreement_ref     TEXT NOT NULL,
  effective_from    DATE NOT NULL
);
ALTER TABLE work_orders ADD COLUMN charger_id TEXT REFERENCES chargers(id);
ALTER TABLE work_orders ADD COLUMN device_id TEXT REFERENCES energy_devices(id);
ALTER TABLE work_orders ADD COLUMN findings TEXT;
ALTER TABLE work_orders ADD COLUMN completed_at TIMESTAMPTZ;
ALTER TABLE energy_devices ADD COLUMN status TEXT NOT NULL DEFAULT 'in_service' CHECK (status IN ('in_service','faulted','maintenance','decommissioned'));
ALTER TABLE energy_devices ADD COLUMN installed_on DATE;

-- ── Disputes & support threads ─────────────────────────────────────────
ALTER TABLE support_cases ADD COLUMN channel TEXT NOT NULL DEFAULT 'in_app';
ALTER TABLE support_cases ADD COLUMN requested_amount_minor BIGINT CHECK (requested_amount_minor IS NULL OR requested_amount_minor > 0);
ALTER TABLE support_cases ADD COLUMN assignee_user_id TEXT REFERENCES users(id);
ALTER TABLE support_cases ADD COLUMN decision TEXT CHECK (decision IN ('refund','decline'));
ALTER TABLE support_cases ADD COLUMN decision_reason TEXT;
ALTER TABLE support_cases ADD COLUMN payment_id TEXT REFERENCES payments(id);
CREATE TABLE case_events (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  case_id       TEXT NOT NULL REFERENCES support_cases(id) ON DELETE CASCADE,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  actor_user_id TEXT REFERENCES users(id),
  kind          TEXT NOT NULL CHECK (kind IN ('created','reply','note','state','decision')),
  body          TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ── Financial integrity ────────────────────────────────────────────────
ALTER TABLE payments ADD COLUMN receipt_number TEXT UNIQUE;
CREATE TABLE receipt_sequences (
  tenant_id TEXT NOT NULL REFERENCES tenants(id),
  year      INT NOT NULL,
  next_no   BIGINT NOT NULL DEFAULT 1,
  PRIMARY KEY (tenant_id, year)
);
-- Outbox: provider calls happen AFTER the business transaction commits; retried idempotently.
CREATE TABLE payment_operations (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  kind          TEXT NOT NULL CHECK (kind IN ('refund')),
  payment_id    TEXT NOT NULL REFERENCES payments(id),
  refund_id     TEXT REFERENCES refunds(id),
  amount_minor  BIGINT NOT NULL CHECK (amount_minor > 0),
  state         TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','done','failed')),
  attempts      INT NOT NULL DEFAULT 0,
  last_error    TEXT,
  provider_ref  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at  TIMESTAMPTZ
);
CREATE INDEX payment_operations_pending_idx ON payment_operations(created_at) WHERE state = 'pending';

-- ── Telemetry: raw source records (before normalisation) ───────────────
CREATE TABLE telemetry_raw (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  adapter       TEXT NOT NULL,
  source_ref    TEXT NOT NULL,            -- vendor plant / device id
  energy_site_id TEXT REFERENCES energy_sites(id),
  observed_from TIMESTAMPTZ,
  observed_to   TIMESTAMPTZ,
  received_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  payload       JSONB NOT NULL,
  sha256        TEXT NOT NULL,
  normalised_rows INT,
  normalise_error TEXT,
  UNIQUE (adapter, sha256)                -- duplicate deliveries are ignored
);

-- ── Row-level security for new tenant tables ──────────────────────────
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['invitations','site_agreements','case_events','payment_operations','telemetry_raw','receipt_sequences'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO tropos_app', t);
  END LOOP;
END $$;
-- Hosts may read the agreement for their own sites.
CREATE POLICY host_read ON site_agreements FOR SELECT USING (tropos_visible(host_tenant_id));
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO tropos_app;
REVOKE UPDATE, DELETE ON case_events FROM tropos_app;
-- Tariff versions are immutable to the application role (closing a version is a privileged operation).
REVOKE UPDATE, DELETE ON tariff_versions FROM tropos_app;
