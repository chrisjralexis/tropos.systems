-- 0030 — Tropos Transition release integrity (Phase 6.2 §3). Reproduced against 0029 as tropos_app:
--   * a publisher could publish (direct SQL) without writing any manifest;
--   * a manifest could be inserted later for a release published without one (forged historical evidence);
--   * a manifest's period, dataset and row hashes were not checked against the database;
--   * the stored hash was computed by the application and could not be verified by the database.
-- 0029 is applied and not edited; its release guard is replaced here.

-- ── Row hashes computed by the database (rows are immutable, so the hash is stable) ──
-- Canonical form: the jsonb array of the dataset's rows (without the surrogate id), ordered by id; jsonb text is
-- deterministic (keys sorted, numbers normalised).
CREATE FUNCTION transition_rows_sha256(ds TEXT) RETURNS TEXT LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public AS $$
DECLARE k TEXT; doc TEXT;
BEGIN
  SELECT kind INTO k FROM transition_datasets WHERE id = ds;
  IF k IS NULL THEN RETURN NULL; END IF;
  IF k = 'projects' THEN SELECT coalesce(jsonb_agg(to_jsonb(r) - 'id' ORDER BY r.id), '[]'::jsonb)::text INTO doc FROM transition_projects r WHERE r.dataset_id = ds;
  ELSIF k = 'ndc' THEN SELECT coalesce(jsonb_agg(to_jsonb(r) - 'id' ORDER BY r.id), '[]'::jsonb)::text INTO doc FROM transition_ndc_targets r WHERE r.dataset_id = ds;
  ELSE SELECT coalesce(jsonb_agg(to_jsonb(r) - 'id' ORDER BY r.id), '[]'::jsonb)::text INTO doc FROM transition_observations r WHERE r.dataset_id = ds;
  END IF;
  RETURN encode(sha256(convert_to(doc, 'UTF8')), 'hex');
END $$;
CREATE FUNCTION transition_manifest_sha256(m JSONB) RETURNS TEXT LANGUAGE sql IMMUTABLE AS $$
  SELECT encode(sha256(convert_to(m::text, 'UTF8')), 'hex') $$;
