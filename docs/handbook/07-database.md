# 7 · Database

The **data dictionary** (every table, column, key, check, RLS policy and trigger) is generated from the migrated schema: [reference/schema.md](reference/schema.md). This page explains how the schema is organised and the rules that keep it safe.

## 7.1 · Engine and access

- **Engines.** PostgreSQL 16 in staging and production, and in the CI test job. PGlite (the same SQL, in process) for demo, Replit and local tests.
- **Logins and roles.**
  - `tropos_owner` owns the schema and runs migrations, and nothing else (`MIGRATION_DATABASE_URL`).
  - The API and the worker log in as a **runtime** login that owns nothing (`deploy/managed-db-setup.sql`). Production refuses to start as the owner (migration 0068, `src/db/identity.ts`). In development one login may do both.
  - Every request transaction runs `SET LOCAL ROLE tropos_app` and sets the caller's tenant list and user id (`src/db/db.ts`). Row-level security applies to it.
- **System path.** `db.sys()` runs as `tropos_system`: it sees all rows, but owns nothing, cannot change the schema and cannot rewrite append-only records. It is used only in the reviewed places listed in `docs/security/privileged-paths.json`.
- **Residual risk (R-46).** The owner can disable triggers. Keep its credentials for the migration job only, and audit owner sessions at the provider.

## 7.2 · Domains and ownership

| Domain | Main tables | Owned by (tenant column) |
|---|---|---|
| Identity and access | `tenants`, `users`, `memberships`, `invitations`, `auth_sessions`, `support_access_grants`, `approval_requests` | Organisation (`tenant_id`); users are global and join organisations through memberships |
| Charging | `sites`, `chargers`, `connectors`, `tariff_versions`, `charging_sessions`, `charger_commands`, `session_meter_values`, `csms_*` | The operator organisation that owns the site |
| Vehicles and fleet | `vehicles`, `vehicle_assignments`, `vehicle_telemetry`, `consents`, `depots`, `charging_plans` | Fleet organisation; personal vehicles belong to `ten_public` and are visible only to their owner |
| Money | `wallets`, `ledger_entries`, `payments`, `payment_operations`, `payment_webhooks`, `refunds`, `payment_disputes`, `payment_recon_*`, `receipt_sequences`, `site_agreements` | The organisation that receives the money; wallets and top-ups belong to `ten_public` |
| Energy | `energy_sites`, `energy_devices`, `energy_intervals`, `device_readings`, `telemetry_raw`, `integration_connections`, `alarms`, `work_orders`, `maintenance_plans`, `inspections`, `documents` | Energy client organisation |
| Platform | `territories`, `subscriptions`, `usage_snapshots`, `jobs`, `notifications`, `incidents`, `security_events`, `audit_events`, `audit_seals` | Platform; may reference an organisation |
| Field | `service_delegations`, `service_visits`, `service_visit_events`, `field_*` | The customer's organisation; time entries belong to the provider |
| Edge | `edge_*` | The organisation of the installation |
| Intelligence | `ai_*` | Platform (budgets, prices, use without content) |
| Public data, cross-product reporting | `public_*`, `ecosystem_*` | Platform; consents belong to the organisation |
| Transition | `transition_*` | Jurisdiction (not an organisation); separate memberships |

## 7.3 · Financial-integrity constraints

| Constraint | Prevents |
|---|---|
| `idempotency_keys` primary key (user, route, key), claimed first | Running a mutation twice on retry. Two visits from one form (the key is kept in the transaction of the visit) |
| Unique: one active session per driver; one payment per session; one charge debit per session; one top-up credit per payment (migration 0021) | Double charging, double crediting, parallel sessions |
| `payment_recon_one_open_case` (partial unique index) | Two reconciliation cases for one payment |
| `tariff_versions` immutable once a session references it | Re-pricing history |
| Receipt sequences per organisation and year | Gaps and duplicate receipt numbers |
| `payments_no_delete` and similar triggers | Deleting money records |
| A wallet balance equals the sum of its ledger entries (checked in tests and by `db-verify.sh`) | A silently drifting balance |

## 7.4 · Row-level security and isolation

