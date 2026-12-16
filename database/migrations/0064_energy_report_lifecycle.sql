-- Phase C.9.6.2 (B31, B32; C962-01/02/03/04/10): controlled engineering report lifecycle, commissioning checklist
-- completeness and evidence retention.
--
-- Reports. A logical report (site, kind, period; or a commissioning record) has revisions. A revision holds an
-- immutable material SNAPSHOT of everything the report states (KPIs, provenance, equipment, alarms, work, inspections,
-- findings, recommendations, methodology, limitations, tariff and emission-factor references, financial figures),
-- taken when it is generated; it is never re-read from live data. Two content digests (canonical JSON, sorted keys):
-- one of the full snapshot and one of the snapshot reduced for viewers who may not see financial figures, so a
-- restricted viewer never receives a digest of figures they may not see (C962-10).
--   draft → in_review → (changes_requested → in_review)* → approved → issued → superseded
--   draft / changes_requested / approved → withdrawn (with a reason)    issued → withdrawn (with a reason)
-- Review and approval are one decision by a person other than the preparer of the snapshot (two-person rule; the
-- reviewing engineer approves or returns the revision). Issuance is a separate, recorded step on an approved revision;
-- issuing a new revision supersedes the previous issued one in the same transaction. Issued artifacts (HTML and CSV,
-- full and restricted) are stored once with their SHA-256 and never change. Nothing is sent anywhere by issuance.
CREATE TABLE energy_reports (
  id                       TEXT PRIMARY KEY CHECK (id ~ '^rpt_[A-Za-z0-9_-]+$'),
  tenant_id                TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id           TEXT NOT NULL REFERENCES energy_sites(id),
  kind                     TEXT NOT NULL CHECK (kind IN ('performance', 'annual', 'maintenance', 'inspection', 'commissioning')),
  period_from              DATE,
  period_to                DATE,
  commissioning_record_id  TEXT REFERENCES energy_commissioning_records(id),
  legacy_attestation_id    TEXT REFERENCES energy_legacy_commissioning(id),
  reference                TEXT NOT NULL UNIQUE CHECK (reference ~ '^TRP-[A-Z0-9-]{6,40}$'),
  created_by               TEXT NOT NULL REFERENCES users(id),
  created_at               TIMESTAMPTZ NOT NULL,
  CHECK ((kind = 'commissioning') = (num_nonnulls(commissioning_record_id, legacy_attestation_id) = 1)),
  CHECK (kind = 'commissioning' OR (period_from IS NOT NULL AND period_to IS NOT NULL AND period_to > period_from))
);
CREATE UNIQUE INDEX energy_reports_one_per_period ON energy_reports (energy_site_id, kind, period_from, period_to) WHERE kind <> 'commissioning';
CREATE UNIQUE INDEX energy_reports_one_per_record ON energy_reports (commissioning_record_id) WHERE commissioning_record_id IS NOT NULL;
CREATE UNIQUE INDEX energy_reports_one_per_attestation ON energy_reports (legacy_attestation_id) WHERE legacy_attestation_id IS NOT NULL;

