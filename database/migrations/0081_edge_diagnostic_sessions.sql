-- C.9EF: Edge diagnostic sessions inside Field visits (ADR-0009, ADR-0010 §1; docs/98 §7 step 3).
--
-- A diagnostic session ties an active Edge gateway at the visit's installation to a Field visit for a time window.
-- Telemetry the gateway already sends (edge_observations, read-only Modbus) that falls inside the window is shown in
-- the visit, in review and in the visit's diagnostic report. A session never sends anything to equipment, never changes
-- the gateway's configuration and never extends who can read the customer's telemetry outside the window.
--
-- The assignee starts and ends the session while the visit is in progress and may mark ONE intervention time (for
-- example "fuse replaced"), which splits the window into before and after for a descriptive comparison. The comparison
-- is not a diagnosis, an acceptance result or proof of improvement.

CREATE TABLE edge_diagnostic_sessions (
  id               TEXT PRIMARY KEY CHECK (id ~ '^eds_[a-z0-9]{8,40}$'),
  visit_id         TEXT NOT NULL REFERENCES service_visits(id),
  tenant_id        TEXT NOT NULL REFERENCES tenants(id),        -- the visit's (and the gateway's) owner organisation
  energy_site_id   TEXT NOT NULL REFERENCES energy_sites(id),
  gateway_id       TEXT NOT NULL REFERENCES edge_gateways(id),
  device_ids       TEXT[] NOT NULL CHECK (cardinality(device_ids) BETWEEN 1 AND 64),  -- mapped equipment at start (snapshot)
  actor_tenant_id  TEXT NOT NULL REFERENCES tenants(id),        -- the organisation performing the visit
  started_by       TEXT NOT NULL REFERENCES users(id),
  started_at       TIMESTAMPTZ NOT NULL,
  intervention_at  TIMESTAMPTZ,
  intervention_note TEXT CHECK (intervention_note IS NULL OR length(intervention_note) BETWEEN 5 AND 500),
  ended_by         TEXT REFERENCES users(id),
  ended_at         TIMESTAMPTZ,
  end_note         TEXT CHECK (end_note IS NULL OR length(end_note) <= 2000),
  CHECK ((ended_at IS NULL) = (ended_by IS NULL)),
  CHECK (ended_at IS NULL OR ended_at > started_at),
  CHECK ((intervention_at IS NULL) = (intervention_note IS NULL)),
  CHECK (intervention_at IS NULL OR (intervention_at > started_at AND (ended_at IS NULL OR intervention_at < ended_at)))
);
CREATE UNIQUE INDEX edge_diagnostic_sessions_open ON edge_diagnostic_sessions (visit_id) WHERE ended_at IS NULL;
CREATE INDEX edge_diagnostic_sessions_visit ON edge_diagnostic_sessions (visit_id, started_at);
CREATE INDEX edge_diagnostic_sessions_gateway ON edge_diagnostic_sessions (gateway_id, started_at);
CREATE TRIGGER edge_diagnostic_sessions_site_tenant BEFORE INSERT ON edge_diagnostic_sessions FOR EACH ROW EXECUTE FUNCTION field_site_tenant_guard();

