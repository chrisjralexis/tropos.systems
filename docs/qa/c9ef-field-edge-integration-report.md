# C.9EF Field and Edge integration — implementation report

Branch: `feature/field-edge-integration` (from `main` after PR #30). Plan: [docs/98](../98-field-edge-contracts-and-plan.md)
§7 step 3. Architecture: [ADR-0009 Field](../adr/0009-tropos-field.md), [ADR-0010 Edge](../adr/0010-tropos-edge.md) §1.
Status: laboratory alpha. Nothing is deployed, connected to real equipment or customer networks, or published. All
people, organisations, equipment and readings are synthetic.

## 1. What was built

| Area | Content |
|---|---|
| Data model | `0081_edge_diagnostic_sessions.sql`: `edge_diagnostic_sessions` (guarded; RLS like other Field records); a visit cannot be submitted while a session is open; `energy_reports.service_visit_id` and the report kind `diagnostic` (one per visit, only from a verified or closed visit at the same installation) |
| Protocol package | `packages/edge-protocol/src/diagnostics.ts`: `summariseWindow` and `comparePrePost` (pure, unit-tested) |
| Core API | `src/modules/field-diagnostics.ts`: usable gateways, start, mark intervention, end, read diagnostics; `field.ts`: submit refused and cancel ends an open session; `energy-reports.ts` + `services/diagnostic-report.ts`: the controlled "Edge diagnostic summary" (HTML and CSV) |
| Field Mobile | "Edge diagnostics" card: choose gateway, start, mark intervention, end, see the summary (online only) |
| Energy | Field review queue shows the sessions and comparison; Reports can prepare an Edge diagnostic summary from a verified visit |

## 2. Rules enforced, and where

| Rule | Enforced by |
|---|---|
| Diagnostics never command equipment (ADR-0010 §5) | A session is a time window over telemetry the gateway already sends; no route writes to a gateway, mapping or equipment; the agent is unchanged |
| Only the assignee runs a session, only while the visit is in progress | API (`isWorker`, state) and database guard (visit `in_progress`, actor organisation = performing organisation) |
| A provider uses the customer's gateway only when delegated | The visit's delegation must include `diagnostic_session` (403 otherwise; tested) |
| Gateway and devices belong to the visit's installation | API (same 422 for unknown, elsewhere, inactive) and database guard (gateway `active` at that installation; every device mapped, not removed) |
| Telemetry visible only within the session window, to those who see the visit | Reads are bounded to the session's gateway, devices and window after the visit's own visibility rules; a provider whose delegation ended gets `recordsVisible: false` (tested); other providers, unassigned staff and other customers get 404 (tested) |
| Bounded, honest summaries | Good readings only are averaged; invalid, uncertain and communication errors are counted; empty sides are null, never zero; counters use `counterIntervals` (resets and gaps flagged, never bridged); the change of mean is given only with ≥3 good readings on each side; reported data loss is listed; at most 50 000 readings per session, flagged when truncated |
| One intervention mark, set once; ended sessions immutable; never deleted | Database guard (tested) |
| Window closed before review | Submit refused with a clear message (API) and by a database trigger (also covers offline sync) |
| Controlled report through the existing lifecycle | Prepared only from a verified/closed visit with an ended session (API and database); two-person approval and issue unchanged; the provider cannot prepare or read the customer's controlled reports (tested); no financial figures (`containsFinancial: false`) |
| Wording | "Descriptive comparison … not a diagnosis, an acceptance result or proof of improvement"; supervisor verification is not commissioning acceptance or professional approval |

## 3. Deviations and limits, with reasons

1. **Comparison is descriptive only.** No limits, pass/fail, diagnosis or normalisation for irradiance or load: REAP has
   not approved engineering limits, and the plan forbids automated diagnosis.
2. **A gateway is enrolled per installation.** ADR-0010 §1 speaks of a portable gateway; moving one between
   installations (re-siting with re-approval) is not built. A portable unit is enrolled at the installation it serves.
3. **The controlled summary is prepared by the owner organisation's report staff,** as every controlled report in
   Energy. A provider's people see the diagnostics in the visit but do not prepare or approve the customer's reports.
4. **Diagnostic sessions are online only** in Field Mobile: the telemetry is on Tropos Core. They are not offline sync
   operations.
5. **No Playwright journey for the new cards.** A browser journey would need the agent and simulator inside the e2e
   environment; the combined flow is covered by the real-process integration test (§4) and the API tests.

## 4. Verification

| Check | Result |
|---|---|
| `packages/edge-protocol` (diagnostics: split at intervention, thin sides, counters with reset, invalid and empty sides, states) | 11 passed (5 new) |
| `c9ef-diagnostics.test.ts` (8 cases: who may start; window and comparison; visibility incl. ended delegation; controlled report lifecycle; delegation without diagnostics; cancel ends session; revoked gateway; database guards) | passed on PGlite and PostgreSQL 16 |
| Existing Field, Edge and report suites | passed unchanged |
| `services/edge-agent` integration with **real processes**: delegation approved by the customer, visit dispatched, session started, agent polls the simulator three times before and three times after the marked intervention, session ended, visit submitted and verified, diagnostic summary prepared, approved by a different person and issued; provider refused the document | 4 passed (1 new) |
| `npm run check` | one failure on the first full run: the privileged-path register did not yet list the two new system-path reads in `energy-reports.ts` (diagnostic snapshot). Register updated with what they read and why; the test then passed. Every other test passed (Core API on PGlite 1117 passed, 37 skipped; all other workspaces passed) |
| PostgreSQL 16 (RLS as the runtime login) | new test file and the Field, Edge and report suites: 72 passed; the full suite runs in CI (`api-postgres`) |
