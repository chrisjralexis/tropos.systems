-- 0028 — Tropos Transition database integrity (Phase 6.1 §3).
-- Reproduced against 0027 under the non-superuser application role (tropos_app), not only through the API:
--   * rows could be inserted into approved, published or superseded datasets (the freeze covered UPDATE/DELETE only);
--   * title, agency, evidence, validation, supersession and timestamps of an approved dataset could be edited;
--   * a contributor could insert a dataset already 'published', with any version or supersession;
--   * a reviewer could set 'published' directly; any member could append a fake approval to the decision record;
--   * a child row could name another jurisdiction's dataset or electricity system (FK checks ignore RLS);
--   * a contributor could submit for another agency and see every agency's unpublished submissions;
--   * nothing tied the dataset's synthetic flag to its rows or to the jurisdiction.
-- 0027 is applied and is not edited: its freeze triggers are replaced here.
--
-- Rules enforced for EVERY role (including the owner used by migrations and the seed): structure, state machine,
-- immutability, append-only history, jurisdiction consistency and provenance consistency.
-- Rules enforced additionally for the application role (who may act): role per transition, separation of duties,
-- agency membership, submitter-only row writes. The owner path has no user identity; its uses are listed in
-- docs/security/privileged-paths.json and none of them change Transition data except the demonstration seed.

-- ── 0. Fail safely on data that 0027 allowed but these rules forbid ──
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM transition_observations o JOIN transition_datasets d ON d.id=o.dataset_id WHERE o.jurisdiction <> d.jurisdiction)
     OR EXISTS (SELECT 1 FROM transition_projects o JOIN transition_datasets d ON d.id=o.dataset_id WHERE o.jurisdiction <> d.jurisdiction)
     OR EXISTS (SELECT 1 FROM transition_ndc_targets o JOIN transition_datasets d ON d.id=o.dataset_id WHERE o.jurisdiction <> d.jurisdiction) THEN
    RAISE EXCEPTION '0028: Transition rows whose jurisdiction differs from their dataset exist; resolve them before upgrading';
  END IF;
  IF EXISTS (SELECT 1 FROM transition_datasets d GROUP BY d.jurisdiction HAVING bool_or(d.synthetic) AND bool_or(NOT d.synthetic)) THEN
    RAISE EXCEPTION '0028: a jurisdiction holds both synthetic and non-synthetic datasets; separate them before upgrading';
  END IF;
  IF EXISTS (SELECT 1 FROM transition_observations o JOIN transition_datasets d ON d.id=o.dataset_id WHERE NOT d.synthetic AND o.data_status='simulated')
     OR EXISTS (SELECT 1 FROM transition_projects o JOIN transition_datasets d ON d.id=o.dataset_id WHERE NOT d.synthetic AND o.data_status='simulated') THEN
    RAISE EXCEPTION '0028: a non-synthetic Transition dataset contains simulated rows; correct it before upgrading';
  END IF;
END $$;

-- ── 1. Jurisdiction consistency, declaratively (composite foreign keys) ──
ALTER TABLE transition_datasets ADD CONSTRAINT transition_datasets_id_jurisdiction UNIQUE (id, jurisdiction);
ALTER TABLE transition_systems ADD CONSTRAINT transition_systems_id_jurisdiction UNIQUE (id, jurisdiction);
ALTER TABLE transition_agencies ADD CONSTRAINT transition_agencies_id_jurisdiction UNIQUE (id, jurisdiction);
-- A dataset's agency belongs to the dataset's jurisdiction (a regional agency, jurisdiction NULL, never matches).
ALTER TABLE transition_datasets ADD CONSTRAINT transition_datasets_agency_j FOREIGN KEY (agency_id, jurisdiction) REFERENCES transition_agencies (id, jurisdiction);
ALTER TABLE transition_members ADD CONSTRAINT transition_members_agency_j FOREIGN KEY (agency_id, jurisdiction) REFERENCES transition_agencies (id, jurisdiction);
ALTER TABLE transition_observations ADD CONSTRAINT transition_obs_dataset_j FOREIGN KEY (dataset_id, jurisdiction) REFERENCES transition_datasets (id, jurisdiction),
  ADD CONSTRAINT transition_obs_system_j FOREIGN KEY (system_id, jurisdiction) REFERENCES transition_systems (id, jurisdiction);
