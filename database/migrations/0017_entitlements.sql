-- 0017 — Explicit entitlement policy (replaces "no subscription / no limit = unlimited").
-- billing_class: internal (REAP's own organisations: not licensed, explicitly unlimited) | customer.
ALTER TABLE tenants ADD COLUMN billing_class TEXT NOT NULL DEFAULT 'customer' CHECK (billing_class IN ('internal','customer'));
UPDATE tenants SET billing_class = 'internal' WHERE id IN ('ten_reap','ten_platform') OR plan_id = 'internal';
-- A licence row is either an explicit quantity or explicitly unlimited (authorised by a platform admin).
ALTER TABLE subscription_limits ADD COLUMN unlimited BOOLEAN NOT NULL DEFAULT false;
UPDATE subscription_limits SET unlimited = true WHERE quantity IS NULL;
ALTER TABLE subscription_limits ADD CONSTRAINT subscription_limits_explicit CHECK (unlimited OR quantity IS NOT NULL);
