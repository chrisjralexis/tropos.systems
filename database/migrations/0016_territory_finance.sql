-- 0016 — Territory-level financial, contact and notice configuration (Phase 5 regionalisation).
-- Values are configuration, not tax or legal advice; changes are versioned (territory_versions) and the
-- financial ones require REAP's accountant (docs/47).
ALTER TABLE territories
  ADD COLUMN min_wallet_minor      INT CHECK (min_wallet_minor IS NULL OR min_wallet_minor >= 0),  -- NULL: wallet charging not offered
  ADD COLUMN payment_provider      TEXT,                     -- key of the approved provider; NULL = none approved
  ADD COLUMN invoice_prefix        TEXT,                     -- receipt / invoice numbering prefix
  ADD COLUMN fiscal_year_start_month INT NOT NULL DEFAULT 1 CHECK (fiscal_year_start_month BETWEEN 1 AND 12),
  ADD COLUMN phone_country_code    TEXT,                     -- e.g. +1-473
  ADD COLUMN address_format        TEXT,                     -- e.g. 'line1, parish, territory'
  ADD COLUMN support_email         TEXT,
  ADD COLUMN support_phone         TEXT,
  ADD COLUMN legal_notice          TEXT,
  ADD COLUMN privacy_notice_url    TEXT,
  ADD COLUMN accountant_approved   BOOLEAN NOT NULL DEFAULT false;  -- tax/financial settings signed off by REAP's accountant
-- Grenada keeps the behaviour it had (EC$ 20 pre-authorisation floor) — now configuration instead of code.
UPDATE territories SET min_wallet_minor = 2000, invoice_prefix = 'GD', phone_country_code = '+1-473',
  address_format = 'line 1, parish, Grenada' WHERE code = 'GD';
