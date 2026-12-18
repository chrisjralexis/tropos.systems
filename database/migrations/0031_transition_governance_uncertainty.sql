-- 0031 — Tropos Transition methodology governance and measurement uncertainty (Phase 6.2 §6–7).
--
-- Global definitions (indicator methods, emission factors) live in the code register (packages/shared). Whether a
-- definition is APPROVED is a per-jurisdiction fact recorded here: an approval in one country never applies to
-- another. A decision is proposed by a reviewer or publisher and takes effect only when CONFIRMED by a different
-- publisher of the same jurisdiction (separation of duties). Both tables are append-only. Tropos records an
-- institution's decision; it does not make one, and it is not a statistics authority.

CREATE TABLE transition_method_decisions (
  id             BIGSERIAL PRIMARY KEY,
  jurisdiction   TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  subject_kind   TEXT NOT NULL CHECK (subject_kind IN ('method', 'factor')),
  subject        TEXT NOT NULL CHECK (subject ~ '^[a-z0-9_]+$'),     -- indicator key or factor id
  version        TEXT NOT NULL CHECK (version ~ '^[0-9A-Za-z._-]{1,20}$'),
  decision       TEXT NOT NULL CHECK (decision IN ('approved', 'withdrawn')),
  institution    TEXT NOT NULL CHECK (length(institution) BETWEEN 3 AND 200),
  reference      TEXT NOT NULL CHECK (length(reference) BETWEEN 2 AND 200),   -- e.g. a cabinet or ministry decision number
  evidence_ref   TEXT CHECK (evidence_ref IS NULL OR length(evidence_ref) <= 300),
  decided_on     DATE NOT NULL,
  effective_from TEXT NOT NULL CHECK (effective_from ~ '^\d{4}(-(0[1-9]|1[0-2]))?$'),
  effective_to   TEXT CHECK (effective_to IS NULL OR effective_to ~ '^\d{4}(-(0[1-9]|1[0-2]))?$'),
  applicability  TEXT CHECK (applicability IS NULL OR length(applicability) <= 1000),
  limitations    TEXT CHECK (limitations IS NULL OR length(limitations) <= 1000),
  supersedes_id  BIGINT REFERENCES transition_method_decisions(id),
  synthetic      BOOLEAN NOT NULL,
  proposed_by    TEXT NOT NULL REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (effective_to IS NULL OR effective_to >= effective_from)
);
CREATE TABLE transition_method_confirmations (
  decision_id    BIGINT PRIMARY KEY REFERENCES transition_method_decisions(id),
  jurisdiction   TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  confirmed_by   TEXT NOT NULL REFERENCES users(id),
  confirmed_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE FUNCTION transition_decision_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d transition_method_decisions; demo BOOLEAN;
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'methodology decisions are append-only (record a withdrawal or a new decision instead)' USING ERRCODE = 'check_violation'; END IF;
  IF TG_TABLE_NAME = 'transition_method_decisions' THEN
    demo := transition_is_demonstration(NEW.jurisdiction);
    IF NEW.synthetic IS DISTINCT FROM demo THEN
      RAISE EXCEPTION 'decisions in a demonstration jurisdiction are synthetic, and only there' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.supersedes_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM transition_method_decisions x WHERE x.id = NEW.supersedes_id AND x.jurisdiction = NEW.jurisdiction AND x.subject = NEW.subject) THEN
      RAISE EXCEPTION 'a decision can supersede only an earlier decision on the same subject in the same jurisdiction' USING ERRCODE = 'check_violation';
    END IF;
    IF transition_is_app() AND (NEW.proposed_by <> tropos_user() OR NOT (transition_has_role(NEW.jurisdiction, 'reviewer') OR transition_has_role(NEW.jurisdiction, 'publisher'))) THEN
      RAISE EXCEPTION 'only a reviewer or publisher of this jurisdiction proposes a methodology decision, as themselves' USING ERRCODE = 'insufficient_privilege';
    END IF;
    RETURN NEW;
  END IF;
  SELECT * INTO d FROM transition_method_decisions WHERE id = NEW.decision_id;
  IF d.id IS NULL OR d.jurisdiction <> NEW.jurisdiction THEN RAISE EXCEPTION 'unknown decision for this jurisdiction' USING ERRCODE = 'check_violation'; END IF;
  IF NEW.confirmed_by = d.proposed_by THEN
    RAISE EXCEPTION 'separation of duties: a decision is confirmed by someone other than its proposer' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF transition_is_app() AND (NEW.confirmed_by <> tropos_user() OR NOT transition_has_role(NEW.jurisdiction, 'publisher')) THEN
    RAISE EXCEPTION 'only a publisher of this jurisdiction confirms a methodology decision, as themselves' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transition_method_decisions_guard BEFORE INSERT OR UPDATE OR DELETE ON transition_method_decisions FOR EACH ROW EXECUTE FUNCTION transition_decision_guard();
CREATE TRIGGER transition_method_confirmations_guard BEFORE INSERT OR UPDATE OR DELETE ON transition_method_confirmations FOR EACH ROW EXECUTE FUNCTION transition_decision_guard();

