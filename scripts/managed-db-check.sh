#!/usr/bin/env bash
# Does deploy/managed-db-setup.sql work at a provider? (C.11A) In a throwaway PostgreSQL, as an administrator who may create roles and databases
# and is NO superuser: the set-up, all migrations by the owner, and the running login exactly as the API requires it. Used by CI.
#   scripts/managed-db-check.sh [image]
set -Eeuo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; image="${1:-postgres:16}"; name="tropos-managed-db-$$"
trap 'docker rm -f "$name" > /dev/null 2>&1' EXIT
fail() { echo "FAIL  $*" >&2; exit 1; }
POSTGRES_PASSWORD="$(openssl rand -hex 16)" docker run -d --name "$name" -e POSTGRES_PASSWORD -p 127.0.0.1::5432 "$image" > /dev/null
for _ in $(seq 60); do docker exec "$name" pg_isready -h 127.0.0.1 -q -U postgres && break; sleep 1; done
root_sql() { docker exec "$name" psql -X -v ON_ERROR_STOP=1 -U postgres -qAt "$@"; }
root_sql -c "CREATE ROLE provider_admin LOGIN CREATEROLE CREATEDB" -c "CREATE ROLE half_admin LOGIN CREATEROLE"
export TROPOS_OWNER_PASSWORD="$(openssl rand -hex 16)" TROPOS_RUNTIME_PASSWORD="$(openssl rand -hex 16)"
setup() { docker exec -i -e TROPOS_OWNER_PASSWORD -e TROPOS_RUNTIME_PASSWORD "$name" psql -X -q -U "$1" -d postgres -f - < "$root/deploy/managed-db-setup.sql" 2>&1; }

( unset TROPOS_RUNTIME_PASSWORD; setup provider_admin > /dev/null ) && fail "without a password it must end with an error"
setup half_admin > /dev/null && fail "without CREATEDB it must end with an error"
[ "$(root_sql -c "SELECT count(*) FROM pg_roles WHERE rolname LIKE 'tropos%'")" = 0 ] || fail "a refused run must leave nothing behind"
echo "PASS  missing passwords and missing rights are refused with an error, and nothing is left behind"
setup provider_admin | grep -q 'roles and database are ready' || fail "the set-up did not end well"
setup provider_admin | grep -q 'roles and database are ready' || fail "a second run must be harmless"
[ "$(root_sql -c "SELECT bool_or(pg_has_role('provider_admin', 'tropos_owner', 'SET')) FROM pg_roles WHERE rolname = 'provider_admin'")" = f ] || fail "the administrator can still act as the owner"
echo "PASS  set-up by an administrator who is no superuser, twice"
url() { echo "postgres://$1:$2@127.0.0.1:$(docker port "$name" 5432/tcp | head -1 | sed 's/.*://')/tropos"; }
( cd "$root/services/core-api" && DATABASE_URL="$(url tropos_owner "$TROPOS_OWNER_PASSWORD")" npx tsx src/db/cli.ts migrate > /dev/null ) || fail "the owner cannot migrate"
echo "PASS  $(root_sql -d tropos -c 'SELECT count(*) FROM schema_migrations') migrations by the owner, which creates no roles"
( cd "$root/services/core-api" && DATABASE_URL="$(url tropos_runtime "$TROPOS_RUNTIME_PASSWORD")" npx tsx --input-type=module -e "
import { openDb } from './src/db/db.ts'; import { inspectRuntimeIdentity } from './src/db/identity.ts';
const db = await openDb({ DATABASE_URL: process.env.DATABASE_URL }), r = await inspectRuntimeIdentity(db);
await db.sys((q) => q.query('SELECT count(*) FROM users')); await db.tx({ tenantIds: [], userId: null }, (q) => q.query('SELECT count(*) FROM energy_sites'));
await db.close(); if (r.problems.length) { console.error(r.problems.join('; ')); process.exit(1); }" ) || fail "the running login is not as the API requires it"
echo "PASS  the running login works, owns nothing and is accepted by the API, without any grant by hand"
