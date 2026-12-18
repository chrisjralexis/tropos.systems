-- 0010 — Hardening: upload scanning states.
ALTER TABLE documents
  ADD COLUMN scan_status TEXT NOT NULL DEFAULT 'not_scanned' CHECK (scan_status IN ('not_scanned','pending','clean','infected','error')),
  ADD COLUMN scanned_at  TIMESTAMPTZ,
  ADD COLUMN scan_detail TEXT;
-- state: registered (metadata only) | quarantined (awaiting scan) | stored (downloadable) | rejected (infected; object deleted)
CREATE INDEX documents_quarantined ON documents (state) WHERE state = 'quarantined';
