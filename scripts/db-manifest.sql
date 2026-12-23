-- C.10.8: what is in every table, as one line each: name, rows, hash of the content (order does not matter). Used by db-backup.sh, in the same
-- snapshot as the dump, and by db-restore.sh and db-verify.sh on the copy. Read-only. Text output must not depend on the session.
SET timezone = 'UTC'; SET datestyle = 'ISO, YMD'; SET intervalstyle = 'iso_8601'; SET extra_float_digits = 1; SET bytea_output = 'hex'; SET statement_timeout = 0;
\pset format unaligned
\pset tuples_only on
\pset fieldsep '\t'
SELECT format('SELECT %L, count(*), coalesce(md5(string_agg(md5(t::text), '''' ORDER BY md5(t::text))), ''-'') FROM %I.%I t', tablename, schemaname, tablename) FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename COLLATE "C" \gexec
-- What protects the data has to come back as well, not only the data.
SELECT '#row-level-security', count(*), md5(coalesce(string_agg(tablename, ',' ORDER BY tablename COLLATE "C"), '')) FROM pg_tables WHERE schemaname = 'public' AND rowsecurity;
SELECT '#policies', count(*), md5(coalesce(string_agg(concat_ws('|', tablename, policyname, permissive, roles::text, cmd, qual, with_check), ',' ORDER BY tablename COLLATE "C", policyname COLLATE "C"), '')) FROM pg_policies WHERE schemaname = 'public';
SELECT '#triggers', count(*), md5(coalesce(string_agg(pg_get_triggerdef(t.oid), ',' ORDER BY pg_get_triggerdef(t.oid) COLLATE "C"), '')) FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public' AND NOT t.tgisinternal;
SELECT '#rights', count(*), md5(coalesce(string_agg(concat_ws('|', table_name, grantee, privilege_type), ',' ORDER BY table_name COLLATE "C", grantee COLLATE "C", privilege_type COLLATE "C"), '')) FROM information_schema.role_table_grants WHERE table_schema = 'public' AND grantee IN ('tropos_app', 'tropos_system', 'tropos_evidence_custodian');
