#!/usr/bin/env bash
# Logical backup of a Tropos PostgreSQL database (custom format, compressed), with a manifest of what is in it.
# Usage: DATABASE_URL=postgres://<schema owner>… scripts/db-backup.sh [output-dir]
# Managed PostgreSQL should ALSO have provider snapshots + point-in-time recovery enabled;
# this script is the portable, provider-independent copy (keep it in REAP-owned storage).
#
# C.10.8: <file>.manifest has the rows and a hash of the content of every table, read in the SAME snapshot as the dump, so that a
# restored copy can be checked to the last row while the original goes on changing. Tools in a container, alerts: backup-tools.sh.
set -Eeuo pipefail
. "$(dirname "$0")/backup-tools.sh"
: "${DATABASE_URL:?set DATABASE_URL (the schema owner; the running login may not read everything)}"
trap 'say_failed "The database backup"' ERR
out_dir="${1:-backups}"; mkdir -p "$out_dir"; out_dir="$(cd "$out_dir" && pwd)"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
export DATABASE_URL FILE="$out_dir/tropos-$stamp.dump"
pgtool sh -c 'psql -X -q -v ON_ERROR_STOP=1 "$DATABASE_URL"' > "$FILE.manifest" <<SQL
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT pg_export_snapshot() AS snap \\gset
\\setenv SNAP :snap
\\! pg_dump --snapshot="\$SNAP" --format=custom --no-owner --file="\$FILE" "\$DATABASE_URL" || rm -f "\$FILE"
\\i $HERE/db-manifest.sql
SELECT '#taken', to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), coalesce(max(id), 0) FROM audit_events;
COMMIT;
SQL
[ -s "$FILE" ] || { echo "pg_dump wrote nothing" >&2; false; }
( cd "$out_dir" && sha256sum "$(basename "$FILE")" > "$(basename "$FILE").sha256" )
echo "backup written: $FILE ($(du -h "$FILE" | cut -f1)), $(grep -vc '^#' "$FILE.manifest") tables, $(awk -F'\t' '!/^#/{n+=$2} END{print n+0}' "$FILE.manifest") rows, checksum $FILE.sha256"
say_done
