-- C.9.6.3: hardening of the controlled report lifecycle (0064) and of commissioning evidence retention.
--
-- Threat model. The supported writer is the application role tropos_app (row-level security, no DELETE on report
-- tables). These rules make the database refuse, for that role, states the application must never create even if a
-- code path is wrong: cross-tenant links, out-of-sequence revisions, approval or issue by someone outside the
-- organisation, approval not bound to a reviewed rendering, acknowledgements not bound to a stored document, and
-- evidence whose bytes or classification change while it is relied on. The database owner and superusers are outside
-- this model (they can disable triggers); their access is an operational control (docs/security).
--
-- B9   composite tenant keys between reports, revisions, artifacts, events and acknowledgements; revision numbers in
--      sequence; the report's site, commissioning record and attestation belong to the report's organisation/site;
--      the people who prepare, approve and issue are members of the report's organisation.
-- C963-04  approved_rendering_sha256: digest of the four renderings (full/restricted × HTML/CSV) made with a neutral
--      document-control block at approval. Issue re-renders with the running renderer and must reproduce it, so the
--      approved engineering content cannot change silently between approval and issue (e.g. after an upgrade).
-- C963-07  acknowledgements of a revision record the variant, format and SHA-256 of the stored document the customer
--      opened; one decision per person per revision.
-- C963-05  report schedules can be paused with a reason when their preparer no longer holds the authority.
-- C1   evidence relied on by commissioning cannot change its bytes (sha256), storage reference or classification;
--      a reviewed disposal must state a reason and is logged permanently.

-- ── B9: composite tenant keys ─────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE energy_reports ADD CONSTRAINT energy_reports_id_tenant UNIQUE (id, tenant_id);
ALTER TABLE energy_report_revisions ADD CONSTRAINT energy_report_revisions_id_tenant UNIQUE (id, tenant_id);
ALTER TABLE energy_report_revisions ADD CONSTRAINT energy_report_revisions_report_tenant
  FOREIGN KEY (report_id, tenant_id) REFERENCES energy_reports (id, tenant_id);
ALTER TABLE energy_report_artifacts ADD CONSTRAINT energy_report_artifacts_revision_tenant
  FOREIGN KEY (revision_id, tenant_id) REFERENCES energy_report_revisions (id, tenant_id);
ALTER TABLE energy_report_events ADD CONSTRAINT energy_report_events_revision_tenant
  FOREIGN KEY (revision_id, tenant_id) REFERENCES energy_report_revisions (id, tenant_id);
ALTER TABLE report_acknowledgements ADD CONSTRAINT report_ack_revision_tenant
  FOREIGN KEY (revision_id, tenant_id) REFERENCES energy_report_revisions (id, tenant_id);

