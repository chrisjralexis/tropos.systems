#!/usr/bin/env bash
# Restore a Tropos backup into an EMPTY target database, check it against the backup's manifest, then apply newer migrations.
# Usage: TARGET_DATABASE_URL=postgres://<schema owner>… scripts/db-restore.sh backups/tropos-YYYYMMDDTHHMMSSZ.dump
# Never restore over a live database: restore into a new one, verify, then switch the app's DATABASE_URL.
#   TROPOS_OLD_BACKUP=yes      the backup has no checksum or no (complete) manifest: restore it, and say what was not compared
#   TROPOS_IMAGE=…@sha256:…   the release's own image applies the migrations, as in a deployment (default: this checkout)
# Before anything is written it checks the server, the programs, the backup and the rights (Stage 5.1). Then it puts the target into RECOVERY MODE: Tropos lets
# only platform administrators into it and starts no work, until one of them has accepted it (docs/58 §3). There is no switch that leaves this out.
# On a new server run deploy/managed-db-setup.sql first: roles belong to a server and are in no dump.
set -euo pipefail
. "$(dirname "$0")/backup-tools.sh"
: "${TARGET_DATABASE_URL:?set TARGET_DATABASE_URL (an empty database)}"
file="$(cd "$(dirname "${1:?backup file}")" && pwd)/$(basename "$1")"; export DATABASE_URL="$TARGET_DATABASE_URL" FILE="$file"
# Without them nobody can say whether the copy is the original. Refused before anything is written; an old backup can be restored all the same, on somebody's word.
for x in sha256 manifest; do [ -f "$file.$x" ] || [ "${TROPOS_OLD_BACKUP:-}" = yes ] || { echo "$(basename "$file").$x is not beside the backup, so nothing could be compared: bring it as well (TROPOS_OLD_BACKUP=yes restores without)"; exit 1; }; done
if [ -f "$file.sha256" ]; then ( cd "$(dirname "$file")" && [ "$(sha256sum < "$file")" = "$(cut -d' ' -f1 "$file.sha256")  -" ] ) || { echo "checksum mismatch"; exit 1; }; fi
sql() { pgtool sh -c 'psql -X -v ON_ERROR_STOP=1 "$DATABASE_URL" "$@"' sh "$@"; }
need_programs awk sha256sum grep diff
look_at_database "SELECT (SELECT pg_has_role(datdba, 'USAGE') FROM pg_database WHERE datname = current_database()), coalesce(has_schema_privilege(to_regnamespace('public'), 'CREATE'), false),
  (SELECT count(*) FROM pg_roles WHERE rolname IN ('tropos_app', 'tropos_system', 'tropos_evidence_custodian')) = 3 OR (SELECT rolsuper OR rolcreaterole FROM pg_roles WHERE rolname = current_user)" psql pg_restore
IFS='|' read -r owner create roles <<< "$ROW"
[ "${owner:-t}" = t ] || problem "this login does not own the target database" "it could neither restore into it nor keep people out until it has been reconciled" "use the login that owns the schema (tropos_owner), and a database that deploy/managed-db-setup.sql made"
[ "${create:-t}" = t ] || problem "this login may not create anything in the target database" "the tables of the backup have to be made there" "use the login that owns the schema (tropos_owner), and a database that deploy/managed-db-setup.sql made"
[ "${roles:-t}" = t ] || problem "the roles of Tropos are not on this server, and this login may not create them" "their rights are in the backup, and a backup holds no roles" "run deploy/managed-db-setup.sql as the administrator of the server first (docs/58 §3)"
if [ -n "${TROPOS_IMAGE:-}" ]; then command -v docker > /dev/null 2>&1 || problem "TROPOS_IMAGE is set, but there is no docker here" "the image applies the newer migrations" "install Docker, or run this from a checkout of the release without TROPOS_IMAGE"
else command -v npx > /dev/null 2>&1 && [ -d "$HERE/../services/core-api/src" ] && [ -d "$HERE/../node_modules" ] || problem "the newer migrations could not be applied from here" "without TROPOS_IMAGE they come from this checkout, with Node.js and its packages" "set TROPOS_IMAGE to the release by digest, or run npm ci first"; fi
if [ "$PROBLEMS" = 0 ]; then
  # An archive of a newer pg_dump cannot be read, or can be read and holds settings that the server refuses half-way.
  # shellcheck disable=SC2016
  if list="$(pgtool sh -c 'LC_ALL=C pg_restore --list "$FILE" 2>&1' < /dev/null)"; then
    from="$(major_of "$(grep -m 1 'Dumped from database version:' <<< "$list" || true)")" by="$(major_of "$(grep -m 1 'Dumped by pg_dump version:' <<< "$list" || true)")"
    [ "$from" = "$PG_MAJOR" ] && [ "$by" = "$PG_MAJOR" ] || problem "the backup was made from PostgreSQL ${from:-(unknown)} with pg_dump ${by:-(unknown)}, and Tropos runs on PostgreSQL $PG_MAJOR" "it may hold settings that the server refuses, and the restoration would stop half-way" "take a backup that was made with the programs of PostgreSQL $PG_MAJOR. If this is the only one, keep it as it is and ask a database administrator: it has to come to $PG_MAJOR by way of a server of its own version"
  elif grep -q 'unsupported version' <<< "$list"; then problem "the backup was written by a newer pg_dump than $PG_MAJOR" "pg_restore $PG_MAJOR cannot read its format" "take a backup that was made with the programs of PostgreSQL $PG_MAJOR"
  else problem "$(basename "$file") cannot be read as a backup" "it is not an archive of pg_dump, or it is cut off" "bring the file once more, from the other provider if need be"; fi
