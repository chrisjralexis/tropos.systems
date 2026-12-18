-- Phase C.9.6 §15.5: safe orphan-object reconciliation.
--
-- C.9.5 deleted orphans in the same request that discovered them, guarded by an age threshold and a re-check of
-- document references. Review found gaps: nothing bound the deletion to what an administrator actually reviewed;
-- an upload whose database transaction was still running (or was interrupted) was protected only by the age
-- threshold; a stale or delayed listing could not be told apart from a real object; and one person could discover and
-- delete in one step. Now:
--   • every upload claims its object key in storage_upload_intents BEFORE writing the object and releases it after its
--     document row commits (or after it removes the object). A key with a claim is never a candidate; an old claim
--     without a document is reported as an interrupted upload for a person to resolve;
--   • a dry run stores the candidate set it found (storage_orphan_reviews), valid for two hours;
--   • a DIFFERENT platform administrator approves the reviewed set (optionally excluding keys); only sets discovered
--     with an age threshold of at least 24 hours can be approved;
--   • execution, once, re-validates each key under an advisory lock: still unreferenced, no upload claim, and the
--     object's last-modified time unchanged since review; ambiguous storage responses are recorded, never retried as
--     deletions. Results per key are stored with the review and audited.
CREATE TABLE storage_upload_intents (
  object_key  TEXT PRIMARY KEY,
  tenant_id   TEXT NOT NULL REFERENCES tenants(id),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE storage_upload_intents ENABLE ROW LEVEL SECURITY;
CREATE POLICY storage_upload_intents_tenant ON storage_upload_intents USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
GRANT SELECT, INSERT, DELETE ON storage_upload_intents TO tropos_app;

CREATE TABLE storage_orphan_reviews (
  id             TEXT PRIMARY KEY CHECK (id ~ '^sor_[A-Za-z0-9_-]+$'),
  store          TEXT NOT NULL CHECK (store IN ('local', 's3')),
  min_age_hours  INTEGER NOT NULL CHECK (min_age_hours >= 1),
  status         TEXT NOT NULL CHECK (status IN ('open', 'approved', 'executing', 'executed', 'cancelled')),
  candidates     JSONB NOT NULL,
  summary        JSONB NOT NULL,
  created_by     TEXT NOT NULL REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL,
  expires_at     TIMESTAMPTZ NOT NULL,
  approved_by    TEXT REFERENCES users(id),
  approved_at    TIMESTAMPTZ,
  excluded_keys  JSONB NOT NULL DEFAULT '[]'::jsonb,
  executed_by    TEXT REFERENCES users(id),
  executed_at    TIMESTAMPTZ,
  result         JSONB,
  CHECK (approved_by IS NULL OR approved_by <> created_by),
  CHECK (status NOT IN ('approved', 'executing', 'executed') OR (approved_by IS NOT NULL AND min_age_hours >= 24)),
  CHECK ((status = 'executed') = (result IS NOT NULL))
);
CREATE INDEX storage_orphan_reviews_recent ON storage_orphan_reviews (created_at DESC);
-- Platform-only: read and written by reviewed system code after the platform-admin check; no application-role grant.
REVOKE ALL ON storage_orphan_reviews FROM tropos_app;

CREATE FUNCTION storage_orphan_reviews_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.id, NEW.store, NEW.min_age_hours, NEW.candidates, NEW.summary, NEW.created_by, NEW.created_at, NEW.expires_at)
     IS DISTINCT FROM (OLD.id, OLD.store, OLD.min_age_hours, OLD.candidates, OLD.summary, OLD.created_by, OLD.created_at, OLD.expires_at) THEN
    RAISE EXCEPTION 'storage orphan review %: the reviewed candidate set is immutable', OLD.id USING ERRCODE = '23514';
  END IF;
  IF OLD.status IN ('executed', 'cancelled') THEN
    RAISE EXCEPTION 'storage orphan review %: a finished review is immutable', OLD.id USING ERRCODE = '23514';
  END IF;
  IF NOT ((OLD.status = 'open' AND NEW.status IN ('open', 'approved', 'cancelled'))
       OR (OLD.status = 'approved' AND NEW.status IN ('executing', 'cancelled'))
       OR (OLD.status = 'executing' AND NEW.status = 'executed')) THEN
    RAISE EXCEPTION 'storage orphan review %: % → % is not allowed', OLD.id, OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER storage_orphan_reviews_guard BEFORE UPDATE ON storage_orphan_reviews
  FOR EACH ROW EXECUTE FUNCTION storage_orphan_reviews_guard();

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0061_storage_orphan_reviews.sql', '0053_schema_compatibility.sql', 'additive', 'new tables only; older builds do not write upload intents, so run reconciliation only on the new build');

COMMENT ON TABLE storage_upload_intents IS 'C.9.6 §15.5: object key claimed by an upload in progress; a claimed key is never an orphan candidate.';
COMMENT ON TABLE storage_orphan_reviews IS 'C.9.6 §15.5: reviewed, time-limited orphan candidate set; approved by a second platform admin; executed once.';
