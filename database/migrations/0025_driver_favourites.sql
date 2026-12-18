-- 0025 — Charger favourites, stored per person (Phase 5.5). Private to the person under row-level security; they
-- follow the account across devices and are removed with it. Only sites the person can see may be added (checked
-- by the API through RLS on sites).
CREATE TABLE driver_favourites (
  user_id    TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  site_ids   TEXT[] NOT NULL DEFAULT '{}' CHECK (cardinality(site_ids) <= 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE driver_favourites ENABLE ROW LEVEL SECURITY;
CREATE POLICY driver_favourites_own ON driver_favourites USING (user_id = tropos_user()) WITH CHECK (user_id = tropos_user());
GRANT SELECT, INSERT, UPDATE ON driver_favourites TO tropos_app;
