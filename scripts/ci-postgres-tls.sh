#!/usr/bin/env bash
# CI only (C.9.0.9B): give the throwaway PostgreSQL service a TLS certificate from a throwaway CA, so production-profile
# checks run with sslmode=verify-full exactly as against managed PostgreSQL. Never used for a real deployment.
# C.9.1: the certificate names only DNS:localhost, so connecting to 127.0.0.1 proves host-name verification
# (scripts/db-tls-assurance.mjs). Connect with host=localhost.
#   scripts/ci-postgres-tls.sh <output dir> [container id]   → writes <dir>/ca.crt (pass it as sslrootcert=)
set -euo pipefail
dir="${1:?output directory}"; mkdir -p "$dir"
cid="${2:-$(docker ps -q --filter ancestor=postgres:16 | head -1)}"; [ "$cid" = none ] && cid=""
openssl req -x509 -new -nodes -newkey rsa:2048 -days 2 -subj "/CN=Tropos CI throwaway CA" -keyout "$dir/ca.key" -out "$dir/ca.crt" 2>/dev/null
openssl req -new -nodes -newkey rsa:2048 -subj "/CN=localhost" -keyout "$dir/server.key" -out "$dir/server.csr" 2>/dev/null
printf 'subjectAltName=DNS:localhost\n' > "$dir/ext.cnf"
openssl x509 -req -in "$dir/server.csr" -CA "$dir/ca.crt" -CAkey "$dir/ca.key" -CAcreateserial -days 2 -extfile "$dir/ext.cnf" -out "$dir/server.crt" 2>/dev/null
if [ -n "$cid" ]; then
  docker cp "$dir/server.crt" "$cid:/var/lib/postgresql/data/server.crt"
  docker cp "$dir/server.key" "$cid:/var/lib/postgresql/data/server.key"
  docker exec "$cid" sh -c 'chown postgres:postgres /var/lib/postgresql/data/server.crt /var/lib/postgresql/data/server.key && chmod 600 /var/lib/postgresql/data/server.key'
  PGPASSWORD=postgres psql -h localhost -U postgres -qc "ALTER SYSTEM SET ssl = on" -c "SELECT pg_reload_conf()" >/dev/null
fi
echo "$dir/ca.crt"
