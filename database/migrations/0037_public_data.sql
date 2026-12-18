-- 0037 — Public data (Phase 6.7): a register of public sources with their licence status, the indicators taken from
-- them, versioned observations and ingestion runs. Public data is not tenant data: the same reference figures serve
-- every organisation, so these tables have no tenant_id. They are kept apart from customer and synthetic records so
-- that a public value can never be read as activity on a Tropos-connected asset.
--
-- Licence enforcement in the database: the application role can read an observation only when its indicator is marked
-- `customer_visible`, which Core sets from the licence policy (packages/shared/src/public-data/licence.ts) at each
-- ingestion. AMBER and RED data may be stored for internal review but are invisible to the application role.
-- Writes happen only in the ingestion run (privileged path, docs/security/privileged-paths.json).
--
-- History is never overwritten: an observation row is immutable except for `superseded_by`, set once when a later
-- dataset version publishes a different value. Missing values are rows with value NULL and provenance 'unavailable'.

CREATE TABLE public_data_sources (
  id                      TEXT PRIMARY KEY CHECK (id ~ '^[a-z0-9][a-z0-9._-]{1,60}$'),
  publisher               TEXT NOT NULL,
  dataset_name            TEXT NOT NULL,
  original_url            TEXT NOT NULL CHECK (original_url ~ '^https://'),
  access_url              TEXT,
  licence_name            TEXT,
  licence_url             TEXT,
  licence_status          TEXT NOT NULL CHECK (licence_status IN ('green', 'amber', 'red')),
  commercial_reuse        TEXT NOT NULL CHECK (commercial_reuse IN ('permitted', 'conditional', 'not_permitted', 'unknown')),
  redistribution          TEXT NOT NULL CHECK (redistribution IN ('permitted', 'conditional', 'not_permitted', 'unknown')),
  storage_caching         TEXT NOT NULL CHECK (storage_caching IN ('permitted', 'conditional', 'not_permitted', 'unknown')),
  derivatives             TEXT NOT NULL CHECK (derivatives IN ('permitted', 'conditional', 'not_permitted', 'unknown')),
  attribution             TEXT,
  third_party_restrictions TEXT,
  geographic_coverage     TEXT,
  temporal_coverage       TEXT,
  update_frequency        TEXT,
  last_ingested_at        TIMESTAMPTZ,
  last_licence_review     DATE,
  verification            TEXT NOT NULL CHECK (verification IN ('verified', 'pending', 'unverified')),
  quality_limitations     TEXT,
  reviewer                TEXT,
  suspended               BOOLEAN NOT NULL DEFAULT false,  -- a licence change or problem stops ingestion and exposure
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE public_indicators (
  source_id        TEXT NOT NULL REFERENCES public_data_sources (id),
  code             TEXT NOT NULL CHECK (length(code) BETWEEN 1 AND 80),
  name             TEXT NOT NULL,
  unit             TEXT NOT NULL,
  decimals         INT,
  -- Effective licence for this indicator: the source's, or stricter/clearer evidence from the indicator's own metadata.
  licence_status   TEXT NOT NULL CHECK (licence_status IN ('green', 'amber', 'red')),
  licence_name     TEXT,
  licence_url      TEXT,
  licence_evidence TEXT,            -- where the status came from (for example "metadata License_Type = CC BY-4.0, run 3")
  customer_visible BOOLEAN NOT NULL DEFAULT false,  -- allowedUse(..., 'display') at the last ingestion
  exportable       BOOLEAN NOT NULL DEFAULT false,  -- allowedUse(..., 'export')
  PRIMARY KEY (source_id, code)
);

CREATE TABLE public_ingestion_runs (
  id               BIGSERIAL PRIMARY KEY,
  source_id        TEXT NOT NULL REFERENCES public_data_sources (id),
  mode             TEXT NOT NULL CHECK (mode IN ('live', 'snapshot', 'fixture')),
  snapshot_sha256  TEXT,
  started_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  finished_at      TIMESTAMPTZ,
  status           TEXT NOT NULL CHECK (status IN ('running', 'succeeded', 'partial', 'failed', 'refused')),
  seen             INT NOT NULL DEFAULT 0,
  inserted         INT NOT NULL DEFAULT 0,
  unchanged        INT NOT NULL DEFAULT 0,
  revised          INT NOT NULL DEFAULT 0,
  rejected         INT NOT NULL DEFAULT 0,
  report           JSONB NOT NULL DEFAULT '{}'::jsonb   -- quality report: errors, missing years, per-request status
);

CREATE TABLE public_observations (
  id               BIGSERIAL PRIMARY KEY,
  source_id        TEXT NOT NULL,
  indicator_code   TEXT NOT NULL,
  territory        TEXT NOT NULL CHECK (territory ~ '^[A-Z]{2}$'),           -- ISO 3166-1 alpha-2
  boundary         TEXT NOT NULL DEFAULT 'national' CHECK (boundary IN ('national', 'subnational', 'regional')),
  period           TEXT NOT NULL CHECK (period ~ '^\d{4}(-(0[1-9]|1[0-2]))?$'),
  value            NUMERIC,                                                   -- NULL = not published (never 0)
  unit             TEXT NOT NULL,
  provenance       TEXT NOT NULL CHECK (provenance IN ('publicly_reported', 'officially_submitted', 'independently_verified', 'modelled', 'estimated', 'forecast', 'simulated', 'user_supplied', 'unavailable')),
  original_ref     TEXT NOT NULL,                                             -- the request URL the value came from
  publication_date DATE,
  retrieved_at     TIMESTAMPTZ NOT NULL,
  method_version   TEXT,
  quality_flags    TEXT[] NOT NULL DEFAULT '{}',
  dataset_version  TEXT NOT NULL,                                             -- for the World Bank: "lastupdated"
  licence_ref      TEXT NOT NULL,
  run_id           BIGINT NOT NULL REFERENCES public_ingestion_runs (id),
  superseded_by    BIGINT REFERENCES public_observations (id),
  recorded_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (source_id, indicator_code) REFERENCES public_indicators (source_id, code),
  UNIQUE (source_id, indicator_code, territory, boundary, period, dataset_version),
  CHECK ((value IS NULL) = (provenance = 'unavailable'))
);
-- One current row per key is kept by the ingestion run (the only writer, in one transaction). A partial UNIQUE index
-- cannot be used: the new version must exist before the previous one can point to it.
CREATE INDEX public_observations_current ON public_observations (source_id, indicator_code, territory, boundary, period) WHERE superseded_by IS NULL;
CREATE INDEX public_observations_lookup ON public_observations (territory, indicator_code, period);

CREATE OR REPLACE FUNCTION public_observation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'public observations are never deleted (history is kept)' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.superseded_by IS NOT NULL OR NEW.superseded_by IS NULL
     OR (to_jsonb(NEW) - 'superseded_by') <> (to_jsonb(OLD) - 'superseded_by') THEN
    RAISE EXCEPTION 'public observations are immutable; only superseded_by may be set, once' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER public_observations_guard BEFORE UPDATE OR DELETE ON public_observations FOR EACH ROW EXECUTE FUNCTION public_observation_guard();

-- The application role reads; it never writes. 0005 granted INSERT/UPDATE on existing tables only, so grant explicitly.
ALTER TABLE public_observations ENABLE ROW LEVEL SECURITY;
CREATE POLICY public_observations_read ON public_observations FOR SELECT USING (
  EXISTS (SELECT 1 FROM public_indicators i JOIN public_data_sources s ON s.id = i.source_id
          WHERE i.source_id = public_observations.source_id AND i.code = public_observations.indicator_code
            AND i.customer_visible AND NOT s.suspended)
);
GRANT SELECT ON public_data_sources, public_indicators, public_observations TO tropos_app;
REVOKE INSERT, UPDATE, DELETE ON public_data_sources, public_indicators, public_observations, public_ingestion_runs FROM tropos_app;

COMMENT ON TABLE public_observations IS 'Public reference observations (Phase 6.7). Not Tropos-connected activity. Immutable; revisions add rows.';
