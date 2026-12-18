-- 0039 — Newest confirming dataset version per public observation (Phase 6.7.3, finding A).
--
-- Defect. An observation row records the dataset version that FIRST published its value. When a later version
-- repeated the same value, ingestion counted it "unchanged" and recorded nothing, so the database forgot that the
-- value had been confirmed by the later version. Sequence that went wrong:
--   version 1 says A (row inserted, dataset_version 1)
--   version 3 says A (unchanged; nothing recorded)
--   version 2 arrives late saying B: 2 > 1, so B superseded A, although version 3 (newer than 2) had confirmed A.
--
-- Fix (smallest change that keeps history immutable). Observations stay immutable; each later dataset version that
-- republishes the current value adds a confirmation row here. Ingestion compares an incoming version with the
-- NEWEST version that published or confirmed the current value (greatest of the observation's own version and its
-- confirmations), so a late older snapshot is ignored and a same-version disagreement is reported as a conflict.
-- Append-only, like public_observations.

CREATE TABLE public_observation_confirmations (
  observation_id  BIGINT NOT NULL REFERENCES public_observations (id),
  dataset_version TEXT NOT NULL,
  run_id          BIGINT NOT NULL REFERENCES public_ingestion_runs (id),
  retrieved_at    TIMESTAMPTZ NOT NULL,
  recorded_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (observation_id, dataset_version)
);

CREATE OR REPLACE FUNCTION public_observation_confirmation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o public_observations;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'public observation confirmations are append-only' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO o FROM public_observations WHERE id = NEW.observation_id;
  -- A confirmation must come from a NEWER version than the one that first published the value.
  IF o.id IS NULL OR NEW.dataset_version <= o.dataset_version THEN
    RAISE EXCEPTION 'a confirmation must be a newer dataset version than the observation' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER public_observation_confirmations_guard BEFORE INSERT OR UPDATE OR DELETE ON public_observation_confirmations
  FOR EACH ROW EXECUTE FUNCTION public_observation_confirmation_guard();

-- Same visibility as the observation it confirms; the application role only reads.
ALTER TABLE public_observation_confirmations ENABLE ROW LEVEL SECURITY;
CREATE POLICY public_observation_confirmations_read ON public_observation_confirmations FOR SELECT USING (
  EXISTS (SELECT 1 FROM public_observations o WHERE o.id = public_observation_confirmations.observation_id)
);
GRANT SELECT ON public_observation_confirmations TO tropos_app;
REVOKE INSERT, UPDATE, DELETE ON public_observation_confirmations FROM tropos_app;

COMMENT ON TABLE public_observation_confirmations IS 'Later dataset versions that republished an observation''s value unchanged (Phase 6.7.3). Used to find the newest confirmed version; append-only.';
