-- Tropos Edge C.9E.1 (ADR-0010; docs/98 §4). Allocation block 0080–0089.
--
-- Machine identity: an administrator creates a pending gateway for ONE organisation and installation and issues a
-- single-use enrolment code (stored hashed, 24 h by default). The gateway enrols with an Ed25519 public key; nothing
-- is accepted from it until an administrator approves that key (comparing its fingerprint). Every gateway request is
-- signed; scope (organisation, installation, equipment) comes from these records, never from the payload.
--
-- Read-only acquisition: profiles may only name read function codes (3, 4); there is no command table and no command
-- channel. Telemetry is stored as provenance-tagged observations (one row per equipment, parameter and instant), so a
-- duplicated or out-of-order batch never counts twice. Energy is derived between real counter readings at read time;
-- nothing is written into energy_intervals by Edge in C.9E.1 (source precedence decides that later).

-- ── Profiles: versioned reference data (no tenant) ──
CREATE TABLE edge_profiles (
  key              TEXT NOT NULL CHECK (key ~ '^[a-z][a-z0-9_.-]{1,63}$'),
  version          INT NOT NULL CHECK (version > 0),
  manufacturer     TEXT NOT NULL,
  model            TEXT NOT NULL,
  firmware         TEXT,
  verification     TEXT NOT NULL CHECK (verification IN ('synthetic', 'documentation_reviewed', 'bench_tested', 'field_validated', 'approved_commercial')),
  source_document  TEXT NOT NULL,
  min_poll_seconds INT NOT NULL CHECK (min_poll_seconds >= 1),
  definition       JSONB NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (key, version),
  -- Read-only by construction: every parameter uses function code 3 or 4.
  CHECK (jsonb_typeof(definition->'parameters') = 'array' AND NOT jsonb_path_exists(definition, '$.parameters[*] ? (@.functionCode != 3 && @.functionCode != 4)'))
);
CREATE FUNCTION edge_profiles_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'edge profiles are immutable; publish a new version' USING ERRCODE = 'insufficient_privilege';
END $$;
GRANT EXECUTE ON FUNCTION edge_profiles_immutable() TO tropos_app, tropos_system;
CREATE TRIGGER edge_profiles_immutable BEFORE UPDATE OR DELETE ON edge_profiles FOR EACH ROW EXECUTE FUNCTION edge_profiles_immutable();
GRANT SELECT ON edge_profiles TO tropos_app;

-- The simulator's profile only. It describes the synthetic simulator in services/edge-agent, NOT any real equipment.
INSERT INTO edge_profiles (key, version, manufacturer, model, firmware, verification, source_document, min_poll_seconds, definition) VALUES
  ('synthetic.inverter', 1, 'SYNTHETIC', 'Tropos Edge simulator inverter', NULL, 'synthetic',
   'services/edge-agent/src/simulator.ts (synthetic register map; describes no real product)', 5,
   '{"parameters": [
      {"name": "ac_active_power", "unit": "kW", "kind": "instantaneous", "functionCode": 3, "register": 0, "type": "int32", "scale": 0.001, "wordOrder": "big", "invalidRaw": [2147483647]},
      {"name": "ac_energy_total_kwh", "unit": "kWh", "kind": "cumulative", "functionCode": 3, "register": 2, "type": "uint32", "scale": 0.1, "wordOrder": "big", "invalidRaw": [4294967295]},
      {"name": "inverter_temperature", "unit": "°C", "kind": "instantaneous", "functionCode": 3, "register": 4, "type": "int16", "scale": 0.1, "wordOrder": "big", "invalidRaw": [32767]},
      {"name": "device_status", "unit": "code", "kind": "state", "functionCode": 3, "register": 5, "type": "uint16", "scale": 1, "wordOrder": "big", "invalidRaw": []}
   ]}'::jsonb);

