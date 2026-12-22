-- C.10.4: maintainability. No table, column, constraint or policy changes.
--
-- 1. The newest charging sessions of an organisation (GET /v1/sessions?scope=tenant) were found by reading and sorting every
--    visible session. With 100,000 sessions the first page took about a second (PGlite, synthetic data); in the order of
--    this index it takes milliseconds. Plain CREATE INDEX: it blocks writes to charging_sessions while it is built, a
--    matter of seconds at that size, and migrations run before the API starts.
CREATE INDEX charging_sessions_requested ON charging_sessions (requested_at DESC);

-- 2. Every table says what it is for. The data dictionary (docs/handbook/reference/schema.md) is made from these comments, and
--    scripts/gen-schema-docs.ts now refuses a table without one.
COMMENT ON TABLE transition_invitations IS 'Invitation of a person to a role in one jurisdiction. Single use; only a hash of the token is kept; a renewed invitation supersedes the earlier one, which stays as history.';
COMMENT ON TABLE transition_reporting_conventions IS 'Versioned reporting convention of a jurisdiction (start month of the fiscal year and how it is labelled), recorded by a publisher. The latest version applies to derived views; submitted data is never relabelled.';
COMMENT ON TABLE energy_commissioning_checklist_items IS 'The fixed list of commissioning checks and their order. The database refuses an acceptance while one of them is missing.';
COMMENT ON TABLE energy_source_precedence IS 'Which source supplies a value when several report it: an ordered list per parameter, for an organisation or one installation. Without a row the documented default applies.';
COMMENT ON TABLE ai_budgets IS 'Monthly hard limit of AI cost for the platform, a product, or a product of one organisation. An organisation without a budget is not entitled to use AI.';
COMMENT ON TABLE ai_budget_alerts IS 'Alerts already raised for a budget and month (50, 80 and 100 percent), so that each is raised once.';
COMMENT ON TABLE ai_controls IS 'One row: the platform-wide emergency switch for all AI requests, with the reason. A missing row counts as switched off.';
COMMENT ON TABLE ai_prices IS 'Versioned price of a model, in USD per million tokens, with its source. Never edited: a new price is a new row. A model without a current price is not used.';
COMMENT ON TABLE ai_usage IS 'One row per AI request: who, which feature, reserved and actual cost, outcome. Questions, evidence and answers are never stored.';
COMMENT ON TABLE ecosystem_consents IS 'An organisation''s agreement that its monthly totals for one indicator may contribute to one jurisdiction. It can expire or be revoked, and is checked again before each release.';
COMMENT ON TABLE ecosystem_contributions IS 'Totals from Energy or Operations offered to a jurisdiction, with small groups suppressed. A workflow of different people; off unless CROSS_PRODUCT_REPORTING is on.';
COMMENT ON TABLE ecosystem_contribution_events IS 'History of each contribution: who moved it from which state to which, and why.';
COMMENT ON TABLE ecosystem_release_ledger IS 'Every figure that was ever shown to an institution for a jurisdiction, indicator and year, also in a preview. New releases are compared with it, so that differences cannot reveal one organisation. Never returned to users.';
COMMENT ON TABLE edge_enrolments IS 'Single-use enrolment code of a gateway: a hash and an end time, never the code itself.';
COMMENT ON TABLE edge_gateway_keys IS 'Public keys a gateway has presented. A key counts only after a person has compared its fingerprint and approved it. The private key never leaves the gateway.';
COMMENT ON TABLE edge_equipment_mappings IS 'Which registered equipment a gateway reads, with which profile, at which private local address. Removed mappings stay as history.';
COMMENT ON TABLE edge_batches IS 'Each telemetry batch Tropos Core has kept, with the acknowledgement it gave. A repeated batch gets the same answer; the same id with other content is refused.';
COMMENT ON TABLE edge_data_loss IS 'Readings a gateway reports as lost (full queue, damaged file): period, number if known, reason. Counted once per incident.';
COMMENT ON TABLE edge_request_nonces IS 'Single-use numbers of signed gateway requests, so that a recorded request cannot be sent again. Old rows are deleted.';
COMMENT ON TABLE service_visit_events IS 'Append-only history of a visit: who changed its state or its assignee, when, and with which note.';
COMMENT ON TABLE field_observations IS 'What a person saw on site: text, kind, severity, optional equipment, photograph and place. Append-only; the record belongs to the customer.';
COMMENT ON TABLE field_form_responses IS 'Answers to a form of a visit. Each saving raises the version; a saving based on an older version is a conflict, never an overwrite.';
COMMENT ON TABLE field_instruments IS 'Measuring instruments of an organisation. Shown as calibrated only with a stored calibration document and a due date that has not passed.';
COMMENT ON TABLE field_time_entries IS 'Working time a person recorded for a visit, approved or rejected by someone else in the same organisation. No rates, costs or pay. Not visible to the customer.';
COMMENT ON TABLE fleet_plan_items IS 'One vehicle in a saved charging plan, with the facts the advice was based on at that time. Advice only: no charger is controlled.';
COMMENT ON TABLE outbound_messages IS 'Messages to be sent (invitations, notices) and what became of them. Secrets are encrypted and erased after delivery. Nothing is sent while MAIL_PROVIDER is off.';
COMMENT ON TABLE public_data_sources IS 'Register of public data sources: publisher, licence, what may be done with the data, and when that was last reviewed. A source without cleared rights is not shown.';
COMMENT ON TABLE public_indicators IS 'Indicators of a public source with their own licence position and whether they may be shown, exported or given out by the API.';
COMMENT ON TABLE public_ingestion_runs IS 'Each import of public data: source, checksum of the file, and how many rows were new, unchanged, revised or refused.';
COMMENT ON TABLE public_charging_site_confirmations IS 'Which import last contained a public charging site, so that a site which has disappeared from the source is not shown as current.';
COMMENT ON TABLE schema_compat IS 'For each migration, the oldest application schema that still works with it. The readiness check refuses a database that is newer than the application can handle.';

INSERT INTO schema_compat (name, min_app_schema, kind, evidence) VALUES
  ('0090_session_order_and_table_comments.sql', '0080_edge_gateways.sql', 'additive', 'additive: one index and table comments; no build depends on them');
