-- 0038 — Public data integrity, separate permissions and attribution (Phase 6.7.1 closeout).
--
-- 1. Permissions per use. `customer_visible` (display in Tropos screens) was the only read flag, so the JSON API
--    returned display-only indicators although the licensing matrix requires redistribution permission for the API.
--    The API now needs `api_permitted`; derived figures (rankings, comparisons) need `derivatives_permitted`.
-- 2. Attribution and meaning kept with each indicator: the original provider named in the World Bank metadata (for
--    example the IEA), the definition, methodology and limitations, and where the metadata came from.
-- 3. One current value per key, enforced by the database at commit time. A partial UNIQUE index cannot be used (the
--    new version must exist before the old one can point to it), so a DEFERRABLE exclusion constraint checks it when
--    the ingestion transaction commits. Two concurrent imports cannot both leave a current row; the ingestion run
--    also takes an advisory lock per source so they queue instead of failing.
-- 4. A superseded observation can only point to a newer dataset version of the same record (same source, indicator,
--    territory, boundary and period), never to an unrelated row.

ALTER TABLE public_indicators
  ADD COLUMN api_permitted         BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN derivatives_permitted BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN provider              TEXT,
  ADD COLUMN definition            TEXT,
  ADD COLUMN methodology           TEXT,
  ADD COLUMN limitations           TEXT,
  ADD COLUMN metadata_ref          TEXT,
  ADD COLUMN periodicity           TEXT;

ALTER TABLE public_observations ADD CONSTRAINT public_observations_one_current
  EXCLUDE USING btree (source_id WITH =, indicator_code WITH =, territory WITH =, boundary WITH =, period WITH =)
  WHERE (superseded_by IS NULL) DEFERRABLE INITIALLY DEFERRED;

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
     OR n.boundary <> OLD.boundary OR n.period <> OLD.period OR n.dataset_version <= OLD.dataset_version THEN
    RAISE EXCEPTION 'an observation can only be superseded by a newer dataset version of the same record' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

ALTER TABLE public_ingestion_runs ADD COLUMN bundle_created_at TIMESTAMPTZ;

COMMENT ON COLUMN public_indicators.api_permitted IS 'Licence allows returning values through the customer API (redistribution). Display-only indicators are shown in Tropos screens but not served by /v1/public-data/observations.';
COMMENT ON COLUMN public_indicators.provider IS 'Original data provider named in the publisher''s metadata (for example the IEA behind World Bank energy series); shown in the attribution.';