CREATE TABLE energy_report_revisions (
  id                         TEXT PRIMARY KEY CHECK (id ~ '^rrev_[A-Za-z0-9_-]+$'),
  report_id                  TEXT NOT NULL REFERENCES energy_reports(id),
  tenant_id                  TEXT NOT NULL REFERENCES tenants(id),
  revision                   INTEGER NOT NULL CHECK (revision >= 1),
  state                      TEXT NOT NULL CHECK (state IN ('draft', 'in_review', 'changes_requested', 'approved', 'issued', 'superseded', 'withdrawn')),
  snapshot                   JSONB NOT NULL,
  content_sha256             TEXT NOT NULL CHECK (content_sha256 ~ '^[a-f0-9]{64}$'),
  content_sha256_restricted  TEXT NOT NULL CHECK (content_sha256_restricted ~ '^[a-f0-9]{64}$'),
  contains_financial         BOOLEAN NOT NULL,
  renderer_version           TEXT NOT NULL,
  reason                     TEXT CHECK (reason IS NULL OR length(reason) BETWEEN 10 AND 2000),
  prepared_by                TEXT NOT NULL REFERENCES users(id),
  prepared_at                TIMESTAMPTZ NOT NULL,
  submitted_at               TIMESTAMPTZ,
  reviewed_by                TEXT REFERENCES users(id),
  reviewed_at                TIMESTAMPTZ,
  approved_by                TEXT REFERENCES users(id),
  approved_at                TIMESTAMPTZ,
  issued_by                  TEXT REFERENCES users(id),
  issued_at                  TIMESTAMPTZ,
  superseded_at              TIMESTAMPTZ,
  withdrawn_by               TEXT REFERENCES users(id),
  withdrawn_at               TIMESTAMPTZ,
  withdrawn_reason           TEXT,
  UNIQUE (report_id, revision),
  CHECK (approved_by IS NULL OR approved_by <> prepared_by),
  CHECK (state NOT IN ('approved', 'issued', 'superseded') OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
  CHECK (state NOT IN ('issued', 'superseded') OR (issued_by IS NOT NULL AND issued_at IS NOT NULL)),
  CHECK ((state = 'superseded') = (superseded_at IS NOT NULL)),
  CHECK ((state = 'withdrawn') = (withdrawn_by IS NOT NULL AND withdrawn_at IS NOT NULL AND length(coalesce(withdrawn_reason, '')) >= 10))
);
-- One revision in work (not yet issued or finished) and one issued revision per report at a time.
CREATE UNIQUE INDEX energy_report_one_open ON energy_report_revisions (report_id) WHERE state IN ('draft', 'in_review', 'changes_requested', 'approved');
CREATE UNIQUE INDEX energy_report_one_issued ON energy_report_revisions (report_id) WHERE state = 'issued';

CREATE TABLE energy_report_artifacts (
  revision_id  TEXT NOT NULL REFERENCES energy_report_revisions(id),
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  variant      TEXT NOT NULL CHECK (variant IN ('full', 'restricted')),
  format       TEXT NOT NULL CHECK (format IN ('html', 'csv')),
  content      TEXT NOT NULL,
  sha256       TEXT NOT NULL CHECK (sha256 ~ '^[a-f0-9]{64}$'),
  created_at   TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (revision_id, variant, format)
);

CREATE TABLE energy_report_events (
  id           TEXT PRIMARY KEY CHECK (id ~ '^rev_[A-Za-z0-9_-]+$'),
  revision_id  TEXT NOT NULL REFERENCES energy_report_revisions(id),
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  action       TEXT NOT NULL CHECK (action IN ('created', 'regenerated', 'submitted', 'comment', 'changes_requested', 'approved', 'issued', 'superseded', 'withdrawn', 'revision_started')),
  actor        TEXT NOT NULL REFERENCES users(id),
  note         TEXT CHECK (note IS NULL OR length(note) <= 4000),
  at           TIMESTAMPTZ NOT NULL
);
CREATE INDEX energy_report_events_rev ON energy_report_events (revision_id, at);

-- Customer acknowledgement now names the issued revision it concerns (C.9.6.2). Earlier rows keep revision_id NULL:
-- they acknowledged an ad-hoc rendering identified only by its digest and remain as history.
ALTER TABLE report_acknowledgements ADD COLUMN revision_id TEXT REFERENCES energy_report_revisions(id);
ALTER TABLE report_acknowledgements DROP CONSTRAINT IF EXISTS report_acknowledgements_kind_check;
ALTER TABLE report_acknowledgements ADD CONSTRAINT report_acknowledgements_kind_check CHECK (kind IN ('performance', 'annual', 'maintenance', 'inspection', 'commissioning'));
ALTER TABLE report_acknowledgements ALTER COLUMN period_from DROP NOT NULL;
ALTER TABLE report_acknowledgements ALTER COLUMN period_to DROP NOT NULL;
ALTER TABLE report_acknowledgements ADD CONSTRAINT report_ack_period_or_revision CHECK (revision_id IS NOT NULL OR (period_from IS NOT NULL AND period_to IS NOT NULL));
CREATE INDEX report_ack_revision ON report_acknowledgements (revision_id) WHERE revision_id IS NOT NULL;

ALTER TABLE energy_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE energy_report_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE energy_report_artifacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE energy_report_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY energy_reports_tenant ON energy_reports USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
CREATE POLICY energy_report_revisions_tenant ON energy_report_revisions USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
CREATE POLICY energy_report_artifacts_tenant ON energy_report_artifacts USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
CREATE POLICY energy_report_events_tenant ON energy_report_events USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
GRANT SELECT, INSERT ON energy_reports, energy_report_artifacts, energy_report_events TO tropos_app;
GRANT SELECT, INSERT, UPDATE ON energy_report_revisions TO tropos_app;
REVOKE DELETE ON energy_reports, energy_report_revisions, energy_report_artifacts, energy_report_events FROM tropos_app;

CREATE FUNCTION energy_report_revision_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'report revision %: revisions are permanent', OLD.id USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'draft' THEN
      RAISE EXCEPTION 'report revision %: a revision starts as a draft', NEW.id USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.report_id, NEW.tenant_id, NEW.revision) IS DISTINCT FROM (OLD.id, OLD.report_id, OLD.tenant_id, OLD.revision) THEN
    RAISE EXCEPTION 'report revision %: identity is immutable', OLD.id USING ERRCODE = '23514';
  END IF;
  -- The material content can be regenerated only while the revision is in preparation (draft or returned).
  IF (NEW.snapshot, NEW.content_sha256, NEW.content_sha256_restricted, NEW.contains_financial, NEW.renderer_version, NEW.prepared_by, NEW.prepared_at)
     IS DISTINCT FROM (OLD.snapshot, OLD.content_sha256, OLD.content_sha256_restricted, OLD.contains_financial, OLD.renderer_version, OLD.prepared_by, OLD.prepared_at)
     AND NOT (OLD.state IN ('draft', 'changes_requested') AND NEW.state = OLD.state) THEN
    RAISE EXCEPTION 'report revision %: the content of a % revision cannot change; start a new revision', OLD.id, OLD.state USING ERRCODE = '23514';
  END IF;
  IF OLD.state IN ('superseded', 'withdrawn') THEN
    RAISE EXCEPTION 'report revision %: a % revision is final', OLD.id, OLD.state USING ERRCODE = '23514';
  END IF;
  IF NEW.state <> OLD.state AND NOT (
       (OLD.state = 'draft' AND NEW.state IN ('in_review', 'withdrawn'))
    OR (OLD.state = 'in_review' AND NEW.state IN ('changes_requested', 'approved'))
    OR (OLD.state = 'changes_requested' AND NEW.state IN ('in_review', 'withdrawn'))
    OR (OLD.state = 'approved' AND NEW.state IN ('issued', 'withdrawn'))
    OR (OLD.state = 'issued' AND NEW.state IN ('superseded', 'withdrawn'))) THEN
    RAISE EXCEPTION 'report revision %: % → % is not allowed', OLD.id, OLD.state, NEW.state USING ERRCODE = '23514';
  END IF;
  -- Decisions, once recorded, are not rewritten.
  IF OLD.approved_by IS NOT NULL AND (NEW.approved_by, NEW.approved_at) IS DISTINCT FROM (OLD.approved_by, OLD.approved_at) THEN
    RAISE EXCEPTION 'report revision %: the approval is recorded', OLD.id USING ERRCODE = '23514';
  END IF;
  IF OLD.issued_by IS NOT NULL AND (NEW.issued_by, NEW.issued_at) IS DISTINCT FROM (OLD.issued_by, OLD.issued_at) THEN
    RAISE EXCEPTION 'report revision %: the issue is recorded', OLD.id USING ERRCODE = '23514';
  END IF;
  -- Issuing needs the stored artifacts of this revision (written first, in the same transaction).
  IF NEW.state = 'issued' AND OLD.state = 'approved'
     AND (SELECT count(*) FROM energy_report_artifacts a WHERE a.revision_id = NEW.id) < 4 THEN
    RAISE EXCEPTION 'report revision %: issued artifacts are missing', NEW.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_report_revision_guard BEFORE INSERT OR UPDATE OR DELETE ON energy_report_revisions
  FOR EACH ROW EXECUTE FUNCTION energy_report_revision_guard();

