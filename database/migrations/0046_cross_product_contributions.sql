-- Phase C.5.5: cross-product reporting (Operations and Energy aggregates offered to a jurisdiction's institutions).
-- Disabled by default (CROSS_PRODUCT_REPORTING=off; production refuses "on" until an approved integration plan exists).
-- No grant to tropos_app: neither commercial users nor institutional users can read these tables through their own
-- row-level-security sessions. The one module that uses them (src/modules/ecosystem-reporting.ts) checks authority
-- first and is listed in docs/security/privileged-paths.json. Contract: docs/75-cross-product-reporting.md.

-- Per-indicator opt-in by a commercial organisation for one jurisdiction. Revocation keeps the row (history).
CREATE TABLE ecosystem_consents (
  id          BIGSERIAL PRIMARY KEY,
  tenant_id   TEXT NOT NULL REFERENCES tenants(id),
  jurisdiction TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  indicator   TEXT NOT NULL,
  granted_by  TEXT NOT NULL REFERENCES users(id),
  granted_at  TIMESTAMPTZ NOT NULL,
  revoked_by  TEXT REFERENCES users(id),
  revoked_at  TIMESTAMPTZ,
  CHECK ((revoked_at IS NULL) = (revoked_by IS NULL))
);
CREATE UNIQUE INDEX ecosystem_consents_active ON ecosystem_consents (tenant_id, jurisdiction, indicator) WHERE revoked_at IS NULL;

-- An aggregate prepared at the institution's request and handed to its review. `payload` holds aggregates only;
-- `consent_ids` records the basis (never shown to the institution).
CREATE TABLE ecosystem_contributions (
  id           TEXT PRIMARY KEY,
  jurisdiction TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  agency_id    TEXT NOT NULL REFERENCES transition_agencies(id),
  indicator    TEXT NOT NULL,
  period_label TEXT NOT NULL,
  version      INT NOT NULL,
  state        TEXT NOT NULL CHECK (state IN ('submitted','reviewed','returned','accepted','withdrawn')),
  synthetic    BOOLEAN NOT NULL,
  payload      JSONB NOT NULL,
  consent_ids  BIGINT[] NOT NULL,
  submitted_by TEXT NOT NULL REFERENCES users(id),
  reviewed_by  TEXT REFERENCES users(id),
  accepted_by  TEXT REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL,
  updated_at   TIMESTAMPTZ NOT NULL,
  UNIQUE (jurisdiction, indicator, period_label, version),
  -- Separation of duties, also on the privileged path: nobody reviews or accepts their own preparation, and the
  -- person who accepts is not the reviewer.
  CHECK (reviewed_by IS NULL OR reviewed_by <> submitted_by),
  CHECK (accepted_by IS NULL OR (accepted_by <> submitted_by AND accepted_by IS DISTINCT FROM reviewed_by)),
  CHECK (state <> 'accepted' OR (reviewed_by IS NOT NULL AND accepted_by IS NOT NULL))
);
-- One open contribution per indicator and period (duplicates are refused, not summed).
CREATE UNIQUE INDEX ecosystem_contributions_open ON ecosystem_contributions (jurisdiction, indicator, period_label) WHERE state IN ('submitted','reviewed');

CREATE TABLE ecosystem_contribution_events (
  id              BIGSERIAL PRIMARY KEY,
  contribution_id TEXT NOT NULL REFERENCES ecosystem_contributions(id),
  from_state      TEXT,
  to_state        TEXT NOT NULL,
  actor_user_id   TEXT REFERENCES users(id),
  actor_role      TEXT NOT NULL,
  note            TEXT,
  at              TIMESTAMPTZ NOT NULL
);
CREATE INDEX ecosystem_contribution_events_c ON ecosystem_contribution_events (contribution_id, id);

-- Accepted and withdrawn contributions never change again.
CREATE FUNCTION ecosystem_contribution_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.state IN ('accepted','withdrawn','returned') THEN
    RAISE EXCEPTION 'contribution % is % and cannot change', OLD.id, OLD.state USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.payload IS DISTINCT FROM OLD.payload OR NEW.consent_ids IS DISTINCT FROM OLD.consent_ids OR NEW.synthetic IS DISTINCT FROM OLD.synthetic THEN
    RAISE EXCEPTION 'the content of a contribution never changes; prepare a new version' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER ecosystem_contribution_guard BEFORE UPDATE ON ecosystem_contributions FOR EACH ROW EXECUTE FUNCTION ecosystem_contribution_guard();