-- ── Gateways ──
CREATE TABLE edge_gateways (
  id              TEXT PRIMARY KEY CHECK (id ~ '^egw_[a-z0-9]{8,40}$'),
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id  TEXT NOT NULL REFERENCES energy_sites(id),
  name            TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 120),
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'awaiting_approval', 'active', 'revoked', 'decommissioned')),
  config_revision INT NOT NULL DEFAULT 1,
  poll_seconds    INT NOT NULL DEFAULT 60 CHECK (poll_seconds BETWEEN 5 AND 3600),
  agent_version   TEXT,
  hardware        TEXT,
  last_seen_at    TIMESTAMPTZ,
  last_health     JSONB,
  created_by      TEXT NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL,
  approved_by     TEXT REFERENCES users(id),
  approved_at     TIMESTAMPTZ,
  revoked_by      TEXT REFERENCES users(id),
  revoked_at      TIMESTAMPTZ,
  revoke_reason   TEXT,
  CHECK (status <> 'active' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL)),
  CHECK (status NOT IN ('revoked', 'decommissioned') OR (revoked_by IS NOT NULL AND revoked_at IS NOT NULL AND length(btrim(coalesce(revoke_reason, ''))) >= 5))
);
CREATE INDEX edge_gateways_site ON edge_gateways (tenant_id, energy_site_id);
CREATE FUNCTION edge_gateways_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'gateways are never deleted (decommission instead)' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NOT EXISTS (SELECT 1 FROM energy_sites e WHERE e.id = NEW.energy_site_id AND e.tenant_id = NEW.tenant_id) THEN
      RAISE EXCEPTION 'the installation does not belong to the organisation' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.status <> 'pending' THEN RAISE EXCEPTION 'a gateway starts pending' USING ERRCODE = 'check_violation'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.tenant_id, NEW.energy_site_id, NEW.created_by, NEW.created_at) IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.energy_site_id, OLD.created_by, OLD.created_at) THEN
    RAISE EXCEPTION 'a gateway''s organisation and installation cannot change (create a replacement)' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.status IN ('revoked', 'decommissioned') AND NEW.status <> OLD.status THEN
    RAISE EXCEPTION 'a % gateway stays %', OLD.status, OLD.status USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.status <> OLD.status AND NOT (
       (OLD.status = 'pending' AND NEW.status IN ('awaiting_approval', 'revoked', 'decommissioned'))
    OR (OLD.status = 'awaiting_approval' AND NEW.status IN ('active', 'pending', 'revoked', 'decommissioned'))
    OR (OLD.status = 'active' AND NEW.status IN ('awaiting_approval', 'revoked', 'decommissioned'))) THEN
    RAISE EXCEPTION 'gateway transition % → % is not allowed', OLD.status, NEW.status USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION edge_gateways_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION edge_gateways_guard() TO tropos_app, tropos_system;
CREATE TRIGGER edge_gateways_guard BEFORE INSERT OR UPDATE OR DELETE ON edge_gateways FOR EACH ROW EXECUTE FUNCTION edge_gateways_guard();

-- ── Enrolment codes (hashed, single use, expiring) ──
CREATE TABLE edge_enrolments (
  id          TEXT PRIMARY KEY,
  gateway_id  TEXT NOT NULL REFERENCES edge_gateways(id),
  tenant_id   TEXT NOT NULL REFERENCES tenants(id),
  code_hash   TEXT NOT NULL UNIQUE CHECK (code_hash ~ '^[0-9a-f]{64}$'),
  expires_at  TIMESTAMPTZ NOT NULL,
  created_by  TEXT NOT NULL REFERENCES users(id),
  created_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  withdrawn_at TIMESTAMPTZ,
  CHECK (expires_at > created_at AND expires_at <= created_at + interval '7 days')
);
CREATE INDEX edge_enrolments_gateway ON edge_enrolments (gateway_id);

-- ── Gateway keys (Ed25519 public keys; at most one approved per gateway) ──
CREATE TABLE edge_gateway_keys (
  id           TEXT PRIMARY KEY,
  gateway_id   TEXT NOT NULL REFERENCES edge_gateways(id),
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  public_key   TEXT NOT NULL CHECK (public_key ~ '^[A-Za-z0-9+/=]{40,200}$'),  -- SPKI DER, base64
  fingerprint  TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'revoked', 'superseded')),
  submitted_at TIMESTAMPTZ NOT NULL,
  decided_by   TEXT REFERENCES users(id),
  decided_at   TIMESTAMPTZ,
  CHECK (status = 'pending' OR (decided_at IS NOT NULL))
);
CREATE UNIQUE INDEX edge_gateway_keys_one_approved ON edge_gateway_keys (gateway_id) WHERE status = 'approved';
CREATE UNIQUE INDEX edge_gateway_keys_one_pending ON edge_gateway_keys (gateway_id) WHERE status = 'pending';