ALTER TABLE transition_method_decisions ENABLE ROW LEVEL SECURITY;
CREATE POLICY transition_md_read ON transition_method_decisions FOR SELECT USING (transition_member(jurisdiction));
CREATE POLICY transition_md_insert ON transition_method_decisions FOR INSERT WITH CHECK (proposed_by = tropos_user() AND (transition_has_role(jurisdiction, 'reviewer') OR transition_has_role(jurisdiction, 'publisher')));
ALTER TABLE transition_method_confirmations ENABLE ROW LEVEL SECURITY;
CREATE POLICY transition_mc_read ON transition_method_confirmations FOR SELECT USING (transition_member(jurisdiction));
CREATE POLICY transition_mc_insert ON transition_method_confirmations FOR INSERT WITH CHECK (confirmed_by = tropos_user() AND transition_has_role(jurisdiction, 'publisher'));
GRANT SELECT, INSERT ON transition_method_decisions, transition_method_confirmations TO tropos_app;
GRANT USAGE ON SEQUENCE transition_method_decisions_id_seq TO tropos_app;
REVOKE UPDATE, DELETE, TRUNCATE ON transition_method_decisions, transition_method_confirmations FROM tropos_app;

-- ── Measurement uncertainty and data quality on observations (all optional, stated by the submitter) ──
ALTER TABLE transition_observations
  ADD COLUMN lower_bound NUMERIC, ADD COLUMN upper_bound NUMERIC,
  ADD COLUMN uncertainty_pct NUMERIC CHECK (uncertainty_pct IS NULL OR (uncertainty_pct >= 0 AND uncertainty_pct <= 100)),
  ADD COLUMN confidence TEXT CHECK (confidence IN ('high', 'medium', 'low')),
  ADD COLUMN estimation_method TEXT CHECK (estimation_method IS NULL OR length(estimation_method) <= 300),
  ADD COLUMN source_reliability TEXT CHECK (source_reliability IN ('metered', 'billing', 'survey', 'model', 'expert_judgement', 'unknown')),
  ADD COLUMN verification TEXT CHECK (verification IN ('unverified', 'self_checked', 'third_party_verified')),
  ADD COLUMN missing_reason TEXT CHECK (missing_reason IS NULL OR length(missing_reason) <= 300),
  ADD COLUMN coverage_pct NUMERIC CHECK (coverage_pct IS NULL OR (coverage_pct > 0 AND coverage_pct < 100));
ALTER TABLE transition_observations ADD CONSTRAINT transition_obs_bounds CHECK (
  (lower_bound IS NULL AND upper_bound IS NULL) OR (value IS NOT NULL AND lower_bound IS NOT NULL AND upper_bound IS NOT NULL AND lower_bound >= 0 AND lower_bound <= value AND value <= upper_bound));
ALTER TABLE transition_observations ADD CONSTRAINT transition_obs_pct_needs_value CHECK (uncertainty_pct IS NULL OR value IS NOT NULL);
ALTER TABLE transition_observations ADD CONSTRAINT transition_obs_missing_reason CHECK (missing_reason IS NULL OR (value IS NULL AND coverage <> 'not_applicable'));
ALTER TABLE transition_observations ADD CONSTRAINT transition_obs_coverage_pct CHECK (coverage_pct IS NULL OR coverage = 'partial');

-- ── Keep release row hashes stable across this schema change ──
-- 0030 hashes whole rows. The columns added above are dropped from the hashed document when they are null, so a
-- row written before 0031 hashes exactly as it did (manifests issued earlier still verify), while a row that
-- carries uncertainty information has it covered by the hash.
CREATE OR REPLACE FUNCTION transition_rows_sha256(ds TEXT) RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE k TEXT; doc TEXT;
BEGIN
  SELECT kind INTO k FROM transition_datasets WHERE id = ds;
  IF k IS NULL THEN RETURN NULL; END IF;
  IF k = 'projects' THEN SELECT coalesce(jsonb_agg(to_jsonb(r) - 'id' ORDER BY r.id), '[]'::jsonb)::text INTO doc FROM transition_projects r WHERE r.dataset_id = ds;
  ELSIF k = 'ndc' THEN SELECT coalesce(jsonb_agg(to_jsonb(r) - 'id' ORDER BY r.id), '[]'::jsonb)::text INTO doc FROM transition_ndc_targets r WHERE r.dataset_id = ds;
  ELSE
    SELECT coalesce(jsonb_agg((
      SELECT jsonb_object_agg(e.key, e.value) FROM jsonb_each(to_jsonb(r) - 'id') e
      WHERE NOT (e.key IN ('lower_bound', 'upper_bound', 'uncertainty_pct', 'confidence', 'estimation_method', 'source_reliability', 'verification', 'missing_reason', 'coverage_pct') AND e.value = 'null'::jsonb)
    ) ORDER BY r.id), '[]'::jsonb)::text INTO doc FROM transition_observations r WHERE r.dataset_id = ds;
  END IF;
  RETURN encode(sha256(convert_to(doc, 'UTF8')), 'hex');
END $$;
