-- Phase C.9.4.8 (CORE-C93-01): idempotent document uploads. In the C.9.3 replica-kill test one upload whose response
-- was lost left the client unable to tell whether it had been stored; a blind retry would create a second document.
-- A client may now send an Idempotency-Key header with each upload. The key is scoped to the organisation and the
-- uploading user: the same key with the same file returns the original document (no second object, no second row);
-- the same key with a different file, owner or kind is refused (409). Uploads without a key behave as before.
ALTER TABLE documents ADD COLUMN upload_idempotency_key TEXT
  CHECK (upload_idempotency_key IS NULL OR upload_idempotency_key ~ '^[A-Za-z0-9_.:-]{8,128}$');
-- Concurrent duplicates race on this index: exactly one insert wins, the other replays it.
CREATE UNIQUE INDEX documents_upload_idempotency ON documents (tenant_id, uploaded_by, upload_idempotency_key)
  WHERE upload_idempotency_key IS NOT NULL;

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0055_document_upload_idempotency.sql', '0053_schema_compatibility.sql', 'additive', 'nullable column and partial index; older builds never set or read it');

COMMENT ON COLUMN documents.upload_idempotency_key IS 'C.9.4.8: client Idempotency-Key for the upload, unique per organisation and uploader.';
