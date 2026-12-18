-- 0027 — Tropos Transition: energy-transition and climate-intelligence MVP (Phase 6 WS8).
-- Government data is NOT commercial tenant data. It is isolated by JURISDICTION through Transition memberships
-- (agency + role), never through commercial tenant memberships. No Transition table references charging,
-- payment, wallet, vehicle or private Energy client tables.
--
-- Workflow: submitted → validated → reviewed → approved → published → superseded (and 'returned' for rework).
-- Approved and published datasets are immutable (trigger); a correction is a new version that supersedes.

CREATE TABLE transition_jurisdictions (
  code          TEXT PRIMARY KEY CHECK (code ~ '^[A-Z]{2}$'),     -- ISO 3166-1 alpha-2
  name          TEXT NOT NULL,
  region        TEXT NOT NULL DEFAULT 'CARICOM',
  hosting_note  TEXT,                                              -- configurable retention/hosting statement
  retention_years INT NOT NULL DEFAULT 10 CHECK (retention_years BETWEEN 1 AND 100),
  regional_opt_in BOOLEAN NOT NULL DEFAULT false,                  -- country-owned decision to share published data regionally
  opt_in_decided_by TEXT REFERENCES users(id),
  opt_in_decided_at TIMESTAMPTZ
);

-- Electricity-system boundaries inside a jurisdiction (e.g. Grenada main grid; Carriacou; Petite Martinique).
CREATE TABLE transition_systems (
  id            TEXT PRIMARY KEY CHECK (id ~ '^[A-Z]{2}-[A-Z0-9_]+$'),
  jurisdiction  TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  name          TEXT NOT NULL,
  boundary_note TEXT NOT NULL
);

CREATE TABLE transition_agencies (
  id            TEXT PRIMARY KEY,
  jurisdiction  TEXT REFERENCES transition_jurisdictions(code),    -- NULL for a regional institution
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('ministry','utility','regulator','statistics','developer','regional'))
);

-- Who may do what, per jurisdiction. Distinct contributor / reviewer / publisher roles (separation of duties).
CREATE TABLE transition_members (
  user_id       TEXT NOT NULL REFERENCES users(id),
  jurisdiction  TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  agency_id     TEXT NOT NULL REFERENCES transition_agencies(id),
  role          TEXT NOT NULL CHECK (role IN ('viewer','contributor','reviewer','publisher')),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, jurisdiction, role)
);
-- Regional analysts (e.g. a regional institution) see only published data that countries opted in to share.
CREATE TABLE transition_regional_members (
  user_id       TEXT PRIMARY KEY REFERENCES users(id),
  agency_id     TEXT NOT NULL REFERENCES transition_agencies(id)
);

CREATE TABLE transition_datasets (
  id            TEXT PRIMARY KEY,
  jurisdiction  TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  agency_id     TEXT NOT NULL REFERENCES transition_agencies(id),
  kind          TEXT NOT NULL CHECK (kind IN ('generation','capacity','projects','ndc','ev')),
  title         TEXT NOT NULL,
  period_label  TEXT NOT NULL CHECK (period_label ~ '^\d{4}(-\d{2})?$'),   -- reporting year or month
  methodology_version TEXT NOT NULL,
  series_key    TEXT NOT NULL,                                     -- jurisdiction|kind|period: versions of one release
  version       INT NOT NULL CHECK (version >= 1),
  state         TEXT NOT NULL CHECK (state IN ('submitted','validated','returned','reviewed','approved','published','superseded')),
  synthetic     BOOLEAN NOT NULL,                                  -- MVP data is synthetic and labelled so
  source_statement TEXT NOT NULL,                                  -- identifiable source of the data
  evidence_ref  TEXT,
  validation    JSONB NOT NULL DEFAULT '{}',
  submitted_by  TEXT NOT NULL REFERENCES users(id),
  supersedes_id TEXT REFERENCES transition_datasets(id),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (series_key, version)
);
CREATE UNIQUE INDEX transition_one_published_per_series ON transition_datasets (series_key) WHERE state = 'published';