-- Artifacts are written once, only for an approved revision about to be issued, and never changed.
CREATE FUNCTION energy_report_artifact_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE st TEXT;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'report artifact %/%/%: issued artifacts are permanent', OLD.revision_id, OLD.variant, OLD.format USING ERRCODE = '23514';
  END IF;
  SELECT state INTO st FROM energy_report_revisions WHERE id = NEW.revision_id;
  IF st IS DISTINCT FROM 'approved' THEN
    RAISE EXCEPTION 'report artifact for %: only an approved revision is issued (it is %)', NEW.revision_id, coalesce(st, 'missing') USING ERRCODE = '23514';
  END IF;
  IF NEW.sha256 <> encode(sha256(convert_to(NEW.content, 'UTF8')), 'hex') THEN
    RAISE EXCEPTION 'report artifact for %: digest does not match the content', NEW.revision_id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_report_artifact_guard BEFORE INSERT OR UPDATE OR DELETE ON energy_report_artifacts
  FOR EACH ROW EXECUTE FUNCTION energy_report_artifact_guard();

CREATE FUNCTION energy_report_events_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'report history is permanent' USING ERRCODE = '23514';
END $$;
CREATE TRIGGER energy_report_events_guard BEFORE UPDATE OR DELETE ON energy_report_events
  FOR EACH ROW EXECUTE FUNCTION energy_report_events_guard();

