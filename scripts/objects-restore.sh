#!/usr/bin/env bash
# Restore an objects backup into an EMPTY target directory (never over live storage), verifying checksums.
#   scripts/objects-restore.sh backups/tropos-objects-<stamp>.tar.gz /restore/objects
set -euo pipefail
archive="${1:?archive}"; target="${2:?target directory}"
sha256sum -c "$archive.sha256"
mkdir -p "$target"
[ -z "$(ls -A "$target")" ] || { echo "target $target is not empty — refusing to restore over existing files"; exit 1; }
tar -C "$target" -xzf "$archive"
manifest="$(cd "$(dirname "$archive")" && pwd)/$(basename "${archive%.tar.gz}").manifest"
( cd "$target" && sha256sum -c --quiet "$manifest" )
echo "objects restored to $target ($(wc -l < "$manifest") objects, checksums verified)"
