# Workflow evidence matrix (Phase C.5.4, closes C2-QA-01 at API level)

Each journey runs through the same HTTP API the apps use, on PGlite and on PostgreSQL with row-level security. "Persisted" means the test reads the database row after the request, not only the response. Synthetic data only.

**Legend:** ✓ asserted in a test; ◐ partly; — not covered.

## Summary

| Journey | Test | Valid path | Invalid transitions | Authorisation | Cross-organisation | Persisted state | Audit | Browser |
|---|---|---|---|---|---|---|---|---|
| A. Charging interruption and reconnection | `services/core-api/test/csms.test.ts` "C.5.4 journey A", and the OCPP 2.0.1 offline test | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ◐ Driver "reconnecting" state (C.3 e2e), which uses the simulator, not a CSMS disconnect |
| B. Maintenance lifecycle, Energy | `c5-journeys.test.ts` journey B (two tests); `cross-platform.test.ts`; `acknowledgement.test.ts` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ◐ Energy work-order actions (existing e2e); terminal-state refusals are API-only |
| B. Maintenance lifecycle, Operations | `c5-journeys.test.ts` journey B "Operations" | ✓ | ✓ (shared lifecycle) | ✓ | ✓ | ✓ | ✓ | — |
| C. Support case assignment | `c5-journeys.test.ts` journey C | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | — (no Operations control yet) |
| D. Failed background job retry | `c5-journeys.test.ts` journey D (two tests); `ops-infra.test.ts` | ✓ | ✓ | ✓ | n/a (platform scope) | ✓ | ✓ | — (no console view yet) |
| Bulk vehicle import (review) | `c22-fleet-onboarding.test.ts`, `c3-fleet-lifecycle.test.ts` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ | ◐ Platform console form; no e2e |

## A. Charging interruption and reconnection

| Step | Evidence |
|---|---|
| Driver starts; the station starts the transaction and reports meter values | Session `charging`, meter start 20 000 Wh |
| The station's connection to the CSMS closes | Session `interrupted`; one `charging.session.interrupted` audit even when the close is delivered twice (**JRN-A-01 fixed**: nothing set this state before) |
| Driver sees the interruption | `GET /v1/sessions/{id}`: `state: interrupted`, `price: null`, `endedAt: null` (nothing is estimated) |
| Driver tries to stop | 409; no stop is recorded (the charger cannot be reached) |
| Another driver / another operator | 404 / 404 |
| A late meter value arrives while interrupted | Not applied to the session (last meter stays 23 000 Wh) |
| The station reconnects | Session stays `interrupted`: reconnection alone proves nothing about energy |
| The stored StopTransaction arrives; then it is delivered again | `applied`, then `duplicate`; session `completed` at 11 kWh from CSMS meters; reconciliation `recovered`; exactly one payment; `charging.session.recovered_offline` audited |
| A later disconnection | A completed session is not interrupted again |
| OCPP 2.0.1 variant | Interrupted by the real `closed` event; replayed old `seqNo` is `stale`; offline `Ended` recovers it |

**Limits.** Two signals interrupt a session: a CSMS `closed` connection event, and (C.5.6) the `csms.stale` job, which flags a transaction silent for 6 h and interrupts its session (test "C.5.6" in `csms.test.ts`). A comms blip in which the station keeps charging and later sends normal meter values leaves the session `interrupted` until the transaction ends. This follows from the shared state machine (`interrupted → finishing | completed`), and the driver cannot stop it remotely meanwhile. Whether a resumed transaction should return to `charging` is a product decision for REAP.

## B. Maintenance lifecycle

| Step | Energy | Operations |
|---|---|---|
| Fault | Alarm on an inverter; device `faulted` | Alarm on a charger |
| Work order created from the alarm | Energy manager, 201 | Charge operator, 201; another operator 404 |
| Who may move it | Customer (read-only), driver, other operator: 404 | Other operator: 404 on assignees, state |
| Assignment | Technician; order becomes `scheduled`; appears under "assigned to me" | Only eligible assignees (another organisation's user: 422) |
| Start; double submit | `in_progress`, then `changed: false` | `in_progress` |
| Close | Findings required (422 without); then `done`, `completed_at` set, alarm cleared, device `in_service` | Same; alarm cleared |
| **Invalid moves (JRN-B-01 fixed)** | done → in progress / open / cancelled: 409; done with new findings: no change; reassignment of a closed order: 409; `completed_at`, findings and assignee unchanged | Shared lifecycle |
| Cancelled order | Cannot be closed (409); its alarm stays open | Shared lifecycle |
| Customer acknowledgement | Accepts once; second attempt 409 | n/a |
| Audit | created, assigned, in_progress, done (once); never cancelled | created, assigned, state changes |

Lifecycle (`packages/shared/src/domain/energy.ts`): open → scheduled, in progress, done, cancelled; scheduled → open, in progress, done, cancelled; in progress → scheduled, done, cancelled; done and cancelled are terminal. Further work on the asset is a new work order.

## C. Support case assignment (JRN-C-01)

| Step | Evidence |
|---|---|
| Driver reports a case (routed to REAP) | 201 |
| Reporter, another organisation's operator, an energy manager try to assign | 404 each |
| Assignee is a driver, another organisation's operator, or does not exist | 422 each |
| Assign; repeat; reassign; unassign; assign again | `changed: true`, `false`, `true`, `true`, `true`; the operator queue shows the assignee; the other organisation's queue does not show the case |
| Resolve, then try to reassign | 409; the database keeps `resolved` and the last assignee |
| Staff timeline | Four `assigned` events |
| Reporter timeline | The reply, no `assigned` events, no staff user ids; another organisation: 404 |
| Audit | Exactly: created, assigned, reassigned, unassigned, assigned, replied; each with `{from, to}`; actor is the assigning operator |

## D. Failed background job retry (JRN-D-01)

| Step | Evidence |
|---|---|
| A job fails; backoff; fails again at its limit | `failed`, then `dead` after `max_attempts` (2); a dead job is not attempted again on its own (2 calls in total) |
| Failure status | `GET /v1/system/jobs?state=dead`: platform admin only (operator 403; invalid state 400); kind, attempts, limit, redacted error (the e-mail address in the error is removed); no payload |
| Retry authorisation | Operator 403; organisation admin 403; non-numeric id 404 (previously reached the database) |
| Two administrators retry at once | One 200, one 404 (conditional update on `state='dead'`) |
| De-duplication | Enqueuing the same key again returns nothing |
| Two workers poll at once | The handler runs exactly once; job `done`, error cleared |
| Retry a done job | 404; nothing runs |
| Audit | One `system.job.retried` |
| Retry limits | A retried job that keeps failing is dead-lettered again after its limit (4 calls in total for limit 2) |

## Bulk vehicle import (review)

Complete for the API and the platform console form: header and row validation, duplicates in the file and in the organisation, department names, licence headroom in the dry run, all-or-nothing transaction, 422 report by line, 409 on licence, 403 for another organisation. C.5.4 added: one `fleet.vehicle.imported` audit record with its count; importing the same file again is refused whole (lines 2–4 "already registered") and writes nothing; another organisation's fleet manager does not see the vehicles. Not covered: a browser test of the console form.
