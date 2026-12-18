#!/usr/bin/env bash
# Restore a Tropos backup into an EMPTY target database, then re-apply grants/RLS via migrations.
# Usage: TARGET_DATABASE_URL=postgres://… scripts/db-restore.sh backups/tropos-YYYYMMDDTHHMMSSZ.dump
# Never restore over a live database: restore into a new one, verify, then switch the app's DATABASE_URL.
set -euo pipefail
# Client tools must match the server's major version (a newer pg_dump writes settings an older
# server rejects). Set PG_DOCKER_IMAGE=postgres:16 to run them from the matching image.
pgtool() { local t="$1"; shift; if [ -n "${PG_DOCKER_IMAGE:-}" ]; then docker run --rm --network host -v /tmp:/tmp -v "$PWD":"$PWD" -w "$PWD" "$PG_DOCKER_IMAGE" "$t" "$@"; else "$t" "$@"; fi; }
: "${TARGET_DATABASE_URL:?set TARGET_DATABASE_URL (an empty database)}"
file="${1:?backup file}"
if [ -f "$file.sha256" ]; then sha256sum --check --status "$file.sha256" || { echo "checksum mismatch"; exit 1; }; fi
tables=$(pgtool psql "$TARGET_DATABASE_URL" -Atc "SELECT count(*) FROM information_schema.tables WHERE table_schema='public'")
if [ "$tables" != "0" ]; then echo "target database is not empty ($tables tables) — refusing"; exit 1; fi
# The application role must exist before grants are restored (roles are cluster-wide, not in the dump).
pgtool psql "$TARGET_DATABASE_URL" -qc "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='tropos_app') THEN CREATE ROLE tropos_app NOLOGIN; END IF; END \$\$;"
pgtool pg_restore --no-owner --exit-on-error --dbname="$TARGET_DATABASE_URL" "$file"
# Any migrations newer than the backup are applied; existing ones are recorded in schema_migrations.
( cd "$(dirname "$0")/../services/core-api" && DATABASE_URL="$TARGET_DATABASE_URL" TROPOS_ENV=development AUTO_SEED=off npx tsx src/db/cli.ts migrate )
echo "restored $file into target; run scripts/db-verify.sh against it before switching traffic"
