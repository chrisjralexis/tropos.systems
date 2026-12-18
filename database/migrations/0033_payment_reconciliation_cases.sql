-- 0033 — Payment reconciliation cases (Phase 6.2 §11). Provider-neutral: a payment whose provider outcome is unknown
-- (left 'authorised' after a lost answer) is investigated through a case with an append-only history. A case can be
-- resolved only on PROVIDER evidence that matches the payment's amount and currency — never on an operator's say-so —
-- and by a different person from the one who recorded that evidence. Nothing here retries a capture or credits twice
-- (the 0021 unique indexes remain the backstop). Real settlement resolution needs a verified provider.

CREATE TABLE payment_recon_cases (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  payment_id    TEXT NOT NULL REFERENCES payments(id),
  state         TEXT NOT NULL CHECK (state IN ('open', 'escalated', 'resolved')),
  resolution    TEXT CHECK (resolution IN ('capture_confirmed', 'not_captured_confirmed')),
  opened_by     TEXT NOT NULL REFERENCES users(id),
  opened_at     TIMESTAMPTZ NOT NULL,
  resolved_by   TEXT REFERENCES users(id),
  resolved_at   TIMESTAMPTZ,
  CHECK ((state = 'resolved') = (resolution IS NOT NULL AND resolved_by IS NOT NULL AND resolved_at IS NOT NULL))
);
CREATE UNIQUE INDEX payment_recon_one_open_case ON payment_recon_cases (payment_id) WHERE state <> 'resolved';

CREATE TABLE payment_recon_events (
  id            BIGSERIAL PRIMARY KEY,
  case_id       TEXT NOT NULL REFERENCES payment_recon_cases(id),
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  kind          TEXT NOT NULL CHECK (kind IN ('opened', 'search', 'evidence', 'discrepancy', 'escalated', 'resolved', 'note')),
  actor_user_id TEXT NOT NULL REFERENCES users(id),
  at            TIMESTAMPTZ NOT NULL,
  detail        JSONB NOT NULL DEFAULT '{}'
);

CREATE FUNCTION payment_recon_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME = 'payment_recon_events' THEN
    IF TG_OP <> 'INSERT' THEN RAISE EXCEPTION 'the reconciliation history is append-only' USING ERRCODE = 'check_violation'; END IF;
    RETURN NEW;
  END IF;
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'reconciliation cases are never deleted' USING ERRCODE = 'check_violation'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF NEW.state <> 'open' THEN RAISE EXCEPTION 'a case opens in state open' USING ERRCODE = 'check_violation'; END IF;
    RETURN NEW;
  END IF;
  IF (NEW.id, NEW.tenant_id, NEW.payment_id, NEW.opened_by, NEW.opened_at) IS DISTINCT FROM (OLD.id, OLD.tenant_id, OLD.payment_id, OLD.opened_by, OLD.opened_at) THEN
    RAISE EXCEPTION 'case identity is immutable' USING ERRCODE = 'check_violation';
  END IF;
  IF OLD.state = 'resolved' THEN RAISE EXCEPTION 'a resolved case is final' USING ERRCODE = 'check_violation'; END IF;
  IF NOT ((OLD.state = 'open' AND NEW.state IN ('escalated', 'resolved')) OR (OLD.state = 'escalated' AND NEW.state = 'resolved')) THEN
    RAISE EXCEPTION 'case transition % → % is not permitted', OLD.state, NEW.state USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER payment_recon_cases_guard BEFORE INSERT OR UPDATE OR DELETE ON payment_recon_cases FOR EACH ROW EXECUTE FUNCTION payment_recon_guard();
CREATE TRIGGER payment_recon_events_guard BEFORE INSERT OR UPDATE OR DELETE ON payment_recon_events FOR EACH ROW EXECUTE FUNCTION payment_recon_guard();

-- Read: the payment's organisation. Writes go through reviewed privileged paths after the permission checks
-- (docs/security/privileged-paths.json), as for every other payment mutation.
ALTER TABLE payment_recon_cases ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_recon_cases_read ON payment_recon_cases FOR SELECT USING (tropos_visible(tenant_id));
ALTER TABLE payment_recon_events ENABLE ROW LEVEL SECURITY;
CREATE POLICY payment_recon_events_read ON payment_recon_events FOR SELECT USING (tropos_visible(tenant_id));
GRANT SELECT ON payment_recon_cases, payment_recon_events TO tropos_app;
