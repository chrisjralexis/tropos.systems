> **Historical (Phases 1–5).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [Technical debt and outstanding development](handbook/11-technical-debt.md) in the [developer handbook](handbook/README.md).

# 18–21 · Known limitations, technical debt, backlog and acceptance criteria

> **Superseded for current status (Phase 5.5, 3 Dec 2026).** This document is kept as the record of when it was written. For current status, read [62-developer-handover.md](62-developer-handover.md) and the feature-readiness matrix in [63-feature-readiness.md](63-feature-readiness.md).

## 18 · Known limitations

- Everything is synthetic or simulated: chargers, payments, vehicle telemetry, inverter data, tariffs (energy-site import/export rates are placeholders), emission factor (2010–12 vintage, status *verify*).
- Charger locations are proposals or plausible placements, not a verified registry. Green Power and GoG entries are samples.
- Driver live mode signs in automatically as the synthetic driver; there is no real account system or OIDC sign-in UI yet. Live-mode QR scanning doesn't use the camera.
- Operations' full UI is still the original design prototype (custom runtime, `unsafe-eval` CSP). The API-backed console covers a subset.
- Energy UI is a foundation built without its design artifact.
- Session progress is polled (1.5 s), not pushed.
- The rate limiter and simulator heartbeat are in-process, so they're single-instance only.
- Tropos Energy savings and emission values are estimates and are labelled as such.
- Tax invoices aren't produced; live receipts say "not a tax invoice".

## 19 · Technical debt register

| ID | Debt | Risk | Remedy |
|---|---|---|---|
| TD-01 | Operations prototype runtime (`support.js`, `new Function`, inline styles) | Security (CSP), maintainability, licensing | Port to React/TS on the API (OPS-P1) |
| TD-02 | Driver `AppState.tsx` (~1,100 lines): one context mixes demo scenarios, live mode and UI state | Change risk, re-render cost | Split into domain hooks (sessions, wallet, vehicles, map); remove the demo scenario switcher from release builds |
| TD-03 | Driver demo fixtures (history, vehicles, notifications) remain in-app | Divergence from API | Replace screen by screen with API data in live mode |
| TD-04 | Payment-provider calls inside DB transactions (refund) | Long transactions, double-refund risk on timeout | Outbox pattern + provider idempotency keys |
| TD-05 | In-memory rate limiting | Ineffective with more than one instance | Shared store (Redis/Upstash) or edge limiter |
| TD-06 | Simulator drives session progress on read (`pollEvents`) | Progress pauses if nobody polls | Event-driven adapter + scheduled reconciler |
| TD-07 | Hand-maintained OpenAPI | Drift (mitigated by the contract test) | Generate from zod schemas |
| TD-08 | Leaflet from unpkg in the WebView; Esri tiles; public OSRM | Availability, licensing | Bundle assets; licensed tiles; self-hosted/contracted routing |
| TD-09 | Three moderate `npm audit` advisories in dev tooling (minimatch via Expo/Jest chain) | Low (dev only) | Update when upstream releases |
| TD-10 | `tsx` used as production runtime | Startup cost | Compile with `tsc`/esbuild for deploy |
| TD-11 | 14 transitive packages without licence metadata | Distribution compliance | Manual licence review |

### Technical debt added or resolved in Phase 3

| ID | Status / debt | Remedy |
|---|---|---|
| TD-02 | Reduced: Driver live features moved to `useLiveDriver`; screens read `liveDriver` directly instead of more AppState fields | Continue splitting demo scenario state |
| TD-04 | **Resolved** (Phase 2 outbox; Phase 3 webhooks reconcile async refunds) | — |
| TD-05 | **Resolved**: PostgreSQL-backed limiter, required outside demo | — |
| TD-12 | Operations live screens fall back to design text when Core returns nothing | Remove fallbacks once every screen has a live empty state |
| TD-13 | Payment simulator keeps its settlement ledger in memory (restarts lose it) | Real provider settlement API replaces it |
| TD-14 | `ev-balance` assumes chargers are metered separately from site demand | Confirm metering topology per site |
| SEC-08 | ~~No malware scanning of uploads~~ | **Resolved (Phase 4)**: quarantine → ClamAV; required in production |
| SEC-10 | ~~Rotating `SESSION_SECRET` signs everyone out~~ | **Resolved (Phase 4)**: dual-key rotation |
| SEC-11 | Energy static hosting must set CSP/headers | Host config or a small server like Operations |
| SEC-12 | Host-level views show small session counts | Decide suppression threshold for hosts |

## 20 · Prioritised backlog

