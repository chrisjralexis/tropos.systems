-- Tropos Core — 0002 charging network, vehicles, consent, sessions, payments, support.

CREATE TABLE sites (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),       -- operator (CPO / fleet owner)
  host_tenant_id TEXT REFERENCES tenants(id),               -- site owner, if different
  network       TEXT NOT NULL,
  name          TEXT NOT NULL,
  address       TEXT NOT NULL,
  parish        TEXT NOT NULL,
  territory     CHAR(2) NOT NULL DEFAULT 'GD',
  lat           DOUBLE PRECISION NOT NULL CHECK (lat BETWEEN -90 AND 90),
  lng           DOUBLE PRECISION NOT NULL CHECK (lng BETWEEN -180 AND 180),
  access        TEXT NOT NULL CHECK (access IN ('public','restricted')),
  lifecycle     TEXT NOT NULL CHECK (lifecycle IN ('planned','commissioning','live','retired')),
  hours         TEXT NOT NULL,
  amenities     TEXT[] NOT NULL DEFAULT '{}',
  why           TEXT,
  access_note   TEXT,
  energy_site_id TEXT,                                        -- FK added in 0003 (cross-product link)
  data_source   TEXT NOT NULL DEFAULT 'reported' CHECK (data_source IN ('measured','reported','calculated','estimated')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX sites_tenant_idx ON sites(tenant_id);

CREATE TABLE chargers (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  site_id       TEXT NOT NULL REFERENCES sites(id),
  ocpp_id       TEXT NOT NULL UNIQUE,            -- chargePointId / stationId
  protocol      TEXT NOT NULL CHECK (protocol IN ('ocpp1.6j','ocpp2.0.1','vendor_api','none','sim')),
  adapter       TEXT NOT NULL DEFAULT 'sim.ocpp16',
  vendor        TEXT,
  model         TEXT,
  firmware      TEXT,
  last_seen_at  TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX chargers_site_idx ON chargers(site_id);

CREATE TABLE connectors (
  charger_id    TEXT NOT NULL REFERENCES chargers(id) ON DELETE CASCADE,
  connector_no  INT NOT NULL CHECK (connector_no BETWEEN 1 AND 16),
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  standard      TEXT NOT NULL,
  power_kw      NUMERIC(6,1) NOT NULL CHECK (power_kw > 0),
  mode          TEXT NOT NULL CHECK (mode IN ('AC','DC')),
  status        TEXT NOT NULL CHECK (status IN ('available','inuse','faulted','offline','planned')),
  status_observed_at TIMESTAMPTZ,
  note          TEXT,
  PRIMARY KEY (charger_id, connector_no)
);

-- Immutable once referenced by a session.
CREATE TABLE tariff_versions (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  site_id       TEXT REFERENCES sites(id),
  currency      CHAR(3) NOT NULL,
  energy_price_minor_per_kwh INT NOT NULL CHECK (energy_price_minor_per_kwh >= 0),
  idle_fee_minor_per_min     INT NOT NULL DEFAULT 0 CHECK (idle_fee_minor_per_min >= 0),
  idle_grace_min             INT NOT NULL DEFAULT 10,
  session_fee_minor          INT NOT NULL DEFAULT 0,
  tax_rate      NUMERIC(5,4) NOT NULL CHECK (tax_rate BETWEEN 0 AND 1),
  effective_from TIMESTAMPTZ NOT NULL,
  effective_to   TIMESTAMPTZ,
  created_by    TEXT REFERENCES users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to > effective_from)
);
CREATE INDEX tariff_site_idx ON tariff_versions(site_id, effective_from DESC);

CREATE TABLE vehicles (
  id            TEXT PRIMARY KEY CHECK (id ~ '^veh_[a-z0-9_]+$'),
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  owner_user_id TEXT REFERENCES users(id),
  make          TEXT NOT NULL,
  model         TEXT NOT NULL,
  plate         TEXT NOT NULL,
  battery_kwh   NUMERIC(6,1) NOT NULL,
  inlet         TEXT NOT NULL,
  km_per_kwh    NUMERIC(5,2) NOT NULL,
  depot         TEXT,
  telematics    TEXT NOT NULL DEFAULT 'none',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (tenant_id, plate)
);

CREATE TABLE vehicle_assignments (
  vehicle_id    TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL REFERENCES users(id),
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  valid_from    TIMESTAMPTZ NOT NULL DEFAULT now(),
  valid_to      TIMESTAMPTZ,
  PRIMARY KEY (vehicle_id, user_id, valid_from)
);

-- Consent to read vehicle data from a telematics provider. Revocation is a timestamp, never a delete.
CREATE TABLE consents (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  subject_user_id TEXT NOT NULL REFERENCES users(id),
  vehicle_id    TEXT REFERENCES vehicles(id),
  purpose       TEXT NOT NULL,              -- vehicle_telemetry | fleet_location | marketing …
  provider      TEXT NOT NULL,
  scopes        TEXT[] NOT NULL,
  granted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at    TIMESTAMPTZ,
  notice_version TEXT NOT NULL
);
CREATE INDEX consents_vehicle_idx ON consents(vehicle_id) WHERE revoked_at IS NULL;

CREATE TABLE charging_sessions (
  id            TEXT PRIMARY KEY CHECK (id ~ '^ses_[A-Za-z0-9_-]+$'),
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),     -- operator tenant
  driver_tenant_id TEXT REFERENCES tenants(id),           -- payer tenant (consumer / fleet)
  user_id       TEXT REFERENCES users(id),
  vehicle_id    TEXT REFERENCES vehicles(id),
  site_id       TEXT NOT NULL REFERENCES sites(id),
  charger_id    TEXT NOT NULL REFERENCES chargers(id),
  connector_no  INT NOT NULL,
  state         TEXT NOT NULL CHECK (state IN ('requested','authorising','handshake','charging','suspended','finishing','completed','failed','interrupted')),
  tariff_version_id TEXT NOT NULL REFERENCES tariff_versions(id),
  payment_method TEXT NOT NULL,
  meter_start_wh BIGINT,
  meter_stop_wh  BIGINT,
  requested_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  started_at    TIMESTAMPTZ,
  ended_at      TIMESTAMPTZ,
  stop_requested_at TIMESTAMPTZ,
  last_meter_wh BIGINT,
  last_power_w  INT,
  last_meter_at TIMESTAMPTZ,
  failure_reason TEXT,
  gross_minor   BIGINT,
  net_minor     BIGINT,
  tax_minor     BIGINT,
  currency      CHAR(3),
  simulated     BOOLEAN NOT NULL DEFAULT true,
  FOREIGN KEY (charger_id, connector_no) REFERENCES connectors(charger_id, connector_no),
  CHECK (meter_stop_wh IS NULL OR meter_start_wh IS NULL OR meter_stop_wh >= meter_start_wh),
  CHECK (gross_minor IS NULL OR gross_minor = net_minor + tax_minor)
);
CREATE INDEX sessions_tenant_time_idx ON charging_sessions(tenant_id, requested_at DESC);
CREATE INDEX sessions_user_idx ON charging_sessions(user_id, requested_at DESC);
-- One active session per connector.
CREATE UNIQUE INDEX sessions_active_connector_uq ON charging_sessions(charger_id, connector_no)
  WHERE state IN ('requested','authorising','handshake','charging','suspended','finishing');

