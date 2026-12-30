-- Stage 2 (ADR-0013): what the readings showed when a job was ordered because of them.
--
-- A work order said what to do and not why. The person on site had to ask, and afterwards nobody could compare. Here the finding is kept with the
-- order, as it was calculated at that moment by Tropos Core (never sent by a browser), without money and without a name. It is never rewritten: when
-- later readings no longer support it, that is worked out when it is read.
--
-- A service company reads it only when the person who ordered the job allowed that (provider_may_read). The rule is in the database as well: a
-- delegation in force alone does not open the row.
CREATE TABLE work_order_evidence (
  id                  TEXT PRIMARY KEY,
  tenant_id           TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id      TEXT NOT NULL REFERENCES energy_sites(id),
  work_order_id       TEXT NOT NULL UNIQUE REFERENCES work_orders(id),
  kind                TEXT NOT NULL CHECK (kind IN ('output_below_expected')),
  period_from         TIMESTAMPTZ NOT NULL,
  period_to           TIMESTAMPTZ NOT NULL,
  timezone            TEXT NOT NULL,
  finding             JSONB NOT NULL,
  methodology         TEXT NOT NULL,
  provider_may_read   BOOLEAN NOT NULL DEFAULT false,
  provider_decided_by TEXT REFERENCES users(id),
  provider_decided_at TIMESTAMPTZ,
  created_by          TEXT REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL,
  CHECK (period_to > period_from)
);
CREATE INDEX work_order_evidence_site ON work_order_evidence (energy_site_id, created_at DESC);

CREATE FUNCTION work_order_evidence_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'the evidence of a work order is never deleted' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM work_orders w WHERE w.id = NEW.work_order_id AND w.tenant_id = NEW.tenant_id AND w.energy_site_id = NEW.energy_site_id) THEN
      RAISE EXCEPTION 'the work order is not at this installation of this organisation' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.tenant_id, NEW.energy_site_id, NEW.work_order_id, NEW.kind, NEW.period_from, NEW.period_to, NEW.timezone, NEW.finding, NEW.methodology, NEW.created_by, NEW.created_at)
     IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.energy_site_id, OLD.work_order_id, OLD.kind, OLD.period_from, OLD.period_to, OLD.timezone, OLD.finding, OLD.methodology, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'a finding cannot be rewritten; only who may read it can change' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION work_order_evidence_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION work_order_evidence_guard() TO tropos_app, tropos_system;
CREATE TRIGGER work_order_evidence_guard BEFORE INSERT OR UPDATE OR DELETE ON work_order_evidence FOR EACH ROW EXECUTE FUNCTION work_order_evidence_guard();

ALTER TABLE work_order_evidence ENABLE ROW LEVEL SECURITY;
CREATE POLICY work_order_evidence_access ON work_order_evidence
  USING (tropos_visible(tenant_id) OR (provider_may_read AND tropos_delegated(energy_site_id)))
  WITH CHECK (tropos_visible(tenant_id));
CREATE POLICY system_access ON work_order_evidence AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT, UPDATE ON work_order_evidence TO tropos_app;
REVOKE DELETE ON work_order_evidence FROM tropos_app, tropos_system;
COMMENT ON TABLE work_order_evidence IS 'What the readings showed when a work order was made because of them: calculated by Tropos Core at that moment, without money or names, never rewritten.';
COMMENT ON COLUMN work_order_evidence.provider_may_read IS 'The person who ordered the job allowed a service company with a delegation in force to read the finding. Can be taken back.';

-- Tropos Field asks Tropos Intelligence with a budget of its own.
ALTER TABLE ai_budgets DROP CONSTRAINT ai_budgets_product_check;
ALTER TABLE ai_budgets ADD CONSTRAINT ai_budgets_product_check CHECK (product IN ('energy','operations','driver','transition','field','platform'));

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0098_work_order_evidence.sql', '0080_edge_gateways.sql', 'additive', 'additive: one new table an earlier build never reads, and one more product in the list of budgets. An earlier build makes work orders without a finding');
