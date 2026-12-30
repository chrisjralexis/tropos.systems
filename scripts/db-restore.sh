#!/usr/bin/env bash
# Restore a Tropos backup into an EMPTY target database, check it against the backup's manifest, then apply newer migrations.
# Usage: TARGET_DATABASE_URL=postgres://<schema owner>… scripts/db-restore.sh backups/tropos-YYYYMMDDTHHMMSSZ.dump
# Never restore over a live database: restore into a new one, verify, then switch the app's DATABASE_URL.
#   TROPOS_OLD_BACKUP=yes      the backup has no checksum or no (complete) manifest: restore it, and say what was not compared
#   TROPOS_IMAGE=…@sha256:…   the release's own image applies the migrations, as in a deployment (default: this checkout)
# On a new server run deploy/managed-db-setup.sql first: roles belong to a server and are in no dump.
set -euo pipefail
. "$(dirname "$0")/backup-tools.sh"
: "${TARGET_DATABASE_URL:?set TARGET_DATABASE_URL (an empty database)}"
file="$(cd "$(dirname "${1:?backup file}")" && pwd)/$(basename "$1")"; export DATABASE_URL="$TARGET_DATABASE_URL" FILE="$file"
# Without them nobody can say whether the copy is the original. Refused before anything is written; an old backup can be restored all the same, on somebody's word.
for x in sha256 manifest; do [ -f "$file.$x" ] || [ "${TROPOS_OLD_BACKUP:-}" = yes ] || { echo "$(basename "$file").$x is not beside the backup, so nothing could be compared: bring it as well (TROPOS_OLD_BACKUP=yes restores without)"; exit 1; }; done
if [ -f "$file.sha256" ]; then ( cd "$(dirname "$file")" && [ "$(sha256sum < "$file")" = "$(cut -d' ' -f1 "$file.sha256")  -" ] ) || { echo "checksum mismatch"; exit 1; }; fi
sql() { pgtool sh -c 'psql -X -v ON_ERROR_STOP=1 "$DATABASE_URL" "$@"' sh "$@"; }
tables=$(sql -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
if [ "$tables" != "0" ]; then echo "target database is not empty ($tables tables) — refusing"; exit 1; fi
# Roles belong to a server, not to a database, so no dump has them. On a new server (the disaster this is for) all three have to exist
# before their rights can be restored. C.10.8: only the first was made here, and a restore on a new server stopped half-way.
sql -qc "DO \$\$ DECLARE r text; BEGIN FOREACH r IN ARRAY ARRAY['tropos_app','tropos_system','tropos_evidence_custodian'] LOOP IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname=r) THEN EXECUTE format('CREATE ROLE %I NOLOGIN', r); END IF; END LOOP; END \$\$;"
pgtool sh -c 'pg_restore --no-owner --exit-on-error --dbname="$DATABASE_URL" "$FILE"'
if [ -f "$file.manifest" ]; then "$HERE/db-verify.sh" "$file.manifest"; else echo "NOT COMPARED: there is no manifest. Run scripts/db-verify.sh against the original, if it still exists"; fi
# What was done between the backup and the loss is not known here: a message that waited at the time of the backup and was sent since goes out again (docs/58 §3).
echo "Work that waits in this copy, and starts with the first worker:"
sql -Atq -c "SELECT '  ' || rpad(kind, 28) || count(*) || ' ×' FROM jobs WHERE state IN ('queued', 'running') GROUP BY kind UNION ALL SELECT '  none' WHERE NOT EXISTS (SELECT 1 FROM jobs WHERE state IN ('queued', 'running')) ORDER BY 1"
# Any migrations newer than the backup are applied; existing ones are recorded in schema_migrations.
if [ -n "${TROPOS_IMAGE:-}" ]; then
  # shellcheck disable=SC2086
  docker run --rm ${TOOL_DOCKER_ARGS:---network host} -e DATABASE_URL -e TROPOS_ENV=development -e AUTO_SEED=off "$TROPOS_IMAGE" node services/core-api/dist/cli.mjs migrate
else ( cd "$HERE/../services/core-api" && TROPOS_ENV=development AUTO_SEED=off npx tsx src/db/cli.ts migrate ); fi
echo "restored $file into the target"