CREATE TABLE charger_commands (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  charger_id    TEXT NOT NULL REFERENCES chargers(id),
  connector_no  INT,
  command       TEXT NOT NULL,
  state         TEXT NOT NULL CHECK (state IN ('submitted','accepted','rejected','timeout','completed','failed')),
  requested_by  TEXT NOT NULL REFERENCES users(id),
  reason        TEXT,
  detail        TEXT,
  provider_ref  TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE wallets (
  user_id       TEXT PRIMARY KEY REFERENCES users(id),
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  currency      CHAR(3) NOT NULL DEFAULT 'XCD',
  balance_minor BIGINT NOT NULL DEFAULT 0 CHECK (balance_minor >= 0)
);

-- Double-entry style ledger; wallet balance must equal SUM(amount_minor).
CREATE TABLE ledger_entries (
  id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  user_id       TEXT NOT NULL REFERENCES users(id),
  kind          TEXT NOT NULL CHECK (kind IN ('topup','charge','refund','adjustment')),
  amount_minor  BIGINT NOT NULL,
  currency      CHAR(3) NOT NULL,
  session_id    TEXT REFERENCES charging_sessions(id),
  payment_id    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE payments (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  session_id    TEXT REFERENCES charging_sessions(id),
  user_id       TEXT REFERENCES users(id),
  provider      TEXT NOT NULL,             -- pay.sandbox until a provider is contracted
  provider_ref  TEXT,
  amount_minor  BIGINT NOT NULL CHECK (amount_minor >= 0),
  currency      CHAR(3) NOT NULL,
  status        TEXT NOT NULL CHECK (status IN ('authorised','captured','declined','refunded','partially_refunded','failed')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE refunds (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  payment_id    TEXT NOT NULL REFERENCES payments(id),
  amount_minor  BIGINT NOT NULL CHECK (amount_minor > 0),
  reason        TEXT NOT NULL,
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  state         TEXT NOT NULL CHECK (state IN ('requested','approved','declined','processed')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE support_cases (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),     -- the operator that owns the case
  reporter_user_id TEXT REFERENCES users(id),
  category      TEXT NOT NULL,
  site_id       TEXT REFERENCES sites(id),
  session_id    TEXT REFERENCES charging_sessions(id),
  description   TEXT NOT NULL,
  state         TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','in_progress','waiting','resolved','closed')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