-- A person acting on a report must belong to its organisation (any role; the application checks the permission).
-- SECURITY DEFINER: the application role cannot read memberships; this answers only "is X a member of T".
CREATE FUNCTION energy_report_member(p_user TEXT, p_tenant TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
  SELECT p_user IS NULL OR EXISTS (SELECT 1 FROM memberships m WHERE m.user_id = p_user AND m.tenant_id = p_tenant)
$$;
REVOKE ALL ON FUNCTION energy_report_member(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION energy_report_member(TEXT, TEXT) TO tropos_app;

CREATE FUNCTION energy_report_identity_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE site_tenant TEXT; ok BOOLEAN;
BEGIN
  SELECT tenant_id INTO site_tenant FROM energy_sites WHERE id = NEW.energy_site_id;
  IF site_tenant IS DISTINCT FROM NEW.tenant_id THEN
    RAISE EXCEPTION 'report %: the facility belongs to another organisation', NEW.id USING ERRCODE = '23514';
  END IF;
  IF NEW.commissioning_record_id IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM energy_commissioning_records r WHERE r.id = NEW.commissioning_record_id AND r.energy_site_id = NEW.energy_site_id AND r.tenant_id = NEW.tenant_id) INTO ok;
    IF NOT ok THEN RAISE EXCEPTION 'report %: the commissioning record is not this facility''s', NEW.id USING ERRCODE = '23514'; END IF;
  END IF;
  IF NEW.legacy_attestation_id IS NOT NULL THEN
    SELECT EXISTS (SELECT 1 FROM energy_legacy_commissioning l WHERE l.id = NEW.legacy_attestation_id AND l.energy_site_id = NEW.energy_site_id AND l.tenant_id = NEW.tenant_id) INTO ok;
    IF NOT ok THEN RAISE EXCEPTION 'report %: the attestation is not this facility''s', NEW.id USING ERRCODE = '23514'; END IF;
  END IF;
  IF NOT energy_report_member(NEW.created_by, NEW.tenant_id) THEN
    RAISE EXCEPTION 'report %: the creator is not a member of the organisation', NEW.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_report_identity_guard BEFORE INSERT ON energy_reports
  FOR EACH ROW EXECUTE FUNCTION energy_report_identity_guard();
-- Reports are never updated (no UPDATE grant); refuse it for any role covered by triggers as well.
CREATE FUNCTION energy_report_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'report %: a report''s identity is permanent', OLD.id USING ERRCODE = '23514';
END $$;
CREATE TRIGGER energy_report_immutable BEFORE UPDATE OR DELETE ON energy_reports
  FOR EACH ROW EXECUTE FUNCTION energy_report_immutable();

-- ── C963-04: approval bound to the reviewed rendering ─────────────────────────────────────────────────────────────
ALTER TABLE energy_report_revisions ADD COLUMN approved_rendering_sha256 TEXT CHECK (approved_rendering_sha256 ~ '^[a-f0-9]{64}$');

CREATE OR REPLACE FUNCTION energy_report_revision_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE expected INTEGER;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'report revision %: revisions are permanent', OLD.id USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'draft' THEN
      RAISE EXCEPTION 'report revision %: a revision starts as a draft', NEW.id USING ERRCODE = '23514';
    END IF;
    SELECT coalesce(max(revision), 0) + 1 INTO expected FROM energy_report_revisions WHERE report_id = NEW.report_id;
    IF NEW.revision <> expected THEN
      RAISE EXCEPTION 'report revision %: revision % is out of sequence (expected %)', NEW.id, NEW.revision, expected USING ERRCODE = '23514';
    END IF;
    IF NEW.approved_rendering_sha256 IS NOT NULL OR NEW.approved_by IS NOT NULL OR NEW.issued_by IS NOT NULL THEN
      RAISE EXCEPTION 'report revision %: a new revision carries no decisions', NEW.id USING ERRCODE = '23514';
    END IF;
    IF NOT energy_report_member(NEW.prepared_by, NEW.tenant_id) THEN
      RAISE EXCEPTION 'report revision %: the preparer is not a member of the organisation', NEW.id USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.report_id, NEW.tenant_id, NEW.revision) IS DISTINCT FROM (OLD.id, OLD.report_id, OLD.tenant_id, OLD.revision) THEN
    RAISE EXCEPTION 'report revision %: identity is immutable', OLD.id USING ERRCODE = '23514';
  END IF;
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
  IF OLD.approved_by IS NOT NULL AND (NEW.approved_by, NEW.approved_at) IS DISTINCT FROM (OLD.approved_by, OLD.approved_at) THEN
    RAISE EXCEPTION 'report revision %: the approval is recorded', OLD.id USING ERRCODE = '23514';
  END IF;
  IF OLD.issued_by IS NOT NULL AND (NEW.issued_by, NEW.issued_at) IS DISTINCT FROM (OLD.issued_by, OLD.issued_at) THEN
    RAISE EXCEPTION 'report revision %: the issue is recorded', OLD.id USING ERRCODE = '23514';
  END IF;
  -- The approved rendering is recorded once, at approval, and never changes.
  IF OLD.approved_rendering_sha256 IS NOT NULL AND NEW.approved_rendering_sha256 IS DISTINCT FROM OLD.approved_rendering_sha256 THEN
    RAISE EXCEPTION 'report revision %: the approved rendering is recorded', OLD.id USING ERRCODE = '23514';
  END IF;
  IF OLD.approved_rendering_sha256 IS NULL AND NEW.approved_rendering_sha256 IS NOT NULL AND NOT (OLD.state = 'in_review' AND NEW.state = 'approved') THEN
    RAISE EXCEPTION 'report revision %: the approved rendering is recorded at approval only', OLD.id USING ERRCODE = '23514';
  END IF;
  IF OLD.state = 'in_review' AND NEW.state = 'approved' THEN
    IF NEW.approved_rendering_sha256 IS NULL THEN
      RAISE EXCEPTION 'report revision %: an approval must record the rendering that was reviewed', OLD.id USING ERRCODE = '23514';
    END IF;
    IF NOT energy_report_member(NEW.approved_by, NEW.tenant_id) THEN
      RAISE EXCEPTION 'report revision %: the approver is not a member of the organisation', OLD.id USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.state = 'issued' AND OLD.state = 'approved' THEN
    IF (SELECT count(*) FROM energy_report_artifacts a WHERE a.revision_id = NEW.id) < 4 THEN
      RAISE EXCEPTION 'report revision %: issued artifacts are missing', NEW.id USING ERRCODE = '23514';
    END IF;
    IF NOT energy_report_member(NEW.issued_by, NEW.tenant_id) THEN
      RAISE EXCEPTION 'report revision %: the issuer is not a member of the organisation', OLD.id USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.state = 'withdrawn' AND OLD.state <> 'withdrawn' AND NOT energy_report_member(NEW.withdrawn_by, NEW.tenant_id) THEN
    RAISE EXCEPTION 'report revision %: the person withdrawing is not a member of the organisation', OLD.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

