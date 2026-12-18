-- Tropos Field C.9F.1 (ADR-0009; docs/98 §3 and §5). Allocation block 0071–0079.
--
-- Ownership:
--   • Visits, visit events, observations, measurements and form responses belong to the CUSTOMER tenant (the work
--     order's organisation), with the author's organisation recorded.
--   • Instruments and time entries belong to the organisation whose people use or record them (the provider for
--     delegated work; the owner organisation for its own staff).
--   • Sync operations (offline replay results, conflicts and quarantine) belong to the organisation of the person who
--     sent them. A quarantined operation is never applied and never moved to another tenant.
--
-- Access for a provider's people to customer rows: the Core API computes, per request, the installations covered by a
-- delegation IN FORCE for the caller's own field roles and passes them in `app.delegated_sites` (DbContext). RLS on
-- customer-owned field rows admits tropos_visible(tenant_id) OR tropos_delegated(energy_site_id). Assignment and the
-- delegated activity are enforced by the API on every request; RLS is the outer bound.
--
-- Material records are never last-write-wins: measurements are append-only (a correction is a new row that supersedes
-- the old one); form responses carry a server version and a stale save becomes a recorded conflict.

CREATE OR REPLACE FUNCTION tropos_delegated(site TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT site IS NOT NULL AND site = ANY (string_to_array(coalesce(current_setting('app.delegated_sites', true), ''), ','))
$$;
GRANT EXECUTE ON FUNCTION tropos_delegated(TEXT) TO tropos_app, tropos_system;

-- Every customer-owned field row names an installation of its own tenant.
-- SECURITY DEFINER (0065 precedent): a provider's request role cannot read the customer's installations or work orders
-- through RLS; these guards answer only "is this consistent" and return nothing to the caller.
CREATE FUNCTION field_site_tenant_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM energy_sites e WHERE e.id = NEW.energy_site_id AND e.tenant_id = NEW.tenant_id) THEN
    RAISE EXCEPTION 'field record installation % is not an installation of tenant %', NEW.energy_site_id, NEW.tenant_id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION field_site_tenant_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION field_site_tenant_guard() TO tropos_app, tropos_system;

-- ── Visits ──
CREATE TABLE service_visits (
  id                 TEXT PRIMARY KEY,
  tenant_id          TEXT NOT NULL REFERENCES tenants(id),           -- owner (the work order's organisation)
  energy_site_id     TEXT NOT NULL REFERENCES energy_sites(id),
  work_order_id      TEXT NOT NULL REFERENCES work_orders(id),
  provider_tenant_id TEXT REFERENCES tenants(id),                    -- NULL: the owner's own staff
  delegation_id      TEXT REFERENCES service_delegations(id),
  activity           TEXT NOT NULL CHECK (activity IN ('service_visit', 'preventive_maintenance', 'corrective_maintenance', 'inspection',
                       'commissioning_support', 'measurement', 'uav_inspection', 'energy_audit', 'diagnostic_session')),
  title              TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  instructions       TEXT CHECK (instructions IS NULL OR length(instructions) <= 4000),
  form_key           TEXT,
  form_version       INT,
  state              TEXT NOT NULL DEFAULT 'planned' CHECK (state IN ('planned', 'assigned', 'accepted', 'in_progress', 'paused', 'submitted',
                       'changes_requested', 'verified', 'closed', 'cancelled')),
  assignee_user_id   TEXT REFERENCES users(id),
  scheduled_start    TIMESTAMPTZ,
  scheduled_end      TIMESTAMPTZ,
  version            INT NOT NULL DEFAULT 1,
  created_by         TEXT NOT NULL REFERENCES users(id),
  created_at         TIMESTAMPTZ NOT NULL,
  updated_at         TIMESTAMPTZ NOT NULL,
  submitted_at       TIMESTAMPTZ,
  verified_by        TEXT REFERENCES users(id),
  verified_at        TIMESTAMPTZ,
  review_note        TEXT,
  cancel_reason      TEXT,
  CHECK (provider_tenant_id IS NULL OR provider_tenant_id <> tenant_id),
  CHECK ((provider_tenant_id IS NULL) = (delegation_id IS NULL)),
  CHECK (scheduled_end IS NULL OR scheduled_start IS NULL OR scheduled_end > scheduled_start),
  CHECK (state NOT IN ('assigned', 'accepted', 'in_progress', 'paused', 'submitted', 'changes_requested') OR assignee_user_id IS NOT NULL),
  CHECK (state <> 'verified' OR (verified_by IS NOT NULL AND verified_at IS NOT NULL)),
  CHECK (state <> 'cancelled' OR length(btrim(coalesce(cancel_reason, ''))) >= 5),
  CHECK ((form_key IS NULL) = (form_version IS NULL))
);
CREATE INDEX service_visits_tenant ON service_visits (tenant_id, state);
CREATE INDEX service_visits_provider ON service_visits (provider_tenant_id, state) WHERE provider_tenant_id IS NOT NULL;
CREATE INDEX service_visits_assignee ON service_visits (assignee_user_id, state);
CREATE INDEX service_visits_work_order ON service_visits (work_order_id);
CREATE TRIGGER service_visits_site_tenant BEFORE INSERT OR UPDATE ON service_visits FOR EACH ROW EXECUTE FUNCTION field_site_tenant_guard();

-- Allowed transitions and immutable identity. A visit's end never changes the work order (ADR-0009 §2).
CREATE FUNCTION service_visits_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'service visits are never deleted (cancel instead)' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.state NOT IN ('planned', 'assigned') OR NEW.version <> 1 THEN RAISE EXCEPTION 'a visit starts planned or assigned at version 1' USING ERRCODE = 'check_violation'; END IF;
    IF NOT EXISTS (SELECT 1 FROM work_orders w WHERE w.id = NEW.work_order_id AND w.tenant_id = NEW.tenant_id AND w.energy_site_id = NEW.energy_site_id) THEN
      RAISE EXCEPTION 'the work order is not at this installation of this organisation' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.delegation_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM service_delegations d WHERE d.id = NEW.delegation_id
        AND d.provider_tenant_id = NEW.provider_tenant_id AND d.customer_tenant_id = NEW.tenant_id AND NEW.energy_site_id = ANY (d.energy_site_ids)
        AND NEW.activity = ANY (d.activities)) THEN
      RAISE EXCEPTION 'the delegation does not cover this installation and activity' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.tenant_id, NEW.energy_site_id, NEW.work_order_id, NEW.provider_tenant_id, NEW.delegation_id, NEW.activity, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.energy_site_id, OLD.work_order_id, OLD.provider_tenant_id, OLD.delegation_id, OLD.activity, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'a visit''s identity, owner, provider and activity cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.version <> OLD.version + 1 THEN RAISE EXCEPTION 'every visit change increments its version by one' USING ERRCODE = 'check_violation'; END IF;
  IF OLD.state IN ('closed', 'cancelled') THEN RAISE EXCEPTION 'a % visit cannot change', OLD.state USING ERRCODE = 'check_violation'; END IF;
  IF OLD.state = 'verified' AND (NEW.verified_by, NEW.verified_at) IS DISTINCT FROM (OLD.verified_by, OLD.verified_at) THEN
    RAISE EXCEPTION 'a verification cannot be rewritten' USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.state <> OLD.state AND NOT (
       (OLD.state = 'planned' AND NEW.state IN ('assigned', 'cancelled'))
    OR (OLD.state = 'assigned' AND NEW.state IN ('assigned', 'accepted', 'planned', 'cancelled'))
    OR (OLD.state = 'accepted' AND NEW.state IN ('in_progress', 'assigned', 'planned', 'cancelled'))
    OR (OLD.state = 'in_progress' AND NEW.state IN ('paused', 'submitted', 'cancelled'))
    OR (OLD.state = 'paused' AND NEW.state IN ('in_progress', 'cancelled'))
    OR (OLD.state = 'submitted' AND NEW.state IN ('verified', 'changes_requested'))
    OR (OLD.state = 'changes_requested' AND NEW.state IN ('in_progress', 'cancelled'))
    OR (OLD.state = 'verified' AND NEW.state = 'closed')) THEN
    RAISE EXCEPTION 'visit transition % → % is not allowed', OLD.state, NEW.state USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION service_visits_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION service_visits_guard() TO tropos_app, tropos_system;
CREATE TRIGGER service_visits_guard BEFORE INSERT OR UPDATE OR DELETE ON service_visits FOR EACH ROW EXECUTE FUNCTION service_visits_guard();

ALTER TABLE service_visits ENABLE ROW LEVEL SECURITY;
-- The owner organisation, the provider organisation (its own assignments), and delegated installations.
CREATE POLICY service_visits_access ON service_visits
  USING (tropos_visible(tenant_id) OR tropos_visible(provider_tenant_id) OR tropos_delegated(energy_site_id))
  WITH CHECK (tropos_visible(tenant_id) OR tropos_delegated(energy_site_id));
CREATE POLICY system_access ON service_visits AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON service_visits TO tropos_app;
REVOKE DELETE ON service_visits FROM tropos_app, tropos_system;

-- ── Visit events (append-only history) ──
CREATE TABLE service_visit_events (
  id            TEXT PRIMARY KEY,
  seq           BIGINT GENERATED ALWAYS AS IDENTITY,  -- total order of events (several can share a timestamp)
  visit_id      TEXT NOT NULL REFERENCES service_visits(id),
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id TEXT NOT NULL REFERENCES energy_sites(id),
  from_state    TEXT,
  to_state      TEXT NOT NULL,
  action        TEXT NOT NULL,
  assignee_user_id TEXT REFERENCES users(id),           -- the assignee after this event (history of who held the visit)
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  actor_tenant_id TEXT NOT NULL REFERENCES tenants(id),
  note          TEXT CHECK (note IS NULL OR length(note) <= 2000),
  client_op_id  TEXT,
  at            TIMESTAMPTZ NOT NULL
);
CREATE INDEX service_visit_events_visit ON service_visit_events (visit_id, seq);
CREATE INDEX service_visit_events_assignee ON service_visit_events (assignee_user_id, visit_id);
CREATE TRIGGER service_visit_events_site_tenant BEFORE INSERT ON service_visit_events FOR EACH ROW EXECUTE FUNCTION field_site_tenant_guard();

CREATE FUNCTION field_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows are append-only', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;
GRANT EXECUTE ON FUNCTION field_append_only() TO tropos_app, tropos_system;
CREATE TRIGGER service_visit_events_append_only BEFORE UPDATE OR DELETE ON service_visit_events FOR EACH ROW EXECUTE FUNCTION field_append_only();

ALTER TABLE service_visit_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_visit_events_access ON service_visit_events
  USING (tropos_visible(tenant_id) OR tropos_visible(actor_tenant_id) OR tropos_delegated(energy_site_id))
  WITH CHECK (tropos_visible(tenant_id) OR tropos_delegated(energy_site_id));
CREATE POLICY system_access ON service_visit_events AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON service_visit_events TO tropos_app;

-- ── Observations (customer-owned; authorship recorded) ──
CREATE TABLE field_observations (
  id              TEXT PRIMARY KEY,
  visit_id        TEXT NOT NULL REFERENCES service_visits(id),
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id  TEXT NOT NULL REFERENCES energy_sites(id),
  device_id       TEXT REFERENCES energy_devices(id),
  kind            TEXT NOT NULL CHECK (kind IN ('note', 'defect', 'check', 'safety')),
  severity        TEXT CHECK (severity IS NULL OR severity IN ('low', 'medium', 'high', 'critical')),
  text            TEXT NOT NULL CHECK (length(text) BETWEEN 1 AND 4000),
  document_id     TEXT REFERENCES documents(id),
  lat             NUMERIC(9,6),
  lng             NUMERIC(9,6),
  location_source TEXT CHECK (location_source IS NULL OR location_source IN ('surveyed', 'device', 'manual')),
  author_user_id  TEXT NOT NULL REFERENCES users(id),
  author_tenant_id TEXT NOT NULL REFERENCES tenants(id),
  client_op_id    TEXT UNIQUE,
  recorded_at     TIMESTAMPTZ NOT NULL,                -- when the person recorded it (device clock, may be offline)
  received_at     TIMESTAMPTZ NOT NULL,                -- when the server accepted it
  CHECK ((lat IS NULL) = (lng IS NULL) AND (lat IS NULL) = (location_source IS NULL)),
  CHECK (lat IS NULL OR (lat BETWEEN -90 AND 90 AND lng BETWEEN -180 AND 180))
);
CREATE INDEX field_observations_visit ON field_observations (visit_id, recorded_at);
CREATE TRIGGER field_observations_site_tenant BEFORE INSERT ON field_observations FOR EACH ROW EXECUTE FUNCTION field_site_tenant_guard();
CREATE TRIGGER field_observations_append_only BEFORE UPDATE OR DELETE ON field_observations FOR EACH ROW EXECUTE FUNCTION field_append_only();
ALTER TABLE field_observations ENABLE ROW LEVEL SECURITY;
CREATE POLICY field_observations_access ON field_observations
  USING (tropos_visible(tenant_id) OR tropos_delegated(energy_site_id)) WITH CHECK (tropos_visible(tenant_id) OR tropos_delegated(energy_site_id));
CREATE POLICY system_access ON field_observations AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON field_observations TO tropos_app;

-- ── Instruments (owned by the organisation whose people use them) ──
CREATE TABLE field_instruments (
  id                      TEXT PRIMARY KEY,
  tenant_id               TEXT NOT NULL REFERENCES tenants(id),
  name                    TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  manufacturer            TEXT,
  model                   TEXT,
  serial                  TEXT,
  calibration_document_id TEXT REFERENCES documents(id),
  calibration_due_on      DATE,
  retired_at              TIMESTAMPTZ,
  created_by              TEXT NOT NULL REFERENCES users(id),
  created_at              TIMESTAMPTZ NOT NULL,
  updated_at              TIMESTAMPTZ NOT NULL,
  UNIQUE (tenant_id, serial)
);
ALTER TABLE field_instruments ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON field_instruments USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
CREATE POLICY system_access ON field_instruments AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON field_instruments TO tropos_app;

-- ── Measurements (customer-owned; append-only; provenance-tagged; no acceptance limits encoded) ──
CREATE TABLE field_measurements (
  id              TEXT PRIMARY KEY,
  visit_id        TEXT NOT NULL REFERENCES service_visits(id),
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id  TEXT NOT NULL REFERENCES energy_sites(id),
  device_id       TEXT REFERENCES energy_devices(id),
  parameter       TEXT NOT NULL CHECK (parameter ~ '^[a-z][a-z0-9_]{1,63}$'),
  value           NUMERIC NOT NULL,
  unit            TEXT NOT NULL CHECK (length(unit) BETWEEN 1 AND 16),
  provenance      TEXT NOT NULL CHECK (provenance IN ('manual', 'instrument', 'imported', 'calculated', 'edge', 'synthetic')),
  method          TEXT CHECK (method IS NULL OR length(method) <= 500),
  instrument_id   TEXT REFERENCES field_instruments(id),
  instrument_label TEXT,                              -- snapshot (the instrument may belong to the provider tenant)
  supersedes_id   TEXT REFERENCES field_measurements(id),
  correction_reason TEXT,
  observer_user_id TEXT NOT NULL REFERENCES users(id),
  observer_tenant_id TEXT NOT NULL REFERENCES tenants(id),
  client_op_id    TEXT UNIQUE,
  observed_at     TIMESTAMPTZ NOT NULL,
  received_at     TIMESTAMPTZ NOT NULL,
  CHECK (provenance <> 'instrument' OR instrument_id IS NOT NULL),
  CHECK ((supersedes_id IS NULL) = (correction_reason IS NULL)),
  CHECK (correction_reason IS NULL OR length(btrim(correction_reason)) >= 5)
);
CREATE INDEX field_measurements_visit ON field_measurements (visit_id, observed_at);
CREATE UNIQUE INDEX field_measurements_superseded_once ON field_measurements (supersedes_id) WHERE supersedes_id IS NOT NULL;
CREATE TRIGGER field_measurements_site_tenant BEFORE INSERT ON field_measurements FOR EACH ROW EXECUTE FUNCTION field_site_tenant_guard();
CREATE TRIGGER field_measurements_append_only BEFORE UPDATE OR DELETE ON field_measurements FOR EACH ROW EXECUTE FUNCTION field_append_only();
ALTER TABLE field_measurements ENABLE ROW LEVEL SECURITY;
CREATE POLICY field_measurements_access ON field_measurements
  USING (tropos_visible(tenant_id) OR tropos_delegated(energy_site_id)) WITH CHECK (tropos_visible(tenant_id) OR tropos_delegated(energy_site_id));
CREATE POLICY system_access ON field_measurements AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON field_measurements TO tropos_app;

-- ── Form responses (customer-owned; versioned; a stale save is a conflict, never an overwrite) ──
CREATE TABLE field_form_responses (
  id              TEXT PRIMARY KEY,
  visit_id        TEXT NOT NULL REFERENCES service_visits(id),
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id  TEXT NOT NULL REFERENCES energy_sites(id),
  form_key        TEXT NOT NULL,
  form_version    INT NOT NULL,
  answers         JSONB NOT NULL,
  version         INT NOT NULL DEFAULT 1,
  updated_by      TEXT NOT NULL REFERENCES users(id),
  updated_at      TIMESTAMPTZ NOT NULL,
  UNIQUE (visit_id, form_key),
  CHECK (jsonb_typeof(answers) = 'object')
);
CREATE TRIGGER field_form_responses_site_tenant BEFORE INSERT OR UPDATE ON field_form_responses FOR EACH ROW EXECUTE FUNCTION field_site_tenant_guard();
CREATE FUNCTION field_form_responses_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'form responses are never deleted' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF (NEW.id, NEW.visit_id, NEW.tenant_id, NEW.energy_site_id, NEW.form_key, NEW.form_version) IS DISTINCT FROM
     (OLD.id, OLD.visit_id, OLD.tenant_id, OLD.energy_site_id, OLD.form_key, OLD.form_version) OR NEW.version <> OLD.version + 1 THEN
    RAISE EXCEPTION 'a form response keeps its identity and increments its version by one' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
GRANT EXECUTE ON FUNCTION field_form_responses_guard() TO tropos_app, tropos_system;
CREATE TRIGGER field_form_responses_guard BEFORE UPDATE OR DELETE ON field_form_responses FOR EACH ROW EXECUTE FUNCTION field_form_responses_guard();
ALTER TABLE field_form_responses ENABLE ROW LEVEL SECURITY;
CREATE POLICY field_form_responses_access ON field_form_responses
  USING (tropos_visible(tenant_id) OR tropos_delegated(energy_site_id)) WITH CHECK (tropos_visible(tenant_id) OR tropos_delegated(energy_site_id));
CREATE POLICY system_access ON field_form_responses AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON field_form_responses TO tropos_app;

-- ── Time entries (owned by the person's organisation; no rates, costs or pay) ──
CREATE TABLE field_time_entries (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  visit_id      TEXT NOT NULL REFERENCES service_visits(id),
  user_id       TEXT NOT NULL REFERENCES users(id),
  kind          TEXT NOT NULL CHECK (kind IN ('travel', 'work', 'standby')),
  started_at    TIMESTAMPTZ NOT NULL,
  ended_at      TIMESTAMPTZ NOT NULL,
  note          TEXT CHECK (note IS NULL OR length(note) <= 1000),
  status        TEXT NOT NULL DEFAULT 'recorded' CHECK (status IN ('recorded', 'approved', 'rejected')),
  decided_by    TEXT REFERENCES users(id),
  decided_at    TIMESTAMPTZ,
  decision_note TEXT,
  client_op_id  TEXT UNIQUE,
  created_at    TIMESTAMPTZ NOT NULL,
  CHECK (ended_at > started_at AND ended_at - started_at <= interval '24 hours'),
  CHECK (status = 'recorded' OR (decided_by IS NOT NULL AND decided_at IS NOT NULL)),
  CHECK (decided_by IS NULL OR decided_by <> user_id)
);
CREATE INDEX field_time_entries_user ON field_time_entries (user_id, started_at);
CREATE FUNCTION field_time_entries_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'time entries are never deleted' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF OLD.status <> 'recorded' THEN RAISE EXCEPTION 'a decided time entry cannot change' USING ERRCODE = 'check_violation'; END IF;
  IF (NEW.id, NEW.tenant_id, NEW.visit_id, NEW.user_id, NEW.kind, NEW.started_at, NEW.ended_at, NEW.created_at) IS DISTINCT FROM
     (OLD.id, OLD.tenant_id, OLD.visit_id, OLD.user_id, OLD.kind, OLD.started_at, OLD.ended_at, OLD.created_at) THEN
    RAISE EXCEPTION 'a time entry is decided, not edited' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
GRANT EXECUTE ON FUNCTION field_time_entries_guard() TO tropos_app, tropos_system;
CREATE TRIGGER field_time_entries_guard BEFORE UPDATE OR DELETE ON field_time_entries FOR EACH ROW EXECUTE FUNCTION field_time_entries_guard();
ALTER TABLE field_time_entries ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON field_time_entries USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
CREATE POLICY system_access ON field_time_entries AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON field_time_entries TO tropos_app;

-- ── Sync operations: the durable result of each offline operation, conflicts and quarantine ──
CREATE TABLE field_sync_operations (
  op_id         TEXT PRIMARY KEY CHECK (op_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),   -- the sender's organisation (provider, or owner for own staff)
  user_id       TEXT NOT NULL REFERENCES users(id),
  visit_id      TEXT REFERENCES service_visits(id),
  kind          TEXT NOT NULL,
  result        TEXT NOT NULL CHECK (result IN ('applied', 'conflict', 'rejected', 'quarantined')),
  reason        TEXT,
  entity_id     TEXT,
  new_version   INT,
  payload       JSONB,                                  -- kept only for conflict and quarantine review
  client_created_at TIMESTAMPTZ,
  received_at   TIMESTAMPTZ NOT NULL,
  resolution    TEXT CHECK (resolution IS NULL OR resolution IN ('discarded', 'reentered')),
  resolved_by   TEXT REFERENCES users(id),
  resolved_at   TIMESTAMPTZ,
  resolution_note TEXT,
  CHECK ((result IN ('conflict', 'quarantined')) = (payload IS NOT NULL)),
  CHECK (resolution IS NULL OR (result IN ('conflict', 'quarantined') AND resolved_by IS NOT NULL AND resolved_at IS NOT NULL
         AND length(btrim(coalesce(resolution_note, ''))) >= 5))
);
CREATE INDEX field_sync_operations_open ON field_sync_operations (tenant_id, received_at) WHERE result IN ('conflict', 'quarantined') AND resolution IS NULL;
CREATE FUNCTION field_sync_operations_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'sync operations are never deleted' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF OLD.resolution IS NOT NULL THEN RAISE EXCEPTION 'a resolution cannot be rewritten' USING ERRCODE = 'check_violation'; END IF;
  IF (NEW.op_id, NEW.tenant_id, NEW.user_id, NEW.visit_id, NEW.kind, NEW.result, NEW.reason, NEW.entity_id, NEW.new_version, NEW.payload, NEW.received_at)
     IS DISTINCT FROM (OLD.op_id, OLD.tenant_id, OLD.user_id, OLD.visit_id, OLD.kind, OLD.result, OLD.reason, OLD.entity_id, OLD.new_version, OLD.payload, OLD.received_at) THEN
    RAISE EXCEPTION 'a sync result is resolved, not edited' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
GRANT EXECUTE ON FUNCTION field_sync_operations_guard() TO tropos_app, tropos_system;
CREATE TRIGGER field_sync_operations_guard BEFORE UPDATE OR DELETE ON field_sync_operations FOR EACH ROW EXECUTE FUNCTION field_sync_operations_guard();
ALTER TABLE field_sync_operations ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON field_sync_operations USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
CREATE POLICY system_access ON field_sync_operations AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON field_sync_operations TO tropos_app;

REVOKE DELETE ON service_visit_events, field_observations, field_measurements, field_form_responses, field_time_entries, field_sync_operations, field_instruments
  FROM tropos_app, tropos_system;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0071_field_visits.sql', '0069_field_edge_shared.sql', 'additive',
   'new tables and functions only; earlier builds never read them and set no app.delegated_sites (tropos_delegated is then false)');

COMMENT ON TABLE service_visits IS 'ADR-0009 §2: a field visit under exactly one work order. Ending a visit never closes the work order; verified = supervisor verification of recorded activity, not commissioning acceptance or professional approval.';
COMMENT ON TABLE field_measurements IS 'ADR-0009 §9: provenance-tagged readings; append-only; corrections supersede. No acceptance limits are encoded.';
COMMENT ON TABLE field_sync_operations IS 'docs/98 §5: durable per-operation results of Field sync; conflicts and quarantine await supervisor resolution and are never applied automatically.';
COMMENT ON FUNCTION tropos_delegated(TEXT) IS 'True when the installation is in app.delegated_sites, computed by the Core API per request from delegations in force for the caller''s own field roles.';
