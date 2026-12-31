#!/usr/bin/env bash
# Is a restored copy the same as the backup, to the last row? (C.10.8; before, eight totals were compared, none of them of Energy or Field.)
#   TARGET_DATABASE_URL=… scripts/db-verify.sh backups/tropos-….dump.manifest     against what the backup had, before any later migration
#   SOURCE_DATABASE_URL=… TARGET_DATABASE_URL=… scripts/db-verify.sh              against a source that nobody changes meanwhile
# Compares the rows and the content of every table, and what protects them: row-level security and its policies, triggers, rules, columns, indexes, views,
# functions, and the rights of every role. In the copy itself: every counter of ids stands behind the highest id that is there, or the first new record would
# be refused; and none of the roles of Tropos may pass row-level security.
#   TROPOS_OLD_BACKUP=yes   the manifest is from before Stage 5 and has no last line: only the tables are compared, and that is said
set -euo pipefail
. "$(dirname "$0")/backup-tools.sh"
: "${TARGET_DATABASE_URL:?}"
need_programs awk sha256sum diff grep
DATABASE_URL="$TARGET_DATABASE_URL" look_at_database "SELECT 1" psql
[ -n "${1:-}" ] || [ -z "${SOURCE_DATABASE_URL:-}" ] || DATABASE_URL="$SOURCE_DATABASE_URL" look_at_database "SELECT 1" psql
checked
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
manifest() { DATABASE_URL="$1" pgtool sh -c 'psql -X -q -v ON_ERROR_STOP=1 "$DATABASE_URL" -f "$0"' "$HERE/db-manifest.sql"; }
compared="triggers, rules, columns, indexes, views, functions and rights"
if [ -n "${1:-}" ]; then
  # A manifest that was cut off, or lost a line, would let through what it does not mention. Its last line says how many there were, and their hash.
  if [ "$(tail -n 1 "$1" | cut -f1)" = "#complete" ] && [ "$(tail -n 1 "$1" | cut -f3)" = "$(sed '$d' "$1" | sha256sum | cut -d' ' -f1)" ]; then grep -vE '^#(taken|files|complete)' "$1" > "$work/source"
  elif [ "${TROPOS_OLD_BACKUP:-}" = yes ]; then grep -v '^#' "$1" > "$work/source" || true; compared="NOTHING of what protects the data, because this manifest does not say it completely"
  else echo "MISMATCH: the manifest $(basename "$1") is not complete, or it is from before Stage 5 (then: TROPOS_OLD_BACKUP=yes compares the tables only)"; exit 1; fi
else manifest "${SOURCE_DATABASE_URL:?name the manifest of the backup, or set SOURCE_DATABASE_URL}" > "$work/source"; fi
export DATABASE_URL="$TARGET_DATABASE_URL"; manifest "$TARGET_DATABASE_URL" > "$work/target"
[ -s "$work/source" ] && [ "$(grep -vc '^#' "$work/source")" -gt 10 ] || { echo "MISMATCH: nothing to compare with"; exit 1; }
grep -q '^#' "$work/source" || { grep -v '^#' "$work/target" > "$work/tables"; mv "$work/tables" "$work/target"; }
pgtool sh -c 'psql -X -q -v ON_ERROR_STOP=1 "$DATABASE_URL"' <<'SQL' || { echo "MISMATCH: a counter of ids is behind its table"; exit 1; }
DO $$ DECLARE c record; highest bigint; at bigint; BEGIN
  FOR c IN SELECT s.oid::regclass AS seq, t.oid::regclass AS tab, a.attname AS col FROM pg_class s JOIN pg_depend d ON d.objid = s.oid AND d.classid = 'pg_class'::regclass AND d.refclassid = 'pg_class'::regclass AND d.deptype IN ('a', 'i')
    JOIN pg_class t ON t.oid = d.refobjid JOIN pg_attribute a ON a.attrelid = t.oid AND a.attnum = d.refobjsubid WHERE s.relkind = 'S' LOOP
    EXECUTE format('SELECT max(%I) FROM %s', c.col, c.tab) INTO highest; EXECUTE format('SELECT CASE WHEN is_called THEN last_value ELSE last_value - 1 END FROM %s', c.seq) INTO at;
    IF highest > at THEN RAISE EXCEPTION '% stands at %, but % has % up to %', c.seq, at, c.tab, c.col, highest; END IF;
  END LOOP; END $$;
SQL
if diff -U0 "$work/source" "$work/target" > "$work/diff"; then
  echo "VERIFIED: restored copy matches: $(grep -vc '^#' "$work/target") tables, $(awk -F'\t' '!/^#/{n+=$2} END{print n+0}' "$work/target") rows, content; compared as well: $compared"
else
  echo "MISMATCH (- expected, + found; name, rows, hash of the content):"; grep -E '^[-+][^-+]' "$work/diff" | head -40; exit 1
fi
# Said once more in words: without these, every request would fail or see too much.
priv=$(pgtool sh -c 'psql -X -Atc "SELECT has_table_privilege('"'tropos_app','charging_sessions','SELECT'"') AND NOT has_table_privilege('"'tropos_app','audit_events','DELETE'"') AND NOT has_table_privilege('"'tropos_app','auth_sessions','SELECT'"')" "$DATABASE_URL"')
pass=$(pgtool sh -c 'psql -X -Atc "SELECT string_agg(r.rolname, chr(32)) FROM pg_roles r WHERE r.rolname IN ('"'tropos_app','tropos_system','tropos_evidence_custodian'"') AND (r.rolsuper OR r.rolbypassrls OR r.rolcanlogin OR EXISTS (SELECT 1 FROM pg_auth_members m WHERE m.member = r.oid))" "$DATABASE_URL"')
[ -z "$pass" ] || { echo "roles that may more than on a new Tropos server (superuser, BYPASSRLS, a login, or member of another role): $pass"; exit 1; }
[ "$priv" = "t" ] && echo "application role privileges intact" || { echo "application role privileges wrong after restore"; exit 1; }