-- Integrity the application cannot bypass: the visit is in progress at this installation of this organisation; the
-- gateway is active there; every device is mapped (not removed) on that gateway. After creation only the end and the
-- single intervention mark may be set, each once; an ended session never changes; sessions are never deleted.
CREATE FUNCTION edge_diagnostic_sessions_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE v RECORD;
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'diagnostic sessions are never deleted' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF TG_OP = 'INSERT' THEN
    SELECT * INTO v FROM service_visits WHERE id = NEW.visit_id;
    IF NOT FOUND OR v.tenant_id <> NEW.tenant_id OR v.energy_site_id <> NEW.energy_site_id THEN
      RAISE EXCEPTION 'the visit is not at this installation of this organisation' USING ERRCODE = 'check_violation';
    END IF;
    IF v.state <> 'in_progress' THEN RAISE EXCEPTION 'a diagnostic session starts only on a visit in progress' USING ERRCODE = 'check_violation'; END IF;
    IF NEW.actor_tenant_id <> coalesce(v.provider_tenant_id, v.tenant_id) THEN
      RAISE EXCEPTION 'the session belongs to the organisation performing the visit' USING ERRCODE = 'check_violation';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM edge_gateways g WHERE g.id = NEW.gateway_id AND g.tenant_id = NEW.tenant_id AND g.energy_site_id = NEW.energy_site_id AND g.status = 'active') THEN
      RAISE EXCEPTION 'the gateway is not active at this installation' USING ERRCODE = 'check_violation';
    END IF;
    IF EXISTS (SELECT 1 FROM unnest(NEW.device_ids) d(id) WHERE NOT EXISTS (
        SELECT 1 FROM edge_equipment_mappings m WHERE m.gateway_id = NEW.gateway_id AND m.device_id = d.id AND m.removed_at IS NULL)) THEN
      RAISE EXCEPTION 'every device in a session must be mapped on the gateway' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.ended_at IS NOT NULL OR NEW.intervention_at IS NOT NULL THEN RAISE EXCEPTION 'a session starts open and unmarked' USING ERRCODE = 'check_violation'; END IF;
    RETURN NEW;
  END IF;
  IF OLD.ended_at IS NOT NULL THEN RAISE EXCEPTION 'an ended diagnostic session cannot change' USING ERRCODE = 'check_violation'; END IF;
  IF (NEW.id, NEW.visit_id, NEW.tenant_id, NEW.energy_site_id, NEW.gateway_id, NEW.device_ids, NEW.actor_tenant_id, NEW.started_by, NEW.started_at)
     IS DISTINCT FROM (OLD.id, OLD.visit_id, OLD.tenant_id, OLD.energy_site_id, OLD.gateway_id, OLD.device_ids, OLD.actor_tenant_id, OLD.started_by, OLD.started_at) THEN
    RAISE EXCEPTION 'a session''s identity, visit, gateway, devices and start cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.intervention_at IS NOT NULL AND (NEW.intervention_at, NEW.intervention_note) IS DISTINCT FROM (OLD.intervention_at, OLD.intervention_note) THEN
    RAISE EXCEPTION 'the intervention time is marked once' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION edge_diagnostic_sessions_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION edge_diagnostic_sessions_guard() TO tropos_app, tropos_system;
CREATE TRIGGER edge_diagnostic_sessions_guard BEFORE INSERT OR UPDATE OR DELETE ON edge_diagnostic_sessions FOR EACH ROW EXECUTE FUNCTION edge_diagnostic_sessions_guard();

-- A visit is not submitted (online or through offline sync) while one of its sessions is still open: the window must be
-- closed before the record goes to review. (Cancelling ends an open session in the same transaction, in the API.)
CREATE FUNCTION service_visits_open_session_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.state IN ('submitted', 'cancelled') AND OLD.state IS DISTINCT FROM NEW.state
     AND EXISTS (SELECT 1 FROM edge_diagnostic_sessions s WHERE s.visit_id = NEW.id AND s.ended_at IS NULL) THEN
    RAISE EXCEPTION 'end the diagnostic session before the visit is %', NEW.state USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION service_visits_open_session_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION service_visits_open_session_guard() TO tropos_app, tropos_system;
CREATE TRIGGER service_visits_open_session_guard BEFORE UPDATE ON service_visits FOR EACH ROW EXECUTE FUNCTION service_visits_open_session_guard();

ALTER TABLE edge_diagnostic_sessions ENABLE ROW LEVEL SECURITY;
-- The owner organisation, the performing provider, and delegated installations (as for other Field records).
CREATE POLICY edge_diagnostic_sessions_access ON edge_diagnostic_sessions
  USING (tropos_visible(tenant_id) OR tropos_visible(actor_tenant_id) OR tropos_delegated(energy_site_id))
  WITH CHECK (tropos_visible(tenant_id) OR tropos_delegated(energy_site_id));
