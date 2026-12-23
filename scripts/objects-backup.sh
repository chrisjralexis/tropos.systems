#!/usr/bin/env bash
# Backup of uploaded documents (object storage) to accompany a database backup.
#   Local storage:  OBJECT_STORAGE_DIR=/data/objects scripts/objects-backup.sh [output-dir]
#   S3-compatible:  S3_BUCKET=… S3_ENDPOINT=https://… scripts/objects-backup.sh [output-dir]   (AWS_* keys that may read the bucket)
# Writes a tarball plus a SHA-256 manifest of every object. Take it AFTER the database backup so every
# document row in the dump has its object (objects are immutable; newer extra objects are harmless).
set -Eeuo pipefail
. "$(dirname "$0")/backup-tools.sh"
trap 'say_failed "The backup of the stored files"' ERR
out_dir="${1:-backups}"; mkdir -p "$out_dir"; out_dir="$(cd "$out_dir" && pwd)"
stamp="$(date -u +%Y%m%dT%H%M%SZ)"
src="${OBJECT_STORAGE_DIR:-}"
if [ -z "$src" ]; then
  : "${S3_BUCKET:?set OBJECT_STORAGE_DIR (local) or S3_BUCKET (S3-compatible)}"
  src="$(mktemp -d)"; cleanup="$src"; awstool s3 sync "s3://$S3_BUCKET" "$src" --only-show-errors
fi
( cd "$src" && find . -type f -print0 | sort -z | xargs -0 -r sha256sum ) > "$out_dir/tropos-objects-$stamp.manifest"
tar -C "$src" -czf "$out_dir/tropos-objects-$stamp.tar.gz" .
( cd "$out_dir" && sha256sum "tropos-objects-$stamp.tar.gz" > "tropos-objects-$stamp.tar.gz.sha256" )
[ -z "${cleanup:-}" ] || rm -rf "$cleanup"
echo "objects backup: $out_dir/tropos-objects-$stamp.tar.gz ($(wc -l < "$out_dir/tropos-objects-$stamp.manifest") objects)"
say_done