-- ── Nonces of signed requests (replay protection; system path only) ──
CREATE TABLE edge_request_nonces (
  gateway_id TEXT NOT NULL REFERENCES edge_gateways(id),
  nonce      TEXT NOT NULL CHECK (nonce ~ '^[A-Za-z0-9_-]{16,64}$'),
  seen_at    TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (gateway_id, nonce)
);
CREATE INDEX edge_request_nonces_seen ON edge_request_nonces (seen_at);

-- ── Equipment mappings: which registered device this gateway reads, with which profile ──
CREATE TABLE edge_equipment_mappings (
  id              TEXT PRIMARY KEY,
  gateway_id      TEXT NOT NULL REFERENCES edge_gateways(id),
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id  TEXT NOT NULL REFERENCES energy_sites(id),
  device_id       TEXT NOT NULL REFERENCES energy_devices(id),
  profile_key     TEXT NOT NULL,
  profile_version INT NOT NULL,
  host            TEXT NOT NULL CHECK (host ~ '^[A-Za-z0-9.-]{1,253}$'),  -- address on the gateway's own local network
  port            INT NOT NULL CHECK (port BETWEEN 1 AND 65535),
  unit_id         INT NOT NULL CHECK (unit_id BETWEEN 0 AND 255),
  created_by      TEXT NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL,
  removed_by      TEXT REFERENCES users(id),
  removed_at      TIMESTAMPTZ,
  FOREIGN KEY (profile_key, profile_version) REFERENCES edge_profiles (key, version)
);
CREATE UNIQUE INDEX edge_equipment_mappings_active ON edge_equipment_mappings (gateway_id, device_id) WHERE removed_at IS NULL;
CREATE FUNCTION edge_mappings_guard() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'mappings are removed, not deleted' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF TG_OP = 'UPDATE' AND ((NEW.id, NEW.gateway_id, NEW.tenant_id, NEW.energy_site_id, NEW.device_id, NEW.profile_key, NEW.profile_version, NEW.host, NEW.port, NEW.unit_id)
       IS DISTINCT FROM (OLD.id, OLD.gateway_id, OLD.tenant_id, OLD.energy_site_id, OLD.device_id, OLD.profile_key, OLD.profile_version, OLD.host, OLD.port, OLD.unit_id) OR OLD.removed_at IS NOT NULL) THEN
    RAISE EXCEPTION 'a mapping is replaced, not edited' USING ERRCODE = 'check_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM edge_gateways g JOIN energy_devices d ON d.id = NEW.device_id
      WHERE g.id = NEW.gateway_id AND g.tenant_id = NEW.tenant_id AND g.energy_site_id = NEW.energy_site_id AND d.energy_site_id = g.energy_site_id AND d.tenant_id = g.tenant_id) THEN
    RAISE EXCEPTION 'the equipment is not at the gateway''s installation' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION edge_mappings_guard() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION edge_mappings_guard() TO tropos_app, tropos_system;
CREATE TRIGGER edge_mappings_guard BEFORE INSERT OR UPDATE OR DELETE ON edge_equipment_mappings FOR EACH ROW EXECUTE FUNCTION edge_mappings_guard();

-- ── Batches: the durable acknowledgement and the idempotency record ──
CREATE TABLE edge_batches (
  gateway_id  TEXT NOT NULL REFERENCES edge_gateways(id),
  batch_id    TEXT NOT NULL,
  tenant_id   TEXT NOT NULL REFERENCES tenants(id),
  sequence    BIGINT NOT NULL,
  agent_version TEXT NOT NULL,
  config_revision INT NOT NULL,
  ack         JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (gateway_id, batch_id)
);

-- ── Observations: provenance-tagged readings, one per equipment, parameter and instant ──
CREATE TABLE edge_observations (
  id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id      TEXT NOT NULL REFERENCES tenants(id),
  energy_site_id TEXT NOT NULL REFERENCES energy_sites(id),
  gateway_id     TEXT NOT NULL REFERENCES edge_gateways(id),
  device_id      TEXT NOT NULL REFERENCES energy_devices(id),
  parameter      TEXT NOT NULL,
  value          NUMERIC,
  unit           TEXT NOT NULL,
  quality        TEXT NOT NULL CHECK (quality IN ('good', 'invalid', 'uncertain', 'comm_error')),
  observed_at    TIMESTAMPTZ NOT NULL,
  collected_at   TIMESTAMPTZ NOT NULL,
  received_at    TIMESTAMPTZ NOT NULL,
  stale          BOOLEAN NOT NULL DEFAULT false,
  batch_id       TEXT NOT NULL,
  profile        TEXT NOT NULL,
  raw            JSONB,
  UNIQUE (device_id, parameter, observed_at),
  CHECK (quality = 'good' OR value IS NULL OR quality = 'uncertain')
);
CREATE INDEX edge_observations_site ON edge_observations (energy_site_id, parameter, observed_at DESC);

