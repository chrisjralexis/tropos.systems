# Tropos Field (apps/field, Field work in Energy, `/v1/field`)

**Purpose:** service work on site. A technician or engineer carries out a visit on a phone, also without a connection. A
supervisor sends people, reviews what they recorded and decides what to do with anything that could not be applied.

**Status:** alpha, synthetic data. No employee trial has taken place ([docs/99](../../99-c9h-field-employee-trial.md)). Decision
record: [ADR-0009](../../adr/0009-tropos-field.md). Contracts: [docs/98](../../98-field-edge-contracts-and-plan.md).

Field has two parts. Both are clients of Tropos Core; there is no second backend.

| Part | For | Where |
|---|---|---|
| **Field Mobile** | Technicians, engineers | `apps/field`: a web app that can be installed on a phone |
| **Field work** | Supervisors, dispatchers, service managers, customers | Tropos Energy, `#/field` |

## Workflows

1. **A customer allows a provider in.** The provider proposes a *service delegation* for named installations, activities and a
   period. The customer approves it. It can be revoked at any time.
2. **A dispatcher creates a visit** under an open work order and gives it to a person.
3. **The technician** accepts, downloads the work package, starts, records observations, measurements, photographs and a form, and submits.
4. **A supervisor** who did not do the work verifies it or asks for changes, and later closes the visit.
5. **What could not be applied** (a conflict, or work from someone who lost access) waits for the supervisor's decision.

The states and who may move between them are in `VISIT_ACTIONS` (`packages/shared/src/field-edge.ts`). A database trigger enforces the same graph independently.

## Entry points and modules

| File | Role |
|---|---|
| `apps/field/src/FieldApp.tsx` | Screens: sign-in, visits, one visit, unsent work |
| `apps/field/src/offline.ts` | The offline store: queue of operations, drafts, work packages. Pure logic, tested without a browser. **Read its header first** |
| `apps/field/src/idb.ts` | The store in IndexedDB |
| `apps/field/src/VisitBrief.tsx` | Why a visit was ordered and what to look at, also from the copy on the device ([docs/119](../../119-shared-intelligence.md)) |
| `apps/field/src/photo-position.ts` | Takes the position out of a photograph before it is kept |
| `apps/field/src/transport.ts`, `submit.ts` | Sending the queue, uploading evidence, submitting |
| `apps/field/public/sw.js` | Service worker: keeps the app's own files, never data |
| `apps/field/server.mjs` | Production server: CSP, `/bff` session, `/api` proxy |
| `apps/energy/src/FieldWork.tsx`, `FieldDispatch.tsx`, `FieldReview.tsx` | Delegations and exceptions; sending people; review and time |

## API and services

| Module | Routes |
|---|---|
| `modules/field.ts` | visits, transitions, work packages, sync, exceptions, instruments, forms, time entries, dispatch lists |
| `modules/field-diagnostics.ts` | diagnostic sessions in a visit (with [Edge](edge.md)) |
| `modules/field-edge.ts` | service delegations, equipment labels, source precedence |

