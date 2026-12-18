-- 0013 — Chargebacks / disputes (provider-neutral). Tropos never debits a customer automatically for a
-- chargeback: the case is recorded, the operator is alerted, and a lost case is booked as a loss for accounting.
CREATE TABLE payment_disputes (
  id            TEXT PRIMARY KEY,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  payment_id    TEXT NOT NULL REFERENCES payments(id),
  provider      TEXT NOT NULL,
  provider_case_ref TEXT,
  amount_minor  BIGINT NOT NULL CHECK (amount_minor > 0),
  currency      CHAR(3) NOT NULL,
  state         TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','won','lost')),
  reason        TEXT,
  opened_at     TIMESTAMPTZ NOT NULL,
  closed_at     TIMESTAMPTZ,
  note          TEXT
);
CREATE UNIQUE INDEX payment_disputes_open ON payment_disputes (payment_id) WHERE state = 'open';
CREATE INDEX payment_disputes_tenant ON payment_disputes (tenant_id, opened_at DESC);
ALTER TABLE payment_disputes ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON payment_disputes USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
GRANT SELECT ON payment_disputes TO tropos_app;
