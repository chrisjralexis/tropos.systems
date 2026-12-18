-- 0032 — Tropos Transition policy intelligence and project pipeline (Phase 6.2 §5, §9).
-- * A new dataset kind 'policy' carries interim milestones, mitigation actions, reporting deadlines, versioned
--   policies, projections/scenarios and programme or project contributions, each linked to NDC target codes. They
--   go through the same submit → review → approve → publish workflow and immutability as every other dataset.
-- * Project stages are refined (proposed → feasibility → approved → procurement → under construction → commissioned
--   → operational → decommissioned), with the responsible organisation, planned commissioning and milestones.
--   'planned' stays valid for records submitted before this migration.

ALTER TABLE transition_datasets DROP CONSTRAINT transition_datasets_kind_check;
ALTER TABLE transition_datasets ADD CONSTRAINT transition_datasets_kind_check CHECK (kind IN ('generation', 'capacity', 'projects', 'ndc', 'ev', 'policy'));

ALTER TABLE transition_projects DROP CONSTRAINT transition_projects_status_check;
ALTER TABLE transition_projects ADD CONSTRAINT transition_projects_status_check CHECK (status IN ('planned', 'proposed', 'feasibility', 'approved', 'procurement', 'under_construction', 'commissioned', 'operational', 'decommissioned'));
ALTER TABLE transition_projects ADD COLUMN responsible_org TEXT CHECK (responsible_org IS NULL OR length(responsible_org) <= 200),
  ADD COLUMN planned_commissioning TEXT CHECK (planned_commissioning IS NULL OR planned_commissioning ~ '^\d{4}(-(0[1-9]|1[0-2]))?$'),
  ADD COLUMN milestones JSONB CHECK (milestones IS NULL OR jsonb_typeof(milestones) = 'array');

CREATE TABLE transition_policy_items (
  id              BIGSERIAL PRIMARY KEY,
  dataset_id      TEXT NOT NULL,
  jurisdiction    TEXT NOT NULL,
  record_type     TEXT NOT NULL CHECK (record_type IN ('milestone', 'action', 'deadline', 'policy', 'projection', 'contribution')),
  ref             TEXT NOT NULL CHECK (length(ref) BETWEEN 1 AND 60),
  target_code     TEXT CHECK (target_code IS NULL OR length(target_code) <= 30),
  title           TEXT NOT NULL CHECK (length(title) BETWEEN 3 AND 300),
  item_date       DATE,
  period_label    TEXT CHECK (period_label IS NULL OR period_label ~ '^\d{4}(-(0[1-9]|1[0-2]))?$'),
  value           NUMERIC,
  unit            TEXT,
  status          TEXT NOT NULL,
  responsible     TEXT,
  evidence_ref    TEXT,
  conditionality  TEXT CHECK (conditionality IS NULL OR conditionality IN ('conditional', 'unconditional')),
  policy_version  TEXT,
  scenario        TEXT,
  note            TEXT,
  FOREIGN KEY (dataset_id, jurisdiction) REFERENCES transition_datasets (id, jurisdiction),
  UNIQUE (dataset_id, record_type, ref),
  CHECK (record_type <> 'projection' OR (scenario IS NOT NULL AND period_label IS NOT NULL AND value IS NOT NULL)),
  CHECK (record_type <> 'milestone' OR (target_code IS NOT NULL AND period_label IS NOT NULL AND value IS NOT NULL)),
  CHECK (record_type <> 'deadline' OR item_date IS NOT NULL)
);

