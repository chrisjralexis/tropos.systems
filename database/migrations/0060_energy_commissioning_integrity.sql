-- Phase C.9.6 §15.1–15.4: commissioning lifecycle integrity.
--
-- Findings reproduced against 0058/0059:
--  15.1  energy_sites_commissioning_guard returned early when commissioned_on and commissioning_basis were cleared
--        together, so any writer could silently "un-commission" a facility. Decided commissioning records could also be
--        rewritten (status, checklist, decision) because tropos_app holds UPDATE on energy_commissioning_records.
--  15.2  One acceptor could attest a legacy in-service date for a facility that was registered in Tropos as PLANNED
--        (it had a target date), i.e. use the legacy route to skip the two-person acceptance of a new installation.
--  15.3  Evidence references were checked only for ownership and deletion; documents awaiting a malware scan,
--        quarantined after a scanner error or rejected as infected were accepted, and nothing re-checked them at
--        submission or acceptance.
-- This migration makes those rules hold for every writer:
--  • a commissioning date is cleared only by an APPROVED correction (requester ≠ approver) applied in the same
--    transaction; it is still never moved (clear, then re-commission through the record or attestation workflow);
--  • decided commissioning records are immutable; drafts change only in draft; submitted records only get a decision;
--  • a legacy attestation needs a second acceptor's confirmation before it sets a date, is refused for a facility that
--    has a target date or an open/accepted record, and the in-service date must precede the facility's registration;
--  • evidence must be a live document of the same facility; at submission and acceptance it must be stored (scanned
--    clean, or stored without a scanner in a development profile). Rejected or deleted documents are never evidence.

-- ── Corrections ────────────────────────────────────────────────────────────────────────────────────────────────
CREATE TABLE energy_commissioning_corrections (
  id                    TEXT PRIMARY KEY CHECK (id ~ '^ecc_[A-Za-z0-9_-]+$'),
  tenant_id             TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id        TEXT NOT NULL REFERENCES energy_sites(id),
  kind                  TEXT NOT NULL CHECK (kind IN ('clear_commissioning_date')),
  from_commissioned_on  DATE NOT NULL,
  from_basis            TEXT NOT NULL,
  reason                TEXT NOT NULL CHECK (length(reason) BETWEEN 20 AND 2000),
  status                TEXT NOT NULL CHECK (status IN ('requested', 'applied', 'rejected')),
  requested_by          TEXT NOT NULL REFERENCES users(id),
  requested_at          TIMESTAMPTZ NOT NULL,
  decided_by            TEXT REFERENCES users(id),
  decided_at            TIMESTAMPTZ,
  decision_note         TEXT CHECK (decision_note IS NULL OR length(decision_note) <= 2000),
  applied_txid          BIGINT,
  CHECK (decided_by IS NULL OR decided_by <> requested_by),
  CHECK ((status IN ('applied', 'rejected')) = (decided_by IS NOT NULL AND decided_at IS NOT NULL)),
  CHECK ((status = 'applied') = (applied_txid IS NOT NULL))
);
CREATE UNIQUE INDEX energy_commissioning_corrections_one_open ON energy_commissioning_corrections (energy_site_id) WHERE status = 'requested';
ALTER TABLE energy_commissioning_corrections ENABLE ROW LEVEL SECURITY;
CREATE POLICY energy_commissioning_corrections_tenant ON energy_commissioning_corrections USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
GRANT SELECT, INSERT, UPDATE ON energy_commissioning_corrections TO tropos_app;
REVOKE DELETE ON energy_commissioning_corrections FROM tropos_app;