-- An acknowledgement of a revision must name an issued revision of the same site.
CREATE FUNCTION report_ack_revision_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r RECORD;
BEGIN
  IF NEW.revision_id IS NULL THEN RETURN NEW; END IF;
  SELECT v.state, e.energy_site_id, e.tenant_id INTO r FROM energy_report_revisions v JOIN energy_reports e ON e.id = v.report_id WHERE v.id = NEW.revision_id;
  IF r.state IS DISTINCT FROM 'issued' OR r.energy_site_id <> NEW.energy_site_id OR r.tenant_id <> NEW.tenant_id THEN
    RAISE EXCEPTION 'acknowledgement: only the current issued revision of this facility can be acknowledged' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER report_ack_revision_guard BEFORE INSERT ON report_acknowledgements
  FOR EACH ROW EXECUTE FUNCTION report_ack_revision_guard();

-- ── C962-04: checklist completeness, enforced for every writer ──
-- The checklist definition is the structural authority (mirrors COMMISSIONING_ITEMS in energy-commissioning.ts; a
-- test keeps the two identical). It adds no test criteria: it only says which items exist.
CREATE TABLE energy_commissioning_checklist_items (
  key       TEXT PRIMARY KEY CHECK (key ~ '^[a-z_]{3,40}$'),
  position  INTEGER NOT NULL UNIQUE
);
INSERT INTO energy_commissioning_checklist_items (key, position) VALUES
  ('documentation', 1), ('visual_inspection', 2), ('earthing_bonding', 3), ('polarity', 4), ('string_voc', 5), ('string_current', 6),
  ('insulation_resistance', 7), ('inverter_function', 8), ('battery_safety', 9), ('labelling', 10), ('monitoring', 11), ('handover', 12);
