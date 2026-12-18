-- Tropos Core — 0004 telemetry. High-frequency data kept apart from business records.
-- Start as plain tables with (entity, ts) primary keys; when volume demands,
-- convert to native monthly partitions or TimescaleDB hypertables without
-- changing the API (see ADR-0004). Retention: raw 13 months, rollups indefinitely.

-- 15-minute energy intervals per site (the KPI source of truth).
CREATE TABLE energy_intervals (
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id  TEXT NOT NULL REFERENCES energy_sites(id) ON DELETE CASCADE,
  interval_start  TIMESTAMPTZ NOT NULL,
  generation_kwh  NUMERIC(12,4),
  consumption_kwh NUMERIC(12,4),
  grid_import_kwh NUMERIC(12,4),
  grid_export_kwh NUMERIC(12,4),
  battery_charge_kwh    NUMERIC(12,4),
  battery_discharge_kwh NUMERIC(12,4),
  battery_soc_pct NUMERIC(5,2) CHECK (battery_soc_pct BETWEEN 0 AND 100),
  poa_irradiation_kwh_m2 NUMERIC(8,5),
  source          TEXT NOT NULL CHECK (source IN ('measured','reported','calculated','estimated')),
  quality         TEXT NOT NULL CHECK (quality IN ('good','suspect','missing','simulated')),
  provider        TEXT NOT NULL,
  received_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (energy_site_id, interval_start)
);

-- Per-device point readings (inverter AC power, temperatures, …).
CREATE TABLE device_readings (
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  device_id     TEXT NOT NULL REFERENCES energy_devices(id) ON DELETE CASCADE,
  observed_at   TIMESTAMPTZ NOT NULL,
  metric        TEXT NOT NULL,         -- ac_power_kw, dc_voltage_v, temp_c, soc_pct …
  value         DOUBLE PRECISION,
  unit          TEXT NOT NULL,
  source        TEXT NOT NULL,
  quality       TEXT NOT NULL,
  provider      TEXT NOT NULL,
  received_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (device_id, metric, observed_at)
);

-- OCPP MeterValues for sessions.
CREATE TABLE session_meter_values (
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  session_id    TEXT NOT NULL REFERENCES charging_sessions(id) ON DELETE CASCADE,
  observed_at   TIMESTAMPTZ NOT NULL,
  energy_wh     BIGINT NOT NULL,
  power_w       INT,
  soc_pct       NUMERIC(5,2),          -- only when the EVSE reports it (DC); else NULL
  source        TEXT NOT NULL DEFAULT 'measured',
  provider      TEXT NOT NULL,
  PRIMARY KEY (session_id, observed_at)
);

-- Vehicle telemetry — ONLY written under an active consent.
CREATE TABLE vehicle_telemetry (
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  vehicle_id    TEXT NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
  consent_id    TEXT NOT NULL REFERENCES consents(id),
  observed_at   TIMESTAMPTZ NOT NULL,
  soc_pct       NUMERIC(5,2),
  range_km      NUMERIC(7,1),
  charging      BOOLEAN,
  -- location is deliberately coarse and only stored with a 'location' scope
  lat           DOUBLE PRECISION,
  lng           DOUBLE PRECISION,
  provider      TEXT NOT NULL,
  received_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (vehicle_id, observed_at)
);
