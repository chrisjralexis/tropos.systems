-- Puts a database into recovery mode, by a comment on the database itself (scripts/backup-tools.sh, mark_recovery; read by services/core-api/src/services/recovery.ts).
--   phase=begin  a restoration begins (or a copy that a provider made is found): nobody is let in at all. Also gives backup and taken, both may be empty.
--   phase=open   it came to its end: platform administrators are let in, to reconcile and to accept it. Only after `begin`.
-- There is no phase that ends recovery mode: that is a decision of a person, in the system itself, with its entry in the audit log.
\set ON_ERROR_STOP on
SELECT :'phase' = 'begin' AS begins, :'phase' = 'open' AS opens \gset
\if :begins
SELECT format('COMMENT ON DATABASE %I IS %L', current_database(), 'tropos-recovery ' || jsonb_build_object('id', 'rec_' || left(replace(gen_random_uuid()::text, '-', ''), 20), 'phase', 'restoring',
  'since', to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'), 'backup', nullif(:'backup', ''), 'taken', nullif(:'taken', ''))::text) \gexec
\elif :opens
SELECT format('COMMENT ON DATABASE %I IS %L', current_database(), 'tropos-recovery ' || jsonb_set(substr(shobj_description(oid, 'pg_database'), 17)::jsonb, '{phase}', '"recovery"')::text) FROM pg_database
  WHERE datname = current_database() AND shobj_description(oid, 'pg_database') LIKE 'tropos-recovery {%' \gexec
\else
DO $$ BEGIN RAISE EXCEPTION 'phase is begin or open'; END $$;
\endif
SELECT coalesce(shobj_description(oid, 'pg_database'), '') LIKE 'tropos-recovery {%' AS marked FROM pg_database WHERE datname = current_database() \gset
\if :marked
\else
DO $$ BEGIN RAISE EXCEPTION 'the database has no mark of recovery mode'; END $$;
\endif
