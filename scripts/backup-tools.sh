# Shared by db-backup.sh, db-restore.sh, db-verify.sh and the two objects-*.sh. Sourced, not run.
#
# Client tools must match the server's major version (a newer pg_dump writes settings an older server rejects). It is checked before anything is written (Stage 5.1).
#   PG_DOCKER_IMAGE=postgres:16   run them from the matching image; AWS_DOCKER_IMAGE=amazon/aws-cli@sha256:… does the same for aws
#   TOOL_DOCKER_ARGS              more arguments for `docker run`, e.g. "-v /path/ca.crt:/run/secrets/pg-ca.crt:ro" (default network: host)
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tool() { # tool <image or ""> <command> <args…>
  local image="$1"; shift
  if [ -z "$image" ]; then "$@"; return; fi
  local net="--network host"; case " ${TOOL_DOCKER_ARGS:-} " in *" --network "*) net="" ;; esac
  # As the person who runs the script, not as root: what the tools write has to belong to that person.
  # shellcheck disable=SC2086
  docker run --rm -i $net --user "$(id -u):$(id -g)" -e HOME=/tmp ${TOOL_DOCKER_ARGS:-} -v "${TMPDIR:-/tmp}":"${TMPDIR:-/tmp}" -v "$PWD":"$PWD" ${FILE:+-v "$(dirname "$FILE")":"$(dirname "$FILE")"} -v "$HERE":"$HERE":ro -w "$PWD" -e DATABASE_URL -e PGPASSWORD -e FILE -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_REGION -e AWS_REQUEST_CHECKSUM_CALCULATION -e AWS_RESPONSE_CHECKSUM_VALIDATION --entrypoint "$1" "$image" "${@:2}"
}
# The programs of PostgreSQL are given the address on their command line, which everybody on the computer can read (ps). So the password is taken out of it and
# handed over in the environment, for that one program only. An address that is not understood here stays as it is: psql says what is wrong with it.
pgtool() {
  local -x DATABASE_URL="${DATABASE_URL:-}"; local password
  if [[ "$DATABASE_URL" =~ ^(postgres(ql)?://[^:@/]*):([^@/]+)@(.*)$ ]]; then
    local start="${BASH_REMATCH[1]}" rest="${BASH_REMATCH[4]}"; password="${BASH_REMATCH[3]}"
    if ! [[ "$password" =~ %([^0-9A-Fa-f]|.[^0-9A-Fa-f]|.?$|00) ]]; then
      local -x PGPASSWORD; password="${password//\\/\\\\}"; printf -v PGPASSWORD '%b' "${password//%/\\x}"; DATABASE_URL="$start@$rest"
    fi
  fi
  tool "${PG_DOCKER_IMAGE:-}" "$@"
}
# Since version 2.23 the aws program adds checksums that several S3-compatible providers refuse; ours are SHA-256, in the manifest.
awstool() { AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required AWS_REGION="${S3_REGION:-us-east-1}" tool "${AWS_DOCKER_IMAGE:-}" aws ${S3_ENDPOINT:+--endpoint-url "$S3_ENDPOINT"} "$@"; } # a provider other than AWS needs its address
# ── Can it be done at all? (Stage 5.1) ──
# Asked before anything is written. Every problem is said at once: what does not fit, why nothing can be done with it, and what to do. An address, a password or
# the words of a program that was given one are never printed: PostgreSQL repeats in its errors what it could not read.
PG_MAJOR=16 # the one that Tropos supports (docs/42): server, pg_dump, pg_restore and psql alike
PROBLEMS=0
problem() { PROBLEMS=$((PROBLEMS + 1)); printf 'CANNOT START: %s\n  why: %s\n  do:  %s\n' "$1" "$2" "$3" >&2; }
need_programs() { # need_programs <command…> on this computer
  local x; for x in "$@"; do command -v "$x" > /dev/null 2>&1 || problem "the program \"$x\" is not on this computer" "the copy is made or compared with it" "install it, or run the script on the server where it is"; done
}
major_of() { sed -n 's/^[^0-9]*\([0-9][0-9]*\).*/\1/p' <<< "$1"; }
look_at_database() { # look_at_database "<SQL that gives one row>" <program of PostgreSQL…>: checks them, the address in DATABASE_URL and the version of the server; the row is in $ROW
  local query="$1" said name version major hint; shift; ROW=""
  hint="use the programs of PostgreSQL $PG_MAJOR: install postgresql-client-$PG_MAJOR and put it first in PATH, or set PG_DOCKER_IMAGE=postgres:$PG_MAJOR"
  if [ -n "${PG_DOCKER_IMAGE:-}" ] && ! command -v docker > /dev/null 2>&1; then problem "PG_DOCKER_IMAGE is set, but there is no docker here" "the programs of PostgreSQL would run in that image" "install Docker, or unset PG_DOCKER_IMAGE and install postgresql-client-$PG_MAJOR"; return 0; fi
  # shellcheck disable=SC2016
  if ! said="$(pgtool sh -c 'q="$1"; shift; export LC_ALL=C PGCONNECT_TIMEOUT="${PGCONNECT_TIMEOUT:-15}"
    for t in "$@"; do if command -v "$t" > /dev/null 2>&1; then printf "program\t%s\t%s\n" "$t" "$("$t" --version 2> /dev/null | head -n 1)"; else printf "program\t%s\t\n" "$t"; fi; done
    command -v psql > /dev/null 2>&1 || exit 0
    if out="$(psql -X -q -At -F "|" -v ON_ERROR_STOP=1 -c "$q" "$DATABASE_URL" 2>&1)"; then printf "row\t%s\n" "$(printf "%s\n" "$out" | tail -n 1)"; else printf "refused\t%s\n" "$(printf "%s" "$out" | tr "\n\t" "  ")"; fi' sh "SELECT current_setting('server_version_num')::int / 10000, x.* FROM ($query) x" "$@" 2> /dev/null < /dev/null)"; then
    problem "the programs of PostgreSQL could not be started${PG_DOCKER_IMAGE:+ in the image of PG_DOCKER_IMAGE}" "nothing can be read or written without them" "$hint"; return 0; fi
  while IFS=$'\t' read -r _ name version; do
    major="$(major_of "$version")"
    if [ -z "$version" ]; then problem "$name is not there" "it is needed for this" "$hint"
    elif [ "$major" != "$PG_MAJOR" ]; then problem "$name is of PostgreSQL ${major:-(unknown version)}, and Tropos runs on PostgreSQL $PG_MAJOR" "a copy that another version writes may hold settings that the server refuses, so that the backup cannot be restored on the day it is needed" "$hint"; fi
  done < <(grep $'^program\t' <<< "$said" || true)
  if grep -q $'^refused\t' <<< "$said"; then
    # What PostgreSQL said may repeat the address. It is recognised, and not shown.
    local why="the reason is not repeated, because it may contain the password" do="check its form (login:password@server:port/database), and that in the password every character such as / @ : # % is percent-encoded; then try it by hand with psql, where nobody else reads"
    case "$(grep $'^refused\t' <<< "$said")" in
      *"password authentication failed"* | *"no password supplied"*) why="the server refused the login or its password"; do="take login and password from the secret store once more" ;;
      *"could not translate host name"*) why="the name of the server is not known here"; do="check the name in the address, and that this computer may reach it" ;;
      *"Connection refused"* | *"timeout expired"* | *"timed out"* | *"unreachable"*) why="nothing answers at that address and port"; do="check that the server runs, the port, and that this computer may reach it" ;;
      *"certificate"* | *"SSL"* | *"no pg_hba.conf entry"*) why="the server and the settings of the address do not agree about the encryption, the certificate or who may connect"; do="check sslmode and sslrootcert (with PG_DOCKER_IMAGE the file has to be mounted: TOOL_DOCKER_ARGS), and the list of allowed computers at the provider" ;;
      *"FATAL:  database "*"does not exist"*) why="there is no database of that name on the server"; do="check the name; a new one is made by deploy/managed-db-setup.sql" ;;
      *"permission denied"*) why="this login may not read what is needed"; do="use the login that owns the schema (tropos_owner), not the running one" ;;
    esac
    problem "the database cannot be opened" "$why" "$do"
  else
    ROW="$(grep $'^row\t' <<< "$said" | cut -f2- || true)"; major="${ROW%%|*}"; ROW="${ROW#*|}"
    if [ -n "$major" ] && [ "$major" != "$PG_MAJOR" ]; then problem "the server is PostgreSQL $major, and Tropos supports PostgreSQL $PG_MAJOR" "nothing of Tropos was tested on it, and a copy of one version does not go into an older one" "use a server of PostgreSQL $PG_MAJOR; an upgrade of the server is a change of its own, with its own test"; ROW=""; fi
  fi
}
can_write_to() { # can_write_to <folder> [bytes that are needed]
  local probe free
  if ! mkdir -p "$1" 2> /dev/null || ! probe="$(mktemp "$1/.tropos-write-XXXXXX" 2> /dev/null)"; then problem "the folder $1 cannot be written to" "the copy has to go there" "create it for this account (chown), mount the disk, or name another folder"; return 0; fi
  rm -f "$probe"; free="$(df -Pk "$1" 2> /dev/null | awk 'NR == 2 { print $4 }')"
  if [ -n "${2:-}" ] && [ -n "$free" ] && [ "$free" -lt "$(($2 / 1024))" ]; then problem "there is not enough room in $1: $((free / 1024)) MB are free and about $(($2 / 1048576)) MB are needed" "a copy that is cut off is no copy" "make room there, or name a folder on another disk"; fi
}
checked() { [ "$PROBLEMS" = 0 ] || { echo "Nothing was written. $PROBLEMS problem$([ "$PROBLEMS" = 1 ] || echo s) to remove first." >&2; return 2; }; }

