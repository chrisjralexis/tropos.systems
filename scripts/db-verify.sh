#!/usr/bin/env bash
# Is a restored copy the same as the backup, to the last row? (C.10.8; before, eight totals were compared, none of them of Energy or Field.)
#   TARGET_DATABASE_URL=… scripts/db-verify.sh backups/tropos-….dump.manifest     against what the backup had, before any later migration
#   SOURCE_DATABASE_URL=… TARGET_DATABASE_URL=… scripts/db-verify.sh              against a source that nobody changes meanwhile
# Compares the rows and the content of every table, the row-level security, its policies, the triggers, the rules between tables, the indexes, the functions and
# the rights of the roles.
set -euo pipefail
. "$(dirname "$0")/backup-tools.sh"
: "${TARGET_DATABASE_URL:?}"
work="$(mktemp -d)"; trap 'rm -rf "$work"' EXIT
manifest() { DATABASE_URL="$1" pgtool sh -c 'psql -X -q -v ON_ERROR_STOP=1 "$DATABASE_URL" -f "$0"' "$HERE/db-manifest.sql"; }
if [ -n "${1:-}" ]; then grep -v '^#taken' "$1" > "$work/source"; else manifest "${SOURCE_DATABASE_URL:?name the manifest of the backup, or set SOURCE_DATABASE_URL}" > "$work/source"; fi
export DATABASE_URL="$TARGET_DATABASE_URL"; manifest "$TARGET_DATABASE_URL" > "$work/target"
[ -s "$work/source" ] && [ "$(grep -vc '^#' "$work/source")" -gt 10 ] || { echo "MISMATCH: nothing to compare with"; exit 1; }
# A backup from before a kind of protection was written into the manifest says nothing about it. That is told, and it is no difference.
compared="triggers, rules between tables, indexes, functions and rights"
unsaid=$(comm -13 <(cut -f1 "$work/source" | grep '^#' | sort) <(cut -f1 "$work/target" | grep '^#' | sort))
if [ -n "$unsaid" ]; then compared="triggers and rights to tables"; grep -vFf <(sed 's/$/\t/' <<<"$unsaid") "$work/target" > "$work/known"; mv "$work/known" "$work/target"; echo "not compared, because this backup is older and does not say it: $(tr '\n' ' ' <<<"$unsaid")"; fi
if diff -U0 "$work/source" "$work/target" > "$work/diff"; then
  echo "VERIFIED: restored copy matches: $(grep -vc '^#' "$work/target") tables, $(awk -F'\t' '!/^#/{n+=$2} END{print n+0}' "$work/target") rows, content, row-level security, policies, $compared"
else
  echo "MISMATCH (- expected, + found; name, rows, hash of the content):"; grep -E '^[-+][^-+]' "$work/diff" | head -40; exit 1
fi
# Said once more in words: without these, every request would fail or see too much.
priv=$(pgtool sh -c 'psql -X -Atc "SELECT has_table_privilege('"'tropos_app','charging_sessions','SELECT'"') AND NOT has_table_privilege('"'tropos_app','audit_events','DELETE'"') AND NOT has_table_privilege('"'tropos_app','auth_sessions','SELECT'"')" "$DATABASE_URL"')
[ "$priv" = "t" ] && echo "application role privileges intact" || { echo "application role privileges wrong after restore"; exit 1; }