GRANT SELECT ON energy_commissioning_checklist_items TO tropos_app;

CREATE FUNCTION energy_commissioning_checklist_problem(p_checklist JSONB, p_accept BOOLEAN) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE n_items INTEGER; n_def INTEGER; bad TEXT;
BEGIN
  IF jsonb_typeof(p_checklist) IS DISTINCT FROM 'array' THEN RETURN 'the checklist is not a list'; END IF;
  SELECT count(*) INTO n_def FROM energy_commissioning_checklist_items;
  SELECT count(*) INTO n_items FROM jsonb_array_elements(p_checklist);
  SELECT e->>'key' INTO bad FROM jsonb_array_elements(p_checklist) e
    WHERE jsonb_typeof(e) <> 'object' OR NOT EXISTS (SELECT 1 FROM energy_commissioning_checklist_items d WHERE d.key = e->>'key') LIMIT 1;
  IF FOUND THEN RETURN 'unknown or malformed checklist item ' || coalesce(bad, '(no key)'); END IF;
  IF (SELECT count(DISTINCT e->>'key') FROM jsonb_array_elements(p_checklist) e) <> n_items THEN RETURN 'a checklist item appears more than once'; END IF;
  IF n_items <> n_def THEN RETURN 'every checklist item needs a result (' || n_items || ' of ' || n_def || ' recorded)'; END IF;
  SELECT e->>'key' INTO bad FROM jsonb_array_elements(p_checklist) e
    WHERE coalesce(e->>'result', '') NOT IN ('pass', 'fail', 'not_applicable', 'not_tested') LIMIT 1;
  IF FOUND THEN RETURN 'checklist item ' || bad || ' has no valid result'; END IF;
  SELECT e->>'key' INTO bad FROM jsonb_array_elements(p_checklist) e WHERE e->>'result' = 'not_tested' LIMIT 1;
  IF FOUND THEN RETURN 'checklist item ' || bad || ' has not been tested'; END IF;
  IF p_accept THEN
    SELECT e->>'key' INTO bad FROM jsonb_array_elements(p_checklist) e WHERE e->>'result' = 'fail' LIMIT 1;
    IF FOUND THEN RETURN 'checklist item ' || bad || ' failed'; END IF;
  END IF;
  RETURN NULL;
END $$;

-- Checked when a record enters submitted or accepted (transitions only: historical accepted rows are not re-judged).
-- A checklist change while submitted or decided is already refused by energy_commissioning_record_guard (0060/0062).
CREATE FUNCTION energy_commissioning_checklist_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE problem TEXT;
BEGIN
  IF NEW.status IN ('submitted', 'accepted') AND (TG_OP = 'INSERT' OR NEW.status IS DISTINCT FROM OLD.status) THEN
    problem := energy_commissioning_checklist_problem(NEW.checklist, NEW.status = 'accepted');
    IF problem IS NOT NULL THEN
      RAISE EXCEPTION 'commissioning record %: %', NEW.id, problem USING ERRCODE = '23514';
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_commissioning_checklist_guard BEFORE INSERT OR UPDATE ON energy_commissioning_records
  FOR EACH ROW EXECUTE FUNCTION energy_commissioning_checklist_guard();

-- ── C962-03: evidence retention ──
-- (a) The evidence check now takes a share lock on each referenced document, so a concurrent deletion either commits
--     first (and the check sees it) or waits until the acceptance has committed (and is then refused below).
CREATE OR REPLACE FUNCTION energy_commissioning_evidence_problem(p_tenant TEXT, p_site TEXT, p_checklist JSONB, p_final BOOLEAN) RETURNS TEXT LANGUAGE plpgsql AS $$
DECLARE ref TEXT; d RECORD; dev BOOLEAN := coalesce(current_setting('tropos.allow_unscanned_evidence', true), '') = 'on';
BEGIN
  FOR ref IN SELECT DISTINCT e->>'evidenceDocumentId' FROM jsonb_array_elements(coalesce(p_checklist, '[]'::jsonb)) e WHERE coalesce(e->>'evidenceDocumentId', '') <> '' ORDER BY 1 LOOP
    SELECT id, tenant_id, owner_type, owner_id, state, scan_status, deleted_at INTO d FROM documents WHERE id = ref FOR SHARE;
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

