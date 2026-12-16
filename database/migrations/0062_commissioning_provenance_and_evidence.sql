-- Phase C.9.6.1: commissioning provenance and evidence assurance (independent audit findings C961-02, -03, -04).
--
-- C961-02  The legacy-attestation safeguard relied on target_commissioning_on, which ordinary system code could clear.
--          The fact that a facility was registered in Tropos as PLANNED is now recorded once in registered_as_planned,
--          set whenever a target date is recorded and never cleared by an ordinary write. Legacy attestations check it
--          when they are created AND again when they are confirmed (a target date added while an attestation is pending
--          blocks the confirmation). A wrongly recorded flag is corrected only by a reviewed system procedure (owner
--          decision OA-C961-01); no API route clears it.
-- C961-03  Commissioning evidence that was never malware-scanned (scan_status 'not_scanned') was accepted at
--          submission and acceptance in every environment. It is now accepted only where the API declares, for the
--          current transaction, that it runs a development profile without a scanner (tropos.allow_unscanned_evidence).
--          Staging and production never set it, so unscanned documents (from earlier profiles, imports or restored
--          databases) cannot become final evidence there. Pending scans and quarantine behave as before.
-- C961-04  A direct write could (a) accept a record that still has a failed or untested item, or (b) relabel a
--          synthetic facility as client/project data while it keeps its synthetic-only 'legacy_unverified' date (the
--          site guard returned early when date and basis were unchanged). Both are refused.

ALTER TABLE energy_sites ADD COLUMN registered_as_planned BOOLEAN NOT NULL DEFAULT false;
UPDATE energy_sites SET registered_as_planned = true WHERE target_commissioning_on IS NOT NULL;

CREATE FUNCTION energy_sites_planned_provenance() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.target_commissioning_on IS NOT NULL THEN NEW.registered_as_planned := true; END IF;
  IF TG_OP = 'UPDATE' AND OLD.registered_as_planned AND NOT NEW.registered_as_planned THEN
    RAISE EXCEPTION 'energy site %: registration as a planned facility is permanent (correction needs the reviewed procedure)', NEW.id USING ERRCODE = '23514';
  END IF;
  -- C961-04(b): synthetic-only commissioning dates stay synthetic, also when only record_kind changes.
  IF NEW.commissioning_basis = 'legacy_unverified' AND NEW.record_kind <> 'synthetic' THEN
    RAISE EXCEPTION 'energy site %: an unverified commissioning date is allowed only for synthetic demonstration assets', NEW.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
-- Runs before the commissioning guard (triggers fire in name order: "energy_sites_a…" < "energy_sites_commissioning_guard").
CREATE TRIGGER energy_sites_a_planned_provenance BEFORE INSERT OR UPDATE ON energy_sites
  FOR EACH ROW EXECUTE FUNCTION energy_sites_planned_provenance();

-- Legacy attestation: eligibility checked at creation and again at confirmation.
CREATE FUNCTION energy_legacy_eligibility_problem(p_site TEXT, p_in_service DATE) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE s RECORD;
BEGIN
  SELECT id, created_at, registered_as_planned, commissioned_on INTO s FROM energy_sites WHERE id = p_site;
  IF s.registered_as_planned THEN RETURN 'registered as a planned facility; it is commissioned through a commissioning record'; END IF;
  IF p_in_service >= (s.created_at AT TIME ZONE 'UTC')::date THEN RETURN 'the in-service date must precede the facility''s registration in Tropos'; END IF;
  IF s.commissioned_on IS NOT NULL THEN RETURN 'already has a commissioning date'; END IF;
  IF EXISTS (SELECT 1 FROM energy_commissioning_records r WHERE r.energy_site_id = p_site AND r.status IN ('draft', 'submitted', 'accepted')) THEN
    RETURN 'a commissioning record is open or accepted';
  END IF;
  RETURN NULL;
END $$;

