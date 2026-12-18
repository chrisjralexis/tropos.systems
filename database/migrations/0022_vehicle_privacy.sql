-- 0022 — Personal vehicles are private to their owner at the database layer (Phase 5.5 security audit).
-- Every driver is a member of the shared public driver tenant, so the 0005 policy (tropos_visible(tenant_id))
-- let any driver's query read every other driver's personal vehicle rows. The API already filters by owner
-- (Phase 5.4); row-level security now enforces it too. Fleet vehicles (no owner) keep tenant visibility, and
-- an assigned driver keeps access during the assignment.
DROP POLICY vehicles_access ON vehicles;
CREATE POLICY vehicles_access ON vehicles USING (
  (owner_user_id IS NULL AND tropos_visible(tenant_id))
  OR owner_user_id = tropos_user()
  OR EXISTS (SELECT 1 FROM vehicle_assignments a WHERE a.vehicle_id = id AND a.user_id = tropos_user() AND a.valid_from <= now() AND (a.valid_to IS NULL OR a.valid_to > now()))
);