-- Generation, capacity and EV observations (one row per system, period, metric, technology).
CREATE TABLE transition_observations (
  id            BIGSERIAL PRIMARY KEY,
  dataset_id    TEXT NOT NULL REFERENCES transition_datasets(id),
  jurisdiction  TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  system_id     TEXT NOT NULL REFERENCES transition_systems(id),
  period_label  TEXT NOT NULL,
  metric        TEXT NOT NULL CHECK (metric IN ('generation_mwh','capacity_mw_ac','capacity_mwp_dc','storage_mw','storage_mwh','imports_mwh','exports_mwh','demand_mwh','diesel_litres','ev_stock')),
  technology    TEXT NOT NULL CHECK (technology IN ('solar_utility','solar_distributed','solar_ci','wind','geothermal','hydro','diesel','hfo','battery','other_renewable','other_fossil','all','ev_bev','ev_phev')),
  value         NUMERIC,                                            -- NULL = unavailable (never zero)
  data_status   TEXT NOT NULL CHECK (data_status IN ('measured','reported','verified','estimated','projected','simulated','unavailable')),
  note          TEXT
);

CREATE TABLE transition_projects (
  id            BIGSERIAL PRIMARY KEY,
  dataset_id    TEXT NOT NULL REFERENCES transition_datasets(id),
  jurisdiction  TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  system_id     TEXT NOT NULL REFERENCES transition_systems(id),
  name          TEXT NOT NULL,
  technology    TEXT NOT NULL,
  segment       TEXT NOT NULL CHECK (segment IN ('residential_distributed','commercial_industrial','utility_scale')),
  status        TEXT NOT NULL CHECK (status IN ('planned','under_construction','operational','decommissioned')),
  ac_mw         NUMERIC, dc_mwp NUMERIC, storage_mw NUMERIC, storage_mwh NUMERIC,
  commissioned_year INT,
  data_status   TEXT NOT NULL CHECK (data_status IN ('measured','reported','verified','estimated','projected','simulated','unavailable'))
);

CREATE TABLE transition_ndc_targets (
  id            BIGSERIAL PRIMARY KEY,
  dataset_id    TEXT NOT NULL REFERENCES transition_datasets(id),
  jurisdiction  TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  ndc_version   TEXT NOT NULL,
  code          TEXT NOT NULL,
  scope         TEXT NOT NULL CHECK (scope IN ('energy_sector','electricity','transport','economy_wide','other_sector')),
  description   TEXT NOT NULL,
  conditionality TEXT NOT NULL CHECK (conditionality IN ('conditional','unconditional')),
  baseline_year INT, target_year INT NOT NULL,
  indicator     TEXT,                          -- links an energy target to a computed indicator (e.g. re_generation_share)
  target_value  NUMERIC, unit TEXT,
  responsible_agency TEXT,
  implementation_status TEXT NOT NULL CHECK (implementation_status IN ('not_started','in_progress','achieved','off_track','unknown')),
  evidence_ref  TEXT
);

-- Append-only decision record for every state change.
CREATE TABLE transition_reviews (
  id            BIGSERIAL PRIMARY KEY,
  dataset_id    TEXT NOT NULL REFERENCES transition_datasets(id),
  jurisdiction  TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  from_state    TEXT, to_state TEXT NOT NULL,
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  actor_role    TEXT NOT NULL,
  note          TEXT,
  at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Approved or published data never changes in place.
CREATE FUNCTION transition_freeze() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'transition_datasets' THEN
    IF OLD.state IN ('approved','published','superseded') AND (
         NEW.kind, NEW.period_label, NEW.methodology_version, NEW.series_key, NEW.version, NEW.synthetic, NEW.source_statement, NEW.jurisdiction, NEW.submitted_by)
         IS DISTINCT FROM (OLD.kind, OLD.period_label, OLD.methodology_version, OLD.series_key, OLD.version, OLD.synthetic, OLD.source_statement, OLD.jurisdiction, OLD.submitted_by)
       OR (OLD.state = 'approved' AND NEW.state NOT IN ('approved','published'))
       OR (OLD.state = 'published' AND NEW.state NOT IN ('published','superseded'))
       OR (OLD.state = 'superseded' AND NEW.state <> 'superseded') THEN
      RAISE EXCEPTION 'approved, published and superseded Transition datasets are immutable';
    END IF;
    RETURN NEW;
  END IF;
  IF EXISTS (SELECT 1 FROM transition_datasets d WHERE d.id = coalesce(OLD.dataset_id, NEW.dataset_id) AND d.state IN ('approved','published','superseded')) THEN
    RAISE EXCEPTION 'rows of an approved or published Transition dataset are immutable';
  END IF;
  RETURN coalesce(NEW, OLD);
END $$;
CREATE TRIGGER transition_datasets_freeze BEFORE UPDATE ON transition_datasets FOR EACH ROW EXECUTE FUNCTION transition_freeze();
CREATE TRIGGER transition_observations_freeze BEFORE UPDATE OR DELETE ON transition_observations FOR EACH ROW EXECUTE FUNCTION transition_freeze();
CREATE TRIGGER transition_projects_freeze BEFORE UPDATE OR DELETE ON transition_projects FOR EACH ROW EXECUTE FUNCTION transition_freeze();
CREATE TRIGGER transition_ndc_freeze BEFORE UPDATE OR DELETE ON transition_ndc_targets FOR EACH ROW EXECUTE FUNCTION transition_freeze();

-- ── Row-level security: jurisdiction membership ──
-- As for every other table, policies bind the application role (tropos_app); the owner role is used only for
-- migrations and reviewed privileged paths (docs/security/privileged-paths.json).
CREATE FUNCTION transition_member(j TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM transition_members m WHERE m.user_id = tropos_user() AND m.jurisdiction = j) $$;
CREATE FUNCTION transition_has_role(j TEXT, r TEXT) RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM transition_members m WHERE m.user_id = tropos_user() AND m.jurisdiction = j AND m.role = r) $$;