CREATE FUNCTION energy_commissioning_corrections_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'requested' OR NEW.decided_by IS NOT NULL OR NEW.applied_txid IS NOT NULL THEN
      RAISE EXCEPTION 'commissioning correction %: a correction is created as a request', NEW.id USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status <> 'requested' THEN
    RAISE EXCEPTION 'commissioning correction %: a decided correction is immutable', OLD.id USING ERRCODE = '23514';
  END IF;
  IF (NEW.id, NEW.tenant_id, NEW.energy_site_id, NEW.kind, NEW.from_commissioned_on, NEW.from_basis, NEW.reason, NEW.requested_by, NEW.requested_at)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.energy_site_id, OLD.kind, OLD.from_commissioned_on, OLD.from_basis, OLD.reason, OLD.requested_by, OLD.requested_at) THEN
    RAISE EXCEPTION 'commissioning correction %: the request itself cannot be edited', OLD.id USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'applied' AND NEW.applied_txid <> txid_current() THEN
    RAISE EXCEPTION 'commissioning correction %: applied_txid must be the applying transaction', OLD.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_commissioning_corrections_guard BEFORE INSERT OR UPDATE ON energy_commissioning_corrections
  FOR EACH ROW EXECUTE FUNCTION energy_commissioning_corrections_guard();

-- ── Legacy attestation: second-person confirmation and registration-date rule ───────────────────────────────────
ALTER TABLE energy_legacy_commissioning
  ADD COLUMN status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'rejected')),
  ADD COLUMN evidence_level TEXT NOT NULL DEFAULT 'incomplete' CHECK (evidence_level IN ('records_on_file', 'incomplete')),
  ADD COLUMN confirmed_by TEXT REFERENCES users(id),
  ADD COLUMN confirmed_at TIMESTAMPTZ,
  ADD COLUMN decision_note TEXT CHECK (decision_note IS NULL OR length(decision_note) <= 2000),
  ADD COLUMN single_person_pre_0060 BOOLEAN NOT NULL DEFAULT false;
-- Attestations recorded under 0059 were single-person; keep them, flagged, rather than invent a confirmation.
UPDATE energy_legacy_commissioning SET status = 'confirmed', single_person_pre_0060 = true;
ALTER TABLE energy_legacy_commissioning
  ADD CONSTRAINT energy_legacy_two_person CHECK (confirmed_by IS NULL OR confirmed_by <> attested_by),
  -- C.9.6.1 (C961-01): attestations recorded under 0059 are kept as confirmed single-person records with NO confirmer
  -- and NO confirmation time (none exists; inventing one would falsify history). Every later decision has both.
  ADD CONSTRAINT energy_legacy_decided CHECK (
    (status = 'pending' AND confirmed_by IS NULL AND confirmed_at IS NULL AND NOT single_person_pre_0060)
    OR (status = 'confirmed' AND single_person_pre_0060 AND confirmed_by IS NULL AND confirmed_at IS NULL)
    OR (status IN ('confirmed', 'rejected') AND NOT single_person_pre_0060 AND confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL)),
  ADD CONSTRAINT energy_legacy_records_have_evidence CHECK (evidence_level <> 'records_on_file' OR evidence_document_id IS NOT NULL);
ALTER TABLE energy_legacy_commissioning DROP CONSTRAINT energy_legacy_commissioning_energy_site_id_key;
CREATE UNIQUE INDEX energy_legacy_commissioning_one_live ON energy_legacy_commissioning (energy_site_id) WHERE status IN ('pending', 'confirmed');
GRANT UPDATE ON energy_legacy_commissioning TO tropos_app;

