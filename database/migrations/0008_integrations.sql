-- 0008 — Integration readiness: read-only energy vendor polling on integration_connections.
-- Credentials are NEVER stored: secret_ref names a secret (env://NAME in staging, vault://… later).
-- Rotation: the runner falls back to NAME_NEXT when NAME is rejected, and raises an alert to promote it.

ALTER TABLE integration_connections
  ADD COLUMN energy_site_id       TEXT REFERENCES energy_sites(id) ON DELETE CASCADE,
  ADD COLUMN mode                 TEXT NOT NULL DEFAULT 'simulated' CHECK (mode IN ('simulated','live_readonly')),
  ADD COLUMN enabled              BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN poll_interval_s      INT NOT NULL DEFAULT 900 CHECK (poll_interval_s >= 300),
  ADD COLUMN cursor_at            TIMESTAMPTZ,
  ADD COLUMN last_attempt_at      TIMESTAMPTZ,
  ADD COLUMN next_attempt_at      TIMESTAMPTZ,
  ADD COLUMN consecutive_failures INT NOT NULL DEFAULT 0,
  ADD COLUMN poll_state           TEXT NOT NULL DEFAULT 'pending'
    CHECK (poll_state IN ('pending','ok','stale','failing','auth_failed','rate_limited','disabled')),
  ADD COLUMN requests_day         DATE,
  ADD COLUMN requests_count       INT NOT NULL DEFAULT 0,
  ADD CONSTRAINT integration_secret_ref_shape CHECK (secret_ref IS NULL OR secret_ref ~ '^(env|vault)://[A-Za-z0-9_./-]{3,120}$');

CREATE UNIQUE INDEX integration_connections_live_source ON integration_connections (adapter, scope_ref) WHERE mode = 'live_readonly';
CREATE INDEX integration_connections_due ON integration_connections (enabled, next_attempt_at);

-- Vehicle telematics: odometer and availability channels (null = not reported; never inferred).
ALTER TABLE vehicle_telemetry
  ADD COLUMN odometer_km NUMERIC(9,1) CHECK (odometer_km IS NULL OR odometer_km >= 0),
  ADD COLUMN available   BOOLEAN,
  ADD COLUMN plugged_in  BOOLEAN;