-- Events are written only by members of the organisation.
CREATE FUNCTION energy_report_event_member() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT energy_report_member(NEW.actor, NEW.tenant_id) THEN
    RAISE EXCEPTION 'report history: % is not a member of the organisation', NEW.actor USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_report_event_member BEFORE INSERT ON energy_report_events
  FOR EACH ROW EXECUTE FUNCTION energy_report_event_member();

-- ── C963-07: acknowledgement bound to the stored document opened ─────────────────────────────────────────────────
ALTER TABLE report_acknowledgements
  ADD COLUMN variant TEXT CHECK (variant IN ('full', 'restricted')),
  ADD COLUMN artifact_format TEXT CHECK (artifact_format IN ('html', 'csv')),
  ADD COLUMN artifact_sha256 TEXT CHECK (artifact_sha256 ~ '^[a-f0-9]{64}$');
CREATE UNIQUE INDEX report_ack_one_per_person ON report_acknowledgements (revision_id, acknowledged_by) WHERE revision_id IS NOT NULL;

CREATE OR REPLACE FUNCTION report_ack_revision_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE r RECORD; ok BOOLEAN;
BEGIN
  IF NEW.revision_id IS NULL THEN
    RAISE EXCEPTION 'acknowledgement: acknowledge a specific issued revision' USING ERRCODE = '23514';
  END IF;
  SELECT v.state, v.content_sha256, v.content_sha256_restricted, e.energy_site_id, e.tenant_id INTO r
    FROM energy_report_revisions v JOIN energy_reports e ON e.id = v.report_id WHERE v.id = NEW.revision_id FOR SHARE OF v;
  IF r.state IS DISTINCT FROM 'issued' OR r.energy_site_id <> NEW.energy_site_id OR r.tenant_id <> NEW.tenant_id THEN
    RAISE EXCEPTION 'acknowledgement: only the current issued revision of this facility can be acknowledged' USING ERRCODE = '23514';
  END IF;
  IF NEW.variant IS NULL OR NEW.artifact_format IS NULL OR NEW.artifact_sha256 IS NULL THEN
    RAISE EXCEPTION 'acknowledgement: the document opened (variant, format, digest) must be recorded' USING ERRCODE = '23514';
  END IF;
  SELECT EXISTS (SELECT 1 FROM energy_report_artifacts a WHERE a.revision_id = NEW.revision_id AND a.variant = NEW.variant
    AND a.format = NEW.artifact_format AND a.sha256 = NEW.artifact_sha256) INTO ok;
  IF NOT ok THEN
    RAISE EXCEPTION 'acknowledgement: the document opened is not a stored document of this revision' USING ERRCODE = '23514';
  END IF;
  IF NEW.report_sha256 IS DISTINCT FROM (CASE WHEN NEW.variant = 'full' THEN r.content_sha256 ELSE r.content_sha256_restricted END) THEN
    RAISE EXCEPTION 'acknowledgement: the content digest does not match the variant opened' USING ERRCODE = '23514';
  END IF;
  IF NOT energy_report_member(NEW.acknowledged_by, NEW.tenant_id) THEN
    RAISE EXCEPTION 'acknowledgement: % is not a member of the organisation', NEW.acknowledged_by USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
