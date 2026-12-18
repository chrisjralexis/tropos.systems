-- Phase C.9.4.5 (B21, OPS-C93-01): persisted, versioned ADVISORY fleet charging plans.
--
-- A plan is a snapshot of the advisory schedule at the moment a fleet manager saves it: for each vehicle, the
-- assignment and departure context, the battery reading it was based on (or none), the energy needed, the charging
-- window and the reason. A person accepts or rejects a plan; revising it creates a new version and supersedes the
-- previous one. History is kept (no deletes). A plan NEVER controls a charger: controls_chargers is fixed to false,
-- and nothing in Tropos reads an accepted plan to send charger commands. Drivers or depot staff start charging.
CREATE TABLE fleet_plans (
  id                TEXT PRIMARY KEY CHECK (id ~ '^fpl_[A-Za-z0-9_-]+$'),
  tenant_id         TEXT NOT NULL REFERENCES tenants(id),
  plan_group_id     TEXT NOT NULL,                          -- the id of version 1; all versions share it
  version           INTEGER NOT NULL CHECK (version >= 1),
  previous_plan_id  TEXT REFERENCES fleet_plans(id),
  title             TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 120),
  status            TEXT NOT NULL CHECK (status IN ('proposed', 'accepted', 'rejected', 'superseded')),
  note              TEXT CHECK (note IS NULL OR length(note) <= 1000),
  methodology       TEXT NOT NULL,
  peak_window_local TEXT NOT NULL,
  generated_at      TIMESTAMPTZ NOT NULL,                   -- when the schedule it captures was calculated
  created_by        TEXT NOT NULL REFERENCES users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by        TEXT REFERENCES users(id),
  decided_at        TIMESTAMPTZ,
  decision_note     TEXT CHECK (decision_note IS NULL OR length(decision_note) <= 1000),
  controls_chargers BOOLEAN NOT NULL DEFAULT false CHECK (controls_chargers = false),
  UNIQUE (plan_group_id, version),
  CHECK ((status IN ('accepted', 'rejected')) = (decided_by IS NOT NULL AND decided_at IS NOT NULL) OR status = 'superseded'),
  CHECK (version = 1 OR previous_plan_id IS NOT NULL)
);
CREATE INDEX fleet_plans_tenant ON fleet_plans (tenant_id, created_at DESC);
-- At most one live (proposed or accepted) version per plan.
CREATE UNIQUE INDEX fleet_plans_one_current ON fleet_plans (plan_group_id) WHERE status IN ('proposed', 'accepted');

CREATE TABLE fleet_plan_items (
  plan_id            TEXT NOT NULL REFERENCES fleet_plans(id),
  tenant_id          TEXT NOT NULL REFERENCES tenants(id),
  vehicle_id         TEXT NOT NULL REFERENCES vehicles(id),
  vehicle_label      TEXT NOT NULL,
  driver_user_id     TEXT REFERENCES users(id),
  depot              TEXT,
  departure_at       TIMESTAMPTZ,
  required_soc_pct   NUMERIC(5,2),
  soc_pct            NUMERIC(5,2),                          -- NULL = no battery reading (never guessed)
  soc_freshness      TEXT,
  battery_kwh        NUMERIC(8,2),
  energy_needed_kwh  NUMERIC(8,2),
  charger_kw         NUMERIC(8,2) NOT NULL,
  kw_source          TEXT NOT NULL,
  window_start       TIMESTAMPTZ,
  window_end         TIMESTAMPTZ,
  advisory_status    TEXT NOT NULL,
  reason             TEXT NOT NULL,
  priority           SMALLINT NOT NULL DEFAULT 3 CHECK (priority BETWEEN 1 AND 5),
  PRIMARY KEY (plan_id, vehicle_id),
  CHECK (window_start IS NULL OR window_end > window_start)
);

ALTER TABLE fleet_plans ENABLE ROW LEVEL SECURITY;
CREATE POLICY fleet_plans_tenant ON fleet_plans USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
ALTER TABLE fleet_plan_items ENABLE ROW LEVEL SECURITY;
CREATE POLICY fleet_plan_items_tenant ON fleet_plan_items USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
-- History is kept: the application may add and update plans, never delete them.
GRANT SELECT, INSERT, UPDATE ON fleet_plans, fleet_plan_items TO tropos_app;
REVOKE DELETE ON fleet_plans, fleet_plan_items FROM tropos_app;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0056_fleet_advisory_plans.sql', '0053_schema_compatibility.sql', 'additive', 'new tables only; older builds never read them');

COMMENT ON TABLE fleet_plans IS 'C.9.4.5: versioned advisory fleet charging plans; a person acts on them; never controls chargers.';