-- Same row guard as the other child tables (0028), extended to the new table and kind.
CREATE OR REPLACE FUNCTION transition_row_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d transition_datasets;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'Transition rows are immutable once submitted (a correction is a new version)' USING ERRCODE = 'check_violation';
  END IF;
  d := transition_ds(NEW.dataset_id);
  IF d.id IS NULL THEN RAISE EXCEPTION 'unknown Transition dataset' USING ERRCODE = 'foreign_key_violation'; END IF;
  IF d.state <> 'submitted' THEN
    RAISE EXCEPTION 'rows can be added only while a dataset is being submitted; this one is % (approved and published datasets are immutable)', d.state USING ERRCODE = 'check_violation';
  END IF;
  IF transition_is_app() AND d.submitted_by <> tropos_user() THEN
    RAISE EXCEPTION 'only the submitter adds rows to a submission' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF (TG_TABLE_NAME = 'transition_observations' AND d.kind NOT IN ('generation', 'capacity', 'ev'))
     OR (TG_TABLE_NAME = 'transition_projects' AND d.kind <> 'projects') OR (TG_TABLE_NAME = 'transition_ndc_targets' AND d.kind <> 'ndc')
     OR (TG_TABLE_NAME = 'transition_policy_items' AND d.kind <> 'policy') THEN
    RAISE EXCEPTION 'a % row does not belong in a % dataset', TG_TABLE_NAME, d.kind USING ERRCODE = 'check_violation';
  END IF;
  IF TG_TABLE_NAME = 'transition_observations' THEN
    IF NEW.period_label <> d.period_label THEN
      RAISE EXCEPTION 'an observation for % does not belong in the % dataset (one granularity per dataset; no double counting)', NEW.period_label, d.period_label USING ERRCODE = 'check_violation';
    END IF;
    IF (d.kind = 'generation' AND NEW.metric NOT IN ('generation_mwh', 'imports_mwh', 'exports_mwh', 'demand_mwh', 'diesel_litres'))
       OR (d.kind = 'capacity' AND NEW.metric NOT IN ('capacity_mw_ac', 'capacity_mwp_dc', 'storage_mw', 'storage_mwh'))
       OR (d.kind = 'ev' AND NEW.metric <> 'ev_stock') THEN
      RAISE EXCEPTION 'metric % is not allowed in a % dataset', NEW.metric, d.kind USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  IF TG_TABLE_NAME IN ('transition_observations', 'transition_projects') THEN   -- nested: other tables have no data_status
    IF NEW.data_status = 'simulated' AND NOT d.synthetic THEN
      RAISE EXCEPTION 'a dataset that is not synthetic cannot contain simulated rows' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transition_policy_guard BEFORE INSERT OR UPDATE OR DELETE ON transition_policy_items FOR EACH ROW EXECUTE FUNCTION transition_row_guard();

ALTER TABLE transition_policy_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY transition_policy_items_read ON transition_policy_items FOR SELECT USING (EXISTS (SELECT 1 FROM transition_datasets d WHERE d.id = dataset_id));
CREATE POLICY transition_policy_items_insert ON transition_policy_items FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM transition_datasets d WHERE d.id = dataset_id AND d.submitted_by = tropos_user() AND d.state = 'submitted'));
GRANT SELECT, INSERT ON transition_policy_items TO tropos_app;
GRANT USAGE ON SEQUENCE transition_policy_items_id_seq TO tropos_app;
REVOKE UPDATE, DELETE, TRUNCATE ON transition_policy_items FROM tropos_app;

-- Row hashes: include the new table; columns added to existing tables are dropped from the hashed document when
-- null, so releases issued earlier still verify (as in 0031).
CREATE OR REPLACE FUNCTION transition_rows_sha256(ds TEXT) RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE k TEXT; doc TEXT;
BEGIN
  SELECT kind INTO k FROM transition_datasets WHERE id = ds;
  IF k IS NULL THEN RETURN NULL; END IF;
  IF k = 'projects' THEN
    SELECT coalesce(jsonb_agg((
      SELECT jsonb_object_agg(e.key, e.value) FROM jsonb_each(to_jsonb(r) - 'id') e
      WHERE NOT (e.key IN ('responsible_org', 'planned_commissioning', 'milestones') AND e.value = 'null'::jsonb)
    ) ORDER BY r.id), '[]'::jsonb)::text INTO doc FROM transition_projects r WHERE r.dataset_id = ds;
  ELSIF k = 'ndc' THEN SELECT coalesce(jsonb_agg(to_jsonb(r) - 'id' ORDER BY r.id), '[]'::jsonb)::text INTO doc FROM transition_ndc_targets r WHERE r.dataset_id = ds;
  ELSIF k = 'policy' THEN SELECT coalesce(jsonb_agg(to_jsonb(r) - 'id' ORDER BY r.id), '[]'::jsonb)::text INTO doc FROM transition_policy_items r WHERE r.dataset_id = ds;
  ELSE
    SELECT coalesce(jsonb_agg((
      SELECT jsonb_object_agg(e.key, e.value) FROM jsonb_each(to_jsonb(r) - 'id') e
      WHERE NOT (e.key IN ('lower_bound', 'upper_bound', 'uncertainty_pct', 'confidence', 'estimation_method', 'source_reliability', 'verification', 'missing_reason', 'coverage_pct') AND e.value = 'null'::jsonb)
    ) ORDER BY r.id), '[]'::jsonb)::text INTO doc FROM transition_observations r WHERE r.dataset_id = ds;
  END IF;
  RETURN encode(sha256(convert_to(doc, 'UTF8')), 'hex');
END $$;