-- Acknowledgements are permanent records.
CREATE FUNCTION report_ack_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'acknowledgement %: acknowledgements are permanent', OLD.id USING ERRCODE = '23514';
END $$;
CREATE TRIGGER report_ack_immutable BEFORE UPDATE OR DELETE ON report_acknowledgements
  FOR EACH ROW EXECUTE FUNCTION report_ack_immutable();

-- ── C963-05: schedules pause when their preparer no longer holds the authority ─────────────────────────────────────
ALTER TABLE report_schedules ADD COLUMN paused_at TIMESTAMPTZ, ADD COLUMN paused_reason TEXT CHECK (paused_reason IS NULL OR length(paused_reason) BETWEEN 10 AND 500);

-- ── C1: evidence bytes and classification are fixed while relied on; disposal is reasoned and logged ──────────────
CREATE TABLE evidence_disposals (
  id           BIGSERIAL PRIMARY KEY,
  document_id  TEXT NOT NULL,
  tenant_id    TEXT NOT NULL,
  held_by      TEXT NOT NULL,
  reason       TEXT NOT NULL CHECK (length(reason) BETWEEN 10 AND 2000),
  actor        TEXT,
  at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE evidence_disposals ENABLE ROW LEVEL SECURITY;
CREATE POLICY evidence_disposals_tenant ON evidence_disposals USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
GRANT SELECT, INSERT ON evidence_disposals TO tropos_app;
GRANT USAGE ON SEQUENCE evidence_disposals_id_seq TO tropos_app;
CREATE FUNCTION evidence_disposals_permanent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'evidence disposal records are permanent' USING ERRCODE = '23514';
END $$;
CREATE TRIGGER evidence_disposals_permanent BEFORE UPDATE OR DELETE ON evidence_disposals
  FOR EACH ROW EXECUTE FUNCTION evidence_disposals_permanent();

CREATE OR REPLACE FUNCTION documents_evidence_retention_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE held TEXT; why TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NOT ((OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
       OR (NEW.owner_type, NEW.owner_id, NEW.tenant_id, NEW.storage_ref, NEW.sha256, NEW.kind)
          IS DISTINCT FROM (OLD.owner_type, OLD.owner_id, OLD.tenant_id, OLD.storage_ref, OLD.sha256, OLD.kind)) THEN
    RETURN NEW;
  END IF;
  SELECT r.id INTO held FROM energy_commissioning_records r
    WHERE r.tenant_id = OLD.tenant_id AND r.status IN ('submitted', 'accepted')
      AND EXISTS (SELECT 1 FROM jsonb_array_elements(r.checklist) e WHERE e->>'evidenceDocumentId' = OLD.id) LIMIT 1;
  IF held IS NULL THEN
    SELECT l.id INTO held FROM energy_legacy_commissioning l
      WHERE l.evidence_document_id = OLD.id AND l.status IN ('pending', 'confirmed', 'superseded') LIMIT 1;
  END IF;
  IF held IS NULL THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  -- A reviewed disposal names the document and states its reason; it is logged permanently. The application never
  -- sets these; the owner-approved retention procedure does (docs/security/evidence-retention.md).
  IF coalesce(current_setting('tropos.evidence_disposal', true), '') = OLD.id THEN
    why := coalesce(current_setting('tropos.evidence_disposal_reason', true), '');
    IF length(why) < 10 THEN
      RAISE EXCEPTION 'document %: a reviewed disposal must state its reason (tropos.evidence_disposal_reason)', OLD.id USING ERRCODE = '23514';
    END IF;
    INSERT INTO evidence_disposals (document_id, tenant_id, held_by, reason, actor)
      VALUES (OLD.id, OLD.tenant_id, held, why, nullif(current_setting('app.user_id', true), ''));
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  RAISE EXCEPTION 'document % is commissioning evidence for % and is retained; disposal follows the approved retention procedure', OLD.id, held USING ERRCODE = '23514';
END $$;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0065_report_integrity_hardening.sql', '0065_report_integrity_hardening.sql', 'breaking',
   'report approval must record the reviewed rendering and acknowledgements must record the stored document opened; an older build would be refused on approval and acknowledgement');

COMMENT ON TABLE evidence_disposals IS 'C.9.6.3: permanent log of reviewed disposals of commissioning evidence (owner-approved retention procedure only).';
COMMENT ON COLUMN energy_report_revisions.approved_rendering_sha256 IS 'C.9.6.3 C963-04: digest of the renderings reviewed at approval (neutral document control); issue must reproduce it.';
