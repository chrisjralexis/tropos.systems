-- Energy: closing a facility for good (B25) and accepting equipment that replaced other equipment (B39).
-- Block 0090–0099, shared maintenance (docs/98 §1).
--
-- Nothing is deleted. A closed facility keeps its readings, work, documents and reports; it takes no new ones, and it leaves the
-- portfolio's figures. Both workflows need a reason or a checklist, a date, and two different people. The technical criteria are the
-- commissioning engineer's: Tropos records results and dates, it does not judge them.

-- ── B25: closing and reopening ──────────────────────────────────────────────────────────────────────────────────────
ALTER TABLE energy_sites ADD COLUMN closed_on DATE;
COMMENT ON COLUMN energy_sites.closed_on IS 'B25: last day of operation. Set and cleared only by an approved energy_site_closures row.';

CREATE TABLE energy_site_closures (
  id                    TEXT PRIMARY KEY CHECK (id ~ '^esc_[A-Za-z0-9_-]+$'),
  tenant_id             TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id        TEXT NOT NULL REFERENCES energy_sites(id),
  kind                  TEXT NOT NULL CHECK (kind IN ('close', 'reopen')),
  closed_on             DATE NOT NULL,           -- close: the last day of operation asked for; reopen: the date that is taken back
  reason                TEXT NOT NULL CHECK (length(reason) BETWEEN 20 AND 2000),
  evidence_document_id  TEXT REFERENCES documents(id),
  status                TEXT NOT NULL CHECK (status IN ('requested', 'applied', 'rejected', 'withdrawn')),
  requested_by          TEXT NOT NULL REFERENCES users(id),
  requested_at          TIMESTAMPTZ NOT NULL,
  decided_by            TEXT REFERENCES users(id),
  decided_at            TIMESTAMPTZ,
  decision_note         TEXT CHECK (decision_note IS NULL OR length(decision_note) <= 2000),
  applied_txid          BIGINT,
  CHECK ((status = 'requested') = (decided_by IS NULL AND decided_at IS NULL)),
  CHECK (status NOT IN ('applied', 'rejected') OR decided_by <> requested_by),
  CHECK (status <> 'withdrawn' OR decided_by = requested_by),
  CHECK ((status = 'applied') = (applied_txid IS NOT NULL))
);
CREATE UNIQUE INDEX energy_site_closures_one_open ON energy_site_closures (energy_site_id) WHERE status = 'requested';
CREATE INDEX energy_site_closures_site ON energy_site_closures (energy_site_id, requested_at DESC);
ALTER TABLE energy_site_closures ENABLE ROW LEVEL SECURITY;
CREATE POLICY energy_site_closures_tenant ON energy_site_closures USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
CREATE POLICY system_access ON energy_site_closures AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON energy_site_closures TO tropos_app;
REVOKE DELETE ON energy_site_closures FROM tropos_app, tropos_system;
COMMENT ON TABLE energy_site_closures IS 'B25: two-person decision to close a facility or to take a closing back. A decided row is final.';

CREATE FUNCTION energy_site_closures_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'requested' THEN RAISE EXCEPTION 'a closing is created as a request' USING ERRCODE = '23514'; END IF;
    RETURN NEW;
  END IF;
  IF OLD.status <> 'requested' THEN RAISE EXCEPTION 'this request has been decided and is final' USING ERRCODE = '23514'; END IF;
  IF (NEW.id, NEW.tenant_id, NEW.energy_site_id, NEW.kind, NEW.closed_on, NEW.reason, NEW.evidence_document_id, NEW.requested_by, NEW.requested_at)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.energy_site_id, OLD.kind, OLD.closed_on, OLD.reason, OLD.evidence_document_id, OLD.requested_by, OLD.requested_at) THEN
    RAISE EXCEPTION 'the request itself cannot be edited' USING ERRCODE = '23514';
  END IF;
  IF NEW.status = 'applied' AND NEW.applied_txid <> txid_current() THEN RAISE EXCEPTION 'applied_txid must be the applying transaction' USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_site_closures_guard BEFORE INSERT OR UPDATE ON energy_site_closures FOR EACH ROW EXECUTE FUNCTION energy_site_closures_guard();

-- The date on the facility follows a decision made in the same transaction, whoever writes it.
CREATE FUNCTION energy_sites_closed_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (TG_OP = 'INSERT' AND NEW.closed_on IS NULL) OR (TG_OP = 'UPDATE' AND NEW.closed_on IS NOT DISTINCT FROM OLD.closed_on) THEN RETURN NEW; END IF;
  IF TG_OP = 'UPDATE' AND EXISTS (SELECT 1 FROM energy_site_closures k WHERE k.energy_site_id = NEW.id AND k.status = 'applied' AND k.applied_txid = txid_current()
       AND ((k.kind = 'close' AND OLD.closed_on IS NULL AND k.closed_on = NEW.closed_on) OR (k.kind = 'reopen' AND NEW.closed_on IS NULL AND k.closed_on = OLD.closed_on))) THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'energy site %: closing and reopening need an approved request', NEW.id USING ERRCODE = '23514';
