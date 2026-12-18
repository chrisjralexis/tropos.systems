-- 0041 — Publicly reported charging locations (Phase 6.7.3: Open Charge Map, read-only).
--
-- A separate table from Tropos-managed infrastructure on purpose. These rows have NO foreign key to sites, chargers
-- or connectors, no tenant, and the application role cannot write them, so a third-party listing can never become a
-- manageable asset, start a session, take a payment, accept a reservation or receive a command.
--
-- Licensing is per record: `display_permitted` is set at ingestion from the record's data-provider licence (shared
-- policy, fail closed). Row-level security shows the application role only display-permitted rows of a source that is
-- not suspended. Personal data (contact details, comments, photographs, submitters) is never stored.
--
-- Versioning follows the other public tables: rows are immutable; a changed listing adds a row and supersedes the old
-- one; a later retrieval with identical content adds a confirmation; one current row per (source, record).

CREATE TABLE public_charging_sites (
  id                    BIGSERIAL PRIMARY KEY,
  source_id             TEXT NOT NULL REFERENCES public_data_sources (id),
  source_record_id      TEXT NOT NULL CHECK (source_record_id ~ '^[A-Z]{2,5}-[0-9]{1,12}$'),
  territory             TEXT NOT NULL CHECK (territory ~ '^[A-Z]{2}$'),
  name                  TEXT,
  town                  TEXT,
  latitude              NUMERIC NOT NULL CHECK (latitude BETWEEN -90 AND 90),
  longitude             NUMERIC NOT NULL CHECK (longitude BETWEEN -180 AND 180),
  connectors            JSONB NOT NULL DEFAULT '[]'::jsonb,
  access                JSONB NOT NULL DEFAULT '{}'::jsonb,
  operator              TEXT,
  data_provider         TEXT,
  provider_licence      TEXT,
  provider_url          TEXT,
  reported_operational  BOOLEAN,              -- as last reported by the source; NOT live availability
  number_of_points      INTEGER,
  date_last_verified    TIMESTAMPTZ,
  date_last_status_update TIMESTAMPTZ,
  display_permitted     BOOLEAN NOT NULL,
  content_hash          TEXT NOT NULL,
  dataset_version       TEXT NOT NULL,         -- retrieval date (YYYY-MM-DD)
  retrieved_at          TIMESTAMPTZ NOT NULL,
  original_ref          TEXT NOT NULL,
  run_id                BIGINT NOT NULL REFERENCES public_ingestion_runs (id),
  superseded_by         BIGINT REFERENCES public_charging_sites (id),
  recorded_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (source_id, source_record_id, dataset_version)
);
ALTER TABLE public_charging_sites ADD CONSTRAINT public_charging_sites_one_current
  EXCLUDE USING btree (source_id WITH =, source_record_id WITH =) WHERE (superseded_by IS NULL) DEFERRABLE INITIALLY DEFERRED;
CREATE INDEX public_charging_sites_current ON public_charging_sites (territory) WHERE superseded_by IS NULL;

CREATE TABLE public_charging_site_confirmations (
  listing_id      BIGINT NOT NULL REFERENCES public_charging_sites (id),
  dataset_version TEXT NOT NULL,
  run_id          BIGINT NOT NULL REFERENCES public_ingestion_runs (id),
  retrieved_at    TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (listing_id, dataset_version)
);

CREATE OR REPLACE FUNCTION public_charging_site_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE n public_charging_sites;
BEGIN
  IF TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'public charging listings are never deleted (history is kept)' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.superseded_by IS NOT NULL OR NEW.superseded_by IS NULL
     OR (to_jsonb(NEW) - 'superseded_by') <> (to_jsonb(OLD) - 'superseded_by') THEN
    RAISE EXCEPTION 'public charging listings are immutable; only superseded_by may be set, once' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO n FROM public_charging_sites WHERE id = NEW.superseded_by;
  IF n.id IS NULL OR n.source_id <> OLD.source_id OR n.source_record_id <> OLD.source_record_id OR n.dataset_version <= OLD.dataset_version THEN
    RAISE EXCEPTION 'a listing can only be superseded by a newer version of the same record' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER public_charging_sites_guard BEFORE UPDATE OR DELETE ON public_charging_sites FOR EACH ROW EXECUTE FUNCTION public_charging_site_guard();

CREATE OR REPLACE FUNCTION public_charging_confirmation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE o public_charging_sites;
BEGIN
  IF TG_OP <> 'INSERT' THEN
    RAISE EXCEPTION 'public charging confirmations are append-only' USING ERRCODE = 'check_violation';
  END IF;
  SELECT * INTO o FROM public_charging_sites WHERE id = NEW.listing_id;
  IF o.id IS NULL OR NEW.dataset_version <= o.dataset_version THEN
    RAISE EXCEPTION 'a confirmation must be a newer version than the listing' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER public_charging_confirmations_guard BEFORE INSERT OR UPDATE OR DELETE ON public_charging_site_confirmations
  FOR EACH ROW EXECUTE FUNCTION public_charging_confirmation_guard();

ALTER TABLE public_charging_sites ENABLE ROW LEVEL SECURITY;
CREATE POLICY public_charging_sites_read ON public_charging_sites FOR SELECT USING (
  display_permitted AND EXISTS (SELECT 1 FROM public_data_sources s WHERE s.id = public_charging_sites.source_id AND NOT s.suspended)
);
ALTER TABLE public_charging_site_confirmations ENABLE ROW LEVEL SECURITY;
CREATE POLICY public_charging_site_confirmations_read ON public_charging_site_confirmations FOR SELECT USING (
  EXISTS (SELECT 1 FROM public_charging_sites c WHERE c.id = public_charging_site_confirmations.listing_id)
);
GRANT SELECT ON public_charging_sites, public_charging_site_confirmations TO tropos_app;
REVOKE INSERT, UPDATE, DELETE ON public_charging_sites, public_charging_site_confirmations FROM tropos_app;

COMMENT ON TABLE public_charging_sites IS 'Third-party publicly reported charging locations (Phase 6.7.3). Never Tropos-managed assets; read-only; no control, payment or reservation.';
