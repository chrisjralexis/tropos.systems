-- C.10.8: what is in every table, as one line each: name, rows, hash of the content (order does not matter). Used by db-backup.sh, in the same
-- snapshot as the dump, and by db-restore.sh and db-verify.sh on the copy. Read-only. Text output must not depend on the session.
SET timezone = 'UTC'; SET datestyle = 'ISO, YMD'; SET intervalstyle = 'iso_8601'; SET extra_float_digits = 1; SET bytea_output = 'hex'; SET statement_timeout = 0;
\pset format unaligned
\pset tuples_only on
\pset fieldsep '\t'
SELECT format('SELECT %L, count(*), coalesce(md5(string_agg(md5(t::text), '''' ORDER BY md5(t::text))), ''-'') FROM %I.%I t', tablename, schemaname, tablename) FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename COLLATE "C" \gexec
-- What protects the data has to come back as well, not only the data. Conditions and defaults are compared by their text without brackets and spaces, because
-- PostgreSQL sets other brackets after a restore; a rule that was changed in nothing but its brackets is therefore not noticed. The owner of the tables is left
-- out, because its name may be another one on the new server, and so is whatever belongs to an extension.
SELECT '#row-level-security', count(*), md5(coalesce(string_agg(concat_ws('|', relname, relforcerowsecurity), ',' ORDER BY relname COLLATE "C"), '')) FROM pg_class WHERE relnamespace = 'public'::regnamespace AND relrowsecurity;
SELECT '#policies', count(*), md5(coalesce(string_agg(concat_ws('|', tablename, policyname, permissive, roles::text, cmd, qual, with_check), ',' ORDER BY tablename COLLATE "C", policyname COLLATE "C"), '')) FROM pg_policies WHERE schemaname = 'public';
-- tgenabled: a trigger that is there and switched off protects nothing.
SELECT '#triggers', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (SELECT concat_ws('|', pg_get_triggerdef(t.oid), t.tgenabled) AS x FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE c.relnamespace = 'public'::regnamespace AND NOT t.tgisinternal) y;
-- Those that keep the foreign keys belong to PostgreSQL. Their names are numbers that a restore makes anew, so only where they are and whether they work is compared.
SELECT '#triggers-of-foreign-keys', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (SELECT concat_ws('|', c.relname, t.tgtype, t.tgenabled) AS x FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid WHERE c.relnamespace = 'public'::regnamespace AND t.tgisinternal) y;
SELECT '#constraints', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (SELECT concat_ws('|', c.relname, k.conname, k.contype, k.convalidated, regexp_replace(pg_get_constraintdef(k.oid), '[()\s]', '', 'g')) AS x
  FROM pg_constraint k JOIN pg_class c ON c.oid = k.conrelid WHERE k.connamespace = 'public'::regnamespace AND k.contype IN ('c', 'f', 'p', 'u', 'x')) y;
SELECT '#columns', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (SELECT concat_ws('|', c.relname, a.attname, format_type(a.atttypid, a.atttypmod), a.attnotnull, a.attidentity::text, a.attgenerated::text, regexp_replace(pg_get_expr(d.adbin, d.adrelid), '[()\s]', '', 'g')) AS x
  FROM pg_attribute a JOIN pg_class c ON c.oid = a.attrelid LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm') AND a.attnum > 0 AND NOT a.attisdropped) y;
SELECT '#indexes', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (SELECT concat_ws('|', i.indisvalid, regexp_replace(pg_get_indexdef(i.indexrelid), '[()\s]', '', 'g')) AS x
  FROM pg_index i JOIN pg_class c ON c.oid = i.indexrelid WHERE c.relnamespace = 'public'::regnamespace) y;
SELECT '#views', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (SELECT concat_ws('|', c.relname, c.relkind::text, c.reloptions::text, regexp_replace(pg_get_viewdef(c.oid), '[()\s]', '', 'g')) AS x FROM pg_class c WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('v', 'm')) y;
SELECT '#functions', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (SELECT concat_ws('|', p.proname, pg_get_function_identity_arguments(p.oid), p.prosecdef, p.provolatile, p.proconfig::text, md5(p.prosrc)) AS x
  FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')) y;
-- Who may do what, with everybody (PUBLIC) and with every other role that has a right, and not only with the three of Tropos.
SELECT '#rights', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (SELECT concat_ws('|', c.relname, coalesce(g.rolname, 'PUBLIC'), a.privilege_type, a.is_grantable) AS x
  FROM pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a LEFT JOIN pg_roles g ON g.oid = a.grantee WHERE c.relnamespace = 'public'::regnamespace AND c.relkind IN ('r', 'p', 'v', 'm') AND a.grantee <> c.relowner) y;
SELECT '#rights-functions-sequences', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (
  SELECT concat_ws('|', r.rolname, p.proname, pg_get_function_identity_arguments(p.oid), has_function_privilege(r.oid, p.oid, 'EXECUTE')) AS x FROM pg_roles r, pg_proc p
    WHERE r.rolname IN ('tropos_app', 'tropos_system', 'tropos_evidence_custodian') AND p.pronamespace = 'public'::regnamespace AND NOT EXISTS (SELECT 1 FROM pg_depend d WHERE d.objid = p.oid AND d.deptype = 'e')
  UNION ALL SELECT concat_ws('|', r.rolname, c.relname, has_sequence_privilege(r.oid, c.oid, 'USAGE'), has_sequence_privilege(r.oid, c.oid, 'UPDATE')) FROM pg_roles r, pg_class c
    WHERE r.rolname IN ('tropos_app', 'tropos_system', 'tropos_evidence_custodian') AND c.relkind = 'S' AND c.relnamespace = 'public'::regnamespace) y;
SELECT '#rights-columns', count(*), md5(coalesce(string_agg(x, ',' ORDER BY x COLLATE "C"), '')) FROM (SELECT concat_ws('|', c.relname, t.attname, coalesce(g.rolname, 'PUBLIC'), a.privilege_type, a.is_grantable) AS x
  FROM pg_attribute t JOIN pg_class c ON c.oid = t.attrelid CROSS JOIN LATERAL aclexplode(t.attacl) a LEFT JOIN pg_roles g ON g.oid = a.grantee WHERE c.relnamespace = 'public'::regnamespace AND NOT t.attisdropped AND a.grantee <> c.relowner) y;