CREATE OR REPLACE FUNCTION energy_legacy_commissioning_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE problem TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.confirmed_by IS NOT NULL OR NEW.single_person_pre_0060 THEN
      RAISE EXCEPTION 'legacy attestation %: an attestation is created pending confirmation', NEW.id USING ERRCODE = '23514';
    END IF;
    problem := energy_legacy_eligibility_problem(NEW.energy_site_id, NEW.in_service_on);
    IF problem IS NOT NULL THEN RAISE EXCEPTION 'energy site %: %', NEW.energy_site_id, problem USING ERRCODE = '23514'; END IF;
    RETURN NEW;
  END IF;
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'legacy attestation %: a decided attestation is immutable', OLD.id USING ERRCODE = '23514';
  END IF;
  IF (NEW.id, NEW.tenant_id, NEW.energy_site_id, NEW.in_service_on, NEW.statement, NEW.evidence_document_id, NEW.evidence_level, NEW.attested_by, NEW.attested_at, NEW.single_person_pre_0060)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.energy_site_id, OLD.in_service_on, OLD.statement, OLD.evidence_document_id, OLD.evidence_level, OLD.attested_by, OLD.attested_at, OLD.single_person_pre_0060) THEN
    RAISE EXCEPTION 'legacy attestation %: the attestation itself cannot be edited', OLD.id USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'confirmed' THEN
    problem := energy_legacy_eligibility_problem(NEW.energy_site_id, NEW.in_service_on);
    IF problem IS NOT NULL THEN RAISE EXCEPTION 'energy site %: no longer eligible for a legacy attestation: %', NEW.energy_site_id, problem USING ERRCODE = '23514'; END IF;
    IF NEW.evidence_document_id IS NOT NULL THEN
      problem := energy_commissioning_evidence_problem(NEW.tenant_id, NEW.energy_site_id, jsonb_build_array(jsonb_build_object('evidenceDocumentId', NEW.evidence_document_id)), true);
      IF problem IS NOT NULL THEN RAISE EXCEPTION 'legacy attestation evidence: %', problem USING ERRCODE = '23514'; END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;

-- Evidence: unscanned documents only where the API declared a development profile for this transaction.
CREATE OR REPLACE FUNCTION energy_commissioning_evidence_problem(p_tenant TEXT, p_site TEXT, p_checklist JSONB, p_final BOOLEAN) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE ref TEXT; d RECORD; dev BOOLEAN := coalesce(current_setting('tropos.allow_unscanned_evidence', true), '') = 'on';
BEGIN
  FOR ref IN SELECT DISTINCT e->>'evidenceDocumentId' FROM jsonb_array_elements(coalesce(p_checklist, '[]'::jsonb)) e WHERE coalesce(e->>'evidenceDocumentId', '') <> '' LOOP
    SELECT id, tenant_id, owner_type, owner_id, state, scan_status, deleted_at INTO d FROM documents WHERE id = ref;
    IF d.id IS NULL OR d.tenant_id <> p_tenant OR d.owner_type <> 'energy_site' OR d.owner_id <> p_site THEN
      RETURN ref || ' is not a document of this facility';
    ELSIF d.deleted_at IS NOT NULL THEN
      RETURN ref || ' was deleted';
    ELSIF d.state = 'rejected' OR d.scan_status = 'infected' THEN
      RETURN ref || ' was rejected by the malware scan';
    ELSIF p_final AND d.state <> 'stored' THEN
      RETURN ref || ' is not available yet (' || d.state || ', scan ' || d.scan_status || ')';
    ELSIF p_final AND d.scan_status = 'not_scanned' AND NOT dev THEN
      RETURN ref || ' was never malware-scanned; only scanned documents can be final evidence here';
    ELSIF p_final AND d.scan_status NOT IN ('clean', 'not_scanned') THEN
      RETURN ref || ' has not passed the malware scan (' || d.scan_status || ')';
    END IF;
  END LOOP;
  RETURN NULL;
END $$;

-- C961-04(a): acceptance needs every item answered and none failed, whoever writes it.
CREATE FUNCTION energy_commissioning_acceptance_results() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.status = 'accepted' AND OLD.status IS DISTINCT FROM 'accepted' AND EXISTS (
       SELECT 1 FROM jsonb_array_elements(coalesce(NEW.checklist, '[]'::jsonb)) e WHERE e->>'result' IN ('fail', 'not_tested')) THEN
    RAISE EXCEPTION 'commissioning record %: a record with a failed or untested item cannot be accepted', NEW.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_commissioning_acceptance_results BEFORE UPDATE ON energy_commissioning_records
  FOR EACH ROW EXECUTE FUNCTION energy_commissioning_acceptance_results();

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0062_commissioning_provenance_and_evidence.sql', '0062_commissioning_provenance_and_evidence.sql', 'breaking',
   'unscanned evidence is refused unless the app declares a development profile per transaction; older builds never declare it');

COMMENT ON COLUMN energy_sites.registered_as_planned IS 'C.9.6.1 C961-02: the facility was registered in Tropos as planned (a target date was ever recorded); permanent.';
