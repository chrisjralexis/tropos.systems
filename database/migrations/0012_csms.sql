-- 0012 — CSMS-independent charger integration: OCPP message audit, CSMS transactions, offline reconciliation.

-- Deterministic OCPP id token per session (fits OCPP 1.6 idTag CiString20); lets inbound transactions be
-- matched to the Tropos session that requested them, whichever CSMS relays them.
ALTER TABLE charging_sessions ADD COLUMN ocpp_id_tag TEXT;
CREATE OR REPLACE FUNCTION tropos_session_id_tag() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW.ocpp_id_tag := 'TR' || upper(substr(encode(sha256(convert_to(NEW.id, 'UTF8')), 'hex'), 1, 18));
  RETURN NEW;
END $$;
CREATE TRIGGER charging_sessions_id_tag BEFORE INSERT ON charging_sessions FOR EACH ROW EXECUTE FUNCTION tropos_session_id_tag();
UPDATE charging_sessions SET ocpp_id_tag = 'TR' || upper(substr(encode(sha256(convert_to(id, 'UTF8')), 'hex'), 1, 18));
CREATE UNIQUE INDEX charging_sessions_ocpp_id_tag ON charging_sessions (ocpp_id_tag);

ALTER TABLE chargers ADD COLUMN csms_source TEXT;  -- e.g. 'citrineos'; NULL = simulator / none

-- Every frame received from a CSMS, raw and as normalised, with the outcome. Append-only evidence.
CREATE TABLE csms_messages (
  id            BIGSERIAL PRIMARY KEY,
  source        TEXT NOT NULL,
  station_id    TEXT NOT NULL,
  tenant_id     TEXT REFERENCES tenants(id),          -- NULL when the station is unknown to Tropos
  charger_id    TEXT REFERENCES chargers(id),
  event         TEXT NOT NULL CHECK (event IN ('message','connected','closed')),
  origin        TEXT CHECK (origin IN ('cs','csms')),
  frame_kind    TEXT CHECK (frame_kind IN ('call','result','error')),
  msg_id        TEXT,
  action        TEXT,
  raw           TEXT NOT NULL,
  normalised    JSONB NOT NULL DEFAULT '[]',
  outcome       TEXT NOT NULL CHECK (outcome IN ('applied','duplicate','stale','unknown_station','unparsed','ignored','error')),
  detail        TEXT,
  received_at   TIMESTAMPTZ NOT NULL
);
-- Duplicate delivery of the same frame (webhook retries) is recognised by station + origin + message id + kind.
CREATE UNIQUE INDEX csms_messages_dedupe ON csms_messages (source, station_id, origin, msg_id, frame_kind) WHERE msg_id IS NOT NULL AND outcome <> 'duplicate';
CREATE INDEX csms_messages_charger ON csms_messages (charger_id, id DESC);

CREATE TABLE csms_transactions (
  id            TEXT PRIMARY KEY,
  source        TEXT NOT NULL,
  station_id    TEXT NOT NULL,
  tenant_id     TEXT NOT NULL REFERENCES tenants(id),
  charger_id    TEXT NOT NULL REFERENCES chargers(id),
  csms_tx_id    TEXT,                                 -- NULL until a 1.6 StartTransaction is answered
  pending_call_id TEXT,
  connector_no  INT,
  id_tag        TEXT,
  session_id    TEXT REFERENCES charging_sessions(id),
  meter_start_wh BIGINT,
  meter_last_wh  BIGINT,
  meter_stop_wh  BIGINT,
  started_at    TIMESTAMPTZ,
  last_event_at TIMESTAMPTZ,
  ended_at      TIMESTAMPTZ,
  stop_reason   TEXT,
  offline_events INT NOT NULL DEFAULT 0,
  last_seq_no   INT,
  state         TEXT NOT NULL DEFAULT 'open' CHECK (state IN ('open','ended')),
  reconciliation TEXT NOT NULL DEFAULT 'pending' CHECK (reconciliation IN ('pending','matched','recovered','unmatched','energy_mismatch','stale','resolved')),
  reconciliation_note TEXT,
  resolved_by   TEXT,
  resolved_at   TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL,
  CHECK (meter_stop_wh IS NULL OR meter_start_wh IS NULL OR meter_stop_wh >= meter_start_wh)
);
CREATE UNIQUE INDEX csms_transactions_tx ON csms_transactions (source, station_id, csms_tx_id) WHERE csms_tx_id IS NOT NULL;
CREATE INDEX csms_transactions_review ON csms_transactions (tenant_id, reconciliation) WHERE reconciliation IN ('unmatched','energy_mismatch','stale');

-- Operators read their own organisation's evidence; writes go through the reviewed ingestion path only.
DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['csms_messages','csms_transactions'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant_isolation ON %I USING (tenant_id IS NOT NULL AND tropos_visible(tenant_id))', t);
    EXECUTE format('GRANT SELECT ON %I TO tropos_app', t);
  END LOOP;
END $$;
CREATE TRIGGER csms_messages_immutable BEFORE UPDATE ON csms_messages FOR EACH ROW EXECUTE FUNCTION tropos_block_delete();

INSERT INTO retention_policies (data_class, retain_days, action, basis) VALUES ('csms_messages', 395, 'delete', 'Charger message evidence for disputes and reconciliation (13 months); proposed, pending counsel')
  ON CONFLICT (data_class) DO NOTHING;
