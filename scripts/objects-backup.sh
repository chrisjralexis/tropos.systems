#!/usr/bin/env bash
# Backup of uploaded documents (object storage) to accompany a database backup.
#   Local storage:  OBJECT_STORAGE_DIR=/data/objects scripts/objects-backup.sh [output-dir]
#   S3-compatible:  S3_BUCKET=… S3_ENDPOINT=https://… scripts/objects-backup.sh [output-dir]   (AWS_* keys that may read the bucket)
# Writes a tarball plus a SHA-256 manifest of every object. Take it AFTER the database backup so every
# document row in the dump has its object (objects are immutable; newer extra objects are harmless).
# Then it compares the copy with the files that the newest database backup in the same folder knows (<dump>.files). When one is missing or changed, the copy is
# written all the same, somebody is told, and the script ends with 3: the files that are there are worth keeping, and the gap has to be looked at at once.
set -Eeuo pipefail
. "$(dirname "$0")/backup-tools.sh"
trap 'say_failed "The backup of the stored files"' ERR
out_dir="${1:-backups}"; mkdir -p "$out_dir"; out_dir="$(cd "$out_dir" && pwd)"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
known="$(find "$out_dir" -maxdepth 1 -type f -name 'tropos-*.dump.files' | sort | tail -1)"
src="${OBJECT_STORAGE_DIR:-}"
if [ -n "$src" ] && [ ! -d "$src" ]; then
  # The folder is made with the first upload. Without the word of the database, "nothing was ever stored" and "the disk is not mounted" look alike.
  if [ -n "$known" ] && [ ! -s "$known" ]; then echo "$src does not exist, and the database knows of no stored file: an empty copy is written"; src="$(mktemp -d)"; cleanup="$src"
  else echo "$src does not exist$([ -z "$known" ] && echo ', and there is no list of a database backup beside it that says whether files are expected' || echo ", but the database knows $(grep -c . "$known") stored files")" >&2; false; fi
elif [ -z "$src" ]; then
  : "${S3_BUCKET:?set OBJECT_STORAGE_DIR (local) or S3_BUCKET (S3-compatible)}"
  src="$(mktemp -d)"; cleanup="$src"; awstool s3 sync "s3://$S3_BUCKET" "$src" --only-show-errors
fi
( cd "$src" && find . -type f -print0 | sort -z | xargs -0 -r sha256sum ) > "$out_dir/tropos-objects-$stamp.manifest"
tar -C "$src" -czf "$out_dir/tropos-objects-$stamp.tar.gz" .
( cd "$out_dir" && sha256sum "tropos-objects-$stamp.tar.gz" > "tropos-objects-$stamp.tar.gz.sha256" )
[ -z "${cleanup:-}" ] || rm -rf "$cleanup"
echo "objects backup: $out_dir/tropos-objects-$stamp.tar.gz ($(wc -l < "$out_dir/tropos-objects-$stamp.manifest") objects)"
if [ -z "$known" ]; then echo "not compared with the database: no backup of it in $out_dir (run db-backup.sh first)"
elif gone="$(files_missing "$known" "$out_dir/tropos-objects-$stamp.manifest")"; then echo "every one of the $(grep -c . "$known" || true) files that $(basename "$known" .files) knows is in it${gone:+, except}"; [ -z "$gone" ] || echo "$gone"
else { echo "INCOMPLETE: files that $(basename "$known" .files) knows are not in this copy, or are not what was uploaded"; echo "$gone"; } >&2; ( exit 3 ); fi
say_done
