# ADR-0009 · Tropos Field: workforce and field engineering on Tropos Core
Status: proposed (C.9V). First implementation C.9F.1 on `feature/field-foundation` (migration 0071, `/v1/field`,
`apps/field`, Field work in Energy); report and deviations in [docs/qa/c9f1-field-foundation-report.md](../qa/c9f1-field-foundation-report.md).
Contracts: [docs/98](../98-field-edge-contracts-and-plan.md).

## Context

REAP employees, contractors and supervisors carry out service visits, maintenance, commissioning activity,
inspections, measurements and UAV/geospatial surveys on installations that often belong to other organisations. Today
the work-order record (`work_orders`, 0003) and the commissioning, evidence, maintenance and controlled-report
workflows exist in Tropos Energy. There is no employee-first mobile experience, no service-visit entity, no offline
capture, and no least-privilege way for a service provider's employee to work on another organisation's installation.

## Decision

1. **No second backend.** Field is a client of the existing Core API. It uses:
   - the existing PostgreSQL schema with row-level security;
   - identity, memberships and site grants;
   - the audit log;
   - the upload, scanning and evidence pipeline;
   - the controlled-report lifecycle.
   New tables arrive as ordinary migrations allocated in docs/98 §1. New endpoints live under `/v1/field/...`.

2. **The work order stays authoritative.** A new `service_visits` entity belongs to exactly one work order; a work order
   may have many visits. Visit states:
   planned → assigned → accepted → in_progress ⇄ paused → submitted → (changes_requested → in_progress) → verified →
   closed, or cancelled.

   Rules:
   - Ending a visit never closes the work order; that remains the existing work-order transition by an authorised
     person.
   - "Verified" means supervisor verification of the recorded activity. It is not commissioning acceptance or
     professional approval: those keep their existing Energy controls.

3. **Cross-organisation service delivery uses an explicit, expiring delegation.** It never uses membership in the
   customer tenant. The `service_delegations` record holds:
   - the provider organisation and the customer organisation;
   - installation(s) and permitted activities;
   - effective-from and expiry dates;
   - a revocation record;
   - an approval by the customer organisation.

   An employee acts on a customer installation only when all of these hold:
   - their provider membership is active;
   - a delegation covers the installation and activity;
   - they are assigned to the visit.

   RLS policies read a request GUC listing the delegated installations, which is computed server-side per request
   from those three facts. Visibility rules:
   - The provider never sees the customer's other installations, financial records or reports.
   - Observations, evidence and visit records are owned by the customer tenant, with authorship recorded.
   - Time records and internal costs are owned by the provider tenant.

4. **Roles extend the existing RBAC.** Proposed roles:
   - `field_technician`, `field_engineer`, `field_supervisor`, `dispatcher` and `service_manager`;
   - customer representatives use existing customer roles.

   Technicians never receive:
   - `reports.approve` or `reports.issue`;
   - commissioning acceptance;
   - financial read;
   - organisation administration.

   The permission matrix is in docs/98 §3 and becomes `packages/shared/src/rbac.ts` entries with tests.

5. **Field Mobile is a mobile-first web application, `apps/field`, installable as a PWA, for C.9F.1.**
   - Offline storage uses IndexedDB, with a service worker for the shell.
   - Camera capture uses the file input with `capture`. QR scanning uses the BarcodeDetector API where available and
     manual entry otherwise.
   - A native Expo build (separate identity `gd.reap.tropos.field`; docs/97 §9) is the C.9F.2 decision, taken after
     employee testing. It is justified if background sync, secure key storage or large-evidence reliability demand it.

   Browser storage is **not** described as equivalent to validated secure native storage:
   - local data is protected by the device's own lock and the browser profile;
   - offline access expires;
   - sign-out clears synced data;
   - unsynchronised drafts are kept, and the employee is warned before sign-out.

   Driver's consumer experience is not reused; Design System 2.0 tokens and `@tropos/ui-web` primitives are.

6. **Field Manager starts inside Energy** as a "Field work" workspace: dispatch, schedule, review queue, sync exceptions.
   It reuses the portfolio maintenance view (`portfolio-maintenance.ts`). A separate app is created only if the
   workflows cannot be served coherently there.

7. **Offline is operation-based, never last-write-wins for material records.**
   - Each mutation carries a stable client operation id; the server stores it in the existing idempotency mechanism.
     Replays return the original result.
   - Records carry a server version. An update with a stale version becomes a recorded **conflict** that a supervisor
     resolves; it is never applied blindly.
   - Equipment identity, commissioning evidence, accepted records and completed maintenance always conflict rather than
     merge.
   - On reconnection the server re-checks identity, membership, delegation, assignment, installation and equipment
     scope for every operation.
   - Operations from a revoked user or delegation go to a supervisor-visible quarantine. They are never applied, never
     moved to another tenant, and never silently dropped.

   Never possible offline:
   - commissioning acceptance;
   - report approval or issue;
   - evidence disposal;
   - financial authorisation;
   - equipment commands;
   - permission changes.

8. **Evidence uses the existing upload endpoint** (15 MB, content-type validation, SHA-256, ClamAV, idempotency key).
   - Pending or quarantined files are shown as "not yet accepted evidence".
   - Radiometric imagery, GeoTIFFs, orthomosaics, point clouds and other large UAV datasets are out of scope for this
     endpoint. They need a separate large-object architecture (C.9F.4).

9. **Measurements are structured and provenance-tagged.** Each is one of:
   - `manual`;
   - `instrument`;
   - `imported`;
   - `calculated`;
   - `edge`;
   - `synthetic`.

   Each records the unit, method, instrument reference and observer. No acceptance limits are encoded; templates state
   their approval status. An instrument register records calibration *evidence*: "calibrated" is shown only with an
   evidence document and an in-date due date.

10. **Privacy by design.** These are not built:
    - background or continuous location;
    - productivity scoring;
    - covert monitoring.

    Location is an optional, explicit, per-observation field with its source (`surveyed`, `device`, `manual`).

## Alternatives rejected

| Alternative | Reason rejected |
|---|---|
| Separate Field backend or database | Duplicates identity, audit, RLS and evidence; breaks one source of truth |
| Membership in the customer tenant for REAP staff | Unbounded access to every customer installation |
| Expo-native first | Slower feedback from employees; store publication is not authorised; secure-storage claims would still need validation |
| Last-write-wins sync | Silently loses engineering observations |

## Consequences

- New migrations (allocated range in docs/98 §1): delegations, visits, visit events, observations, measurements,
  instruments, time entries, materials and client operations. Each comes with RLS policies, a `system_access` policy
  (0068) and a `schema_compat` row.
- Every new endpoint gets a cross-tenant negative test and a delegation-expiry test.
- The Field component and its offline schema and sync protocol versions enter `release/compatibility.json` when built.
