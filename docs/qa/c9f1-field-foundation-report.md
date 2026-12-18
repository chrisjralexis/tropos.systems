# C.9F.1 Tropos Field foundation — implementation report

Branch: `feature/field-foundation` (from `main` after PR #27). Architecture: [ADR-0009](../adr/0009-tropos-field.md);
contracts: [docs/98](../98-field-edge-contracts-and-plan.md) §3 and §5. Status: internal alpha (`apps/field`
`0.1.0-alpha.1`). Nothing is published, deployed or connected to equipment. All people, organisations, installations
and readings in tests and fixtures are synthetic.

## 1. What was built

| Area | Content |
|---|---|
| Data model | `0071_field_visits.sql`: `service_visits`, `service_visit_events`, `field_observations`, `field_measurements`, `field_form_responses`, `field_instruments`, `field_time_entries`, `field_sync_operations`; `tropos_delegated()`; integrity guards |
| Core API | `services/core-api/src/modules/field.ts`: 14 endpoints under `/v1/field` (visits, transitions, work packages, forms, sync, sync exceptions, instruments, time entries); `ownerType=service_visit` for evidence on the existing upload path |
| Request context | `DbContext.delegatedSites` → `app.delegated_sites`, computed per request from delegations in force for the caller's own field roles |
| Shared contracts | Visit states and actions, offline actions, sync kinds and results, measurement provenance, four draft form templates, answer validation, calibration state (`packages/shared/src/field-edge.ts`) |
| Field Mobile | `apps/field`: installable web app (manifest, service worker for the shell only), offline store over IndexedDB, label lookup, visit actions, observations, measurements, form, evidence, sync screen |
| Field Manager | `apps/energy/src/FieldWork.tsx` at `#/field`: dispatch, review queue, sync exceptions, service delegations |
| Seed | Three synthetic REAP accounts (field technician, field supervisor, service manager); no delegation or visit is seeded |

## 2. Rules enforced, and where

| Rule | Enforced by |
|---|---|
| A provider's people act on a customer installation only while the customer's delegation is in force, for its activity | API `actsWith()` on every request; RLS `tropos_delegated(energy_site_id)` on customer rows; guard on visit insert (delegation covers installation and activity) |
| Only the assignee does the work (start, record, submit) | API `isWorker()`; work package and evidence upload limited to the assignee |
| No one verifies their own visit; verification is not commissioning acceptance or report approval | API; `verificationMeaning` returned with every visit; Energy wording |
| Ending or verifying a visit never changes the work order | No visit path writes `work_orders`; tested |
| Nothing material is last-write-wins | Measurements append-only (corrections supersede, once); form responses versioned (stale save → conflict); visit changes increment the version; stale offline transitions → conflict |
| Lost authority never applies data | Sync quarantines operations from someone no longer assigned, without field.work, or whose delegation is not in force; stored with the sender's organisation; resolution records a decision only (`applied: false`) |
| Offline cannot approve, accept, authorise, dispose, command or change permissions | Only `start`, `pause`, `resume`, `submit` are accepted from the queue; tested |
| Records belong to the customer; time and instruments to the performing organisation | `tenant_id` rules in 0071; a provider whose delegation ended keeps its visit row but not the customer's observations (tested on PostgreSQL with real RLS) |
| No financial data in work packages or time entries | Package and time DTOs carry no prices, rates, costs or pay; tested by key |
| Calibration shown only with evidence | `calibrationState()`: `calibrated` needs a stored document of the same organisation and an in-date due date |
| Privacy | No background or continuous location; location is optional per observation with its source; camera allowed for this origin only (`Permissions-Policy`), geolocation denied |

## 3. Deviations from ADR-0009 / docs/98, with reasons

1. **Sync results use their own table (`field_sync_operations`), not `idempotency_keys`.** One sync request carries many
   operations with individual results (and conflict/quarantine payloads for supervisors); the existing mechanism stores
   one result per HTTP request. Replays return the stored per-operation result, as the ADR requires.
2. **Two guard functions are `SECURITY DEFINER`** (`field_site_tenant_guard`, `service_visits_guard`), following the
   0065 precedent. A provider's request role cannot read the customer's installations or work orders through RLS; the
   guards answer only whether a row is consistent and return nothing.
3. **Visit list enrichment.** The list query admits visit ids through RLS first, then reads work order and installation
   names for exactly those ids on the system path (reviewed in `docs/security/privileged-paths.json`).
4. **Cancel is also allowed from `in_progress` and `changes_requested`** (dispatcher, or the owner organisation). Needed
   so a customer can close a visit after revoking a delegation; the database graph matches.
5. **Seed accounts were added** so the Field app has development sign-in and an end-to-end journey; no delegation is
   seeded, so isolation tests are unaffected.
6. **Materials are not implemented** in this step (migrations 0072–0079 remain reserved).

## 4. Verification

| Check | Result |
|---|---|
| `c9f1-field-visits.test.ts` (19 cases) on PGlite | passed |
| Same, plus `c9fe-shared-foundation.test.ts`, on PostgreSQL 16 as the runtime login (real RLS) | 37/37 passed |
| `apps/field` unit tests (offline store: order, idempotent retry, conflicts kept and never re-sent, evidence first, expiry, per-person scope, sign-out) and server tests | passed |
| Browser journeys (`tests/e2e/field.spec.ts`, Chromium, Pixel 7 emulation): offline start + observation + measurement, reconnect, records arrive once, form + submit, supervisor verifies; Energy approval of a delegation; axe (WCAG 2 A/AA, serious/critical) | 3/3 passed locally; CI runs them in the browser end-to-end job |
| `npm run check`, full PostgreSQL suite, CI | recorded in the pull request |

Emulation is not a real phone. The service worker's offline start-up and camera scanning were not exercised on a real
device.

## 5. Known limitations and open items

- **Not deployed.** The Field server is not in the container image or the staging compose. Deploying it needs the same
  owner approval as any other staging change.
- **Browser storage is not validated secure storage.** Offline data (including queued evidence files) is protected by the
  device lock and browser profile; it is keyed per person, offline copies expire, and sign-out removes synced data. A
  disconnected device cannot be wiped remotely. The native (Expo) decision is C.9F.2, after employee testing.
- **Dispatch usability.** Energy's dispatch form takes the work order reference and the assignee's user id as typed
  values; pickers depend on a people directory for providers, which is not built.
- **Supervisor sign-in to Energy in development** is not on Energy's account list (its sign-in screen has a visual
  baseline); supervisors use the API or a real identity-provider sign-in.
- **Form templates are drafts** and say so. REAP engineering must approve them before field use; no acceptance limits
  are encoded.
- **Edge diagnostic sessions in visits** are C.9EF, after C.9E.1.