-- (b) A document that is evidence for a submitted or accepted commissioning record, or for a pending or confirmed
--     legacy attestation, cannot be deleted (soft-deleted) or re-assigned. Disposal under an approved retention policy
--     (OA-C962-02) is a reviewed database procedure that sets tropos.evidence_disposal to the document id for its own
--     transaction; the application never sets it.
CREATE FUNCTION documents_evidence_retention_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE held TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NOT ((OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
       OR (NEW.owner_type, NEW.owner_id, NEW.tenant_id, NEW.storage_ref) IS DISTINCT FROM (OLD.owner_type, OLD.owner_id, OLD.tenant_id, OLD.storage_ref)) THEN
    RETURN NEW;
  END IF;
  IF coalesce(current_setting('tropos.evidence_disposal', true), '') = OLD.id THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  SELECT r.id INTO held FROM energy_commissioning_records r
    WHERE r.tenant_id = OLD.tenant_id AND r.status IN ('submitted', 'accepted')
      AND EXISTS (SELECT 1 FROM jsonb_array_elements(r.checklist) e WHERE e->>'evidenceDocumentId' = OLD.id) LIMIT 1;
  IF held IS NULL THEN
    SELECT l.id INTO held FROM energy_legacy_commissioning l
      WHERE l.evidence_document_id = OLD.id AND l.status IN ('pending', 'confirmed', 'superseded') LIMIT 1;
  END IF;
  IF held IS NOT NULL THEN
    RAISE EXCEPTION 'document % is commissioning evidence for % and is retained; disposal follows the approved retention procedure', OLD.id, held USING ERRCODE = '23514';
  END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER documents_evidence_retention_guard BEFORE UPDATE OR DELETE ON documents
  FOR EACH ROW EXECUTE FUNCTION documents_evidence_retention_guard();


-- ── C962-05: re-attestation after an approved correction ──
-- A confirmed attestation stayed "confirmed" after a two-person correction cleared the date it had set, so the one-live
-- index and the API refused any later attestation for the facility. An applied correction of a legacy-attested date
-- now marks that attestation superseded (linked to the correction); its row, people and dates are kept unchanged.
ALTER TABLE energy_legacy_commissioning DROP CONSTRAINT IF EXISTS energy_legacy_commissioning_status_check;
ALTER TABLE energy_legacy_commissioning
  ADD CONSTRAINT energy_legacy_commissioning_status_check CHECK (status IN ('pending', 'confirmed', 'rejected', 'superseded')),
  ADD COLUMN superseded_by_correction TEXT REFERENCES energy_commissioning_corrections(id),
  ADD COLUMN superseded_at TIMESTAMPTZ;
ALTER TABLE energy_legacy_commissioning DROP CONSTRAINT energy_legacy_decided;
ALTER TABLE energy_legacy_commissioning ADD CONSTRAINT energy_legacy_decided CHECK (
    (status = 'pending' AND confirmed_by IS NULL AND confirmed_at IS NULL AND NOT single_person_pre_0060)
    OR (status IN ('confirmed', 'superseded') AND single_person_pre_0060 AND confirmed_by IS NULL AND confirmed_at IS NULL)
    OR (status IN ('confirmed', 'rejected', 'superseded') AND NOT single_person_pre_0060 AND confirmed_by IS NOT NULL AND confirmed_at IS NOT NULL)),
  ADD CONSTRAINT energy_legacy_superseded CHECK ((status = 'superseded') = (superseded_by_correction IS NOT NULL AND superseded_at IS NOT NULL));

CREATE OR REPLACE FUNCTION energy_legacy_commissioning_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE problem TEXT; k RECORD;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'pending' OR NEW.confirmed_by IS NOT NULL OR NEW.single_person_pre_0060 OR NEW.superseded_by_correction IS NOT NULL THEN
      RAISE EXCEPTION 'legacy attestation %: an attestation is created pending confirmation', NEW.id USING ERRCODE = '23514';
    END IF;
    problem := energy_legacy_eligibility_problem(NEW.energy_site_id, NEW.in_service_on);
    IF problem IS NOT NULL THEN RAISE EXCEPTION 'energy site %: %', NEW.energy_site_id, problem USING ERRCODE = '23514'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.tenant_id, NEW.energy_site_id, NEW.in_service_on, NEW.statement, NEW.evidence_document_id, NEW.evidence_level, NEW.attested_by, NEW.attested_at, NEW.single_person_pre_0060)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.energy_site_id, OLD.in_service_on, OLD.statement, OLD.evidence_document_id, OLD.evidence_level, OLD.attested_by, OLD.attested_at, OLD.single_person_pre_0060) THEN
    RAISE EXCEPTION 'legacy attestation %: the attestation itself is immutable', OLD.id USING ERRCODE = '23514';
  END IF;
  -- C962-05: confirmed → superseded, only by an applied correction of this facility's legacy-attested date.
  IF OLD.status = 'confirmed' AND NEW.status = 'superseded' THEN
    IF (NEW.confirmed_by, NEW.confirmed_at, NEW.decision_note) IS DISTINCT FROM (OLD.confirmed_by, OLD.confirmed_at, OLD.decision_note) THEN
      RAISE EXCEPTION 'legacy attestation %: the confirmation is recorded', OLD.id USING ERRCODE = '23514';
    END IF;
    SELECT id, status, energy_site_id, from_basis INTO k FROM energy_commissioning_corrections WHERE id = NEW.superseded_by_correction;
    IF k.id IS NULL OR k.status <> 'applied' OR k.energy_site_id <> OLD.energy_site_id OR k.from_basis <> 'legacy_attested' THEN
      RAISE EXCEPTION 'legacy attestation %: only an applied correction of this facility''s attested date supersedes it', OLD.id USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF OLD.status <> 'pending' THEN
    RAISE EXCEPTION 'legacy attestation %: a decided attestation is immutable', OLD.id USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'superseded' THEN
    RAISE EXCEPTION 'legacy attestation %: only a confirmed attestation can be superseded', OLD.id USING ERRCODE = '23514';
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

-- Scheduled reports now prepare a draft revision of a controlled report instead of storing an unreviewed document.
ALTER TABLE report_schedules ADD COLUMN last_report_id TEXT REFERENCES energy_reports(id);

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0064_energy_report_lifecycle.sql', '0064_energy_report_lifecycle.sql', 'breaking',
   'commissioning submission and acceptance now require a complete checklist and evidence documents can no longer be deleted while referenced; an older build would surface these as unexplained errors, and its ad-hoc report acknowledgement is retired');

COMMENT ON TABLE energy_reports IS 'C.9.6.2 B31: logical engineering report (site, kind, period or commissioning record) with a permanent reference.';
COMMENT ON TABLE energy_report_revisions IS 'C.9.6.2 B31: controlled revision with an immutable material snapshot; preparer and approver differ; never deleted.';
COMMENT ON TABLE energy_report_artifacts IS 'C.9.6.2 B31: issued HTML/CSV (full and restricted variants) with SHA-256; written once at issue.';
COMMENT ON TABLE energy_report_events IS 'C.9.6.2 B31: permanent review history (comments, decisions, issue, withdrawal).';