-- ── Data loss: evictions reported by the gateway (never silent) ──
CREATE TABLE edge_data_loss (
  id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  gateway_id   TEXT NOT NULL REFERENCES edge_gateways(id),
  tenant_id    TEXT NOT NULL REFERENCES tenants(id),
  from_at      TIMESTAMPTZ NOT NULL,
  to_at        TIMESTAMPTZ NOT NULL,
  observations INT NOT NULL CHECK (observations > 0),
  reason       TEXT NOT NULL CHECK (reason IN ('queue_full', 'disk_full', 'corrupt')),
  reported_at  TIMESTAMPTZ NOT NULL,
  CHECK (to_at >= from_at)
);

-- Append-only records.
CREATE FUNCTION edge_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION '% rows are append-only', TG_TABLE_NAME USING ERRCODE = 'insufficient_privilege';
END $$;
GRANT EXECUTE ON FUNCTION edge_append_only() TO tropos_app, tropos_system;
CREATE TRIGGER edge_batches_append_only BEFORE UPDATE OR DELETE ON edge_batches FOR EACH ROW EXECUTE FUNCTION edge_append_only();
CREATE TRIGGER edge_observations_append_only BEFORE UPDATE OR DELETE ON edge_observations FOR EACH ROW EXECUTE FUNCTION edge_append_only();
CREATE TRIGGER edge_data_loss_append_only BEFORE UPDATE OR DELETE ON edge_data_loss FOR EACH ROW EXECUTE FUNCTION edge_append_only();

-- ── Row-level security ──
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['edge_gateways', 'edge_enrolments', 'edge_gateway_keys', 'edge_equipment_mappings', 'edge_batches', 'edge_observations', 'edge_data_loss'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id))', t);
    EXECUTE format('CREATE POLICY system_access ON %I AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true)', t);
  END LOOP;
END $$;
ALTER TABLE edge_request_nonces ENABLE ROW LEVEL SECURITY;
CREATE POLICY system_access ON edge_request_nonces AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
-- The request role reads gateways and their records; it never sees nonces or enrolment code hashes.
GRANT SELECT, INSERT, UPDATE ON edge_gateways, edge_gateway_keys, edge_equipment_mappings TO tropos_app;
GRANT SELECT, INSERT ON edge_batches, edge_observations, edge_data_loss TO tropos_app;
-- Enrolment codes: the request role never reads the hash (column grants only, no table-level SELECT).
REVOKE ALL ON edge_enrolments FROM tropos_app;
GRANT SELECT (id, gateway_id, tenant_id, expires_at, created_by, created_at, used_at, withdrawn_at), INSERT ON edge_enrolments TO tropos_app;
GRANT UPDATE (withdrawn_at) ON edge_enrolments TO tropos_app;
REVOKE ALL ON edge_request_nonces FROM tropos_app;
REVOKE DELETE ON edge_gateways, edge_enrolments, edge_gateway_keys, edge_equipment_mappings, edge_batches, edge_observations, edge_data_loss, edge_profiles FROM tropos_app, tropos_system;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0080_edge_gateways.sql', '0071_field_visits.sql', 'additive', 'new tables only; earlier builds never read them');

COMMENT ON TABLE edge_gateways IS 'ADR-0010 §4: one gateway, one organisation and installation; approved Ed25519 key; scope never taken from the payload.';
COMMENT ON TABLE edge_observations IS 'ADR-0010 §3, §8: provenance-tagged Edge readings; one row per equipment, parameter and instant (duplicates and out-of-order batches never double count).';
COMMENT ON TABLE edge_profiles IS 'ADR-0010 §6: versioned equipment profiles (data, not code). Read function codes only. Only a synthetic simulator profile exists in C.9E.1.';