END $$;
CREATE TRIGGER energy_sites_closed_guard BEFORE INSERT OR UPDATE ON energy_sites FOR EACH ROW EXECUTE FUNCTION energy_sites_closed_guard();

-- A closed facility takes no new work, equipment or gateway, from any writer (people, the worker, a later screen).
-- SQLSTATE TR001 is Tropos's own: the API answers it with 409 and this text.
CREATE FUNCTION energy_site_must_be_open() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d DATE;
BEGIN
  IF NEW.energy_site_id IS NULL THEN RETURN NEW; END IF;
  SELECT closed_on INTO d FROM energy_sites WHERE id = NEW.energy_site_id FOR SHARE; -- waits for a closing that is being decided
  IF d IS NOT NULL THEN RAISE EXCEPTION 'This facility was closed on %. It takes no new work, equipment or data.', d USING ERRCODE = 'TR001'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_site_must_be_open BEFORE INSERT ON work_orders       FOR EACH ROW EXECUTE FUNCTION energy_site_must_be_open();
CREATE TRIGGER energy_site_must_be_open BEFORE INSERT ON maintenance_plans FOR EACH ROW EXECUTE FUNCTION energy_site_must_be_open();
CREATE TRIGGER energy_site_must_be_open BEFORE INSERT ON energy_devices    FOR EACH ROW EXECUTE FUNCTION energy_site_must_be_open();
CREATE TRIGGER energy_site_must_be_open BEFORE INSERT ON inspections       FOR EACH ROW EXECUTE FUNCTION energy_site_must_be_open();
CREATE TRIGGER energy_site_must_be_open BEFORE INSERT ON service_visits    FOR EACH ROW EXECUTE FUNCTION energy_site_must_be_open();
CREATE TRIGGER energy_site_must_be_open BEFORE INSERT ON edge_gateways     FOR EACH ROW EXECUTE FUNCTION energy_site_must_be_open();

-- Readings: late ones from before the closing still belong to the history; later ones are refused. Once per statement, not per row.
CREATE FUNCTION energy_intervals_not_after_closing() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE d DATE;
BEGIN
  SELECT s.closed_on INTO d FROM added a JOIN energy_sites s ON s.id = a.energy_site_id
    WHERE s.closed_on IS NOT NULL AND a.interval_start >= ((s.closed_on + 1)::timestamp AT TIME ZONE coalesce(s.timezone, 'UTC')) LIMIT 1;
  IF d IS NOT NULL THEN RAISE EXCEPTION 'This facility was closed on %. Readings after that day are not accepted.', d USING ERRCODE = 'TR001'; END IF;
  RETURN NULL;
END $$;
CREATE TRIGGER energy_intervals_not_after_closing AFTER INSERT ON energy_intervals REFERENCING NEW TABLE AS added
  FOR EACH STATEMENT EXECUTE FUNCTION energy_intervals_not_after_closing();

-- ── B39: acceptance of replacement equipment ────────────────────────────────────────────────────────────────────────
-- A record of its own. The commissioning of the facility, its date and its records are not touched by it.
CREATE TABLE energy_recommissioning_records (
  id                  TEXT PRIMARY KEY CHECK (id ~ '^erc_[A-Za-z0-9_-]+$'),
  tenant_id           TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id      TEXT NOT NULL REFERENCES energy_sites(id),
  device_id           TEXT NOT NULL REFERENCES energy_devices(id),   -- the equipment that is accepted
  replaced_device_id  TEXT NOT NULL REFERENCES energy_devices(id),   -- the equipment it took the place of
  status              TEXT NOT NULL CHECK (status IN ('draft', 'submitted', 'accepted', 'rejected')),
  checklist           JSONB NOT NULL,
  standard_reference  TEXT NOT NULL,
  prepared_by         TEXT NOT NULL REFERENCES users(id),
  prepared_at         TIMESTAMPTZ NOT NULL,
  submitted_at        TIMESTAMPTZ,
  decided_by          TEXT REFERENCES users(id),
  decided_at          TIMESTAMPTZ,
  decision_note       TEXT CHECK (decision_note IS NULL OR length(decision_note) <= 2000),
  accepted_on         DATE,
  CHECK (device_id <> replaced_device_id),
  CHECK (decided_by IS NULL OR decided_by <> prepared_by),
  CHECK ((status IN ('accepted', 'rejected')) = (decided_by IS NOT NULL AND decided_at IS NOT NULL)),
  CHECK (status = 'draft' OR submitted_at IS NOT NULL),
  CHECK ((status = 'accepted') = (accepted_on IS NOT NULL))
);
CREATE UNIQUE INDEX energy_recommissioning_one_open ON energy_recommissioning_records (device_id) WHERE status IN ('draft', 'submitted');
CREATE UNIQUE INDEX energy_recommissioning_one_accepted ON energy_recommissioning_records (device_id) WHERE status = 'accepted';
CREATE INDEX energy_recommissioning_site ON energy_recommissioning_records (energy_site_id, prepared_at DESC);
ALTER TABLE energy_recommissioning_records ENABLE ROW LEVEL SECURITY;
CREATE POLICY energy_recommissioning_tenant ON energy_recommissioning_records USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
CREATE POLICY system_access ON energy_recommissioning_records AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON energy_recommissioning_records TO tropos_app;
REVOKE DELETE ON energy_recommissioning_records FROM tropos_app, tropos_system;
COMMENT ON TABLE energy_recommissioning_records IS 'B39: checklist and two-person acceptance of equipment that replaced other equipment. Separate from the commissioning of the facility.';

