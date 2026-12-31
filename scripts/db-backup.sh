#!/usr/bin/env bash
# Logical backup of a Tropos PostgreSQL database (custom format, compressed), with a manifest of what is in it.
# Usage: DATABASE_URL=postgres://<schema owner>… scripts/db-backup.sh [output-dir]
# Managed PostgreSQL should ALSO have provider snapshots + point-in-time recovery enabled;
# this script is the portable, provider-independent copy (keep it in REAP-owned storage).
#
# C.10.8: <file>.manifest has the rows and a hash of the content of every table, read in the SAME snapshot as the dump, so that a
# restored copy can be checked to the last row while the original goes on changing. Tools in a container, alerts: backup-tools.sh.
# Stage 5: <file>.files lists the stored files that this dump knows (state, SHA-256 of the upload, key), from the same snapshot. objects-backup.sh compares
# its copy with it, so that a file which is already gone is noticed on the day of the backup and not on the day of the disaster.
set -Eeuo pipefail
. "$(dirname "$0")/backup-tools.sh"
: "${DATABASE_URL:?set DATABASE_URL (the schema owner; the running login may not read everything)}"
trap 'say_failed "The database backup"' ERR
export DATABASE_URL; out_dir="${1:-backups}"
need_programs awk sha256sum
look_at_database "SELECT to_regclass('public.schema_migrations') IS NOT NULL, (SELECT count(*) FROM pg_tables WHERE schemaname = 'public' AND NOT has_table_privilege(format('%I.%I', schemaname, tablename), 'SELECT')), pg_database_size(current_database())" psql pg_dump
IFS='|' read -r tropos hidden size <<< "$ROW"
[ "${tropos:-t}" = t ] || problem "this database is not one of Tropos: it has no schema_migrations" "a backup of the wrong database would pass for one of Tropos" "check the name of the database in DATABASE_URL"
[ "${hidden:-0}" = 0 ] || problem "this login may not read $hidden of the tables" "they would be missing in the copy" "use the login that owns the schema (tropos_owner), not the running one"
# The last copy says best how large the next one is; without one, no copy is larger than the database.
last="$(find "$out_dir" -maxdepth 1 -type f -name 'tropos-2*.dump' -printf '%f %s\n' 2> /dev/null | sort | tail -1 | cut -d' ' -f2 || true)"
can_write_to "$out_dir" "$([ -n "$last" ] && echo $((last * 3 / 2)) || echo "${size:-0}")"
checked
out_dir="$(cd "$out_dir" && pwd)"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
export FILE="$out_dir/tropos-$stamp.dump"
pgtool sh -c 'psql -X -q -v ON_ERROR_STOP=1 "$DATABASE_URL"' > "$FILE.manifest" <<SQL
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT pg_export_snapshot() AS snap \\gset
\\setenv SNAP :snap
\\! pg_dump --snapshot="\$SNAP" --format=custom --no-owner --file="\$FILE" "\$DATABASE_URL" || rm -f "\$FILE"
\\i $HERE/db-manifest.sql
\\getenv file FILE
\\set files :file '.files'
\\o :files
SELECT state, sha256, regexp_replace(storage_ref, '^(local|s3)://', '') FROM documents WHERE state IN ('stored', 'quarantined') AND deleted_at IS NULL AND storage_ref ~ '^(local|s3)://' ORDER BY id;
\\o
SELECT '#files', count(*) FROM documents WHERE state IN ('stored', 'quarantined') AND deleted_at IS NULL AND storage_ref ~ '^(local|s3)://';
SELECT '#taken', to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), coalesce(max(id), 0) FROM audit_events;
COMMIT;
SQL
[ -s "$FILE" ] || { echo "pg_dump wrote nothing" >&2; false; }
# psql says nothing when what it writes is cut off, for example by a full disk. The last line closes the manifest: how many lines stand above it, and their hash.
tail -n 1 "$FILE.manifest" | grep -q '^#taken' && [ "$(grep -c . "$FILE.files")" = "$(awk -F'\t' '$1 == "#files" { print $2 }' "$FILE.manifest")" ] || { echo "the manifest or the list of files is not complete" >&2; false; }
printf '#complete\t%s\t%s\n' "$(grep -c '' "$FILE.manifest")" "$(sha256sum < "$FILE.manifest" | cut -d' ' -f1)" >> "$FILE.manifest"
( cd "$out_dir" && sha256sum "$(basename "$FILE")" > "$(basename "$FILE").sha256" )
echo "backup written: $FILE ($(du -h "$FILE" | cut -f1)), $(grep -vc '^#' "$FILE.manifest") tables, $(awk -F'\t' '!/^#/{n+=$2} END{print n+0}' "$FILE.manifest") rows, $(grep -c . "$FILE.files" || true) stored files known, checksum $FILE.sha256"
say_done