# ── Recovery mode (services/core-api/src/services/recovery.ts) ──
# A comment on the database itself: it is in no dump and in no table, the copy can be compared as before, and only the owner of the database can write it.
mark_recovery() { # mark_recovery begin <name of the backup> <when it was taken> | open
  pgtool sh -c 'psql -X -q -v ON_ERROR_STOP=1 "$@" "$DATABASE_URL" > /dev/null' sh -v phase="$1" -v backup="${2:-}" -v taken="${3:-}" -f "$HERE/db-recovery-mark.sql"
}
# A backup that fails must reach a person: the same address as the alerts of Tropos. The address is a secret and is not put on a command line.
say_failed() {
  local code=$? what="$1"; trap - ERR
  if [ -n "${ALERT_WEBHOOK_URL:-}" ]; then
    printf 'url = "%s"\n' "$ALERT_WEBHOOK_URL" | curl -fsS -m 15 -K - -H 'content-type: application/json' -d "{\"key\":\"backup.failed\",\"summary\":\"$what failed (exit $code); see docs/58 §7\"}" >/dev/null 2>&1 || echo "the alert about it could not be delivered either" >&2
  fi
  exit "$code"
}
# A backup that never started tells nobody anything. BACKUP_PING_URL: an address of the uptime service that expects one call after each success.
say_done() { [ -z "${BACKUP_PING_URL:-}" ] || printf 'url = "%s"\n' "$BACKUP_PING_URL" | curl -fsS -m 15 -K - >/dev/null 2>&1 || echo "the uptime service could not be told" >&2; }
# The files that a dump knows (its .files) against the manifest of a copy of the files. Prints what is missing or changed, one key in a line, and ends with 1
# when a stored file is. One that was still waiting for the malware check may have been refused and removed since: it is told, and is no error.
files_missing() { # files_missing <….dump.files> <tropos-objects-….manifest>
  awk -F'\t' 'FILENAME == ARGV[1] { have[substr($0, 69)] = substr($0, 1, 64); next } NF >= 3 { if (!($3 in have)) { if ($1 == "stored") { print "  missing: " $3; bad++ } else print "  waited for the malware check and is not there: " $3 }
    else if (have[$3] != $2) { print "  not the file that was uploaded: " $3; bad++ } } END { exit bad > 0 }' "$2" "$1"
}
