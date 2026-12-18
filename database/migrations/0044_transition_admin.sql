-- Phase C.5.2 (ONB-01): Transition onboarding by platform administrators through the API instead of developer SQL.
-- The API checks these rules first; the triggers below make them hold for every path, including the privileged one
-- the onboarding API uses (docs/security/privileged-paths.json), so an administrative change can never silently alter
-- the meaning of data that has already been submitted or published.

-- 1. A jurisdiction's demonstration/real status is fixed once it holds any dataset: switching it would relabel
--    synthetic data as real (or the reverse) after the fact.
CREATE FUNCTION transition_jurisdiction_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.demonstration IS DISTINCT FROM OLD.demonstration
     AND EXISTS (SELECT 1 FROM transition_datasets d WHERE d.jurisdiction = OLD.code) THEN
    RAISE EXCEPTION 'the demonstration status of % cannot change: it already holds datasets', OLD.code USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.code IS DISTINCT FROM OLD.code THEN
    RAISE EXCEPTION 'a jurisdiction code never changes' USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transition_jurisdiction_guard BEFORE UPDATE ON transition_jurisdictions FOR EACH ROW EXECUTE FUNCTION transition_jurisdiction_guard();

-- 2. An electricity system's boundary is part of the meaning of every figure reported for it. Once any observation
--    refers to the system, its boundary note and jurisdiction are fixed (a new boundary is a new system); its display
--    name may still be corrected. A referenced system cannot be deleted (the observations' foreign key already says so).
CREATE FUNCTION transition_system_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF (NEW.boundary_note IS DISTINCT FROM OLD.boundary_note OR NEW.jurisdiction IS DISTINCT FROM OLD.jurisdiction OR NEW.id IS DISTINCT FROM OLD.id)
     AND EXISTS (SELECT 1 FROM transition_observations o WHERE o.system_id = OLD.id) THEN
    RAISE EXCEPTION 'the boundary of % cannot change: data has been submitted for it; register a new system instead', OLD.id USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transition_system_guard BEFORE UPDATE ON transition_systems FOR EACH ROW EXECUTE FUNCTION transition_system_guard();

-- 3. Separation of duties at onboarding, for REAL jurisdictions: one person holds at most one of contributor,
--    reviewer and publisher in a jurisdiction (viewer combines with anything). Decision-time rules (no deciding on
--    one's own submission; the reviewer is not the approver) stay as they are; demonstration jurisdictions keep
--    allowing one fictional officer to hold every role so the workflow can be shown end to end.
CREATE FUNCTION transition_member_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.role <> 'viewer'
     AND NOT (SELECT demonstration FROM transition_jurisdictions WHERE code = NEW.jurisdiction)
     AND EXISTS (SELECT 1 FROM transition_members m WHERE m.user_id = NEW.user_id AND m.jurisdiction = NEW.jurisdiction
                   AND m.role <> 'viewer' AND m.role <> NEW.role) THEN
    RAISE EXCEPTION 'separation of duties: this person already holds another workflow role in %', NEW.jurisdiction USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER transition_member_guard BEFORE INSERT OR UPDATE ON transition_members FOR EACH ROW EXECUTE FUNCTION transition_member_guard();

-- Who created what, for the onboarding history (audit_events keeps every change; these keep the origin on the row).
ALTER TABLE transition_jurisdictions ADD COLUMN created_at TIMESTAMPTZ, ADD COLUMN created_by TEXT REFERENCES users(id);
ALTER TABLE transition_systems ADD COLUMN created_at TIMESTAMPTZ, ADD COLUMN created_by TEXT REFERENCES users(id);
ALTER TABLE transition_agencies ADD COLUMN created_at TIMESTAMPTZ, ADD COLUMN created_by TEXT REFERENCES users(id);
ALTER TABLE transition_members ADD COLUMN granted_by TEXT REFERENCES users(id);

COMMENT ON COLUMN transition_jurisdictions.created_by IS 'Platform administrator who onboarded the jurisdiction (null for seeded demonstration data)';
COMMENT ON COLUMN transition_members.granted_by IS 'Platform administrator who granted the role through the onboarding API (null for seeded data)';
