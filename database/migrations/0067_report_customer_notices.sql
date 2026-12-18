-- Phase C.9R · RC-03: confidentiality of report free text.
--
-- Finding: correction reasons and withdrawal reasons written by REAP staff, and acknowledgement notes written by one
-- customer user, were returned to every viewer of the report, including viewers without financial visibility; the
-- correction reason was also copied into the audit log, which a customer organisation administrator can read. Those
-- texts can contain internal engineering or commercial detail. Detecting sensitive text automatically is not reliable,
-- so the fix is deterministic classification:
--   • reason / withdrawn_reason / review notes  → INTERNAL: report staff only;
--   • energy_report_notices                     → CUSTOMER-FACING text that staff write deliberately for the customer,
--                                                 shown to viewers with financial visibility; restricted viewers see
--                                                 only the standard status sentence (state, date, replacement);
--   • acknowledgement notes                      → the author, report staff and viewers with financial visibility.
-- Notices are permanent: a later notice can be added, an earlier one is never edited or removed.

CREATE TABLE energy_report_notices (
  id           TEXT PRIMARY KEY,
  revision_id  TEXT NOT NULL,
  tenant_id    TEXT NOT NULL,
  kind         TEXT NOT NULL CHECK (kind IN ('withdrawal', 'correction')),
  body         TEXT NOT NULL CHECK (length(btrim(body)) BETWEEN 10 AND 1000),
  created_by   TEXT NOT NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  FOREIGN KEY (revision_id, tenant_id) REFERENCES energy_report_revisions (id, tenant_id)
);
CREATE INDEX energy_report_notices_revision ON energy_report_notices (revision_id);
ALTER TABLE energy_report_notices ENABLE ROW LEVEL SECURITY;
CREATE POLICY energy_report_notices_tenant ON energy_report_notices USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
GRANT SELECT, INSERT ON energy_report_notices TO tropos_app;
CREATE FUNCTION energy_report_notices_permanent() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'report notices are permanent; add a new notice instead' USING ERRCODE = '23514';
END $$;
CREATE TRIGGER energy_report_notices_permanent BEFORE UPDATE OR DELETE ON energy_report_notices
  FOR EACH ROW EXECUTE FUNCTION energy_report_notices_permanent();

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0067_report_customer_notices.sql', '0065_report_integrity_hardening.sql', 'additive',
   'new table only; an older build ignores it and keeps its earlier (less restrictive) free-text behaviour');

COMMENT ON TABLE energy_report_notices IS 'C.9R RC-03: customer-facing notices for withdrawn or corrected report revisions; internal reasons stay staff-only.';
