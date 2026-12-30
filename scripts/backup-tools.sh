# Shared by db-backup.sh, db-restore.sh, db-verify.sh and the two objects-*.sh. Sourced, not run.
#
# Client tools must match the server's major version (a newer pg_dump writes settings an older server rejects).
#   PG_DOCKER_IMAGE=postgres:16   run them from the matching image; AWS_DOCKER_IMAGE=amazon/aws-cli@sha256:… does the same for aws
#   TOOL_DOCKER_ARGS              more arguments for `docker run`, e.g. "-v /path/ca.crt:/run/secrets/pg-ca.crt:ro" (default network: host)
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
tool() { # tool <image or ""> <command> <args…>
  local image="$1"; shift
  if [ -z "$image" ]; then "$@"; return; fi
  local net="--network host"; case " ${TOOL_DOCKER_ARGS:-} " in *" --network "*) net="" ;; esac
  # As the person who runs the script, not as root: what the tools write has to belong to that person.
  # shellcheck disable=SC2086
  docker run --rm -i $net --user "$(id -u):$(id -g)" -e HOME=/tmp ${TOOL_DOCKER_ARGS:-} -v "${TMPDIR:-/tmp}":"${TMPDIR:-/tmp}" -v "$PWD":"$PWD" ${FILE:+-v "$(dirname "$FILE")":"$(dirname "$FILE")"} -v "$HERE":"$HERE":ro -w "$PWD" -e DATABASE_URL -e FILE -e AWS_ACCESS_KEY_ID -e AWS_SECRET_ACCESS_KEY -e AWS_REGION -e AWS_REQUEST_CHECKSUM_CALCULATION -e AWS_RESPONSE_CHECKSUM_VALIDATION --entrypoint "$1" "$image" "${@:2}"
}
pgtool() { tool "${PG_DOCKER_IMAGE:-}" "$@"; }
# Since version 2.23 the aws program adds checksums that several S3-compatible providers refuse; ours are SHA-256, in the manifest.
awstool() { AWS_REQUEST_CHECKSUM_CALCULATION=when_required AWS_RESPONSE_CHECKSUM_VALIDATION=when_required AWS_REGION="${S3_REGION:-us-east-1}" tool "${AWS_DOCKER_IMAGE:-}" aws ${S3_ENDPOINT:+--endpoint-url "$S3_ENDPOINT"} "$@"; } # a provider other than AWS needs its address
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
