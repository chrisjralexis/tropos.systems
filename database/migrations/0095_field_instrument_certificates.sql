-- C.10.7: every certificate an instrument has had, and when Tropos came to know of it.
--
-- field_instruments holds only the present certificate. A reading taken offline on Monday and sent on Thursday was therefore described by
-- the certificate of Thursday: "calibrated" before there was any evidence, or "expired" although it was valid when the reading was taken.
-- With this history a reading is described by what was on record at the moment it was taken. Append-only: a certificate is replaced by a
-- newer one, never rewritten.
CREATE TABLE field_instrument_certificates (
  id              TEXT PRIMARY KEY,
  tenant_id       TEXT NOT NULL REFERENCES tenants(id),
  instrument_id   TEXT NOT NULL REFERENCES field_instruments(id),
  document_id     TEXT NOT NULL REFERENCES documents(id),
  due_on          DATE NOT NULL,
  recorded_by     TEXT REFERENCES users(id),          -- unknown for the certificates that were there before this table
  recorded_at     TIMESTAMPTZ NOT NULL
);
CREATE INDEX field_instrument_certificates_instrument ON field_instrument_certificates (instrument_id, recorded_at DESC);
CREATE TRIGGER field_instrument_certificates_append_only BEFORE UPDATE OR DELETE ON field_instrument_certificates FOR EACH ROW EXECUTE FUNCTION field_append_only();
ALTER TABLE field_instrument_certificates ENABLE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON field_instrument_certificates USING (tropos_visible(tenant_id)) WITH CHECK (tropos_visible(tenant_id));
CREATE POLICY system_access ON field_instrument_certificates AS PERMISSIVE FOR ALL TO tropos_system USING (true) WITH CHECK (true);
GRANT SELECT, INSERT ON field_instrument_certificates TO tropos_app;
REVOKE UPDATE, DELETE ON field_instrument_certificates FROM tropos_app, tropos_system;
COMMENT ON TABLE field_instrument_certificates IS 'Every calibration certificate recorded for an instrument, append-only. A reading is described by the latest one on record when it was taken.';

-- What is known today: the present certificate of each instrument. Its file was uploaded immediately before it was recorded, so the time of
-- the upload is the nearest thing on record to the time of recording. Certificates it replaced earlier are not known here.
INSERT INTO field_instrument_certificates (id, tenant_id, instrument_id, document_id, due_on, recorded_by, recorded_at)
  SELECT 'fic_'||substr(md5(i.id||d.id), 1, 24), i.tenant_id, i.id, d.id, i.calibration_due_on, NULL, d.created_at
  FROM field_instruments i JOIN documents d ON d.id=i.calibration_document_id WHERE i.calibration_due_on IS NOT NULL;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0095_field_instrument_certificates.sql', '0080_edge_gateways.sql', 'additive', 'additive: one new table an earlier build never reads. A certificate recorded by an earlier build after this migration is missing from the history and the instrument''s own row is used for it');