P0 = needed for a controlled external beta (Phase 2) · P1 = Phase 3 integrations · P2 = later.

| ID | P | Item | Acceptance criteria |
|---|---|---|---|
| CORE-01 | P0 | Managed identity (OIDC) | Invite-only sign-up; `AUTH_MODE=oidc` in staging; MFA enforced for operator/admin roles; tests against the provider's test tenant |
| CORE-02 | P0 | Staging environment | Managed Postgres with PITR, API + web hosting, CI deploy on `main`, secrets in a manager, restore drill documented |
| CORE-03 | P0 | Observability | Structured logs with PII redaction, error tracking, uptime checks, audit export |
| CORE-04 | P0 | Retention & data-subject tooling | Scheduled retention jobs; export/erase per user; counsel-approved schedule |
| OPS-P1 | P0 | Port Operations to React/TS on the API, role by role, keeping the design | Parity checklist for 27 screens; the 18 prototype UAT cases pass with real data; keyboard/axe clean; prototype runtime removed |
| OPS-P2 | P0 | Tariff management | Create a new tariff version (never edit in place); effective dating; audit; Driver shows the current price |
| DRV-01 | P0 | Real sign-in, account and session history from the API | No demo fixtures in live mode for history, wallet or vehicles |
| DRV-02 | P0 | Report-issue and top-up wired to the API | Case routed to the site operator; top-up via provider sandbox |
| DRV-03 | P0 | Push notifications for session state | Expo push; session complete/fault within 10 s |
| DRV-04 | P0 | EAS builds + TestFlight / Play internal testing | REAP-owned accounts; versioning; crash reporting |
| DRV-05 | P1 | Camera QR scan → charger/connector resolution | Unknown code handled; no start without confirmation |
| DRV-06 | P1 | Licensed map tiles and routing | Licence documented; offline fallback retained |
| DRV-07 | P1 | Design-system motion layer (busy states, banners, transitions, scan lock) | Matches the current artifact; respects reduced-motion |
| EN-01 | P0 | Apply the Tropos Energy design artifact | Design parity; KPI definitions unchanged |
| EN-02 | P1 | First vendor adapter (pick the brand with most REAP installs, e.g. Victron VRM or Huawei) | Read-only; 2 weeks of parallel run within ±2% of the vendor portal daily energy |
| EN-03 | P1 | Client PDF performance report | Monthly, per site; methodology footnotes |
| CH-01 | P1 | CSMS spike + first charger (ADR-0006) | Lab charger: boot, heartbeat, start/stop, meter values, comms-loss recovery, restart recovery; logged evidence |
| PAY-01 | P1 | Payment provider sandbox | Hosted fields; signed webhooks; idempotent capture/refund; daily reconciliation report zero-diff |
| VEH-01 | P1 | Vehicle eligibility study | Test 10 real local VINs against 2 aggregators; written go/no-go |
| GOV-01 | P1 | Reporting methodology sign-off | Updated grid factor, ICE baseline, suppression threshold approved by the ministry |
| P2 | P2 | OCPI roaming, energy optimisation (supervised), DR/VPP, multi-territory tax & currency | Separate engineering and safety review |

### Phase 2 status (30 Nov 2026)

| ID | Status | Evidence / what remains |
|---|---|---|
| CORE-01 | Partly done | MFA enforced by `amr` for privileged roles, invitations, memberships, deactivation and sign-out everywhere are tested. **Remaining:** choose the IdP tenant and test against it |
| CORE-02 | Templates only | `deploy/`. Provisioning needs REAP approval (gate D) |
| CORE-03 | Not started | — |
| CORE-04 | Not started | Needs counsel |
| OPS-P1 | Done for 21 of 27 screens | `13-operations-parity.md`. 6 screens are still labelled design samples. The prototype runtime is now served only under `/prototype/`. The UAT ran the design's 20-step script: 15 pass live, 4 design-only, 1 verified at the API level |
| OPS-P2 | Done | Publish UI, immutable versions; Driver price e2e-tested |
| DRV-01 | Done (sandbox sign-in) | History, wallet and vehicles come from the API in live mode. OIDC sign-in is still to do |
| DRV-02 | Done | Refund requests and cases are routed to the operator; top-up uses the sandbox provider (e2e) |
| DRV-03, DRV-04 | Not started | No native builds were run |
| EN-01 | Done | `14-energy.md` |
| EN-02 | Simulated | 12 adapters reproduce vendor payload shapes; none is connected |
| EN-03 | Done (HTML print-to-PDF + CSV) | Scheduled monthly delivery is still to do |

### Phase 3 status (30 Nov 2026)

