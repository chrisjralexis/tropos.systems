-- Phase C.9R · RC-01: evidence disposal authority.
--
-- Finding (reproduced on PostgreSQL 16 as the non-superuser application role tropos_app): 0065 let a retained
-- commissioning-evidence document be disposed of when the transaction set two custom settings,
-- tropos.evidence_disposal and tropos.evidence_disposal_reason. Any role can set custom settings, so the application
-- role itself could unlock the exception. A session setting is not evidence of authority.
--
-- From this migration:
--  • the session-setting route is removed; the retention guard ignores those settings;
--  • the ONLY disposal path is tropos_dispose_evidence(), a SECURITY DEFINER function with a pinned search_path whose
--    EXECUTE is granted to nobody but the NOLOGIN role tropos_evidence_custodian, and which additionally refuses unless
--    the connected login (session_user) has been granted that role (USAGE). The application's own login is not a member, so
--    neither request handling (tropos_app) nor the application's privileged system path can dispose of evidence;
--  • each disposal needs an authorisation reference (the owner's ticket or signed form), a written reason and two
--    distinct named people (requester and approver), recorded in evidence_disposal_authorisations, which is permanent;
--  • the guard admits only a soft deletion (deleted_at) of the named document, in the same transaction as its
--    authorisation; reassignment, replacement of bytes or classification, and hard deletion stay refused;
--  • tropos_app can no longer write disposal log rows.
-- Retention periods are not set here: they await the owner (OA-C963-02, docs/security/evidence-retention.md).

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tropos_evidence_custodian') THEN
    CREATE ROLE tropos_evidence_custodian NOLOGIN;
  END IF;
END $$;

CREATE TABLE evidence_disposal_authorisations (
  id                 BIGSERIAL PRIMARY KEY,
  document_id        TEXT NOT NULL,
  tenant_id          TEXT NOT NULL,
  held_by            TEXT NOT NULL,
  authorisation_ref  TEXT NOT NULL CHECK (length(btrim(authorisation_ref)) BETWEEN 3 AND 200),
  reason             TEXT NOT NULL CHECK (length(btrim(reason)) BETWEEN 10 AND 2000),
  requested_by       TEXT NOT NULL CHECK (length(btrim(requested_by)) BETWEEN 2 AND 200),
  approved_by        TEXT NOT NULL CHECK (length(btrim(approved_by)) BETWEEN 2 AND 200),
  executed_by_login  TEXT NOT NULL DEFAULT session_user,
  txid               BIGINT NOT NULL DEFAULT txid_current(),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (lower(btrim(requested_by)) <> lower(btrim(approved_by)))
);
ALTER TABLE evidence_disposal_authorisations ENABLE ROW LEVEL SECURITY;
CREATE POLICY evidence_disposal_authorisations_tenant ON evidence_disposal_authorisations
  USING (tropos_visible(tenant_id)) WITH CHECK (false);
REVOKE ALL ON evidence_disposal_authorisations FROM PUBLIC;
GRANT SELECT ON evidence_disposal_authorisations TO tropos_app;
CREATE TRIGGER evidence_disposal_authorisations_permanent BEFORE UPDATE OR DELETE ON evidence_disposal_authorisations
  FOR EACH ROW EXECUTE FUNCTION evidence_disposals_permanent();

ALTER TABLE evidence_disposals ADD COLUMN authorisation_id BIGINT REFERENCES evidence_disposal_authorisations (id);
REVOKE INSERT ON evidence_disposals FROM tropos_app;
REVOKE USAGE ON SEQUENCE evidence_disposals_id_seq FROM tropos_app;

-- Which record holds a document as evidence (NULL when none).
CREATE OR REPLACE FUNCTION evidence_held_by(p_document_id TEXT, p_tenant_id TEXT) RETURNS TEXT LANGUAGE plpgsql STABLE AS $$
DECLARE held TEXT;
BEGIN
  SELECT r.id INTO held FROM energy_commissioning_records r
    WHERE r.tenant_id = p_tenant_id AND r.status IN ('submitted', 'accepted')
      AND EXISTS (SELECT 1 FROM jsonb_array_elements(r.checklist) e WHERE e->>'evidenceDocumentId' = p_document_id) LIMIT 1;
  IF held IS NULL THEN
    SELECT l.id INTO held FROM energy_legacy_commissioning l
      WHERE l.evidence_document_id = p_document_id AND l.status IN ('pending', 'confirmed', 'superseded') LIMIT 1;
  END IF;
  RETURN held;
END $$;

-- True only inside the transaction that recorded an authorisation for this document. Rows can be written only by
-- tropos_dispose_evidence(), so the application role cannot make this true.
CREATE FUNCTION evidence_disposal_authorised(p_document_id TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE
  SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT EXISTS (SELECT 1 FROM evidence_disposal_authorisations WHERE document_id = p_document_id AND txid = txid_current())
$$;
REVOKE ALL ON FUNCTION evidence_disposal_authorised(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION evidence_disposal_authorised(TEXT) TO tropos_app;

CREATE OR REPLACE FUNCTION documents_evidence_retention_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE held TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NOT ((OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
       OR (NEW.owner_type, NEW.owner_id, NEW.tenant_id, NEW.storage_ref, NEW.sha256, NEW.kind)
          IS DISTINCT FROM (OLD.owner_type, OLD.owner_id, OLD.tenant_id, OLD.storage_ref, OLD.sha256, OLD.kind)) THEN
    RETURN NEW;
  END IF;
  held := evidence_held_by(OLD.id, OLD.tenant_id);
  IF held IS NULL THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  -- RC-01: the one exception is a soft deletion inside an authorised disposal (tropos_dispose_evidence). Custom session
  -- settings no longer unlock anything; identity, bytes and classification never change; hard deletion stays refused.
  IF TG_OP = 'UPDATE' AND evidence_disposal_authorised(OLD.id)
     AND (NEW.owner_type, NEW.owner_id, NEW.tenant_id, NEW.storage_ref, NEW.sha256, NEW.kind)
         IS NOT DISTINCT FROM (OLD.owner_type, OLD.owner_id, OLD.tenant_id, OLD.storage_ref, OLD.sha256, OLD.kind) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'document % is commissioning evidence for % and is retained; disposal follows the approved retention procedure', OLD.id, held USING ERRCODE = '23514';
END $$;

CREATE FUNCTION tropos_dispose_evidence(p_document_id TEXT, p_tenant_id TEXT, p_authorisation_ref TEXT, p_reason TEXT,
                                        p_requested_by TEXT, p_approved_by TEXT)
  RETURNS BIGINT LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
DECLARE doc RECORD; held TEXT; auth_id BIGINT;
BEGIN
  -- USAGE, not MEMBER: on PostgreSQL 16 the role's creator (the migration login) holds an implicit ADMIN grant with
  -- INHERIT and SET off, which counts as MEMBER. Only an ordinary GRANT to a dedicated custodian login gives USAGE.
  IF NOT pg_has_role(session_user, 'tropos_evidence_custodian', 'USAGE') THEN
    RAISE EXCEPTION 'evidence disposal requires a login that is a member of tropos_evidence_custodian' USING ERRCODE = '42501';
  END IF;
  SELECT id, tenant_id, deleted_at INTO doc FROM documents WHERE id = p_document_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'document % does not exist', p_document_id USING ERRCODE = 'P0002';
  END IF;
  IF doc.tenant_id IS DISTINCT FROM p_tenant_id THEN
    RAISE EXCEPTION 'document % does not belong to organisation %', p_document_id, p_tenant_id USING ERRCODE = '42501';
  END IF;
  IF doc.deleted_at IS NOT NULL THEN
    RAISE EXCEPTION 'document % is already disposed of', p_document_id USING ERRCODE = '23514';
  END IF;
  held := evidence_held_by(p_document_id, p_tenant_id);
  IF held IS NULL THEN
    RAISE EXCEPTION 'document % is not retained evidence; it is deleted through the ordinary path', p_document_id USING ERRCODE = '23514';
  END IF;
  INSERT INTO evidence_disposal_authorisations (document_id, tenant_id, held_by, authorisation_ref, reason, requested_by, approved_by)
    VALUES (p_document_id, p_tenant_id, held, p_authorisation_ref, p_reason, p_requested_by, p_approved_by)
    RETURNING id INTO auth_id;
  UPDATE documents SET deleted_at = now() WHERE id = p_document_id;
  INSERT INTO evidence_disposals (document_id, tenant_id, held_by, reason, actor, authorisation_id)
    VALUES (p_document_id, p_tenant_id, held, p_reason, p_approved_by, auth_id);
  RETURN auth_id;
END $$;
REVOKE ALL ON FUNCTION tropos_dispose_evidence(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO tropos_evidence_custodian;
GRANT EXECUTE ON FUNCTION tropos_dispose_evidence(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO tropos_evidence_custodian;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0066_evidence_disposal_authority.sql', '0065_report_integrity_hardening.sql', 'additive',
   'adds a custodian-only disposal function and an authorisation table; the 0065 application never used the removed session-setting route');

COMMENT ON TABLE evidence_disposal_authorisations IS 'C.9R RC-01: permanent authorisation for each disposal of retained evidence (reference, reason, requester, approver, login).';
COMMENT ON FUNCTION tropos_dispose_evidence(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) IS 'C.9R RC-01: the only route to dispose of retained commissioning evidence; custodian logins only.';