CREATE FUNCTION energy_legacy_commissioning_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s RECORD;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.confirmed_by IS NOT NULL OR NEW.single_person_pre_0060 THEN
      RAISE EXCEPTION 'legacy attestation %: an attestation is created pending confirmation', NEW.id USING ERRCODE = '23514';
    END IF;
    SELECT id, created_at, target_commissioning_on, commissioned_on INTO s FROM energy_sites WHERE id = NEW.energy_site_id;
    IF s.target_commissioning_on IS NOT NULL THEN
      RAISE EXCEPTION 'energy site %: registered as a planned facility (target date); it is commissioned through a commissioning record', s.id USING ERRCODE = '23514';
    END IF;
    IF NEW.in_service_on >= (s.created_at AT TIME ZONE 'UTC')::date THEN
      RAISE EXCEPTION 'energy site %: the in-service date must precede the facility''s registration in Tropos', s.id USING ERRCODE = '23514';
    END IF;
    IF s.commissioned_on IS NOT NULL THEN
      RAISE EXCEPTION 'energy site %: already has a commissioning date', s.id USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM energy_commissioning_records r WHERE r.energy_site_id = NEW.energy_site_id AND r.status IN ('draft', 'submitted', 'accepted')) THEN
      RAISE EXCEPTION 'energy site %: a commissioning record is open or accepted', s.id USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'legacy attestation %: a decided attestation is immutable', OLD.id USING ERRCODE = '23514';
  END IF;
  IF (NEW.id, NEW.tenant_id, NEW.energy_site_id, NEW.in_service_on, NEW.statement, NEW.evidence_document_id, NEW.evidence_level, NEW.attested_by, NEW.attested_at, NEW.single_person_pre_0060)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.energy_site_id, OLD.in_service_on, OLD.statement, OLD.evidence_document_id, OLD.evidence_level, OLD.attested_by, OLD.attested_at, OLD.single_person_pre_0060) THEN
    RAISE EXCEPTION 'legacy attestation %: the attestation itself cannot be edited', OLD.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_legacy_commissioning_guard BEFORE INSERT OR UPDATE ON energy_legacy_commissioning
  FOR EACH ROW EXECUTE FUNCTION energy_legacy_commissioning_guard();

-- ── Evidence eligibility ────────────────────────────────────────────────────────────────────────────────────────
-- p_final = false (draft): the document may still be awaiting its scan, but never rejected, deleted or foreign.
-- p_final = true (submission, acceptance): it must be stored (downloadable after the scan).
CREATE FUNCTION energy_commissioning_evidence_problem(p_tenant TEXT, p_site TEXT, p_checklist JSONB, p_final BOOLEAN) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE ref TEXT; d RECORD;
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
    ELSIF p_final AND d.scan_status NOT IN ('clean', 'not_scanned') THEN
      RETURN ref || ' has not passed the malware scan (' || d.scan_status || ')';
    END IF;
  END LOOP;
  RETURN NULL;
END $$;

-- ── Commissioning records: state machine and immutability ─────────────────────────────────────────────────────
CREATE FUNCTION energy_commissioning_records_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE problem TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN
      RAISE EXCEPTION 'commissioning record %: a record is created as a draft', NEW.id USING ERRCODE = '23514';
    END IF;
    IF EXISTS (SELECT 1 FROM energy_legacy_commissioning l WHERE l.energy_site_id = NEW.energy_site_id AND l.status = 'pending') THEN
      RAISE EXCEPTION 'energy site %: a legacy attestation is awaiting confirmation', NEW.energy_site_id USING ERRCODE = '23514';
    END IF;
    problem := energy_commissioning_evidence_problem(NEW.tenant_id, NEW.energy_site_id, NEW.checklist, false);
    IF problem IS NOT NULL THEN RAISE EXCEPTION 'commissioning evidence: %', problem USING ERRCODE = '23514'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.tenant_id, NEW.energy_site_id, NEW.prepared_by, NEW.prepared_at, NEW.standard_reference)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.energy_site_id, OLD.prepared_by, OLD.prepared_at, OLD.standard_reference) THEN
    RAISE EXCEPTION 'commissioning record %: identity and preparer are immutable', OLD.id USING ERRCODE = '23514';
  END IF;
  IF OLD.status IN ('accepted', 'rejected') THEN
    RAISE EXCEPTION 'commissioning record %: a decided record is immutable', OLD.id USING ERRCODE = '23514';
  END IF;
  IF OLD.status = 'draft' THEN
    IF NEW.status NOT IN ('draft', 'submitted') OR NEW.decided_by IS NOT NULL OR NEW.operational_acceptance_date IS NOT NULL THEN
      RAISE EXCEPTION 'commissioning record %: a draft is edited or submitted, not decided', OLD.id USING ERRCODE = '23514';
    END IF;
    problem := energy_commissioning_evidence_problem(NEW.tenant_id, NEW.energy_site_id, NEW.checklist, NEW.status = 'submitted');
  ELSE -- submitted
    IF NEW.status NOT IN ('accepted', 'rejected') OR NEW.checklist IS DISTINCT FROM OLD.checklist OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
      RAISE EXCEPTION 'commissioning record %: a submitted record only receives a decision', OLD.id USING ERRCODE = '23514';
    END IF;
    IF NEW.status = 'accepted' THEN
      problem := energy_commissioning_evidence_problem(NEW.tenant_id, NEW.energy_site_id, NEW.checklist, true);
    END IF;
  END IF;
  IF problem IS NOT NULL THEN RAISE EXCEPTION 'commissioning evidence: %', problem USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_commissioning_records_guard BEFORE INSERT OR UPDATE ON energy_commissioning_records
  FOR EACH ROW EXECUTE FUNCTION energy_commissioning_records_guard();