ALTER TABLE transition_projects ADD CONSTRAINT transition_proj_dataset_j FOREIGN KEY (dataset_id, jurisdiction) REFERENCES transition_datasets (id, jurisdiction),
  ADD CONSTRAINT transition_proj_system_j FOREIGN KEY (system_id, jurisdiction) REFERENCES transition_systems (id, jurisdiction);
ALTER TABLE transition_ndc_targets ADD CONSTRAINT transition_ndc_dataset_j FOREIGN KEY (dataset_id, jurisdiction) REFERENCES transition_datasets (id, jurisdiction);
ALTER TABLE transition_reviews ADD CONSTRAINT transition_reviews_dataset_j FOREIGN KEY (dataset_id, jurisdiction) REFERENCES transition_datasets (id, jurisdiction);
-- The series key is derived, never chosen.
ALTER TABLE transition_datasets ADD CONSTRAINT transition_datasets_series_derived CHECK (series_key = jurisdiction || '|' || kind || '|' || period_label);
-- A real month (01–12), not just two digits.
ALTER TABLE transition_datasets ADD CONSTRAINT transition_datasets_period_valid CHECK (period_label ~ '^\d{4}(-(0[1-9]|1[0-2]))?$');
ALTER TABLE transition_observations ADD CONSTRAINT transition_obs_period_valid CHECK (period_label ~ '^\d{4}(-(0[1-9]|1[0-2]))?$');

