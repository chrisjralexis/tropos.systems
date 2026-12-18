-- Phase C.6.0: disclosure control for cross-product contributions (docs/75-cross-product-reporting.md §4).
-- Like 0046, no grant to tropos_app: only src/modules/ecosystem-reporting.ts reads or writes these tables.

-- Consent may be given until a date; an expired consent is treated exactly like a revoked one.
ALTER TABLE ecosystem_consents ADD COLUMN expires_at TIMESTAMPTZ;

-- Every figure shown for a (jurisdiction, indicator, year) grid, whether in a preview or a submission. New releases are
-- checked against all earlier ones (sticky suppression, revision differencing). Organisation ids stay inside this
-- table; they are never returned to institutional users.
CREATE TABLE ecosystem_release_ledger (
  id           BIGSERIAL PRIMARY KEY,
  jurisdiction TEXT NOT NULL REFERENCES transition_jurisdictions(code),
  indicator    TEXT NOT NULL,
  year         TEXT NOT NULL CHECK (year ~ '^[0-9]{4}$'),
  kind         TEXT NOT NULL CHECK (kind IN ('preview','submission')),
  orgs         TEXT[] NOT NULL,
  release      JSONB NOT NULL,
  actor_user_id TEXT REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL
);
CREATE INDEX ecosystem_release_ledger_grid ON ecosystem_release_ledger (jurisdiction, indicator, year, id);

-- Ledger rows are evidence: never changed or removed.
CREATE FUNCTION ecosystem_ledger_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'the release ledger is append-only' USING ERRCODE = 'check_violation'; END $$;
CREATE TRIGGER ecosystem_ledger_immutable BEFORE UPDATE OR DELETE ON ecosystem_release_ledger FOR EACH ROW EXECUTE FUNCTION ecosystem_ledger_immutable();