-- ── Site guard: clearing needs an applied correction; the legacy basis needs a CONFIRMED attestation ─────────────
CREATE OR REPLACE FUNCTION energy_sites_commissioning_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.commissioned_on IS NOT DISTINCT FROM OLD.commissioned_on AND NEW.commissioning_basis IS NOT DISTINCT FROM OLD.commissioning_basis THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'UPDATE' AND OLD.commissioned_on IS NOT NULL THEN
    IF NEW.commissioned_on IS NULL AND NEW.commissioning_basis IS NULL THEN
      IF EXISTS (SELECT 1 FROM energy_commissioning_corrections k WHERE k.energy_site_id = NEW.id AND k.status = 'applied'
                   AND k.applied_txid = txid_current() AND k.from_commissioned_on = OLD.commissioned_on AND k.from_basis = OLD.commissioning_basis) THEN
        RETURN NEW;
      END IF;
      RAISE EXCEPTION 'energy site %: a commissioning date is cleared only by an approved correction', NEW.id USING ERRCODE = '23514';
    END IF;
    RAISE EXCEPTION 'energy site %: a commissioning date is never moved once recorded', NEW.id USING ERRCODE = '23514';
  END IF;
  IF NEW.commissioned_on IS NULL THEN
    RETURN NEW;
  END IF;
  IF NEW.commissioning_basis = 'commissioning_record' THEN
    IF NOT EXISTS (SELECT 1 FROM energy_commissioning_records r WHERE r.energy_site_id = NEW.id AND r.status = 'accepted' AND r.operational_acceptance_date = NEW.commissioned_on) THEN
      RAISE EXCEPTION 'energy site %: no accepted commissioning record with operational-acceptance date %', NEW.id, NEW.commissioned_on USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.commissioning_basis = 'legacy_attested' THEN
    IF NOT EXISTS (SELECT 1 FROM energy_legacy_commissioning l WHERE l.energy_site_id = NEW.id AND l.status = 'confirmed' AND l.in_service_on = NEW.commissioned_on) THEN
      RAISE EXCEPTION 'energy site %: no confirmed legacy attestation with in-service date %', NEW.id, NEW.commissioned_on USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.commissioning_basis = 'legacy_unverified' THEN
    IF NEW.record_kind <> 'synthetic' THEN
      RAISE EXCEPTION 'energy site %: an unverified commissioning date is allowed only for synthetic demonstration assets', NEW.id USING ERRCODE = '23514';
    END IF;
  ELSE
    RAISE EXCEPTION 'energy site %: a commissioning date needs a basis', NEW.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0060_energy_commissioning_integrity.sql', '0060_energy_commissioning_integrity.sql', 'breaking',
   'older builds set a legacy date in one step and edit decided records; the new triggers refuse those writes');

COMMENT ON TABLE energy_commissioning_corrections IS 'C.9.6 §15.1: two-person correction that clears a recorded commissioning date; never moves one.';
COMMENT ON COLUMN energy_legacy_commissioning.status IS 'C.9.6 §15.2: pending until a second acceptor confirms; only a confirmed attestation sets a date.';
COMMENT ON COLUMN energy_legacy_commissioning.evidence_level IS 'C.9.6 §15.2: records_on_file (a document is attached) or incomplete (statement only).';