| ID | Status | Evidence / what remains |
|---|---|---|
| CORE-01 | **Built and tested against a mock IdP** | Tropos sessions, MFA, invitations, recovery; staging smoke in CI. Remaining: REAP chooses the IdP; test against its tenant |
| CORE-02 | Templates + procedure | `docs/20-environments.md`, compose with migrate step. Remaining: REAP provisions (gate D) |
| CORE-03 | **Done in code** | Redacting logs, error reporter, alerts, health checks, jobs. Remaining: choose destinations |
| CORE-04 | **Done in code** | Export, erasure workflow, retention sweeps. Remaining: counsel approves periods and notice |
| OPS-P1 | **27 of 27 screens live** | Remaining: reconciliation and vendor-connection UIs (APIs exist) |
| DRV-01…02 | Done | OIDC + PKCE sign-in; secure storage |
| DRV-03 | Partly | In-app notifications done; push needs Expo token and builds |
| DRV-04 | Config only | `eas.json`, identifiers; no builds (accounts needed) |
| DRV-05 | Done (web code entry tested; camera untested on device) | |
| EN-02 | **First read-only connector built** (SolarEdge, public docs, mocked) | REAP confirms manufacturer + key; 2-week parallel run |
| EN-03 | Done incl. scheduled reports | |
| CH-01 | Strategy written (`24-ocpp-csms.md`) | CSMS spike, offline reconciliation job |
| PAY-01 | **Done against the simulator** | Provider choice and sandbox contract test |
| VEH-01 | Procedure + contract + triage | VIN tests with real vehicles |

## 21 · Release acceptance criteria (beta gate)

1. `npm run check` and the e2e suite are green on `main`; the API suite is green on PostgreSQL.
2. No P0 security item open (CORE-01…04); a pen-test or structured review has been completed.
3. Every visible figure shows a source/freshness or is labelled demo/sandbox.
4. Cross-tenant negative tests exist for every new endpoint.
5. Testers use synthetic or consenting test accounts only; a privacy notice has been approved by counsel.
6. Rollback plan and on-call owner named.

## Phase 4 backlog status (30 Nov 2026)

**Done in Phase 4:**
- Audit items A-01 to A-26 except those listed as open below (docs/41).
- Deployment pipeline.
- Energy technical services and reports.
- Platform console.
- CSMS layer.
- Chargebacks and journal.
- SaaS structure.
- Performance indexes.
- Beta package.

**Open, in priority order:**
1. Staging on REAP accounts (OWN).
2. Expo account and first EAS internal build (EXT).
3. Design sign-off for the contrast fix (A-25).
4. CitrineOS staging and HIL charger test (docs/48).
5. Huawei northbound account and spec verification (docs/45).
6. WiPay sandbox and adapter (docs/21).
7. Accountant: VAT treatment, account-code mapping, tax-invoice rules.
8. Wallet and statement regionalisation before a second territory (A-17).
9. Subscriptions admin UI and CSMS review UI.
10. Pen test, legal and accessibility audit.

Estimates are in docs/12 ("Revised work breakdown after Phase 4").


## Phase 5 status (2 Dec 2026)

**Done in Phase 5:**
- Capability profiles: energy-only production starts.
- Integration register and production gate.
- Backup including files, with RPO/RTO and a runbook.
- Financial integrity fixes.
- Explicit entitlements.
- Subscriptions admin and CSMS review UIs (items 8 and 9 above).
- Command timeouts.
- CSV energy import/export.
- Customer acknowledgement.
- Driver maps without third-party CDNs, plus an honest offline list.
- Keyset pagination.
- SBOM and licences.
- Generated reference docs.

**Open, in priority order:**
1. REAP provisions energy-pilot hosting and a managed IdP (docs/59) (OWN).
2. Huawei northbound account, interface reference, then the parallel run (docs/56) (EXT/OWN).
3. Design sign-off for the contrast fix (A-25) (OWN).
4. Tile and routing provider agreements for the Driver (docs/55) (OWN).
5. CitrineOS staging and HIL charger test (docs/48) (EXT).
6. Payment provider documentation and sandbox; move card capture out of the DB transaction (P5-10) (EXT).
7. Accountant: VAT treatment, tax-invoice rules, account codes (OWN).
8. SmartLogger edge gateway, once the Modbus definitions are available (EXT).
9. EC$ wording in app copy before a second territory (A-17 remainder).
10. Independent penetration test, legal review, WCAG 2.2 AA audit on devices (EXT).
11. Expo account, EAS internal builds, physical-device testing (EXT/OWN).

Estimates: docs/phase5-completion-report.md §18.
