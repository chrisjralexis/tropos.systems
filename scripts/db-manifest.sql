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
-- Stage 4 (docs/121): a copy without its foreign keys, or without the right to call a function, passed as complete. Names, kinds and columns are compared, not the
-- text of a condition: PostgreSQL writes it with other brackets after a restore. Whatever belongs to an extension is left out.
SELECT '#constraints', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (SELECT concat_ws('|', c.relname, k.conname, k.contype, k.convalidated, k.condeferrable, f.relname, k.confdeltype, k.confupdtype,
  (SELECT string_agg(a.attname, '+' ORDER BY u.i) FROM unnest(k.conkey) WITH ORDINALITY u(n, i) JOIN pg_attribute a ON a.attrelid = k.conrelid AND a.attnum = u.n)) AS x
  FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid LEFT JOIN pg_class f ON f.oid = k.confrelid WHERE k.connamespace = 'public'::regnamespace AND k.contype IN ('c', 'f', 'p', 'u', 'x')) y;
SELECT '#indexes', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (SELECT concat_ws('|', t.relname, c.relname, i.indisunique, i.indisvalid, i.indnkeyatts, i.indpred IS NOT NULL) AS x
  FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid JOIN pg_class t ON t.oid = i.indrelid WHERE c.relnamespace = 'public'::regnamespace) y;
SELECT '#functions', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (SELECT concat_ws('|', p.proname, pg_get_function_identity_arguments(p.oid), p.prosecdef, p.provolatile, p.proconfig::text, md5(p.prosrc)) AS x
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')) y;
SELECT '#rights-functions-sequences', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (
  SELECT concat_ws('|', r.rolname, p.proname, pg_get_function_identity_arguments(p.oid), has_function_privilege(r.oid, p.oid, 'EXECUTE')) AS x FROM pg_roles r, pg_proc p
    WHERE r.rolname IN ('tropos_app', 'tropos_system', 'tropos_evidence_custodian') AND p.pronamespace = 'public'::regnamespace AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
  UNION ALL SELECT concat_ws('|', r.rolname, c.relname, has_sequence_privilege(r.oid, c.oid, 'USAGE'), has_sequence_privilege(r.oid, c.oid, 'UPDATE')) FROM pg_roles r, pg_class c
    WHERE r.rolname IN ('tropos_app', 'tropos_system', 'tropos_evidence_custodian') AND c.relkind = 'S' AND c.relnamespace = 'public'::regnamespace) y;
SELECT '#rights-columns', count(*), md5(coalesce(string_agg(concat_ws('|', table_name, column_name, grantee, privilege_type), ',' ORDER BY concat_ws('|', table_name, column_name, grantee, privilege_type) COLLATE "C"), '')) FROM information_schema.role_column_grants WHERE table_schema = 'public' AND grantee IN ('tropos_app', 'tropos_system', 'tropos_evidence_custodian');
