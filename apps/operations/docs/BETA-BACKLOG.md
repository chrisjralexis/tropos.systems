> **Historical (prototype, November 2026).** Describes the first Operations prototype, not the application in this folder. Current: [product guide](../../../docs/handbook/products/operations.md).

# Prioritized development backlog

Effort is deliberately not estimated without developer discovery. P0 gates the functional sandbox; P1 begins after gate B; P2 later.

| ID | Phase | Work | Acceptance criteria |
|---|---|---|---|
| OPS-01 | P0 | Architecture audit and runtime migration | Inventory 27 screens; capture baselines; demo works independently; document port strategy and licensing |
| OPS-02 | P0 | Repo/CI and environments | Reproducible install; dev/staging config; secret scan; tests pass; protected main and reviewed PRs |
| OPS-03 | P0 | React/TS shell/navigation | Existing typography, spacing, brand, role views preserved; route/deep link/back; keyboard and mobile; loading/error/empty states |
| OPS-04 | P0 | Auth and tenancy | Invited user can sign in/out; assigned roles only; cross-tenant attempts fail API/database tests; privileged MFA |
| OPS-05 | P0 | Registry and fleet data | Reconcile EV IDs; tenant-specific sites, connectors, vehicles and assignments; CRUD, validations, migrations and seed |
| OPS-06 | P0 | Charging simulator | Deterministic events and state transitions; replay/session data persisted; no real hardware commands |
| OPS-07 | P0 | Operator dashboard/sessions | Counts derived from persisted fixtures; filters, session detail, statuses and stale data; XCD amounts consistent |
| OPS-08 | P0 | Fleet manager | Vehicle readiness and actual assignments derived from stable vehicle IDs; manual schedule edits audited; stale data visible |
| OPS-09 | P0 | Audit and authorization | Server-issued actor/time/correlation ID; tenant scoped read; privilege and negative tests; no client fabricated audit |
| OPS-10 | P0 | CSV/export and reporting | Scoped output reflects filters; protect formulas; printable report; no leaked tenant data |
| OPS-11 | P0 | Feedback/UAT | Execute existing 18 tests with real browser evidence + negative tests; issue register; design parity review |
| OPS-12 | P0 | Security/privacy and ops | Threat model, consent plan, breach process, backups/restore tests, retention and operational runbook; owner sign-off |
| OPS-13 | P1 | OCPP integration spike | Choose CSMS/provider with charger model/protocol; lab connection, heartbeats, command acknowledgement, restart recovery |
| OPS-14 | P1 | Support/refund sandbox | Role-checked case updates; payment sandbox signed webhooks; idempotent refunds and reconciliation; no false success |
| OPS-15 | P1 | Driver API integration | Contract with existing Expo app; tenant and user scoped sessions/registry; API compatibility tests |
| OPS-16 | P1 | Tariff and site statements | Versioned taxes/tariffs, exact minor-unit totals and effective dates; statements tenant-filtered |
| OPS-17 | P1 | Ministry reporting | Versioned emissions assumptions, aggregation/redaction, scoped exports, owner approval |
| OPS-18 | P2 | OEM telematics and energy orchestration | Consent, revocation, timestamps, vendor terms, no unsupported live readings; energy dispatch separate risk-reviewed project |

**First developer milestone: OPS-01 and scoped proof-of-concept from OPS-03.** Do not agree to a live OCPP/payment pilot or production delivery before audit and hardware/provider discovery.
