-- 0009 — Platform administration with least privilege and two-person approval.
--
-- Platform administrators manage the platform (organisations, accounts, health, jobs, integrations,
-- incidents, audit) but do NOT see customer data by default. Access to one organisation's data needs
-- a time-limited support-access grant, approved by a second person: another platform administrator
-- or an administrator of that organisation. Sensitive operations go through approval_requests.

ALTER TABLE tenants
  ADD COLUMN status           TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','suspended')),
  ADD COLUMN status_reason    TEXT,
  ADD COLUMN status_changed_at TIMESTAMPTZ;

CREATE TABLE approval_requests (
  id            TEXT PRIMARY KEY,
  kind          TEXT NOT NULL CHECK (kind IN ('support_access','tenant_suspend','tenant_reactivate','retention_shorten')),
  tenant_id     TEXT REFERENCES tenants(id),
  payload       JSONB NOT NULL DEFAULT '{}',
  reason        TEXT NOT NULL CHECK (length(reason) BETWEEN 10 AND 500),
  requested_by  TEXT NOT NULL REFERENCES users(id),
  requested_at  TIMESTAMPTZ NOT NULL,
  expires_at    TIMESTAMPTZ NOT NULL,
  state         TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','approved','rejected','cancelled','expired')),
  decided_by    TEXT REFERENCES users(id),
  decided_at    TIMESTAMPTZ,
  decision_note TEXT,
  CHECK (decided_by IS NULL OR decided_by <> requested_by)          -- two-person rule, enforced by the database
);
CREATE INDEX approval_requests_open ON approval_requests (state, requested_at);

CREATE TABLE support_access_grants (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  grantee_user_id TEXT NOT NULL REFERENCES users(id),
  permissions   TEXT[] NOT NULL,
  reason        TEXT NOT NULL,
  approval_id   TEXT NOT NULL REFERENCES approval_requests(id),
  starts_at     TIMESTAMPTZ NOT NULL,
  expires_at    TIMESTAMPTZ NOT NULL,
  revoked_at    TIMESTAMPTZ,
  revoked_by    TEXT REFERENCES users(id),
  CHECK (expires_at > starts_at AND expires_at <= starts_at + interval '8 hours')
);
CREATE INDEX support_access_active ON support_access_grants (grantee_user_id, expires_at) WHERE revoked_at IS NULL;

-- Operational incidents (platform-level; may reference an organisation).
CREATE TABLE incidents (
  id            TEXT PRIMARY KEY,
  severity      TEXT NOT NULL CHECK (severity IN ('S1','S2','S3','S4')),
  title         TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','mitigated','resolved')),
  tenant_id     TEXT REFERENCES tenants(id),
  opened_by     TEXT REFERENCES users(id),
  opened_at     TIMESTAMPTZ NOT NULL,
  resolved_at   TIMESTAMPTZ,
  source        TEXT NOT NULL DEFAULT 'manual'                     -- manual | alert:<key>
);
CREATE TABLE incident_events (
  id            BIGSERIAL PRIMARY KEY,
  incident_id   TEXT NOT NULL REFERENCES incidents(id),
  at            TIMESTAMPTZ NOT NULL,
  actor_user_id TEXT REFERENCES users(id),
  kind          TEXT NOT NULL CHECK (kind IN ('note','status','severity')),
  body          TEXT NOT NULL
);

-- Security events: authentication anomalies, abuse, signature failures, privileged actions.
CREATE TABLE security_events (
  id            BIGSERIAL PRIMARY KEY,
  at            TIMESTAMPTZ NOT NULL,
  kind          TEXT NOT NULL,
  severity      TEXT NOT NULL CHECK (severity IN ('info','warning','high')),
  user_id       TEXT,
  tenant_id     TEXT,
  source        TEXT,                                              -- hashed client address, never the raw IP
  detail        JSONB NOT NULL DEFAULT '{}'
);
CREATE INDEX security_events_recent ON security_events (kind, at DESC);

-- Audit-log integrity: periodic seals chain a SHA-256 over every sealed audit row.
CREATE TABLE audit_seals (
  id            BIGSERIAL PRIMARY KEY,
  sealed_at     TIMESTAMPTZ NOT NULL,
  from_event_id BIGINT NOT NULL,
  to_event_id   BIGINT NOT NULL,
  event_count   INT NOT NULL,
  prev_hash     TEXT NOT NULL,
  hash          TEXT NOT NULL UNIQUE,
  CHECK (to_event_id >= from_event_id)
);

REVOKE ALL ON approval_requests, support_access_grants, incidents, incident_events, security_events, audit_seals FROM tropos_app;

CREATE TRIGGER audit_seals_no_delete BEFORE DELETE ON audit_seals FOR EACH ROW EXECUTE FUNCTION tropos_block_delete();
CREATE TRIGGER approval_requests_no_delete BEFORE DELETE ON approval_requests FOR EACH ROW EXECUTE FUNCTION tropos_block_delete();
CREATE TRIGGER support_access_no_delete BEFORE DELETE ON support_access_grants FOR EACH ROW EXECUTE FUNCTION tropos_block_delete();
CREATE TRIGGER security_events_no_update BEFORE UPDATE ON security_events FOR EACH ROW EXECUTE FUNCTION tropos_block_delete();

INSERT INTO retention_policies (data_class, retain_days, action, basis) VALUES
  ('security_events', 395, 'delete', 'Security monitoring (proposal: 13 months)')
ON CONFLICT DO NOTHING;
