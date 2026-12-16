-- Phase C.9.6.1 (C961-05, C961-06): object identity and a durable per-object ledger for orphan reconciliation.
--
-- C961-05: execution re-validated an object only by its last-modified time truncated to whole seconds, so an object
-- rewritten within the same second as the review passed re-validation. Candidates now carry the store's object
-- identity (S3 ETag; SHA-256 of the bytes for local storage), size and full-precision last-modified time, and the
-- deletion itself is conditional on that identity (application code: storage/objects.ts deleteIfMatch).
--
-- C961-06: per-key outcomes were held in memory and written only when the whole run finished, so an interrupted run
-- left no record of which objects had been deleted. Now every candidate has a ledger row written when execution is
-- claimed; the intent to delete ('deleting') is committed BEFORE the store is called, and the outcome after. The
-- executor holds a renewable lease. An interrupted run (lease expired) is never resumed: a platform administrator
-- runs recovery, which only inspects the store and records what it finds. Recovery deletes nothing; remaining
-- orphans need a new dry run, a second approval and a new execution. Nothing runs on a schedule.
ALTER TABLE storage_orphan_reviews
  ADD COLUMN execution_token TEXT,
  ADD COLUMN lease_until     TIMESTAMPTZ,
  ADD COLUMN recovered_by    TEXT REFERENCES users(id),
  ADD COLUMN recovered_at    TIMESTAMPTZ,
  ADD CONSTRAINT storage_orphan_reviews_recovery CHECK ((recovered_by IS NULL) = (recovered_at IS NULL)),
  ADD CONSTRAINT storage_orphan_reviews_recovered_finished CHECK (recovered_at IS NULL OR status = 'executed');

-- The 0061 guard allowed executing → executed only; the lease is renewed (executing → executing) and recovery fences
-- the executor out by replacing execution_token. Everything else is unchanged.
CREATE OR REPLACE FUNCTION storage_orphan_reviews_guard() RETURNS trigger LANGUAGE plpgsql AS $$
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
       OR (OLD.status = 'executing' AND NEW.status IN ('executing', 'executed'))) THEN
    RAISE EXCEPTION 'storage orphan review %: % → % is not allowed', OLD.id, OLD.status, NEW.status USING ERRCODE = '23514';
  END IF;
  IF OLD.status = 'executing' AND (NEW.executed_by, NEW.approved_by, NEW.approved_at, NEW.excluded_keys)
     IS DISTINCT FROM (OLD.executed_by, OLD.approved_by, OLD.approved_at, OLD.excluded_keys) THEN
    RAISE EXCEPTION 'storage orphan review %: approval and executor are fixed once execution starts', OLD.id USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;

CREATE TABLE storage_orphan_review_items (
  review_id   TEXT NOT NULL REFERENCES storage_orphan_reviews(id),
  object_key  TEXT NOT NULL,
  state       TEXT NOT NULL CHECK (state IN ('pending', 'deleting', 'deleted', 'excluded', 'kept', 'already_absent', 'ambiguous',
                                             'not_attempted', 'absent_after_interruption', 'present_after_interruption')),
  reason      TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, object_key)
);
-- Platform-only, like storage_orphan_reviews: reviewed system code after the platform-admin check.
REVOKE ALL ON storage_orphan_review_items FROM tropos_app;

CREATE FUNCTION storage_orphan_review_items_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'storage orphan ledger %/%: rows are permanent', OLD.review_id, OLD.object_key USING ERRCODE = '23514';
  END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.state NOT IN ('pending', 'excluded') THEN
      RAISE EXCEPTION 'storage orphan ledger %/%: a row starts pending or excluded', NEW.review_id, NEW.object_key USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.review_id, NEW.object_key) IS DISTINCT FROM (OLD.review_id, OLD.object_key) THEN
    RAISE EXCEPTION 'storage orphan ledger: identity is immutable' USING ERRCODE = '23514';
  END IF;
  IF NEW.state = OLD.state THEN RETURN NEW; END IF;
  IF NOT ((OLD.state = 'pending' AND NEW.state IN ('deleting', 'kept', 'already_absent', 'ambiguous', 'not_attempted'))
       OR (OLD.state = 'deleting' AND NEW.state IN ('deleted', 'kept', 'already_absent', 'ambiguous',
                                                    'absent_after_interruption', 'present_after_interruption'))) THEN
    RAISE EXCEPTION 'storage orphan ledger %/%: % → % is not allowed', OLD.review_id, OLD.object_key, OLD.state, NEW.state USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER storage_orphan_review_items_guard BEFORE INSERT OR UPDATE OR DELETE ON storage_orphan_review_items
  FOR EACH ROW EXECUTE FUNCTION storage_orphan_review_items_guard();

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0063_storage_reconcile_ledger.sql', '0053_schema_compatibility.sql', 'additive',
   'new nullable columns and a new table; an older build that executes a review writes no ledger rows, so run reconciliation only on the new build');

COMMENT ON TABLE storage_orphan_review_items IS 'C.9.6.1 C961-06: durable per-object reconciliation ledger; the intent to delete is committed before the store is called.';
