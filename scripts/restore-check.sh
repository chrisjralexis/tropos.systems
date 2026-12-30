#!/usr/bin/env bash
# Can the newest copy be restored? Restores it into a throwaway PostgreSQL on this machine, compares every table and every file with the
# manifests, and removes it again (C.11A). For a weekly run, best on another machine than the one that makes the copies.
#   TROPOS_IMAGE=…@sha256:… scripts/restore-check.sh <folder with the copies>
# It proves that the copy is complete and can be read. It does NOT prove the recovery of the service: that is the drill of docs/58 §3 with
# the real provider, its network, its limits and a person who does it.
set -Eeuo pipefail
. "$(dirname "$0")/backup-tools.sh"
trap 'say_failed "The check of the backup"' ERR
dir="$(cd "${1:?folder with the copies}" && pwd)"; newest() { find "$dir" -maxdepth 1 -name "$1" -printf '%f\n' | sort | tail -1; }
dump="$(newest 'tropos-2*.dump')"; files="$(newest 'tropos-objects-*.tar.gz')"
[ -n "$dump" ] && [ -n "$files" ] || { echo "no copy found in $dir" >&2; false; }
image="${RESTORE_CHECK_IMAGE:-postgres:16}"; export PG_DOCKER_IMAGE="${PG_DOCKER_IMAGE:-$image}"
name="tropos-restore-check-$$"; work="$(mktemp -d)"; trap 'docker rm -f "$name" > /dev/null 2>&1; rm -rf "$work"' EXIT
password="$(openssl rand -hex 16)"; export TROPOS_OWNER_PASSWORD="$(openssl rand -hex 16)" TROPOS_RUNTIME_PASSWORD="$(openssl rand -hex 16)"
POSTGRES_PASSWORD="$password" docker run -d --name "$name" -e POSTGRES_PASSWORD -p 127.0.0.1::5432 "$image" > /dev/null
for _ in $(seq 60); do docker exec "$name" pg_isready -h 127.0.0.1 -q -U postgres && break; sleep 1; done
docker exec -i -e TROPOS_OWNER_PASSWORD -e TROPOS_RUNTIME_PASSWORD "$name" psql -X -q -U postgres -f - < "$HERE/../deploy/managed-db-setup.sql" > /dev/null
port="$(docker port "$name" 5432/tcp | head -1 | sed 's/.*://')"
TOOL_DOCKER_ARGS="--network host" TARGET_DATABASE_URL="postgres://tropos_owner:$TROPOS_OWNER_PASSWORD@127.0.0.1:$port/tropos" "$HERE/db-restore.sh" "$dir/$dump"
"$HERE/objects-restore.sh" "$dir/$files" "$work/objects"
[ ! -f "$dir/$dump.files" ] || { gone="$(files_missing "$dir/$dump.files" "$dir/${files%.tar.gz}.manifest")" || { echo "files that $dump knows are not in $files:" >&2; echo "$gone" >&2; false; }; }
echo "$(date -u +%FT%TZ) restored and compared: $dump, $files"
say_done