-- ── 2. Demonstration jurisdictions: synthetic data lives ONLY there, and only synthetic data lives there ──
-- Not a user checkbox: a property of the jurisdiction set by the owner (seed or an operator's reviewed change).
ALTER TABLE transition_jurisdictions ADD COLUMN demonstration BOOLEAN NOT NULL DEFAULT false;
UPDATE transition_jurisdictions j SET demonstration = EXISTS (SELECT 1 FROM transition_datasets d WHERE d.jurisdiction = j.code AND d.synthetic);

-- ── 3. Helper lookups (SECURITY DEFINER: they must see rows the caller's RLS hides; they return facts, not rows) ──
CREATE FUNCTION transition_ds_state(ds TEXT) RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT state FROM transition_datasets WHERE id = ds $$;
CREATE FUNCTION transition_ds(ds TEXT) RETURNS transition_datasets LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT * FROM transition_datasets WHERE id = ds $$;
CREATE FUNCTION transition_series_max_version(s TEXT) RETURNS INT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT coalesce(max(version), 0) FROM transition_datasets WHERE series_key = s $$;
CREATE FUNCTION transition_is_demonstration(j TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT demonstration FROM transition_jurisdictions WHERE code = j $$;
CREATE FUNCTION transition_reviewed_by(ds TEXT, u TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM transition_reviews WHERE dataset_id = ds AND to_state = 'reviewed' AND actor_user_id = u) $$;
CREATE FUNCTION transition_last_review_state(ds TEXT) RETURNS TEXT LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT to_state FROM transition_reviews WHERE dataset_id = ds ORDER BY id DESC LIMIT 1 $$;
-- Contributor of THIS agency in this jurisdiction.
CREATE FUNCTION transition_contributes_for(j TEXT, agency TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM transition_members m WHERE m.user_id = tropos_user() AND m.jurisdiction = j AND m.agency_id = agency AND m.role = 'contributor') $$;
CREATE FUNCTION transition_is_app() RETURNS BOOLEAN LANGUAGE sql STABLE AS $$ SELECT current_user = 'tropos_app' $$;

-- ── 4. Datasets: insert, state machine, immutability ──
DROP TRIGGER transition_datasets_freeze ON transition_datasets;
DROP TRIGGER transition_observations_freeze ON transition_observations;
DROP TRIGGER transition_projects_freeze ON transition_projects;
DROP TRIGGER transition_ndc_freeze ON transition_ndc_targets;

CREATE FUNCTION transition_dataset_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  me TEXT := tropos_user();
  app BOOLEAN := transition_is_app();
  edge TEXT;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'Transition datasets cannot be deleted (history is kept; a correction is a new version)' USING ERRCODE = 'check_violation';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'submitted' THEN RAISE EXCEPTION 'a Transition dataset starts as submitted, not %', NEW.state USING ERRCODE = 'check_violation'; END IF;
    IF NEW.supersedes_id IS NOT NULL THEN RAISE EXCEPTION 'supersession is set only by publication' USING ERRCODE = 'check_violation'; END IF;
    IF NEW.version <> transition_series_max_version(NEW.series_key) + 1 THEN
      RAISE EXCEPTION 'version % is not the next version of %', NEW.version, NEW.series_key USING ERRCODE = 'unique_violation';
    END IF;
    IF NEW.synthetic IS DISTINCT FROM transition_is_demonstration(NEW.jurisdiction) THEN
      RAISE EXCEPTION 'synthetic datasets belong only to demonstration jurisdictions, and a demonstration jurisdiction holds only synthetic data' USING ERRCODE = 'check_violation';
    END IF;
    IF app AND NOT (NEW.submitted_by = me AND transition_contributes_for(NEW.jurisdiction, NEW.agency_id)) THEN
      RAISE EXCEPTION 'only a contributor of the agency submits, as themselves' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;

  -- UPDATE: everything but state and supersession is fixed at submission, in every state.
  IF (NEW.id, NEW.jurisdiction, NEW.agency_id, NEW.kind, NEW.title, NEW.period_label, NEW.methodology_version, NEW.series_key, NEW.version, NEW.synthetic,
      NEW.source_statement, NEW.evidence_ref, NEW.validation, NEW.submitted_by, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.jurisdiction, OLD.agency_id, OLD.kind, OLD.title, OLD.period_label, OLD.methodology_version, OLD.series_key, OLD.version, OLD.synthetic,
      OLD.source_statement, OLD.evidence_ref, OLD.validation, OLD.submitted_by, OLD.created_at) THEN
    RAISE EXCEPTION 'Transition dataset metadata is immutable after submission (a correction is a new version)' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.state = OLD.state THEN
    IF NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id THEN RAISE EXCEPTION 'supersession is set only by publication' USING ERRCODE = 'check_violation'; END IF;
    RETURN NEW;
  END IF;

  edge := OLD.state || '>' || NEW.state;
  IF edge NOT IN ('submitted>validated', 'validated>reviewed', 'validated>returned', 'reviewed>returned', 'reviewed>approved', 'approved>published', 'published>superseded') THEN
    RAISE EXCEPTION 'approved, published and superseded Transition datasets are immutable; % is not a permitted transition', edge USING ERRCODE = 'check_violation';
  END IF;

  IF edge = 'approved>published' THEN
    IF EXISTS (SELECT 1 FROM transition_datasets d WHERE d.series_key = NEW.series_key AND d.version > NEW.version AND d.state IN ('published', 'superseded')) THEN
      RAISE EXCEPTION 'a newer version of % has already been published (stale publication)', NEW.series_key USING ERRCODE = 'check_violation';
    END IF;
    -- A release that replaces an earlier one names it; the earlier one must already be superseded in this transaction.
    IF EXISTS (SELECT 1 FROM transition_datasets d WHERE d.series_key = NEW.series_key AND d.id <> NEW.id AND d.state = 'superseded' AND d.version < NEW.version
               AND NOT EXISTS (SELECT 1 FROM transition_datasets x WHERE x.supersedes_id = d.id)) THEN
      IF NEW.supersedes_id IS NULL THEN RAISE EXCEPTION 'publication of a revision must name the release it supersedes' USING ERRCODE = 'check_violation'; END IF;
    END IF;
    IF NEW.supersedes_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM transition_datasets d WHERE d.id = NEW.supersedes_id AND d.series_key = NEW.series_key AND d.state = 'superseded' AND d.version < NEW.version) THEN
      RAISE EXCEPTION 'a release can supersede only an earlier, superseded version of the same series' USING ERRCODE = 'check_violation';
    END IF;
  ELSIF NEW.supersedes_id IS DISTINCT FROM OLD.supersedes_id THEN
    RAISE EXCEPTION 'supersession is set only by publication' USING ERRCODE = 'check_violation';
  END IF;
  IF edge = 'published>superseded' AND NOT EXISTS (SELECT 1 FROM transition_datasets d WHERE d.series_key = NEW.series_key AND d.version > NEW.version AND d.state = 'approved') THEN
    RAISE EXCEPTION 'a release is superseded only when an approved newer version is being published' USING ERRCODE = 'check_violation';
  END IF;

  IF app THEN
    IF edge = 'submitted>validated' THEN
      IF NEW.submitted_by <> me THEN RAISE EXCEPTION 'automatic validation runs only within the submission' USING ERRCODE = 'insufficient_privilege'; END IF;
    ELSE
      IF NEW.submitted_by = me THEN RAISE EXCEPTION 'separation of duties: you cannot review, approve or publish your own submission' USING ERRCODE = 'insufficient_privilege'; END IF;
      IF (edge = 'validated>reviewed' AND NOT transition_has_role(NEW.jurisdiction, 'reviewer'))
         OR (edge IN ('validated>returned', 'reviewed>returned') AND NOT (transition_has_role(NEW.jurisdiction, 'reviewer') OR transition_has_role(NEW.jurisdiction, 'publisher')))
         OR (edge IN ('reviewed>approved', 'approved>published', 'published>superseded') AND NOT transition_has_role(NEW.jurisdiction, 'publisher')) THEN
        RAISE EXCEPTION 'the % transition needs a different role', edge USING ERRCODE = 'insufficient_privilege';
      END IF;
      -- Four eyes on approval: the approver is neither the submitter nor the reviewer.
      IF edge = 'reviewed>approved' AND transition_reviewed_by(NEW.id, me) THEN
        RAISE EXCEPTION 'separation of duties: the reviewer of a dataset cannot also approve it' USING ERRCODE = 'insufficient_privilege';
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transition_datasets_guard BEFORE INSERT OR UPDATE OR DELETE ON transition_datasets FOR EACH ROW EXECUTE FUNCTION transition_dataset_guard();

-- At commit: every state reached is recorded in the decision history, and a superseded release has a successor.
CREATE FUNCTION transition_dataset_commit_check() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cur transition_datasets;
BEGIN
  SELECT * INTO cur FROM transition_datasets WHERE id = NEW.id;
  IF transition_last_review_state(cur.id) IS DISTINCT FROM cur.state THEN
    RAISE EXCEPTION 'Transition dataset % reached % without a matching decision record', cur.id, cur.state USING ERRCODE = 'check_violation';
  END IF;
  IF cur.state = 'superseded' AND NOT EXISTS (SELECT 1 FROM transition_datasets d WHERE d.supersedes_id = cur.id AND d.state IN ('published', 'superseded')) THEN
    RAISE EXCEPTION 'Transition dataset % was superseded without a published successor', cur.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
CREATE CONSTRAINT TRIGGER transition_datasets_commit AFTER INSERT OR UPDATE ON transition_datasets DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION transition_dataset_commit_check();

-- ── 5. Child rows: written once, only into the submitter's own dataset while it is being submitted ──
CREATE FUNCTION transition_row_guard() RETURNS trigger LANGUAGE plpgsql AS $$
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
     OR (TG_TABLE_NAME = 'transition_projects' AND d.kind <> 'projects') OR (TG_TABLE_NAME = 'transition_ndc_targets' AND d.kind <> 'ndc') THEN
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
  IF TG_TABLE_NAME IN ('transition_observations', 'transition_projects') THEN   -- nested: NDC rows have no data_status
    IF NEW.data_status = 'simulated' AND NOT d.synthetic THEN
      RAISE EXCEPTION 'a dataset that is not synthetic cannot contain simulated rows' USING ERRCODE = 'check_violation';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transition_observations_guard BEFORE INSERT OR UPDATE OR DELETE ON transition_observations FOR EACH ROW EXECUTE FUNCTION transition_row_guard();
CREATE TRIGGER transition_projects_guard BEFORE INSERT OR UPDATE OR DELETE ON transition_projects FOR EACH ROW EXECUTE FUNCTION transition_row_guard();
CREATE TRIGGER transition_ndc_guard BEFORE INSERT OR UPDATE OR DELETE ON transition_ndc_targets FOR EACH ROW EXECUTE FUNCTION transition_row_guard();

-- ── 6. Decision history: append-only, and each entry is the transition that actually happened ──
CREATE FUNCTION transition_review_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d transition_datasets; prev TEXT; me TEXT := tropos_user();
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'the Transition decision history is append-only' USING ERRCODE = 'check_violation'; END IF;
  d := transition_ds(NEW.dataset_id);
  prev := transition_last_review_state(NEW.dataset_id);
  IF d.id IS NULL OR NEW.to_state <> d.state OR NEW.from_state IS DISTINCT FROM prev THEN
    RAISE EXCEPTION 'a decision record must match the dataset''s actual transition (% → %)', coalesce(prev, 'none'), coalesce(d.state, 'none') USING ERRCODE = 'check_violation';
  END IF;
  IF transition_is_app() THEN
    IF NEW.actor_user_id <> me THEN RAISE EXCEPTION 'a decision is recorded only by its actor' USING ERRCODE = 'insufficient_privilege'; END IF;
    IF NOT ((NEW.actor_role IN ('contributor', 'system') AND d.submitted_by = me AND NEW.to_state IN ('submitted', 'validated'))
            OR (NEW.actor_role IN ('reviewer', 'publisher') AND transition_has_role(d.jurisdiction, NEW.actor_role))) THEN
      RAISE EXCEPTION 'the recorded role % is not held by the actor', NEW.actor_role USING ERRCODE = 'insufficient_privilege';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transition_reviews_guard BEFORE INSERT OR UPDATE OR DELETE ON transition_reviews FOR EACH ROW EXECUTE FUNCTION transition_review_guard();

-- ── 7. RLS: agency-level visibility of unpublished submissions; submit only for your own agency ──
-- Published and superseded releases: every member of the jurisdiction. Unpublished: national reviewers and
-- publishers (the review workflow), and contributors of the submitting agency only.
DROP POLICY transition_datasets_read ON transition_datasets;
CREATE POLICY transition_datasets_read ON transition_datasets FOR SELECT USING (
  state IN ('published', 'superseded') AND transition_member(jurisdiction)
  OR transition_has_role(jurisdiction, 'reviewer') OR transition_has_role(jurisdiction, 'publisher')
  OR transition_contributes_for(jurisdiction, agency_id));
DROP POLICY transition_datasets_insert ON transition_datasets;
CREATE POLICY transition_datasets_insert ON transition_datasets FOR INSERT WITH CHECK (
  state = 'submitted' AND submitted_by = tropos_user() AND transition_contributes_for(jurisdiction, agency_id));
DROP POLICY transition_datasets_update ON transition_datasets;
CREATE POLICY transition_datasets_update ON transition_datasets FOR UPDATE
  USING (transition_has_role(jurisdiction, 'reviewer') OR transition_has_role(jurisdiction, 'publisher') OR (submitted_by = tropos_user() AND state = 'submitted'))
  WITH CHECK (transition_has_role(jurisdiction, 'reviewer') OR transition_has_role(jurisdiction, 'publisher') OR submitted_by = tropos_user());
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['transition_observations', 'transition_projects', 'transition_ndc_targets'] LOOP
    EXECUTE format('DROP POLICY %I ON %I', t || '_insert', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK (EXISTS (SELECT 1 FROM transition_datasets d WHERE d.id = dataset_id AND d.submitted_by = tropos_user() AND d.state = ''submitted''))', t || '_insert', t);
  END LOOP;
END $$;
-- Delete is never granted; make that explicit for every Transition table.
REVOKE DELETE, TRUNCATE ON transition_datasets, transition_observations, transition_projects, transition_ndc_targets, transition_reviews FROM tropos_app;
DROP FUNCTION transition_freeze();
