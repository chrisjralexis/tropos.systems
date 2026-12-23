-- C.10.8 (OA-C107-02): a build that cannot see that a facility was closed is not put back in service once one is.
--
-- 1.0.0-rc.2 runs on this schema, because 0093 only added to it, and its /readyz says "ready". With a closed facility that is
-- not true enough: rc.2 shows the facility as operating, without its closing date, and judges the days after it as missing
-- data. Whether to go back in that case is a decision of the owner (docs/42). Until now nothing in the software waited for it.
--
-- The declaration of 0093 therefore becomes narrower at the first closing, from "a build of 0080 may run" to "a build of 0093
-- may run". Every build since 1.0.0-rc.1 compares these declarations in /readyz, so an earlier image answers "not ready" and
-- gets no request. As long as no facility has been closed nothing changes.
--
-- It only ever narrows. Reopening a facility does not widen it again: the closing stays in the history that the earlier build
-- cannot show, and nobody should reopen a facility to make a rollback possible. When the owner decides in writing that the
-- earlier build may run all the same, the schema owner records it (docs/42 has the statement).
CREATE FUNCTION energy_closing_narrows_rollback() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE schema_compat SET min_app_schema = name, evidence = evidence || '. Narrowed by 0096: a facility has been closed, which an earlier build shows as operating'
    WHERE name = '0093_energy_site_closing_and_recommissioning.sql' AND min_app_schema < name AND kind = 'additive' AND evidence NOT LIKE '%Decision of the owner:%';
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION energy_closing_narrows_rollback() FROM PUBLIC;
CREATE TRIGGER energy_sites_closing_narrows_rollback AFTER UPDATE OF closed_on ON energy_sites FOR EACH ROW WHEN (NEW.closed_on IS NOT NULL AND OLD.closed_on IS NULL) EXECUTE FUNCTION energy_closing_narrows_rollback();

-- Facilities closed before this migration count as well, also when they have been reopened since.
UPDATE schema_compat SET min_app_schema = name, evidence = evidence || '. Narrowed by 0096: a facility has been closed, which an earlier build shows as operating'
  WHERE name = '0093_energy_site_closing_and_recommissioning.sql'
    AND (EXISTS (SELECT 1 FROM energy_sites WHERE closed_on IS NOT NULL) OR EXISTS (SELECT 1 FROM energy_site_closures WHERE status = 'applied'));

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0096_closed_facility_rollback_guard.sql', '0080_edge_gateways.sql', 'additive', 'additive: one trigger that changes only the declaration of 0093 in this table; earlier builds never close a facility');
