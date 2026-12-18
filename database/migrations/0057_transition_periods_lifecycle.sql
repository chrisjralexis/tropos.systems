-- Phase C.9.4.7: methodology-neutral reporting periods and electricity-system lifecycle for Tropos Transition.
--
-- 1. Electricity-system lifecycle. A system may record when it entered service and when it was retired. Retirement
--    never deletes anything: historical observations, published releases, evidence and audit stay as they were and
--    remain viewable, labelled "retired on …". New observations for a period that starts after the retirement date (or
--    ends before commissioning) are refused here, so no write path can bypass the rule.
ALTER TABLE transition_systems
  ADD COLUMN commissioned_on DATE,
  ADD COLUMN retired_on      DATE,
  ADD COLUMN retirement_note TEXT CHECK (retirement_note IS NULL OR length(retirement_note) BETWEEN 10 AND 1000),
  ADD COLUMN retired_by      TEXT REFERENCES users(id),
  ADD COLUMN retired_at      TIMESTAMPTZ,
  ADD CONSTRAINT transition_systems_lifecycle_order CHECK (retired_on IS NULL OR commissioned_on IS NULL OR retired_on >= commissioned_on),
  ADD CONSTRAINT transition_systems_retirement_recorded CHECK ((retired_on IS NULL) = (retired_at IS NULL) AND (retired_on IS NULL) = (retirement_note IS NULL));

CREATE OR REPLACE FUNCTION transition_observation_within_lifecycle() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE s RECORD; p_start DATE; p_end DATE;
BEGIN
  SELECT commissioned_on, retired_on INTO s FROM transition_systems WHERE id = NEW.system_id;
  IF NEW.period_label ~ '^\d{4}$' THEN
    p_start := to_date(NEW.period_label || '-01-01', 'YYYY-MM-DD'); p_end := (p_start + INTERVAL '1 year' - INTERVAL '1 day')::date;
  ELSE
    p_start := to_date(NEW.period_label || '-01', 'YYYY-MM-DD'); p_end := (p_start + INTERVAL '1 month' - INTERVAL '1 day')::date;
  END IF;
  IF s.retired_on IS NOT NULL AND p_start > s.retired_on THEN
    RAISE EXCEPTION 'electricity system % was retired on %; observations for % are refused', NEW.system_id, s.retired_on, NEW.period_label USING ERRCODE = '23514';
  END IF;
  IF s.commissioned_on IS NOT NULL AND p_end < s.commissioned_on THEN
    RAISE EXCEPTION 'electricity system % entered service on %; observations for % are refused', NEW.system_id, s.commissioned_on, NEW.period_label USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transition_observation_within_lifecycle BEFORE INSERT ON transition_observations
  FOR EACH ROW EXECUTE FUNCTION transition_observation_within_lifecycle();

-- 2. Reporting conventions. Monthly observations remain the stored truth; fiscal-year figures are DERIVED from them and
--    never stored, so a convention change recomputes views and never edits a published release. The default (no row)
--    is the calendar year, the behaviour before this migration. Tropos never chooses a convention: a row is written
--    only by a publisher of that jurisdiction, with the institution's own authority reference. Versions are kept.
CREATE TABLE transition_reporting_conventions (
  id                       TEXT PRIMARY KEY CHECK (id ~ '^trc_[A-Za-z0-9_-]+$'),
  jurisdiction             TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  version                  INTEGER NOT NULL CHECK (version >= 1),
  fiscal_year_start_month  SMALLINT NOT NULL CHECK (fiscal_year_start_month BETWEEN 1 AND 12),
  -- How a fiscal year is named: by the calendar year it starts in ("2026"), ends in ("2027"), or both ("FY2026/27").
  label_rule               TEXT NOT NULL CHECK (label_rule IN ('start_year', 'end_year', 'span')),
  status                   TEXT NOT NULL CHECK (status IN ('active', 'superseded')),
  authority_reference      TEXT NOT NULL CHECK (length(authority_reference) BETWEEN 5 AND 300),
  note                     TEXT CHECK (note IS NULL OR length(note) <= 1000),
  decided_by               TEXT NOT NULL REFERENCES users(id),
  decided_at               TIMESTAMPTZ NOT NULL,
  UNIQUE (jurisdiction, version),
  CHECK (fiscal_year_start_month <> 1 OR label_rule = 'start_year')
);
CREATE UNIQUE INDEX transition_reporting_conventions_one_active ON transition_reporting_conventions (jurisdiction) WHERE status = 'active';
-- Read through the API's own role (transition data uses membership-checked queries, as for transition_systems).
GRANT SELECT, INSERT, UPDATE ON transition_reporting_conventions TO tropos_app;
REVOKE DELETE ON transition_reporting_conventions FROM tropos_app;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0057_transition_periods_lifecycle.sql', '0053_schema_compatibility.sql', 'additive', 'nullable columns, a new table and an insert trigger that only refuses observations outside a recorded lifecycle (older builds never record one)');
