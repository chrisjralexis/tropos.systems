-- C.11B (B65): which version of which privacy notice a person has read, and when.
--
-- privacy_preferences holds one version only. With a second notice (for people who work with Tropos Energy and Tropos Field) an
-- acknowledgement of one would have replaced, or passed for, the acknowledgement of the other. Here each version of each notice has a row
-- of its own; a new version has none until the person has read it. An entry is never changed.
CREATE TABLE privacy_notice_acknowledgements (
  user_id         TEXT NOT NULL REFERENCES users(id),
  notice          TEXT NOT NULL CHECK (notice IN ('driver', 'work')),
  version         TEXT NOT NULL CHECK (length(version) BETWEEN 3 AND 80),
  acknowledged_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (user_id, notice, version)
);
ALTER TABLE privacy_notice_acknowledgements ENABLE ROW LEVEL SECURITY;
CREATE POLICY own_rows ON privacy_notice_acknowledgements USING (user_id = tropos_user()) WITH CHECK (user_id = tropos_user());
CREATE POLICY system_access ON privacy_notice_acknowledgements AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON privacy_notice_acknowledgements TO tropos_app;
REVOKE UPDATE, DELETE ON privacy_notice_acknowledgements FROM tropos_app;
REVOKE UPDATE ON privacy_notice_acknowledgements FROM tropos_system;
COMMENT ON TABLE privacy_notice_acknowledgements IS 'Which version of which privacy notice a person has read, and when. One row for each version; never changed. Removed only when the person''s data is erased.';

-- What is known today: the last version of the notice of Tropos Driver.
INSERT INTO privacy_notice_acknowledgements (user_id, notice, version, acknowledged_at)
  SELECT user_id, 'driver', notice_version, notice_acknowledged_at FROM privacy_preferences WHERE notice_version IS NOT NULL AND notice_acknowledged_at IS NOT NULL;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0097_privacy_notice_acknowledgements.sql', '0080_edge_gateways.sql', 'additive', 'additive: one new table an earlier build never reads. An earlier build goes on writing the last version of the Driver notice to privacy_preferences, which this build still reads');
