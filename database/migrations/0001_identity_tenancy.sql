-- Tropos Core — 0001 identity, tenancy, permissions, audit.
-- Conventions: opaque prefixed TEXT ids (ten_, usr_, …); TIMESTAMPTZ (UTC);
-- money as BIGINT minor units + currency CHAR(3); every tenant-owned row has
-- tenant_id and is covered by row-level security (see 0005_rls.sql).

CREATE TABLE tenants (
  id            TEXT PRIMARY KEY CHECK (id ~ '^ten_[a-z0-9_]+$'),
  slug          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('cpo','fleet','government','site_host','energy_client','platform','consumer')),
  territory     CHAR(2) NOT NULL DEFAULT 'GD',
  timezone      TEXT NOT NULL DEFAULT 'America/Grenada',
  currency      CHAR(3) NOT NULL DEFAULT 'XCD',
  plan_id       TEXT NOT NULL,
  products      TEXT[] NOT NULL DEFAULT '{}',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
  id            TEXT PRIMARY KEY CHECK (id ~ '^usr_[a-z0-9_]+$'),
  -- Subject from the managed identity provider (e.g. Supabase Auth). NULL for dev-only fixtures.
  auth_subject  TEXT UNIQUE,
  email         TEXT NOT NULL UNIQUE,
  display_name  TEXT NOT NULL,
  mfa_enrolled  BOOLEAN NOT NULL DEFAULT false,
  disabled_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE memberships (
  tenant_id     TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id       TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role          TEXT NOT NULL,
  -- NULL = whole tenant; otherwise the role is narrowed to these site ids.
  site_ids      TEXT[],
  granted_by    TEXT REFERENCES users(id),
  granted_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, user_id, role)
);
CREATE INDEX memberships_user_idx ON memberships(user_id);

CREATE TABLE departments (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  budget_minor  BIGINT NOT NULL DEFAULT 0 CHECK (budget_minor >= 0),
  currency      CHAR(3) NOT NULL DEFAULT 'XCD',
  UNIQUE (tenant_id, name)
);

-- Append-only audit trail. The API role has INSERT/SELECT only (no UPDATE/DELETE).
CREATE TABLE audit_events (
  id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tenant_id       TEXT REFERENCES tenants(id),
  actor_user_id   TEXT REFERENCES users(id),
  actor_role      TEXT,
  action          TEXT NOT NULL,          -- e.g. charger.command.submitted
  category        TEXT NOT NULL CHECK (category IN ('auth','money','charger','data_access','config','consent','energy','support')),
  target_type     TEXT,
  target_id       TEXT,
  correlation_id  TEXT NOT NULL,
  detail          JSONB NOT NULL DEFAULT '{}'::jsonb,  -- never personal data
  occurred_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX audit_tenant_time_idx ON audit_events(tenant_id, occurred_at DESC);

-- Idempotency for every money/command mutation.
CREATE TABLE idempotency_keys (
  key           TEXT NOT NULL,
  user_id       TEXT NOT NULL REFERENCES users(id),
  route         TEXT NOT NULL,
  request_hash  TEXT NOT NULL,
  response      JSONB NOT NULL,
  status_code   INT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, route, key)
);
