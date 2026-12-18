> **Historical (Phase 2).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [Architecture (cross-platform data flows)](handbook/03-diagrams.md) in the [developer handbook](handbook/README.md).

# 16 · Interoperability scenarios A–E and workflows 1–10

## Workflow map (Phase 3)

| # | Workflow | Automated test |
|---|---|---|
| 1 | Driver charging, payment, receipt, operator reconciliation | `test/workflows.test.ts` › Workflow 1; `tests/e2e/driver.spec.ts` (scan → charge → receipt download) |
| 2 | Operator tariff publication reflected in Driver | `test/interop.test.ts` › A; `tests/e2e/operations.spec.ts` |
| 3 | Driver support requests and refunds across both apps | `test/interop.test.ts` › A; `tests/e2e/driver.spec.ts` |
| 4 | Fleet charging schedules and departure readiness | `test/planning.test.ts`; `test/interop.test.ts` › B |
| 5 | Enterprise expenditure and departmental reporting | `test/interop.test.ts` › B (fleet costs, department spend) |
| 6 | Solar-powered charging facility energy analysis | `test/interop.test.ts` › C |
| 7 | EV charger consumption vs site generation and demand | `test/workflows.test.ts` › Workflow 7 (`GET /v1/energy/sites/:id/ev-balance`) |
| 8 | Energy alarms leading to maintenance work orders | `test/workflows.test.ts` › Workflow 8; `test/interop.test.ts` › D |
| 9 | Site-host revenue statements | `test/workflows.test.ts` › Workflow 9; `test/interop.test.ts` › C |
| 10 | Government reporting across charging and renewables | `test/interop.test.ts` › E; `test/planning.test.ts` (emissions, grid) |

Advisory energy management where solar, storage and EV charging are linked: solar-surplus charging
window (`/recommendations`), EV solar share (`/ev-balance`), fleet off-peak schedule. All return
`controlEnabled: false`; nothing controls equipment. Data classes are labelled throughout: measured,
calculated, reported, estimated, unavailable (and simulated in this build).

## Scenarios A–E

Each scenario runs through the public API, across the roles of at least two applications, on the
same persisted records. Each one also includes a negative check: another tenant or the wrong role
must be refused. They are automated in `services/core-api/test/interop.test.ts` and pass on both
PGlite and PostgreSQL 16. Where a browser test covers the same journey, it is listed.

All data is synthetic (`@example.invalid`). Charging, payments and vendor platforms are simulated.

## A · Driver ↔ charge-point operator

| Step | App · role | Action | Record |
|---|---|---|---|
| 1 | Operations · charge operator | Publishes a new tariff version at Grand Anse | `tariff_versions` (immutable to the app role) |
| 2 | Driver | Sees the new price on the station | `GET /v1/sites/:id` `priceDisplay` |
| 3 | Driver | Charges (authorising → charging → stop) | `charging_sessions`, `payments` with receipt `R-REAP-YYYY-NNNNNN` |
| 4 | Driver | Gets a receipt priced with that version; net + VAT = gross | session `price.tariffVersionId` |
| 5 | Driver | Requests a partial refund | `support_cases`, `case_events` |
| 6 | Operations | Sees the request with **measured** meter evidence and refunds it | payment outbox → `payment_operations` done, wallet ledger credit |
| 7 | Driver | Sees the decision and the ledger refund | `/v1/support/cases/mine`, `/v1/wallet` |

Negative checks: another operator (Green Power) can't see or decide the case (404).
Browser tests: `tests/e2e/operations.spec.ts` (publish → price seen by the driver; refund decision) and
`tests/e2e/driver.spec.ts` (live refund request reaches the operator queue).

## B · Fleet manager ↔ fleet driver

1. Operations (fleet manager) sets a departure time and a required charge for GOV 100 → `vehicle_assignments`.
2. Driver (fleet driver) sees the assignment on the vehicle (`/v1/vehicles`).
3. The fleet driver charges on the **fleet account**. Fleet costs rise by exactly the session gross,
   and the same records feed department spend and billing statements.

Negative checks: a site host can't see the fleet, and a fleet driver can't make assignments.

## C · Solar-powered charging facility (advisory only)

1. Tropos Energy: the Coral Cove PV + BESS site is linked to the REAP Grand Anse charging site.
2. The recommendation ("prefer EV charging in these hours") is `mode: recommend`, `controlEnabled: false`.
3. The control endpoint returns 403 for every role, including the asset manager.
4. The site host's statement shows their agreed 18.4% share of **net** revenue at the hosted site.

Negative check: another energy client can't see the facility (404).

## D · REAP multi-brand client with maintenance

1. Huawei FusionSolar and Sungrow iSolarCloud payloads (simulated vendor shapes) for Harbour Foods are
   stored raw with SHA-256 and normalised to 96 × 15-minute REPORTED intervals. A replayed payload
   is ignored as a duplicate.
2. The asset manager raises a power-quality work order on the Sungrow inverter. The technician
   schedules it and starts it. Closing it without findings is refused (422), and closing it with
   findings succeeds.
3. The audit log holds `telemetry.ingest` and `workorder.created` for the client's tenant.
4. The client can download their report. The technician sees no financial figures.

Negative check: the client (facilities) can't ingest telemetry.
Browser test: `tests/e2e/energy.spec.ts` (equipment, then work order to closure, then ingestion with
duplicate rejection).

## E · Government reporting

The ministry analyst gets national aggregates covering charging, emissions with the factor id
`gd-grid-cm-2014` (marked "to verify"), and renewables. Groups smaller than 5 are suppressed. The
response contains no emails, user, vehicle or session ids, or plates.

Negative check: there is no row-level access to tenant sessions or to energy site detail (403).
Browser test: the ministry console has no personal data and passes axe.

## Seed and reproduction

```sh
npm test -w @tropos/core-api -- interop          # PGlite
TEST_DATABASE_URL=postgres://… npm test -w @tropos/core-api -- interop
```

The seed is deterministic (`services/core-api/src/db/seed.ts`, clock fixed at 2026-11-20 15:00 UTC in
tests).

## Limitations

- Charging is driven by the OCPP simulator. No physical charger, vehicle or payment acquirer is involved.
- Vendor payloads are reproductions of published payload shapes and haven't been checked against
  live vendor accounts (status "to verify" in `docs/06-integrations.md`).
- Scenario C doesn't actuate anything, by design. Any control would need its own authorised
  integration-test plan.

## Bug found by these scenarios

Fleet costs and department spend used "now" as an exclusive default end date. A session that
finished at that instant was left out. The default is now the end of the current UTC day (fixed in
`modules/fleet.ts`).
