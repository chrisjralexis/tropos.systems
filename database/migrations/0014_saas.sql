-- 0014 — SaaS commercial structure without prices or billing.
-- Prices and contract terms live in REAP's commercial agreements; Tropos stores only a reference to them.
CREATE TABLE subscriptions (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  plan_id         TEXT NOT NULL,
  bundle          TEXT[] NOT NULL DEFAULT '{}',          -- additional plans sold together (features are the union)
  status          TEXT NOT NULL CHECK (status IN ('trial','active','past_due','cancelled')),
  billing_period  TEXT NOT NULL CHECK (billing_period IN ('monthly','quarterly','annual','agreement')),
  started_on      DATE NOT NULL,
  trial_ends_on   DATE,
  current_period_start DATE NOT NULL,
  current_period_end   DATE NOT NULL,
  agreement_ref   TEXT,                                   -- enterprise agreement / order form reference
  price_ref       TEXT,                                   -- reference to commercial terms held outside Tropos; never an amount
  notes           TEXT,
  created_by      TEXT,
  created_at      TIMESTAMPTZ NOT NULL,
  updated_at      TIMESTAMPTZ NOT NULL,
  CHECK (current_period_end > current_period_start),
  CHECK (status <> 'trial' OR trial_ends_on IS NOT NULL)
);
CREATE UNIQUE INDEX subscriptions_current ON subscriptions (tenant_id) WHERE status <> 'cancelled';

-- Licensed quantities per unit. No row (or NULL) = not limited.
CREATE TABLE subscription_limits (
  subscription_id TEXT NOT NULL REFERENCES subscriptions(id) ON DELETE CASCADE,
  unit            TEXT NOT NULL CHECK (unit IN ('site','charger','vehicle','asset','user')),
  quantity        INT CHECK (quantity IS NULL OR quantity >= 0),
  PRIMARY KEY (subscription_id, unit)
);

-- Measured usage per tenant and day (input to REAP's invoicing, not an invoice).
CREATE TABLE usage_snapshots (
  tenant_id   TEXT NOT NULL REFERENCES tenants(id),
  day         DATE NOT NULL,
  unit        TEXT NOT NULL CHECK (unit IN ('site','charger','vehicle','asset','user','session','energy_kwh')),
  quantity    NUMERIC(14,3) NOT NULL,
  measured_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (tenant_id, day, unit)
);

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['subscriptions','usage_snapshots'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tropos_visible(tenant_id))', t);
    EXECUTE format('GRANT SELECT ON %I TO tropos_app', t);
  END LOOP;
END $$;
ALTER TABLE subscription_limits ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON subscription_limits USING (EXISTS (SELECT 1 FROM subscriptions s WHERE s.id = subscription_id AND tropos_visible(s.tenant_id)));
GRANT SELECT ON subscription_limits TO tropos_app;
