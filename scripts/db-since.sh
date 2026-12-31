#!/usr/bin/env bash
# What would be missing if a backup were restored now? For the decision between going forward and going back (docs/42, docs/58 §7).
#   DATABASE_URL=… scripts/db-since.sh backups/tropos-….dump.manifest
# Lists the tables that have changed since the backup and what people and the system recorded since then, by action. Read-only; ids and
# counts only, no names and no content.
#
# It ends with the points that a person has to answer for before a restored system opens (Stage 5.1), counted from the old database, and with a reference: the
# SHA-256 of everything above it. Operations asks for it. The same database gives the same list and the same reference.
set -euo pipefail
. "$(dirname "$0")/backup-tools.sh"
: "${DATABASE_URL:?set DATABASE_URL (the present database)}"; export DATABASE_URL
m="${1:?the manifest of the backup}"; read -r _ taken last <<<"$(grep '^#taken' "$m" || true)"
[ -n "${last:-}" ] || { echo "this manifest does not say when it was taken"; exit 1; }
need_programs awk sha256sum
look_at_database "SELECT to_regclass('public.audit_events') IS NOT NULL AS ok" psql
[ "${ROW:-t}" = t ] || problem "this database has no audit log of Tropos" "what was done since the backup is read from it" "name the OLD database in DATABASE_URL, not the empty new one"
[ "$PROBLEMS" = 0 ] || echo "When the old database cannot be read at all, nobody can say what was done since $taken. Every point then needs a person who confirms it, or stays unknown (docs/58 §3)." >&2
checked
sql() { pgtool sh -c 'psql -X -v ON_ERROR_STOP=1 "$DATABASE_URL" "$@"' sh "$@"; }
now="$(mktemp)"; list="$(mktemp)"; trap 'rm -f "$now" "$list"' EXIT; sql -q -f "$HERE/db-manifest.sql" > "$now"
{
echo "Backup of $taken. Changed since then:"
awk -F'\t' 'NR==FNR{ if ($1 !~ /^#/) { n[$1]=$2; h[$1]=$3 } next } $1 !~ /^#/ && $3 != h[$1] { printf "  %-40s %s rows then, %s now\n", $1, ($1 in n ? n[$1] : "no"), $2; c++ } END { if (!c) print "  nothing" }' "$m" "$now"
after="FROM audit_events WHERE id > $last AND category NOT IN ('data_access')"; most="${SINCE_LIMIT:-200}"
entry="'  ' || to_char(occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'), action, coalesce(target_type, '-'), coalesce(target_id, '-'), (SELECT string_agg(key || '=' || value, ' ' ORDER BY key) FROM jsonb_each_text(detail) WHERE key ~ 'Id\$')"
# What somebody took away after the backup is in force again in the copy, and nobody would notice by looking at what is missing.
echo "FIRST, before anybody can sign in. Taken back or ended since then, and in force again in the copy:"
sql -Atq -F '  ' -c "SELECT $entry $after AND action ~ '(revoked|withdrawn|unshared|suspended|deactivated|decommissioned|declined|cancelled|removed|deleted|rejected|superseded|opt_out|logout_all|recovery\.started)(\.[a-z_]+)?\$' ORDER BY id" | grep . || echo "  nothing"
echo "Recorded since then, by action:"
sql -Atq -F '  ' -c "SELECT '  ' || rpad(action, 40), count(*) || ' ×', 'last ' || to_char(max(occurred_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') || ' UTC' FROM audit_events WHERE id > $last GROUP BY action ORDER BY count(*) DESC"
echo "Each of them, to enter again after a restoration (time, action, what, id):"
sql -Atq -F '  ' -c "SELECT $entry $after ORDER BY id LIMIT $most"
all=$(sql -Atq -c "SELECT count(*) $after"); [ "$all" -le "$most" ] || echo "  … and $((all - most)) more: SINCE_LIMIT=$all shows all of them"
# A record of a technician leaves no entry in the audit log: it is a row of its own, with the person. The phone does not send it again.
echo "Sent by phones since then (time, kind, result, visit, person, id of the record). The words are in the table field_observations and beside it:"
sql -Atq -F '  ' -c "SELECT '  ' || to_char(received_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI:SS'), kind, result, coalesce(visit_id, '-'), user_id, op_id FROM field_sync_operations WHERE received_at >= '$taken' ORDER BY received_at, op_id" | grep . || echo "  nothing"
echo "For the acceptance of the restored system (the points of Operations → Incidents & security), counted since then:"
point() { sql -Atq -c "SELECT '  ' || rpad('$1', 26) || ($2) || ' $3'"; }
events() { echo "SELECT count(*) FROM audit_events WHERE id > $last AND action ~ '$1'"; }
point withdrawn_consent "$(events '(consent\.revoked|finding\.unshared|sharing\.opt_out|contribution\.withdrawn)$')" "× consent withdrawn"
point deactivated_accounts "$(events '^(user\.deactivated|user\.recovery\.started|platform\.user\.suspended|membership\.revoked|platform\.support_access\.revoked|platform\.approval\.approved\.tenant_suspend|transition\.admin\.(role|regional)\.revoked)$')" "× an account, a role or an organisation ended or suspended"
point provider_relationships "$(events '^(field\.delegation\.|edge\.gateway\.(revoked|decommissioned))')" "× access of a service company changed, or a gateway ended"
point revoked_invitations "$(events 'invitation\.(revoked|superseded)$')" "× an invitation revoked"
point technician_work "SELECT count(*) FROM field_sync_operations WHERE received_at >= '$taken'" "records of phones"
point lost_evidence "SELECT count(*) FROM documents WHERE created_at >= '$taken' OR deleted_at >= '$taken'" "files uploaded or deleted"
point sessions_after_backup "SELECT count(*) FROM auth_sessions WHERE created_at >= '$taken'" "sign-ins, all of them ended"
point audit_history "SELECT count(*) FROM audit_events WHERE id > $last" "entries of the audit log that the copy does not have"
} | tee "$list"
echo "Reference of this list: $(sha256sum < "$list" | cut -d' ' -f1)"
echo "What was done and left no entry, or was done after this list, is not in it."
