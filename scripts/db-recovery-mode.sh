#!/usr/bin/env bash
# Puts a copy that a PROVIDER made (point-in-time recovery, a snapshot) into recovery mode, as scripts/db-restore.sh does by itself (Stage 5.1, docs/58 §3).
#   TARGET_DATABASE_URL=postgres://<schema owner>… scripts/db-recovery-mode.sh --this-is-a-restored-copy [<the moment that was restored, UTC>]
# At once nobody but platform administrators is let into that database, and no work starts in it, until one of them has accepted it.
# Never run it on the running system: everybody would be signed out. Run it before Tropos is started on the copy.
set -euo pipefail
. "$(dirname "$0")/backup-tools.sh"
[ "${1:-}" = "--this-is-a-restored-copy" ] || { echo "usage: TARGET_DATABASE_URL=… $0 --this-is-a-restored-copy [<the moment that was restored>]. It keeps everybody out of that database." >&2; exit 2; }
: "${TARGET_DATABASE_URL:?set TARGET_DATABASE_URL (the copy, with the login that owns the schema)}"; export DATABASE_URL="$TARGET_DATABASE_URL"
look_at_database "SELECT to_regclass('public.schema_migrations') IS NOT NULL, (SELECT pg_has_role(datdba, 'USAGE') FROM pg_database WHERE datname = current_database())" psql
IFS='|' read -r tropos owner <<< "$ROW"
[ "${tropos:-t}" = t ] || problem "this database is not one of Tropos: it has no schema_migrations" "there is nothing to protect in it" "check the name of the database"
[ "${owner:-t}" = t ] || problem "this login does not own the database" "only the owner can put it into recovery mode" "use the login that owns the schema (tropos_owner)"
checked
mark_recovery begin "copy of the provider" "${2:-}"; mark_recovery open
echo "RECOVERY MODE: only platform administrators are let in until one of them has accepted this copy (Operations → Incidents & security, docs/58 §3)"
