-- 0026 — Energy asset record kinds and AC capacity (Phase 6 WS5).
-- Synthetic demonstration assets must never be confused with real records. Every energy site now states what it is:
--   client    — a real client asset (default for anything created through the API);
--   project   — a real REAP project record (e.g. a planned facility), real configuration but possibly no telemetry;
--   synthetic — a fictional demonstration asset (demo seed only).
-- AC capacity (inverter-limited) is stored separately from DC nameplate; location precision says whether the
-- coordinates are surveyed or approximate (e.g. a parish centroid for a facility not yet surveyed).
ALTER TABLE energy_sites
  ADD COLUMN record_kind TEXT NOT NULL DEFAULT 'client' CHECK (record_kind IN ('client','project','synthetic')),
  ADD COLUMN ac_kw NUMERIC(10,2) CHECK (ac_kw IS NULL OR ac_kw > 0),
  ADD COLUMN location_precision TEXT NOT NULL DEFAULT 'surveyed' CHECK (location_precision IN ('surveyed','approximate'));

-- Existing demonstration databases: sites whose every device carries a simulator serial are synthetic.
UPDATE energy_sites e SET record_kind = 'synthetic'
  WHERE EXISTS (SELECT 1 FROM energy_devices d WHERE d.energy_site_id = e.id)
    AND NOT EXISTS (SELECT 1 FROM energy_devices d WHERE d.energy_site_id = e.id AND d.serial NOT LIKE 'SIM-%');