CREATE FUNCTION energy_recommissioning_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE problem TEXT;
BEGIN
  IF TG_OP = 'INSERT' THEN
    IF NEW.status <> 'draft' THEN RAISE EXCEPTION 'a record begins as a draft' USING ERRCODE = '23514'; END IF;
    IF NOT EXISTS (SELECT 1 FROM energy_devices o JOIN energy_devices n ON n.id = NEW.device_id WHERE o.id = NEW.replaced_device_id AND o.replaced_by = n.id
         AND o.energy_site_id = NEW.energy_site_id AND n.energy_site_id = NEW.energy_site_id AND n.tenant_id = NEW.tenant_id) THEN
      RAISE EXCEPTION 'this equipment is not recorded as the replacement of the other' USING ERRCODE = '23514';
    END IF;
  ELSE
    IF OLD.status IN ('accepted', 'rejected') THEN RAISE EXCEPTION 'a decided record is final' USING ERRCODE = '23514'; END IF;
    IF (NEW.id, NEW.tenant_id, NEW.energy_site_id, NEW.device_id, NEW.replaced_device_id, NEW.prepared_by, NEW.prepared_at)
       IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.energy_site_id, OLD.device_id, OLD.replaced_device_id, OLD.prepared_by, OLD.prepared_at) THEN
      RAISE EXCEPTION 'what a record is about cannot be changed' USING ERRCODE = '23514';
    END IF;
    IF OLD.status = 'submitted' AND NEW.checklist IS DISTINCT FROM OLD.checklist THEN RAISE EXCEPTION 'a submitted checklist cannot be changed' USING ERRCODE = '23514'; END IF;
    IF NEW.status <> OLD.status AND NOT ((OLD.status = 'draft' AND NEW.status = 'submitted') OR (OLD.status = 'submitted' AND NEW.status IN ('accepted', 'rejected'))) THEN
      RAISE EXCEPTION 'a % record cannot become %', OLD.status, NEW.status USING ERRCODE = '23514';
    END IF;
  END IF;
  IF NEW.status IN ('submitted', 'accepted') THEN
    problem := coalesce(energy_commissioning_checklist_problem(NEW.checklist, NEW.status = 'accepted'), energy_commissioning_evidence_problem(NEW.tenant_id, NEW.energy_site_id, NEW.checklist, true));
  ELSE
    problem := energy_commissioning_evidence_problem(NEW.tenant_id, NEW.energy_site_id, NEW.checklist, false);
  END IF;
  IF problem IS NOT NULL THEN RAISE EXCEPTION '%', problem USING ERRCODE = '23514'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER energy_recommissioning_guard BEFORE INSERT OR UPDATE ON energy_recommissioning_records FOR EACH ROW EXECUTE FUNCTION energy_recommissioning_guard();

-- Evidence of either workflow is kept, by the same rule as evidence of a commissioning (0064).
CREATE FUNCTION documents_lifecycle_evidence_guard() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE held TEXT;
BEGIN
  IF TG_OP = 'UPDATE' AND NOT ((OLD.deleted_at IS NULL AND NEW.deleted_at IS NOT NULL)
       OR (NEW.owner_type, NEW.owner_id, NEW.tenant_id, NEW.storage_ref) IS DISTINCT FROM (OLD.owner_type, OLD.owner_id, OLD.tenant_id, OLD.storage_ref)) THEN RETURN NEW; END IF;
  IF coalesce(current_setting('tropos.evidence_disposal', true), '') = OLD.id THEN RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END; END IF;
  SELECT r.id INTO held FROM energy_recommissioning_records r WHERE r.tenant_id = OLD.tenant_id AND r.status IN ('submitted', 'accepted')
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(r.checklist) e WHERE e->>'evidenceDocumentId' = OLD.id) LIMIT 1;
  IF held IS NULL THEN SELECT k.id INTO held FROM energy_site_closures k WHERE k.evidence_document_id = OLD.id AND k.status IN ('requested', 'applied') LIMIT 1; END IF;
  IF held IS NOT NULL THEN RAISE EXCEPTION 'document % is evidence of % and is kept', OLD.id, held USING ERRCODE = '23514'; END IF;
  RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
END $$;
CREATE TRIGGER documents_lifecycle_evidence_guard BEFORE UPDATE OR DELETE ON documents FOR EACH ROW EXECUTE FUNCTION documents_lifecycle_evidence_guard();

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0093_energy_site_closing_and_recommissioning.sql', '0080_edge_gateways.sql', 'additive', 'additive: two tables and one nullable column that earlier builds neither read nor write. Only the new build can close a facility; for a closed one an earlier build gets an error instead of new work, and shows it as operating');
