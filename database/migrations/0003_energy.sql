-- Tropos Core — 0003 renewable energy assets (Tropos Energy) and asset performance management.
-- Hierarchy: tenant (organisation/client) → portfolio → energy_site → device (array, inverter, BESS, meter, charger, gateway, sensor).

CREATE TABLE portfolios (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  UNIQUE (tenant_id, name)
);

CREATE TABLE energy_sites (
  id            TEXT PRIMARY KEY CHECK (id ~ '^esite_[a-z0-9_]+$'),
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  portfolio_id  TEXT NOT NULL REFERENCES portfolios(id),
  name          TEXT NOT NULL,
  segment       TEXT NOT NULL CHECK (segment IN ('residential','commercial','industrial','utility')),
  parish        TEXT NOT NULL,
  territory     CHAR(2) NOT NULL DEFAULT 'GD',
  timezone      TEXT NOT NULL DEFAULT 'America/Grenada',
  lat           DOUBLE PRECISION NOT NULL,
  lng           DOUBLE PRECISION NOT NULL,
  dc_kwp        NUMERIC(10,2) NOT NULL CHECK (dc_kwp > 0),
  commissioned_on DATE,
  ref_yield_kwh_per_kwp_day NUMERIC(5,2) NOT NULL,   -- expected-generation model input (estimated)
  import_tariff_minor_per_kwh INT NOT NULL DEFAULT 100, -- for savings estimate (verify current utility tariff)
  export_credit_minor_per_kwh INT NOT NULL DEFAULT 40,
  energy_management_mode TEXT NOT NULL DEFAULT 'monitor'
    CHECK (energy_management_mode IN ('monitor','recommend')),  -- control modes not permitted at schema level
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE sites ADD CONSTRAINT sites_energy_site_fk FOREIGN KEY (energy_site_id) REFERENCES energy_sites(id);

CREATE TABLE energy_devices (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id TEXT NOT NULL REFERENCES energy_sites(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('pv_array','inverter','battery','meter','ev_charger','gateway','irradiance_sensor')),
  manufacturer  TEXT NOT NULL,
  model         TEXT NOT NULL,
  serial        TEXT NOT NULL,
  rated_kw      NUMERIC(10,2),
  capacity_kwh  NUMERIC(10,2),
  dc_kwp        NUMERIC(10,2),
  adapter       TEXT NOT NULL,                 -- key into integration register
  charger_id    TEXT REFERENCES chargers(id),  -- when kind = ev_charger
  warranty_until DATE,
  UNIQUE (manufacturer, serial)
);

-- Credentials are NEVER stored here: only a reference to the secret manager entry.
CREATE TABLE integration_connections (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  adapter       TEXT NOT NULL,
  scope_ref     TEXT NOT NULL,                 -- vendor plant/site/installation id
  secret_ref    TEXT,                          -- e.g. vault://tropos/staging/victron/inst-123
  status        TEXT NOT NULL CHECK (status IN ('simulated','pending_authorisation','active','error','revoked')),
  last_success_at TIMESTAMPTZ,
  last_error    TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE alarms (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id TEXT REFERENCES energy_sites(id),
  device_id     TEXT REFERENCES energy_devices(id),
  charger_id    TEXT REFERENCES chargers(id),
  vendor_code   TEXT,
  severity      TEXT NOT NULL CHECK (severity IN ('info','minor','major','critical')),
  message       TEXT NOT NULL,
  source        TEXT NOT NULL CHECK (source IN ('measured','reported','calculated','estimated')),
  raised_at     TIMESTAMPTZ NOT NULL,
  cleared_at    TIMESTAMPTZ
);
CREATE INDEX alarms_open_idx ON alarms(tenant_id, energy_site_id) WHERE cleared_at IS NULL;

CREATE TABLE work_orders (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id TEXT REFERENCES energy_sites(id),
  site_id       TEXT REFERENCES sites(id),
  alarm_id      TEXT REFERENCES alarms(id),
  kind          TEXT NOT NULL CHECK (kind IN ('corrective','preventive','inspection','thermal_drone','power_quality','commissioning')),
  title         TEXT NOT NULL,
  state         TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','scheduled','in_progress','done','cancelled')),
  assignee_user_id TEXT REFERENCES users(id),
  due_on        DATE,
  created_by    TEXT REFERENCES users(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE documents (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  owner_type    TEXT NOT NULL,     -- energy_site | device | work_order | site
  owner_id      TEXT NOT NULL,
  kind          TEXT NOT NULL,     -- datasheet | warranty | inspection_report | sld | statement
  storage_ref   TEXT NOT NULL,     -- object storage key, never a public URL
  sha256        TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