fi
checked
tables=$(sql -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
if [ "$tables" != "0" ]; then echo "target database is not empty ($tables tables) — refusing"; exit 1; fi
# Roles belong to a server, not to a database, so no dump has them. On a new server (the disaster this is for) all three have to exist
# before their rights can be restored. C.10.8: only the first was made here, and a restore on a new server stopped half-way.
sql -qc "DO \$\$ DECLARE r text; BEGIN FOREACH r IN ARRAY ARRAY['tropos_app','tropos_system','tropos_evidence_custodian'] LOOP IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=r) THEN EXECUTE format('CREATE ROLE %I NOLOGIN', r); END IF; END LOOP; END \$\$;"
# From here on nobody is let in, also when this stops half-way: the mark is written before the first row.
taken="$(awk -F'\t' '$1 == "#taken" { print $2 }' "$file.manifest" 2> /dev/null || true)"
mark_recovery begin "$(basename "$file")" "$taken"
finished=""; trap '[ -n "$finished" ] || echo "THE RESTORATION DID NOT COME TO ITS END. Tropos lets nobody into this database. Remove the cause, and begin again with a new, empty one." >&2' EXIT
pgtool sh -c 'pg_restore --no-owner --exit-on-error --dbname="$DATABASE_URL" "$FILE"'
if [ -f "$file.manifest" ]; then "$HERE/db-verify.sh" "$file.manifest"; else echo "NOT COMPARED: there is no manifest. Run scripts/db-verify.sh against the original, if it still exists"; fi
# What was done between the backup and the loss is not known here: a message that waited at the time of the backup and was sent since goes out again (docs/58 §3).
echo "Work that waits in this copy, and starts with the first worker:"
sql -Atq -c "SELECT '  ' || rpad(kind, 28) || count(*) || ' ×' FROM jobs WHERE state IN ('queued', 'running') GROUP BY kind UNION ALL SELECT '  none' WHERE NOT EXISTS (SELECT 1 FROM jobs WHERE state IN ('queued', 'running')) ORDER BY 1"
# Any migrations newer than the backup are applied; existing ones are recorded in schema_migrations.
if [ -n "${TROPOS_IMAGE:-}" ]; then
  # shellcheck disable=SC2086
  release() { docker run --rm ${TOOL_DOCKER_ARGS:---network host} -e DATABASE_URL -e TROPOS_ENV=development -e AUTO_SEED=off "$TROPOS_IMAGE" node services/core-api/dist/cli.mjs "$@"; }
else release() { ( cd "$HERE/../services/core-api" && TROPOS_ENV=development AUTO_SEED=off npx tsx src/db/cli.ts "$@" ); }; fi
release migrate
mark_recovery open; finished=yes
echo "restored $file into the target"
echo "RECOVERY MODE. Whatever was withdrawn after ${taken:-the backup} is in force again in this copy, and what was done since is not in it. Tropos lets only platform administrators in,"
echo "and starts no work, until one of them has reconciled and accepted it: scripts/db-since.sh with the old database, then Operations → Incidents & security (docs/58 §3)."
[[ "$(release recovery 2>&1 || true)" == *"recovery mode: ON"* ]] || echo "WARNING: this release does not know recovery mode and will let EVERYBODY in. Do not open its public hosts before you have reconciled it by hand (docs/58 §3)." >&2
