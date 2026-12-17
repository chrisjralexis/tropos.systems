#!/bin/sh
# Local PostgreSQL stand-in only (rehearsals and CI): the same identities as managed PostgreSQL
# (deploy/managed-db-setup.sql). Superusers bypass row-level security, so neither login is a superuser.
#   tropos_owner    owns the schema; used only by the migrate job.
#   tropos_runtime  the API and worker (C.9V VG-04): owns nothing; system paths via tropos_system, requests via tropos_app.
# The NOLOGIN roles are created here, before migrations, exactly as on a provider without CREATEROLE (block B).
set -eu
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres <<SQL
CREATE ROLE tropos_owner LOGIN PASSWORD '${TROPOS_DB_PASSWORD}' NOSUPERUSER CREATEROLE NOBYPASSRLS;
CREATE DATABASE tropos OWNER tropos_owner;
CREATE ROLE tropos_app NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE tropos_system NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE tropos_evidence_custodian NOLOGIN NOSUPERUSER NOBYPASSRLS;
CREATE ROLE tropos_runtime LOGIN PASSWORD '${TROPOS_RUNTIME_PASSWORD}' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
GRANT tropos_system TO tropos_runtime;
GRANT tropos_app TO tropos_runtime WITH INHERIT FALSE;
GRANT tropos_app TO tropos_owner;
SQL