-- Was this dataset row written by the CURRENT transaction? (xmin of the row = this transaction's xid)
CREATE FUNCTION transition_ds_changed_in_this_tx(ds TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM transition_datasets d WHERE d.id = ds AND d.xmin::text::bigint = (txid_current() & 4294967295)) $$;

-- ── Releases published before manifests existed: labelled, never back-filled with invented evidence ──
CREATE TABLE transition_legacy_releases (
  dataset_id  TEXT PRIMARY KEY REFERENCES transition_datasets(id),
  reason      TEXT NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO transition_legacy_releases (dataset_id, reason)
  SELECT d.id, 'Published before release manifests were recorded (before migration 0030 or 0029). No manifest is reconstructed: the evidence at the time of publication was not captured.'
  FROM transition_datasets d LEFT JOIN transition_releases r ON r.dataset_id = d.id
  WHERE d.state IN ('published', 'superseded') AND r.id IS NULL;
CREATE FUNCTION transition_legacy_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'the legacy-release register is fixed by migration 0030' USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER transition_legacy_releases_guard BEFORE INSERT OR UPDATE OR DELETE ON transition_legacy_releases FOR EACH ROW EXECUTE FUNCTION transition_legacy_guard();
ALTER TABLE transition_legacy_releases ENABLE ROW LEVEL SECURITY;
CREATE POLICY transition_legacy_read ON transition_legacy_releases FOR SELECT USING (EXISTS (SELECT 1 FROM transition_datasets d WHERE d.id = dataset_id));
GRANT SELECT ON transition_legacy_releases TO tropos_app;

-- ── Manifest insert: only with the publication, and consistent with the database ──
CREATE OR REPLACE FUNCTION transition_release_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d transition_datasets; inp JSONB; ids TEXT[] := '{}';
BEGIN
  IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'Transition release manifests are immutable' USING ERRCODE = 'check_violation'; END IF;
  d := transition_ds(NEW.dataset_id);
  IF d.id IS NULL OR d.state <> 'published' THEN
    RAISE EXCEPTION 'a release manifest is written only for a dataset being published' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT transition_ds_changed_in_this_tx(NEW.dataset_id) THEN
    RAISE EXCEPTION 'a release manifest is written only in the transaction that publishes its dataset (no manifests after the fact)' USING ERRCODE = 'check_violation';
  END IF;
  IF transition_is_app() AND (NEW.published_by <> tropos_user() OR NOT transition_has_role(NEW.jurisdiction, 'publisher')) THEN
    RAISE EXCEPTION 'only the publishing publisher writes the manifest' USING ERRCODE = 'insufficient_privilege';
  END IF;
  IF NEW.jurisdiction <> d.jurisdiction OR NEW.period_label <> d.period_label
     OR NEW.manifest->>'jurisdiction' IS DISTINCT FROM d.jurisdiction OR NEW.manifest->>'period' IS DISTINCT FROM d.period_label
     OR NEW.manifest->'dataset'->>'id' IS DISTINCT FROM d.id OR (NEW.manifest->'dataset'->>'version')::int IS DISTINCT FROM d.version THEN
    RAISE EXCEPTION 'the manifest does not describe this dataset and period' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.manifest->'dataset'->>'rowsSha256' IS DISTINCT FROM transition_rows_sha256(d.id) THEN
    RAISE EXCEPTION 'the manifest row hash does not match the stored rows' USING ERRCODE = 'check_violation';
  END IF;
  IF jsonb_typeof(NEW.manifest->'inputs') IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'the manifest must list its inputs' USING ERRCODE = 'check_violation';
  END IF;
  FOR inp IN SELECT * FROM jsonb_array_elements(NEW.manifest->'inputs') LOOP
    IF NOT EXISTS (SELECT 1 FROM transition_datasets x WHERE x.id = inp->>'id' AND x.jurisdiction = d.jurisdiction AND x.state = 'published'
                   AND x.version = (inp->>'version')::int) THEN
      RAISE EXCEPTION 'manifest input % is not a published dataset of this jurisdiction at this version', inp->>'id' USING ERRCODE = 'check_violation';
    END IF;
    IF inp->>'rowsSha256' IS DISTINCT FROM transition_rows_sha256(inp->>'id') THEN
      RAISE EXCEPTION 'manifest input % row hash does not match the stored rows', inp->>'id' USING ERRCODE = 'check_violation';
    END IF;
    ids := ids || (inp->>'id');
  END LOOP;
  IF NOT d.id = ANY (ids) THEN RAISE EXCEPTION 'the manifest inputs must include the published dataset' USING ERRCODE = 'check_violation'; END IF;
  -- The stored hash is the database's own, over the stored jsonb (whatever the caller supplied).
  NEW.manifest_sha256 := transition_manifest_sha256(NEW.manifest);
  RETURN NEW;
END $$;

-- ── At commit: every published or superseded release has a manifest or is a registered legacy release ──
CREATE OR REPLACE FUNCTION transition_dataset_commit_check() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE cur transition_datasets;
BEGIN
  SELECT * INTO cur FROM transition_datasets WHERE id = NEW.id;
  IF transition_last_review_state(cur.id) IS DISTINCT FROM cur.state THEN
    RAISE EXCEPTION 'Transition dataset % reached % without a matching decision record', cur.id, cur.state USING ERRCODE = 'check_violation';
  END IF;
  IF cur.state = 'superseded' AND NOT EXISTS (SELECT 1 FROM transition_datasets d WHERE d.supersedes_id = cur.id AND d.state IN ('published', 'superseded')) THEN
    RAISE EXCEPTION 'Transition dataset % was superseded without a published successor', cur.id USING ERRCODE = 'check_violation';
  END IF;
  IF cur.state IN ('published', 'superseded') AND NOT EXISTS (SELECT 1 FROM transition_releases r WHERE r.dataset_id = cur.id)
     AND NOT EXISTS (SELECT 1 FROM transition_legacy_releases l WHERE l.dataset_id = cur.id) THEN
    RAISE EXCEPTION 'Transition dataset % was published without a release manifest', cur.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;
