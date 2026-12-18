-- Phase C.8.6–C.8.7: Tropos Intelligence gateway — financial controls (docs/83-tropos-intelligence.md).
-- External AI is OFF by default (AI_PROVIDER=off); only the in-process mock provider exists in this phase. No grant to
-- tropos_app: only src/services/intelligence.ts and the platform AI routes read or write these tables (db.sys).
--
--  • ai_prices: VERSIONED model prices entered by a platform administrator with their source. Nothing is hard-coded;
--    a model without a current price cannot be dispatched (fail closed). The mock model is priced at zero.
--  • ai_budgets: monthly limits (USD micros) at platform, product and organisation scope. An organisation without a
--    budget row for a product is NOT entitled to AI for it. Limits are hard: a request whose worst-case cost would
--    exceed any applicable limit is refused before dispatch.
--  • ai_usage: the metering ledger. A request RESERVES its worst-case cost (budget rows locked, so concurrent requests
--    cannot overspend), then SETTLES the actual cost, RELEASES on a definite failure, or stays UNKNOWN (still counted)
--    when the provider's outcome is ambiguous. Prompts and outputs are NOT stored, only metadata.
--  • ai_budget_alerts: each 50 / 80 / 100 % threshold alerts once per scope and month.
--  • ai_controls: the platform emergency switch (one row).
CREATE TABLE ai_prices (
  id                    TEXT PRIMARY KEY,
  provider              TEXT NOT NULL,
  model                 TEXT NOT NULL,
  effective_from        TIMESTAMPTZ NOT NULL,
  input_usd_per_mtok    NUMERIC(12,4) NOT NULL CHECK (input_usd_per_mtok >= 0),
  output_usd_per_mtok   NUMERIC(12,4) NOT NULL CHECK (output_usd_per_mtok >= 0),
  source                TEXT NOT NULL,              -- where the price was read (URL or document), for audit
  created_by            TEXT,                      -- no foreign key: reference rows must survive a demo reseed (audit has the actor)
  created_at            TIMESTAMPTZ NOT NULL,
  UNIQUE (provider, model, effective_from)
);
INSERT INTO ai_prices (id, provider, model, effective_from, input_usd_per_mtok, output_usd_per_mtok, source, created_at)
VALUES ('aip_mock_v1', 'mock', 'tropos-mock-1', '2026-01-01T00:00:00Z', 0, 0, 'in-process mock provider: no cost', '2026-01-01T00:00:00Z');

CREATE TABLE ai_budgets (
  id                    TEXT PRIMARY KEY,
  scope                 TEXT NOT NULL CHECK (scope IN ('platform','product','tenant')),
  product               TEXT CHECK (product IN ('energy','operations','driver','transition','platform')),
  tenant_id             TEXT REFERENCES tenants(id),
  monthly_limit_micros  BIGINT NOT NULL CHECK (monthly_limit_micros >= 0),
  max_output_tokens     INT NOT NULL DEFAULT 1024 CHECK (max_output_tokens BETWEEN 1 AND 32000),
  updated_by            TEXT REFERENCES users(id),
  updated_at            TIMESTAMPTZ NOT NULL,
  CHECK ((scope = 'platform' AND product IS NULL AND tenant_id IS NULL)
      OR (scope = 'product' AND product IS NOT NULL AND tenant_id IS NULL)
      OR (scope = 'tenant' AND product IS NOT NULL AND tenant_id IS NOT NULL))
);
CREATE UNIQUE INDEX ai_budgets_scope ON ai_budgets (scope, coalesce(product, ''), coalesce(tenant_id, ''));

CREATE TABLE ai_usage (
  id                    TEXT PRIMARY KEY,
  idempotency_key       TEXT NOT NULL UNIQUE,
  period                TEXT NOT NULL CHECK (period ~ '^[0-9]{4}-[0-9]{2}$'),
  tenant_id             TEXT REFERENCES tenants(id),
  product               TEXT NOT NULL,
  feature               TEXT NOT NULL,
  user_id               TEXT REFERENCES users(id),
  provider              TEXT NOT NULL,
  model                 TEXT NOT NULL,
  price_id              TEXT NOT NULL REFERENCES ai_prices(id),
  data_class            TEXT NOT NULL CHECK (data_class IN ('synthetic','public','customer','institutional','vehicle')),
  state                 TEXT NOT NULL CHECK (state IN ('reserved','settled','released','unknown')),
  reserved_micros       BIGINT NOT NULL CHECK (reserved_micros >= 0),
  cost_micros           BIGINT CHECK (cost_micros >= 0),
  input_tokens          INT,
  output_tokens         INT,
  request_hash          TEXT NOT NULL,             -- sha256 of the request (de-duplication), never the request itself
  outcome               TEXT,                      -- ok | invalid_output | provider_error | timeout | refused_tool
  error                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL,
  settled_at            TIMESTAMPTZ,
  CHECK ((state = 'settled') = (cost_micros IS NOT NULL))
);
CREATE INDEX ai_usage_period ON ai_usage (period, product, tenant_id);
CREATE INDEX ai_usage_recent ON ai_usage (tenant_id, created_at);

CREATE TABLE ai_budget_alerts (
  budget_id             TEXT NOT NULL REFERENCES ai_budgets(id) ON DELETE CASCADE,
  period                TEXT NOT NULL,
  threshold             INT NOT NULL CHECK (threshold IN (50, 80, 100)),
  raised_at             TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (budget_id, period, threshold)
);

CREATE TABLE ai_controls (
  id                    INT PRIMARY KEY CHECK (id = 1),
  emergency_off         BOOLEAN NOT NULL DEFAULT false,
  reason                TEXT,
  updated_by            TEXT,                      -- no foreign key (see ai_prices.created_by)
  updated_at            TIMESTAMPTZ NOT NULL
);
INSERT INTO ai_controls (id, emergency_off, updated_at) VALUES (1, false, '2026-01-01T00:00:00Z');