Endpoints: [API reference](../reference/api.md) (`/v1/field/…`, `/v1/service-delegations…`, `/v1/assets/resolve`). Which file calls what:
[client → API map](../reference/client-api-map.md#tropos-field). Tables: [data dictionary, Tropos Field](../reference/schema.md#tropos-field)
(migrations 0069 and 0071).

## Rules that must stay

- **The work order is the authority.** No visit action changes it. "Verified" means that a supervisor checked the record. It is not commissioning acceptance or professional approval.
- **One form, one visit.** A job may have many visits, so Core does not guess from the content whether a request is a retry. The form sends one `idempotencyKey` for every attempt (`oncePerForm` in `packages/api-client`), and Core keeps the key in the transaction that creates the visit (`createOnce` in `modules/common.ts`). A replay asks first whether the person may still send a visit there. A visit cannot be planned on the phone, so the offline queue never creates one.
- **Nothing is last-write-wins.** Each change is an operation with its own id. Sent twice, it is applied once. Based on an old version, it becomes a conflict.
- **An operation leaves the phone only** when Core has answered for exactly that operation. A busy server or an expired sign-in decides nothing.
- **Authority is checked when the work arrives,** not when it was typed: membership, delegation, assignment, installation. Work from someone who lost access is quarantined, never applied and never dropped; also when the person has no field role left. A file that comes too late stays on the telephone, and its note reaches the supervisor.
- **Records belong to the customer;** time belongs to the provider. The customer sees the provider organisation, not the employee's name.
- **Measurements carry their origin** (`manual`, `instrument`, `imported`, `calculated`, `edge`, `synthetic`). "Calibrated" needs a stored document and a date that has not passed, both judged on the day the reading was taken, however late it arrives (`field_instrument_certificates`). An instrument taken out of use keeps the readings made before that.
- **No acceptance limits.** Forms record what was seen. All templates are drafts until REAP engineering approves them.
- **Hours are recorded, not measured.** The technician types from and to; a supervisor who did not work on the visit confirms or returns them. Hours that lie in the future are refused; hours of one person that overlap are pointed out to the supervisor, and nothing is deducted. They belong to the provider and are never shown to the customer. No pay, no rates, no comparison between people.
- **A photograph has no position.** It is taken out on the phone, before the photograph is kept ([19 §3d](../../19-privacy.md)).
- **Not built, by decision:** location tracking, productivity scores, pay or labour rates.

## Permissions and boundaries

Roles are held in the **provider** organisation: `field_technician`, `field_engineer`, `field_supervisor`, `dispatcher`,
`service_manager`. Permissions: `field.work`, `field.dispatch`, `field.review`, `delegations.manage`, `delegations.approve`
([matrix](../../57-reference.md)). To act on another organisation's installation a person needs all three: the role, a delegation
in force, and the assignment. Core computes the delegated installations for each request; row-level security applies them. A
provider never becomes a member of the customer's organisation.

Browser storage on a phone is protected by the phone's lock only. A work package expires after 72 hours at most, and signing out removes what was sent.

## Tests and fixtures

| What | Where |
|---|---|
| API: delegation, visits, sync, conflicts, quarantine, RLS | `services/core-api/test/c9fe-shared-foundation.test.ts`, `c9f1-field-visits.test.ts`, `c101-field-dispatch.test.ts`, `c9ef-diagnostics.test.ts` |
| Offline store | `apps/field/tests/offline.test.ts` (`memoryKV` instead of a browser) |
| Phone behaviour, submitting, server | `apps/field/tests/` |
| Browser | `tests/e2e/field.spec.ts`, `field-offline.spec.ts`, `field-phone.spec.ts`, `field-supervision.spec.ts`, `c9i-field-edge.spec.ts` |
| Accounts | `field.technician@`, `field.supervisor@`, `service.manager@` (`example.invalid`), in `packages/shared/src/fixtures/ecosystem.ts` |

The demo prepares a delegation and a visit through the API (`scripts/demo-journeys.mjs`).

## Configuration

`TROPOS_API_URL` for the web server, `PORT` (5177). Containers: `docker compose --profile field` ([docs/103](../../103-field-edge-staging-package.md)). No capability switch: the roles decide.

## Integration status

Uses Core only. Uploads pass the malware scanner; a file is "not yet accepted" until then. No map, SMS or calendar service is connected.

## Limitations

- Tested on emulated phones only; the script for a real phone is in [docs/104](../../104-mobile-readiness.md) and has not been run.
- A web app cannot send while it is closed. Whether a native app is needed is decided after the trial.
- Large survey data (orthomosaics, point clouds, radiometric images) does not go through this upload.
- Materials and spare parts are not recorded.

## Extending it safely

| To add | Do |
|---|---|
| **A form** | An entry in `FORM_TEMPLATES` with a new key, or the next version of an existing one. Never change a published version: stored answers refer to it. Leave `approvalStatus` as draft |
| **A kind of record** | `FIELD_SYNC_KINDS`, a handler in `field.ts`, a table with a `tropos_visible`/delegated-site policy, the screen, and tests for: replay, conflict, quarantine, another organisation |
| **A visit action** | `VISIT_ACTIONS` **and** the trigger (`service_visits` guard), in a new migration. Both must say the same |
| **Something offline** | Only if it approves, authorises or deletes nothing (`OFFLINE_VISIT_ACTIONS`) |
