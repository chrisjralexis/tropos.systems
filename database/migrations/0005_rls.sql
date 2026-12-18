-- Tropos Core — 0005 row-level security (defence in depth).
--
-- The API authorises every request in application code FIRST. In addition,
-- each request transaction runs as the non-owner role `tropos_app` with:
--   app.tenant_ids = comma-separated tenant ids the caller belongs to ('*' = platform admin)
--   app.user_id    = caller user id
-- so a missing WHERE clause cannot leak another tenant's rows.

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'tropos_app') THEN
    CREATE ROLE tropos_app NOLOGIN;
  END IF;
END $$;

CREATE OR REPLACE FUNCTION tropos_visible(t TEXT) RETURNS BOOLEAN
LANGUAGE sql STABLE AS $$
  SELECT current_setting('app.tenant_ids', true) = '*'
      OR t = ANY (string_to_array(coalesce(current_setting('app.tenant_ids', true), ''), ','))
$$;

CREATE OR REPLACE FUNCTION tropos_user() RETURNS TEXT
LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('app.user_id', true), '') $$;

GRANT USAGE ON SCHEMA public TO tropos_app;
GRANT SELECT, INSERT, UPDATE ON ALL TABLES IN SCHEMA public TO tropos_app;
GRANT USAGE ON ALL SEQUENCES IN SCHEMA public TO tropos_app;
-- Audit trail is append-only for the application role.
REVOKE UPDATE, DELETE ON audit_events FROM tropos_app;
REVOKE UPDATE, DELETE ON ledger_entries FROM tropos_app;

-- Generic tenant-scoped tables.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'departments','charger_commands','payments','refunds','support_cases','vehicle_assignments',
    'portfolios','energy_sites','energy_devices','integration_connections','alarms','work_orders','documents',
    'energy_intervals','device_readings','vehicle_telemetry','session_meter_values','wallets','ledger_entries'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id))', t);
  END LOOP;
END $$;

-- Public discovery: anyone may read public sites and their chargers/connectors/tariffs.
ALTER TABLE sites ENABLE ROW LEVEL SECURITY;
CREATE POLICY sites_read ON sites FOR SELECT USING (access = 'public' OR tropos_visible(tenant_id) OR tropos_visible(host_tenant_id));
CREATE POLICY sites_write ON sites FOR ALL USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));

ALTER TABLE chargers ENABLE ROW LEVEL SECURITY;
CREATE POLICY chargers_read ON chargers FOR SELECT USING (
  tropos_visible(tenant_id) OR EXISTS (SELECT 1 FROM sites s WHERE s.id = site_id AND (s.access = 'public' OR tropos_visible(s.host_tenant_id))));
CREATE POLICY chargers_write ON chargers FOR ALL USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));

ALTER TABLE connectors ENABLE ROW LEVEL SECURITY;
CREATE POLICY connectors_read ON connectors FOR SELECT USING (
  tropos_visible(tenant_id) OR EXISTS (SELECT 1 FROM chargers c JOIN sites s ON s.id = c.site_id WHERE c.id = charger_id AND (s.access = 'public' OR tropos_visible(s.host_tenant_id))));
-- Status changes come from the charging adapter, which runs in the operator's tenant context.
CREATE POLICY connectors_write ON connectors FOR ALL USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));

ALTER TABLE tariff_versions ENABLE ROW LEVEL SECURITY;
CREATE POLICY tariffs_read ON tariff_versions FOR SELECT USING (
  tropos_visible(tenant_id) OR EXISTS (SELECT 1 FROM sites s WHERE s.id = site_id AND s.access = 'public'));
CREATE POLICY tariffs_write ON tariff_versions FOR INSERT WITH CHECK (tropos_visible(tenant_id));

-- Sessions: operator tenant, payer tenant, or the driver themself.
ALTER TABLE charging_sessions ENABLE ROW LEVEL SECURITY;
CREATE POLICY sessions_access ON charging_sessions USING (
  tropos_visible(tenant_id) OR tropos_visible(driver_tenant_id) OR user_id = tropos_user()
  OR EXISTS (SELECT 1 FROM sites s WHERE s.id = site_id AND tropos_visible(s.host_tenant_id)))
  WITH CHECK (tropos_visible(tenant_id) OR user_id = tropos_user());

-- Vehicles: owning tenant (fleet) or owner; assignment visibility handled in API.
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
CREATE POLICY vehicles_access ON vehicles USING (tropos_visible(tenant_id) OR owner_user_id = tropos_user()
  OR EXISTS (SELECT 1 FROM vehicle_assignments a WHERE a.vehicle_id = id AND a.user_id = tropos_user() AND (a.valid_to IS NULL OR a.valid_to > now())));

ALTER TABLE consents ENABLE ROW LEVEL SECURITY;
CREATE POLICY consents_access ON consents USING (subject_user_id = tropos_user() OR tropos_visible(tenant_id))
  WITH CHECK (subject_user_id = tropos_user());

ALTER TABLE audit_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_read ON audit_events FOR SELECT USING (tropos_visible(tenant_id));
CREATE POLICY audit_insert ON audit_events FOR INSERT WITH CHECK (true);

ALTER TABLE idempotency_keys ENABLE ROW LEVEL SECURITY;
CREATE POLICY idem_access ON idempotency_keys USING (user_id = tropos_user()) WITH CHECK (user_id = tropos_user());

-- Identity tables are read through the API's privileged auth path only.
REVOKE ALL ON tenants, users, memberships FROM tropos_app;
GRANT SELECT ON tenants TO tropos_app;