ALTER TABLE transition_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY transition_members_own ON transition_members FOR SELECT USING (user_id = tropos_user());
ALTER TABLE transition_regional_members ENABLE ROW LEVEL SECURITY;
CREATE POLICY transition_regional_own ON transition_regional_members FOR SELECT USING (user_id = tropos_user());

-- Datasets: members of the jurisdiction see them; viewers see only published or superseded ones (unreleased
-- submissions never leak to viewers). Contributors insert for their own jurisdiction.
ALTER TABLE transition_datasets ENABLE ROW LEVEL SECURITY;
CREATE POLICY transition_datasets_read ON transition_datasets FOR SELECT USING (
  state IN ('published','superseded') AND transition_member(jurisdiction)
  OR transition_has_role(jurisdiction,'contributor') OR transition_has_role(jurisdiction,'reviewer') OR transition_has_role(jurisdiction,'publisher'));
CREATE POLICY transition_datasets_insert ON transition_datasets FOR INSERT WITH CHECK (transition_has_role(jurisdiction,'contributor') AND submitted_by = tropos_user());
-- Only reviewers and publishers change a dataset's state; a contributor never edits a submission (a correction is a new version).
CREATE POLICY transition_datasets_update ON transition_datasets FOR UPDATE USING (
  transition_has_role(jurisdiction,'reviewer') OR transition_has_role(jurisdiction,'publisher'));

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['transition_observations','transition_projects','transition_ndc_targets'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    -- Rows follow their dataset's visibility.
    EXECUTE format('CREATE POLICY %I ON %I FOR SELECT USING (EXISTS (SELECT 1 FROM transition_datasets d WHERE d.id = dataset_id))', t || '_read', t);
    EXECUTE format('CREATE POLICY %I ON %I FOR INSERT WITH CHECK (transition_has_role(jurisdiction, ''contributor''))', t || '_insert', t);
  END LOOP;
END $$;
ALTER TABLE transition_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY transition_reviews_read ON transition_reviews FOR SELECT USING (EXISTS (SELECT 1 FROM transition_datasets d WHERE d.id = dataset_id));
CREATE POLICY transition_reviews_insert ON transition_reviews FOR INSERT WITH CHECK (actor_user_id = tropos_user() AND transition_member(jurisdiction));

-- Reference tables (jurisdictions, systems, agencies) are not sensitive: readable by the application role.
GRANT SELECT ON transition_jurisdictions, transition_systems, transition_agencies TO tropos_app;
GRANT SELECT ON transition_members, transition_regional_members TO tropos_app;
GRANT SELECT, INSERT, UPDATE ON transition_datasets TO tropos_app;
GRANT SELECT, INSERT ON transition_observations, transition_projects, transition_ndc_targets, transition_reviews TO tropos_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO tropos_app;