- **Commercial data.** Policies use `tropos_visible(tenant_id)`, which is true when the row's organisation is in the request's tenant list, plus narrower policies for personal data (owner-only vehicles, favourites, wallets).
- **Transition.** Policies use the caller's jurisdiction membership. Unpublished data is visible only to the people who need it in the workflow. Regional analysts read published, opted-in data only, through a reviewed aggregate path.
- **Tests.**
  - `isolation-matrix.test.ts` checks every role against every other organisation's data.
  - `transition-integrity.test.ts` runs direct SQL as the application role.
  - Both run on PostgreSQL in CI.

## 7.5 · Audit and immutable records

| Record | Mechanism |
|---|---|
| `audit_events` | The app role may INSERT and SELECT only; `audit_seals` chains a SHA-256 over sealed rows (tampering is detectable) |
| `case_events`, `incident_events`, `payment_recon_events`, `transition_reviews`, method decisions and confirmations, `csms_messages` | Append-only triggers |
| Transition datasets and rows | Immutable from approval; a correction is a new version, and the earlier release is superseded, not changed |
| `transition_releases` | Written once, in the publishing transaction; the database computes and checks the hash |

## 7.6 · Migrations

- **Location and naming.** `database/migrations/NNNN_name.sql`, forward-only, applied in order by `services/core-api/src/db/migrate.ts`.
- **Checksums.** Each migration's checksum is stored in `schema_migrations`. Start-up refuses a migration that was edited after it was applied.
- **Numbers.** Each area has a reserved range, so there are gaps. Take the next number of your range and record it in [docs/98 §1](../98-field-edge-contracts-and-plan.md#1-migration-allocation-register).
- **What a migration must contain:** its own `schema_compat` row ([policy](../qa/c9.3-schema-compatibility-matrix.md)); for a new table with row-level security, a policy for `tropos_app` **and** a `system_access` policy for `tropos_system`; a `COMMENT ON TABLE` (the generator refuses a table without one). Then update the schema head and count in `release/compatibility.json`. Tests and `npm run check:versions` fail otherwise.
- **Dependencies.** Each table's creating migration is listed in the data dictionary. Later migrations add columns, constraints, RLS and triggers. **Never edit an applied or pushed migration**; add a new one.
- **Before migrating a database that holds data:**
  1. take a backup (`scripts/db-backup.sh`);
  2. run `npm run db:preflight -- <url>` (read-only; exit 1 = stop);
  3. migrate a copy first.
- **Rollback.** Migrations are additive. Which older application may run on which schema is recorded per migration (`schema_compat`; [matrix](../qa/c9.3-schema-compatibility-matrix.md)). That an older application runs does not mean that it understands newer records: from rc.3 to rc.2 read [42](../42-deployment.md#from-100-rc3-back-to-100-rc2-only-after-a-decision). A failed migration rolls back completely.
- **Documenting.** Describe a new table or a non-obvious column with `COMMENT ON` in the same migration, then run `npm run docs:generate`.

## 7.7 · Data retention

- **Policies.** `retention_policies` holds the period per data class. The values are **proposals pending legal review** ([docs/19](../19-privacy.md)).
- **Enforcement.** A background job (`services/engine.ts` → retention) applies them.
- **Erasure.** Data-subject erasure removes or pseudonymises personal data, but keeps financial records required by law.

## 7.8 · Synthetic and production data

| Safeguard | Where |
|---|---|
| Synthetic fixtures are seeded only with `AUTO_SEED=on`, which staging and production refuse | `config.ts`, `src/db/seed.ts` |
| Outside the demo profile, every synthetic fixture account is locked at start-up | `server.ts` `lockSyntheticAccounts` |
| Synthetic Energy facilities are excluded from real portfolios outside demo | `report-integrity.test.ts` |
| Synthetic Transition data is allowed only in demonstration jurisdictions (database trigger); synthetic and real datasets never mix in one jurisdiction | migration 0028 |
| `REPORTS_INCLUDE_SYNTHETIC` is on only in demo and refused in production | `config.ts` |
| Fixture e-mail addresses use `example.invalid`; no real personal, customer or energy data in the repository | AGENTS.md, `check:secrets` |
| The REAP 200 kW AC / 223.2 kWp DC facility is a real **project** record, planned, with no telemetry | `packages/shared/src/fixtures/ecosystem.ts` |
