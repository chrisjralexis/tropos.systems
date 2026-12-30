#!/usr/bin/env bash
# One nightly run: the database, the stored files, and a copy of both at ANOTHER provider, read back and compared (C.11A).
#   scripts/backup-nightly.sh <settings file> <folder on this server>
#   /etc/cron.d/tropos-backup:  10 2 * * * tropos /opt/tropos/scripts/backup-nightly.sh /etc/tropos/backup.env /var/backups/tropos >> /var/log/tropos-backup.log 2>&1
#
# Settings (chmod 600, values in quotes), besides those of db-backup.sh and objects-backup.sh:
#   OFFSITE_S3_ENDPOINT, OFFSITE_S3_BUCKET, OFFSITE_S3_REGION     a private bucket with versions, at another provider than the first copy
#   OFFSITE_AWS_ACCESS_KEY_ID, OFFSITE_AWS_SECRET_ACCESS_KEY      a key that may write, read and list there, and NOT delete
#   OFFSITE_SSE="AES256"                                          when that provider encrypts only what asks for it
#   KEEP_LOCAL_DAYS="14"                                          removes older copies on THIS server, after the new one is safe; without it nothing is removed
# How long copies are kept at the other provider is a rule of its bucket. REAP decides both periods (docs/58 §1).
# Ends with an error and an alert when any part fails: a night without a complete copy elsewhere is a failed night.
set -Eeuo pipefail
. "$(dirname "$0")/backup-tools.sh"
settings="${1:?settings file}"; dir="${2:?folder}"
[ "$(stat -c %a "$settings")" = 600 ] || [ "$(stat -c %a "$settings")" = 400 ] || { echo "$settings holds passwords and can be read by others: chmod 600" >&2; exit 2; }
set -a; . "$settings"; set +a
trap 'say_failed "The nightly backup"' ERR
: "${OFFSITE_S3_BUCKET:?the copy at another provider is part of the backup}" "${OFFSITE_AWS_ACCESS_KEY_ID:?}" "${OFFSITE_AWS_SECRET_ACCESS_KEY:?}"
[ "${OFFSITE_S3_ENDPOINT:-aws}/$OFFSITE_S3_BUCKET" != "${S3_ENDPOINT:-aws}/${S3_BUCKET:-}" ] || { echo "OFFSITE_S3_BUCKET is the bucket of the system itself" >&2; false; }
umask 077; mkdir -p "$dir"; dir="$(cd "$dir" && pwd)"
exec 9> "$dir/.lock"; flock -n 9 || { echo "another backup is still running" >&2; false; }
mark="$dir/.started"; touch "$mark"; sleep 1.1 # newer than the mark, also where a file system counts in seconds
# One alert and one sign of life for the whole night, from here.
( unset ALERT_WEBHOOK_URL BACKUP_PING_URL; "$HERE/db-backup.sh" "$dir" )
# 3: a file that the database knows is gone. What is there is still taken to the other provider; the night counts as failed at its end.
files=0; ( unset ALERT_WEBHOOK_URL BACKUP_PING_URL; "$HERE/objects-backup.sh" "$dir" ) || files=$?
[ "$files" = 0 ] || [ "$files" = 3 ] || ( exit "$files" )
offsite() { S3_ENDPOINT="${OFFSITE_S3_ENDPOINT:-}" S3_REGION="${OFFSITE_S3_REGION:-us-east-1}" AWS_ACCESS_KEY_ID="$OFFSITE_AWS_ACCESS_KEY_ID" AWS_SECRET_ACCESS_KEY="$OFFSITE_AWS_SECRET_ACCESS_KEY" AWS_SESSION_TOKEN="" awstool "$@"; }
to="s3://$OFFSITE_S3_BUCKET/$(date -u +%Y/%m)"; back="$dir/.back"; count=0
mapfile -d '' -t made < <(find "$dir" -maxdepth 1 -type f -name 'tropos-*' -newer "$mark" -print0)
for f in "${made[@]}"; do
  offsite s3 cp "$f" "$to/$(basename "$f")" --only-show-errors ${OFFSITE_SSE:+--sse "$OFFSITE_SSE"}
  rm -f "$back"; offsite s3 cp "$to/$(basename "$f")" "$back" --only-show-errors
  cmp "$f" "$back"; rm -f "$back"; count=$((count + 1))
done
[ "$count" -ge 7 ] || { echo "only $count files of this night were found; expected the dump with its list of files, the archive, two manifests and two checksums" >&2; false; }
[ "$files" = 0 ] || { echo "the copies are at the other provider, but stored files are missing in them (above); nothing older was removed" >&2; ( exit "$files" ); }
if [ -n "${KEEP_LOCAL_DAYS:-}" ]; then find "$dir" -maxdepth 1 -type f -name 'tropos-*' -mtime +"$KEEP_LOCAL_DAYS" -delete; fi
echo "$(date -u +%FT%TZ) complete: $count files here and at the other provider, read back and equal"
say_done