CREATE POLICY system_access ON edge_diagnostic_sessions AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON edge_diagnostic_sessions TO tropos_app;
REVOKE DELETE ON edge_diagnostic_sessions FROM tropos_app, tropos_system;

-- ── Controlled diagnostic report (one per visit) ──
-- A new report kind in the existing controlled lifecycle (0064): drafted by the owner organisation's report staff from a
-- VERIFIED or CLOSED visit; submitted, approved by a different person and issued by people, as every controlled report.
ALTER TABLE energy_reports ADD COLUMN service_visit_id TEXT REFERENCES service_visits(id);
DO $$ DECLARE c RECORD; BEGIN
  FOR c IN SELECT conname FROM pg_constraint WHERE conrelid = 'energy_reports'::regclass AND contype = 'c' AND pg_get_constraintdef(oid) LIKE '%commissioning%' LOOP
    EXECUTE format('ALTER TABLE energy_reports DROP CONSTRAINT %I', c.conname);
  END LOOP;
END $$;
ALTER TABLE energy_reports
  ADD CONSTRAINT energy_reports_kind_check CHECK (kind IN ('performance', 'annual', 'maintenance', 'inspection', 'commissioning', 'diagnostic')),
  ADD CONSTRAINT energy_reports_subject CHECK ((kind = 'commissioning') = (num_nonnulls(commissioning_record_id, legacy_attestation_id) = 1) AND (kind = 'diagnostic') = (service_visit_id IS NOT NULL)),
  ADD CONSTRAINT energy_reports_period CHECK (kind IN ('commissioning', 'diagnostic') OR (period_from IS NOT NULL AND period_to IS NOT NULL AND period_to > period_from));
CREATE UNIQUE INDEX energy_reports_one_per_visit ON energy_reports (service_visit_id) WHERE service_visit_id IS NOT NULL;
ALTER TABLE report_acknowledgements DROP CONSTRAINT IF EXISTS report_acknowledgements_kind_check;
ALTER TABLE report_acknowledgements ADD CONSTRAINT report_acknowledgements_kind_check CHECK (kind IN ('performance', 'annual', 'maintenance', 'inspection', 'commissioning', 'diagnostic'));

CREATE FUNCTION energy_reports_visit_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.service_visit_id IS DISTINCT FROM OLD.service_visit_id THEN
    RAISE EXCEPTION 'a report''s visit cannot change' USING ERRCODE = 'check_violation';
  END IF;
  IF TG_OP = 'INSERT' AND NEW.service_visit_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM service_visits v WHERE v.id = NEW.service_visit_id
      AND v.tenant_id = NEW.tenant_id AND v.energy_site_id = NEW.energy_site_id AND v.state IN ('verified', 'closed')) THEN
    RAISE EXCEPTION 'a diagnostic report is prepared from a verified or closed visit at this installation' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION energy_reports_visit_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION energy_reports_visit_guard() TO tropos_app, tropos_system;
CREATE TRIGGER energy_reports_visit_guard BEFORE INSERT OR UPDATE ON energy_reports FOR EACH ROW EXECUTE FUNCTION energy_reports_visit_guard();

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0081_edge_diagnostic_sessions.sql', '0080_edge_gateways.sql', 'additive',
   'additive: one new table with its guard, and a new report kind with a nullable column; an earlier build lists a diagnostic report under an unknown kind but cannot create one');

COMMENT ON TABLE edge_diagnostic_sessions IS 'C.9EF: an Edge gateway''s existing read-only telemetry viewed inside a Field visit for a bounded window, with one optional intervention mark for a descriptive before/after comparison. Never a command path, a diagnosis or an acceptance result.';
