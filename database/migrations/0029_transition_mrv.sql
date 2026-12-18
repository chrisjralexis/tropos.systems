-- 0029 — Tropos Transition MRV accuracy (Phase 6.1 §4–8): explicit coverage declarations, national registry rows,
-- comparable NDC targets, and immutable release manifests.

-- ── Coverage: a row is a value (complete or partial) or an explicit "not applicable" declaration ──
ALTER TABLE transition_observations ADD COLUMN coverage TEXT NOT NULL DEFAULT 'complete' CHECK (coverage IN ('complete', 'partial', 'not_applicable'));
ALTER TABLE transition_observations ADD CONSTRAINT transition_obs_na_has_no_value CHECK (coverage <> 'not_applicable' OR value IS NULL);
ALTER TABLE transition_observations ADD CONSTRAINT transition_obs_missing_is_unavailable CHECK (value IS NOT NULL OR coverage = 'not_applicable' OR data_status = 'unavailable');
ALTER TABLE transition_observations ADD CONSTRAINT transition_obs_unavailable_has_no_value CHECK (data_status <> 'unavailable' OR value IS NULL);
-- A national (jurisdiction-wide) row has no system: only the vehicle registry reports that way.
ALTER TABLE transition_observations ALTER COLUMN system_id DROP NOT NULL;
ALTER TABLE transition_observations ADD CONSTRAINT transition_obs_national_only_ev CHECK (system_id IS NOT NULL OR metric = 'ev_stock');
CREATE UNIQUE INDEX transition_obs_one_row ON transition_observations (dataset_id, coalesce(system_id, ''), period_label, metric, technology);

-- ── NDC targets: comparable with their indicator ──
ALTER TABLE transition_ndc_targets ADD COLUMN baseline_value NUMERIC CHECK (baseline_value IS NULL OR baseline_value >= 0);
ALTER TABLE transition_ndc_targets ADD COLUMN target_direction TEXT CHECK (target_direction IN ('increase', 'decrease', 'maintain'));
ALTER TABLE transition_ndc_targets ADD CONSTRAINT transition_ndc_years CHECK ((baseline_year IS NULL OR baseline_year BETWEEN 1990 AND 2100) AND target_year BETWEEN 1990 AND 2100
  AND (baseline_year IS NULL OR baseline_year < target_year));
ALTER TABLE transition_ndc_targets ADD CONSTRAINT transition_ndc_percent CHECK (unit IS DISTINCT FROM '%' OR ((target_value IS NULL OR target_value <= 100) AND (baseline_value IS NULL OR baseline_value <= 100)));
ALTER TABLE transition_ndc_targets ADD CONSTRAINT transition_ndc_unique_code UNIQUE (dataset_id, ndc_version, code);

-- ── Release manifests: what a publication contained and how its indicators were calculated ──
-- Written once, in the same transaction as the publication; never updated or deleted. The hash covers the
-- canonical JSON manifest so that an issued report can be checked later.
CREATE TABLE transition_releases (
  id             BIGSERIAL PRIMARY KEY,
  dataset_id     TEXT NOT NULL UNIQUE,
  jurisdiction   TEXT NOT NULL,
  period_label   TEXT NOT NULL,
  manifest       JSONB NOT NULL,
  manifest_sha256 TEXT NOT NULL CHECK (manifest_sha256 ~ '^[0-9a-f]{64}$'),
  published_by   TEXT NOT NULL REFERENCES users(id),
  published_at   TIMESTAMPTZ NOT NULL,
  FOREIGN KEY (dataset_id, jurisdiction) REFERENCES transition_datasets (id, jurisdiction)
);
CREATE FUNCTION transition_release_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Transition release manifests are immutable' USING ERRCODE = 'check_violation'; END IF;
  IF transition_ds_state(NEW.dataset_id) IS DISTINCT FROM 'published' THEN
    RAISE EXCEPTION 'a release manifest is written only for a dataset being published' USING ERRCODE = 'check_violation';
  END IF;
  IF transition_is_app() AND (NEW.published_by <> tropos_user() OR NOT transition_has_role(NEW.jurisdiction, 'publisher')) THEN
    RAISE EXCEPTION 'only the publishing publisher writes the manifest' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transition_releases_guard BEFORE INSERT OR UPDATE OR DELETE ON transition_releases FOR EACH ROW EXECUTE FUNCTION transition_release_guard();
ALTER TABLE transition_releases ENABLE ROW LEVEL SECURITY;
CREATE POLICY transition_releases_read ON transition_releases FOR SELECT USING (transition_member(jurisdiction));
CREATE POLICY transition_releases_insert ON transition_releases FOR INSERT WITH CHECK (published_by = tropos_user() AND transition_has_role(jurisdiction, 'publisher'));
GRANT SELECT, INSERT ON transition_releases TO tropos_app;
GRANT USAGE ON SEQUENCE transition_releases_id_seq TO tropos_app;
