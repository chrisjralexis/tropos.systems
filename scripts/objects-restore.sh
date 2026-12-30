#!/usr/bin/env bash
# Restore an objects backup into an EMPTY target (never over live storage), verifying checksums.
#   scripts/objects-restore.sh backups/tropos-objects-<stamp>.tar.gz /restore/objects
#   S3_ENDPOINT=https://… scripts/objects-restore.sh backups/tropos-objects-<stamp>.tar.gz s3://<an empty bucket>     (AWS_* keys that may write it)
# Then `cli.mjs documents-verify` in the restored system: every record has its file, with the hash recorded at the upload.
set -euo pipefail
. "$(dirname "$0")/backup-tools.sh"
archive="$(cd "$(dirname "${1:?archive}")" && pwd)/$(basename "$1")"; target="${2:?target directory or s3://bucket}"
[ "$(sha256sum < "$archive")" = "$(cut -d' ' -f1 "$archive.sha256")  -" ] || { echo "checksum mismatch"; exit 1; }
manifest="${archive%.tar.gz}.manifest"
case "$target" in
s3://*)
  [ -z "$(awstool s3api list-objects-v2 --bucket "${target#s3://}" --max-items 1 --query 'Contents[0].Key' --output text | grep -v '^None$' || true)" ] || { echo "target $target is not empty — refusing to restore over existing files"; exit 1; }
  dir="$(mktemp -d)"; trap 'rm -rf "$dir"' EXIT ;;
*)
  mkdir -p "$target"; dir="$target"
  [ -z "$(ls -A "$target")" ] || { echo "target $target is not empty — refusing to restore over existing files"; exit 1; } ;;
esac
tar -C "$dir" -xzf "$archive"
[ ! -s "$manifest" ] || ( cd "$dir" && sha256sum -c --quiet "$manifest" ) # a system that never stored a file has an empty one
[ "$dir" = "$target" ] || awstool s3 sync "$dir" "$target" --only-show-errors ${S3_SERVER_SIDE_ENCRYPTION:+$([ "$S3_SERVER_SIDE_ENCRYPTION" = AES256 ] && echo "--sse AES256")}
echo "objects restored to $target ($(wc -l < "$manifest") objects, checksums verified)"
