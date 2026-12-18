-- 0040 — Point and sub-annual public data (Phase 6.7.3: NASA POWER, later other gridded or point sources).
--
-- Why extend public_observations instead of adding a table: one integrity model for every public source. The same
-- immutability trigger, one-current-row constraint, version confirmations (0039), row-level security and per-use
-- licence flags apply to national statistics and to modelled point data alike; a parallel table would have to
-- re-implement (and could drift from) each of them.
--
-- What keeps the kinds apart:
--   boundary 'point'  a single representative coordinate (NASA POWER grid cell), never a country-wide figure. The
--                     point is identified by point_id (packages/shared/src/public-data/nasa-power.ts) and its
--                     coordinates are stored with every value.
--   temporal          'annual' (World Bank), 'monthly' (one calendar month of one year) or 'climatology' (long-term
--                     average for a calendar month, or the annual mean; the averaging window is in method_version).
--   provenance        modelled data is 'modelled'; national statistics stay 'publicly_reported'. Measured site
--                     telemetry never enters these tables (energy_intervals).
-- Existing rows default to point_id '' and temporal 'annual', so their keys and history are unchanged.

ALTER TABLE public_observations
  ADD COLUMN point_id  TEXT NOT NULL DEFAULT '' CHECK (point_id = '' OR point_id ~ '^[a-z0-9-]{3,40}$'),
  ADD COLUMN temporal  TEXT NOT NULL DEFAULT 'annual' CHECK (temporal IN ('annual', 'monthly', 'climatology')),
  ADD COLUMN latitude  NUMERIC CHECK (latitude BETWEEN -90 AND 90),
  ADD COLUMN longitude NUMERIC CHECK (longitude BETWEEN -180 AND 180);

ALTER TABLE public_observations DROP CONSTRAINT public_observations_boundary_check;
ALTER TABLE public_observations ADD CONSTRAINT public_observations_boundary_check CHECK (boundary IN ('national', 'subnational', 'regional', 'point'));

-- Periods: annual "YYYY" (and "YYYY-MM" kept for compatibility); monthly "YYYY-MM"; climatology "CLIM-01".."CLIM-12"
-- and "CLIM-ANN".
ALTER TABLE public_observations DROP CONSTRAINT public_observations_period_check;
ALTER TABLE public_observations ADD CONSTRAINT public_observations_period_check CHECK (
  (temporal = 'annual' AND period ~ '^\d{4}(-(0[1-9]|1[0-2]))?$') OR
  (temporal = 'monthly' AND period ~ '^\d{4}-(0[1-9]|1[0-2])$') OR
  (temporal = 'climatology' AND period ~ '^CLIM-((0[1-9]|1[0-2])|ANN)$'));

-- A point value always carries its point and coordinates; a national value never does.
ALTER TABLE public_observations ADD CONSTRAINT public_observations_point_check CHECK (
  (boundary = 'point') = (point_id <> '') AND (boundary <> 'point' OR (latitude IS NOT NULL AND longitude IS NOT NULL)));

-- The record key gains point_id and temporal (unique per dataset version; one current row per key).
ALTER TABLE public_observations DROP CONSTRAINT public_observations_source_id_indicator_code_territory_boun_key;
ALTER TABLE public_observations ADD CONSTRAINT public_observations_record_version_key
  UNIQUE (source_id, indicator_code, territory, boundary, point_id, temporal, period, dataset_version);
ALTER TABLE public_observations DROP CONSTRAINT public_observations_one_current;
ALTER TABLE public_observations ADD CONSTRAINT public_observations_one_current
  EXCLUDE USING btree (source_id WITH =, indicator_code WITH =, territory WITH =, boundary WITH =, point_id WITH =, temporal WITH =, period WITH =)
  WHERE (superseded_by IS NULL) DEFERRABLE INITIALLY DEFERRED;
DROP INDEX IF EXISTS public_observations_current;
CREATE INDEX public_observations_current ON public_observations (source_id, indicator_code, territory, boundary, point_id, temporal, period) WHERE superseded_by IS NULL;

-- Same guard as 0038, with the wider record key.
CREATE OR REPLACE FUNCTION public_observation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n public_observations;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'public observations are never deleted (history is kept)' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.superseded_by IS NOT NULL OR NEW.superseded_by IS NULL
     OR (to_jsonb(NEW) - 'superseded_by') <> (to_jsonb(OLD) - 'superseded_by') THEN
    RAISE EXCEPTION 'public observations are immutable; only superseded_by may be set, once' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO n FROM public_observations WHERE id = NEW.superseded_by;
  IF n.id IS NULL OR n.source_id <> OLD.source_id OR n.indicator_code <> OLD.indicator_code OR n.territory <> OLD.territory
     OR n.boundary <> OLD.boundary OR n.point_id <> OLD.point_id OR n.temporal <> OLD.temporal OR n.period <> OLD.period
     OR n.dataset_version <= OLD.dataset_version THEN
    RAISE EXCEPTION 'an observation can only be superseded by a newer dataset version of the same record' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

COMMENT ON COLUMN public_observations.boundary IS 'national | subnational | regional | point. A point value describes one coordinate (one model grid cell), never the whole territory.';
COMMENT ON COLUMN public_observations.temporal IS 'annual | monthly | climatology (long-term calendar-month mean; window in method_version).';
