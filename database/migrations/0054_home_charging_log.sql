-- Phase C.9.4.6: a driver's MANUAL home-charging log. These are the driver's own notes of charging at home (energy,
-- time, tariff, cost), never measured by Tropos and never presented as charger or vehicle data. There is no home
-- charger integration: `source` is fixed to 'manual' so a later connected-charger feed must add its own value
-- (and its own review) instead of silently sharing this table's meaning.
--
-- Privacy: owned by one user, visible only to that user (RLS on app.user_id), included in the data export and
-- removed by account erasure. The driver can edit or delete an entry at any time.
CREATE TABLE home_charging_entries (
  id                  TEXT PRIMARY KEY CHECK (id ~ '^hce_[A-Za-z0-9_-]+$'),
  user_id             TEXT NOT NULL REFERENCES users(id),
  vehicle_id          TEXT REFERENCES vehicles(id),
  started_at          TIMESTAMPTZ NOT NULL,
  ended_at            TIMESTAMPTZ,
  energy_kwh          NUMERIC(8,3) NOT NULL CHECK (energy_kwh > 0 AND energy_kwh <= 300),
  tariff_minor_per_kwh INTEGER CHECK (tariff_minor_per_kwh IS NULL OR (tariff_minor_per_kwh >= 0 AND tariff_minor_per_kwh <= 100000)),
  cost_minor          BIGINT CHECK (cost_minor IS NULL OR (cost_minor >= 0 AND cost_minor <= 10000000)),
  currency            CHAR(3) CHECK (currency IS NULL OR currency ~ '^[A-Z]{3}$'),
  note                TEXT CHECK (note IS NULL OR length(note) <= 280),
  source              TEXT NOT NULL DEFAULT 'manual' CHECK (source = 'manual'),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (ended_at IS NULL OR ended_at > started_at),
  -- A price needs its currency; a currency alone means nothing.
  CHECK ((tariff_minor_per_kwh IS NULL AND cost_minor IS NULL) = (currency IS NULL))
);
CREATE INDEX home_charging_entries_user ON home_charging_entries (user_id, started_at DESC);

ALTER TABLE home_charging_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY home_charging_entries_owner ON home_charging_entries
  USING (user_id = tropos_user()) WITH CHECK (user_id = tropos_user());
GRANT SELECT, INSERT, UPDATE, DELETE ON home_charging_entries TO tropos_app;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0054_home_charging_log.sql', '0053_schema_compatibility.sql', 'additive', 'new table only; older builds never read it');

COMMENT ON TABLE home_charging_entries IS 'C.9.4.6: driver-entered home charging records (source manual); never measured by Tropos.';
