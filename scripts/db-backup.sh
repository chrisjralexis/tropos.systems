#!/usr/bin/env bash
# Logical backup of a Tropos PostgreSQL database (custom format, compressed).
# Usage: DATABASE_URL=postgres://… scripts/db-backup.sh [output-dir]
# Managed PostgreSQL should ALSO have provider snapshots + point-in-time recovery enabled;
# this script is the portable, provider-independent copy (keep it in REAP-owned storage).
set -euo pipefail
# Client tools must match the server's major version (a newer pg_dump writes settings an older
# server rejects). Set PG_DOCKER_IMAGE=postgres:16 to run them from the matching image.
pgtool() { local t="$1"; shift; if [ -n "${PG_DOCKER_IMAGE:-}" ]; then docker run --rm --network host -v /tmp:/tmp -v "$PWD":"$PWD" -w "$PWD" "$PG_DOCKER_IMAGE" "$t" "$@"; else "$t" "$@"; fi; }
: "${DATABASE_URL:?set DATABASE_URL}"
out_dir="${1:-backups}"
mkdir -p "$out_dir"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
file="$out_dir/tropos-$stamp.dump"
pgtool pg_dump --format=custom --no-owner --file="$file" "$DATABASE_URL"
sha256sum "$file" > "$file.sha256"
echo "backup written: $file ($(du -h "$file" | cut -f1)), checksum $file.sha256"
