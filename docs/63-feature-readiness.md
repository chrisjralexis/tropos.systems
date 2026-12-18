# 63 · Feature-readiness matrix (Phase 5.5, 3 Dec 2026)

> **Historical (Phase 6).** For the current state see [00-current-status.md](00-current-status.md).

This page is current. It supersedes [10-readiness-matrix.md](10-readiness-matrix.md) and [26-feature-status.md](26-feature-status.md) for status. Every claim names its evidence. A row without evidence would be a claim, so there are none.

## Categories

| Code | Meaning | Evidence required |
|---|---|---|
| **IT** | Implemented and tested | Automated test in `npm run check` or CI, named below |
| **IU** | Implemented, not independently verified | Built and tested by the developers, but needs an external party, a real device or a real account to confirm |
| **SIM** | Simulated | Runs end to end against a labelled simulator; no real system involved |
| **EXT** | Awaiting external integration | Needs a provider, vendor or device that is not connected |
| **OWN** | Awaiting owner (REAP) decision or approval | Commercial, legal, financial or provisioning decision |
| **OUT** | Outstanding | Not built |

A feature can have two codes, for example "IT / SIM": the business logic is tested, and the external side is simulated.

Test paths:
- Core: `services/core-api/test/<name>.test.ts`;
- Driver: `apps/driver/test/`;
- browser: `tests/e2e/<name>.spec.ts`;
- shared: `packages/shared/test/`.

## Core platform

| Function | Status | Evidence |
|---|---|---|
| Tenant isolation (API + PostgreSQL RLS on 53 tables) | IT | `isolation-matrix`, `security`, `security-audit` (8 cases; 0022 verified to fail without the fix). PostgreSQL job in CI. Backup drill counts the RLS tables |
| Idempotent mutations across instances (claim first) | IT | `concurrency`: 6 concurrent top-ups on two instances → 1 credit; key reuse → 409; failed attempt retryable |
| One active session per driver and per connector | IT | `concurrency`, `financial-integrity`; unique indexes (0021) |
| CSMS ingestion serialised per charger across instances (R-01) | IT | `csms-multi-instance` (PostgreSQL only; shown to fail without the advisory lock) |
| Financial backstops (one payment, one debit, one top-up credit) | IT | `financial-integrity`, `concurrency`; indexes in 0021 |
| OIDC, sessions, refresh rotation and reuse detection, MFA for privileged roles | IT / EXT | `oidc`, `hardening`, `staging-smoke.mjs` (mock IdP). No real IdP connected |
| Environment profiles and production start-up guards | IT | `config`, `capabilities`, `profile-smoke.mjs` (passed 3 Dec 2026) |
| Rate limits (shared PostgreSQL store), redacting logs, jobs with retry and dead-letter | IT | `ops-infra`, `security-review` (SR-01, SR-06) |
| Upload quarantine and ClamAV scanning | IT / IU | `scanner` (fake-clamd protocol test). Real clamd never run in CI |
| Object storage (local, S3-compatible) | IT / IU | `object-store` (SigV4 against a mock). No real bucket used |
| Backup, restore and verify (database and files) | IT | `backup-drill.mjs` in CI and on 3 Dec 2026 (§8 of the progress doc) |
| Upgrade from Phase 5.4 schema with data | IT (manual run) | Progress doc §8 |
| Privacy: export, erasure, retention, consent | IT / OWN | `privacy`. Notice text and retention periods need counsel |
| Local reporting periods (site or territory time zone) | IT | `local-periods`, `spending`, shared `periods` tests (DST, invalid zones, cache isolation) |
| Load (one local process) | IT (manual run) | 338 req/s, 0 errors. Not a capacity claim |
| Docker image and container smoke | IT (CI only) | CI job "Docker image build + container smoke test". No Docker daemon in the development sandbox |

## Tropos Driver

| Function | Status | Evidence |
|---|---|---|
| Discovery, compatible-charger filter, station prices in station currency | IT | `driver-discovery`, `driver` e2e; `data` unit tests |
| Start → charging → stop, double-tap safety, reconnect after restart or offline | IT / SIM | `driver-charging` e2e, `charging-flow`, `live-driver`; simulator chargers |
| Payment and receipt consistency (receipt = payment = wallet debit) | IT / SIM | `cross-platform` (2), `payments`; simulated provider |
| Monthly spend: per currency, local month, personal vs fleet, unpaid and refunds | IT | `spending` (74 sessions, two currencies, month boundary), `live-driver` (`monthView`) |
| History beyond 50 sessions (cursor paging) | IT | `spending` (pages through every session) |
| Favourites saved per user (server) | IT | `driver-services` (including another user's favourites invisible), `driver-ui` e2e |
| Notifications open their receipt | IT | `driver-ui` e2e |
| Vehicles: personal (private to owner), fleet-assigned | IT | `driver-vehicles`, `security-audit`, `cross-platform` (6) |
| Map tiles and routing | IU / EXT | `mapProviders`; no licensed basemap |
| Device location (`expo-location`) | OUT | Not added. Distances are from a labelled reference point |
| Push notifications | EXT | In-app only; no push credentials |
| Native builds on real phones (iOS, Android), accessibility on devices | OUT / OWN | `verify-native-config.mjs` checks configuration only. Needs REAP's Apple and Google accounts |
| Idle fees | OUT | Not billed in the beta; shown as such |

## Tropos Operations

| Function | Status | Evidence |
|---|---|---|
| Role-based console for 12 roles; addressable screens | IT | `operations` e2e (screens, roles, Experience Centre links) |
| Sessions, tariffs (versioned, reaching Driver), charger faults, simulated reset | IT / SIM | `charging`, `workflows`, `interop`, `operations` e2e |
| Disputes and refunds (decided once, driver notified in payment currency) | IT | `concurrency` (dispute decision), `payments`, `regional-money` |
| Fleet vehicles and assignments → Driver | IT | `cross-platform` (6), `driver-vehicles` |
| Organisations, users, deactivation (effective on next request) | IT | `platform-orgs`, `onboarding`, `cross-platform` (7) |
| Government and ecosystem reporting with small-count suppression | IT / OWN | `reports-privacy`; host-level suppression decision open (SEC-12) |
| Accounting and reconciliation exports | IT / OWN | `accounting`; tax-invoice format needs REAP's accountant |
| SaaS subscriptions and entitlements (report mode) | IT / OWN | `saas`; no prices or billing (owner decision) |
| View-model split of `OpsApp.tsx` | OUT | Debt (below) |

## Tropos Energy

| Function | Status | Evidence |
|---|---|---|
| Portfolio and site performance in the site's time zone | IT | `energy`, `local-periods`, `energy` e2e |
| Provenance per channel; missing data never shown as zero | IT | `energy-integrity` (mixed-source test), `energy` e2e |
| CSV import (validated before writing) and export with provenance | IT | `energy-import` |
| Alarms → work order → technician → closure with findings → client confirmation | IT | `cross-platform` (3–5), `energy-ops`, `acknowledgement` |
| Inspections, documents, maintenance schedules | IT | `energy-services`, `phase2-energy` |
| Huawei FusionSolar and other vendor connectors | IU / EXT | `huawei`, `vendors` (recorded and fake responses). The ±2 % pilot validation was not performed |
| Savings and emissions estimates | IT / OWN | Calculated and labelled as estimates. The emission factor needs owner verification |

## Integrations

| System | Status | Evidence |
|---|---|---|
| CSMS (CitrineOS, OCPP 1.6J and 2.0.1) | SIM / EXT | `csms`, `integrations`, `ocpp-sim.mjs`; production refuses unverified CSMS |
| Payment provider | SIM / EXT / OWN | `payments`; provider choice is an owner decision |
| Vehicle telematics | SIM / EXT | `telematics` |
| IdP, secret manager, alerting, error reporting | EXT / OWN | Interfaces tested with mocks |
| Independent penetration test | OWN / EXT | Not done |

## Debt

| Item | Impact | Proposed handling |
|---|---|---|
| `OpsApp.tsx` and Driver `AppState.tsx` are large single modules | Slower change, harder review | View-model split with component tests first (Phase 6 B) |
| Per-channel provenance lookups cost about 6 % throughput | Energy aggregations | Materialise into hourly rollups if pilot volume needs it |
| Fleet departure times use Grenada time | Wrong local time for another territory | Per-fleet zone (Phase 6 C) |
| Device location, push and licensed maps absent | Driver UX | Phase 6 C, with permission rationale |
| Demo mode shows design samples | Labelled "DEMO DATA"; intentional | Keep |
| Replit path unverified since Phase 3 | Developer convenience only | Verify or remove from docs |
| No real clamd, bucket, IdP or CSMS in CI | Integration risk | Staging environment (Phase 6 A) |

## Phase 6 additions (3 Dec 2026)

| Function | Status | Evidence |
|---|---|---|
| Institutional reports exclude synthetic data outside demo; every report states its data basis and why it is not official | IT | `report-integrity` (12); `config` guard (production refuses `REPORTS_INCLUDE_SYNTHETIC=on`) |
| Energy portfolio and site page use the same local calendar per site; missing data never shown as 0 | IT | `report-integrity` |
| Card capture and top-up never repeated after an unconfirmed provider outcome; charger commands never resent after a timeout | IT | `ambiguous-outcomes` (3) |
| Upgrade preflight for unique-constraint migrations | IT (manual run) | `scripts/upgrade-preflight.mjs`; RC-1 → Phase 6 upgrade on 3 Dec 2026 |
| Deployment verification on real accounts (`cli.mjs verify`) | IT / EXT | `verify-env` (4); real services not yet provisioned |
| Owner onboarding checklist; record kinds (synthetic, project, client) | IT | `energy-pilot`; Energy e2e |
| REAP St Andrew facility as a planned project record | IT / OWN | `energy-pilot`; facts to be confirmed by REAP (docs/56 §1) |
| Vendor backfill and outage recovery | IT / EXT | `energy-pilot` (contiguous windows); no real vendor connected |
| Operations revenue never mixes currencies or zero-fills | IT | `apps/operations/tests/format.test.ts` |
| Hardware-in-the-loop verifier | IU / EXT | `scripts/hil-verify.mjs` (run on synthetic data only) |
| Driver native builds and device tests | OUT / OWN | Procedure in docs/70; needs REAP's Apple, Google and Expo accounts |
| **Tropos Transition:** dashboard, register, NDC tracker, CSV submissions, review → publish with separation of duties, immutability, regional opt-in, report card | IT / SIM | `transition` (15), shared `transition` (9), e2e `transition` (3, axe); **synthetic data only** |
| Tropos Transition with real institutions | OWN / EXT | Needs data agreements, approved methodology, hosting decision (docs/69 §5) |
| Tropos Transition monthly series, uncertainty, API ingestion, public release pages | OUT | docs/69 §3 |

**Debt added or changed:**
- `OpsApp.tsx` is still large (first extraction done; next steps in the progress doc §6).
- Transition is annual-only.
- Upgraded demo databases should be reseeded so that the REAP facility becomes a `project` record.

## Phase 6.1 additions (3 Dec 2026)

| Function | Status | Evidence |
|---|---|---|
| Transition immutability, workflow, jurisdiction and agency isolation enforced in the database (application role, not only the API) | IT | `transition-integrity` (17, incl. 4 concurrency); PostgreSQL 16 and PGlite; migration 0028 |
| Synthetic data only in demonstration jurisdictions; no simulated rows in a real dataset | IT | `transition-integrity` §C; shared validator |
| Indicator coverage rules and the ten mandatory scenarios | IT | shared `transition` (25) |
| Methodology register: versions, retired definitions, factor status; nothing approved | IT / OWN | shared `transition`; approval needs a national authority |
| Monthly datasets; annual from twelve months; stocks never summed | IT (foundation) | shared `transition` (periods), `transition` (reporting periods). Monthly dashboards beyond one selector: OUT |
| NDC comparability, baseline, gap, progress, both provenances | IT | `transition` (NDC), e2e `transition` |
| Release manifests (hashed, immutable) | IT | `transition` (supersession), e2e |
| Transition sign-in fails closed; no stale responses | IT | `apps/transition/tests/state.test.ts`, e2e `transition` (8) |
| Operations session and charger view models | IT | `apps/operations/tests/view-models.test.ts` |
| Energy portfolio excludes synthetic facilities outside demo | IT | `report-integrity` §11 |
| Unconfirmed payment outcomes listed in daily reconciliation | IT / EXT | `ambiguous-outcomes`; matching to a real provider's records needs a provider |
| Transition monthly analytics, uncertainty fields, API ingestion, public release pages, institutional approval of methods | OUT / OWN | docs/69 §3 |

## Phase 6.2 additions (3 Dec 2026)

| Function | Status | Evidence |
|---|---|---|
| Release manifests computed and checked by the database; written only in the publishing transaction; legacy releases explicit | IT | `transition-release` (7), PostgreSQL 16 app role; upgrade drill (10 legacy, none invented) |
| Monthly and annual analytics: gaps not zeros, stocks never summed, year to date labelled | IT | shared `transition` (periods), `transition` (analytics), e2e `transition` |
| Per-jurisdiction methodology approvals (append-only, two people, synthetic in demo) | IT / OWN | `transition-governance`; real approval needs the national institutions |
| Stated uncertainty (conservative intervals, "not quantified" when any input lacks it) and data-quality dashboard | IT | `transition-governance`, shared `transition`, e2e |
| Submission templates, a check that stores nothing, five-step wizard, workshop package | IT / OWN | `transition-governance` §8, e2e; docs/71 (workshop not held) |
| Policy workspace and project stages; pipeline scenario labelled | IT | `transition-governance` §5/§9, e2e |
| Reports: monthly, quality, pipeline, evidence package, release history, print, regional compatibility | IT | `transition-reports` (5), e2e `transition` (13) |
| Public release page | OUT (designed, disabled) / OWN | docs/72 §3 |
| CCREEE / ICAT / ETF mapping | OWN | docs/72 §4: indicative, not reviewed by these bodies |
| Operations revenue by currency and tax basis | IT | `apps/operations/tests/finance.test.ts` |
| Payment reconciliation cases (provider evidence, four eyes, applied once, append-only history) | IT / EXT | `recon-cases` (4), e2e `operations`; real settlement needs a verified provider lookup |
| Energy onboarding by segment, validated synthetic import samples | IT / OWN | `energy-samples` (3), docs/73; pilot clients to be selected |
| REAP 200 kW AC / 223.2 kWp DC facility | Planned (unchanged) | `energy-ops` (telemetry unavailable, no interval) |

## Phase 6.3 additions (3 Dec 2026)

| Function | Status | Evidence |
|---|---|---|
| Operations never shows design samples in live mode; organisation switching never shows the previous organisation's data | IT | `apps/operations/tests/live-state.test.ts`, e2e `operations` ("when Tropos Core cannot be reached…") |
| Reconciliation evidence must cite the payment's own provider reference; conflicting outcomes need escalation | IT | `recon-cases` (6) |
| Transition year basis follows generation | IT | `transition-year-basis` (4) |
| OpenAPI contract is valid YAML, loadable by standard tools | IT | `contract.test.ts` |
| Developer handbook, diagrams, product guides; generated data dictionary, API reference and client → API map; documentation checks in CI | IT | `npm run docs:check`, CI checks job |

## Phase 6.4 additions (5 Dec 2026)

| Function | Status | Evidence |
|---|---|---|
| Operations data states (loading, current, partial, refreshing, stale, unavailable, unauthorised); a failed dataset is "—", never zero or a sample; money and charger actions paused on stale data | IT | `datasets.test.ts`, `live-state.test.ts`, e2e `operations` (Phase 6.4 tests) |
| A provider capture that arrives after a payment was recorded failed or declined is held as `needs_review`, alerted and recorded on the case; never applied automatically | IT | `recon-cases`, `payments` |
| Least-privilege reconciliation permission `payments.reconcile` and role `finance_reconciler` (granted to nobody) | IT | `recon-cases` |
| Receipt numbers, Operations reporting periods and Transition deadlines use local time zones | IT | `timezones.test.ts`, `apps/operations/tests/periods.test.ts` |
| Transition: a year with annual non-generation data only is never labelled a complete year | IT | `transition-year-basis` |
| OpenAPI request/response schemas for sessions, wallet, checkout, payment status, webhooks, refunds and reconciliation cases, validated against real responses | IT | `openapi-schemas.test.ts` |
| Documentation checks: anchors, structural Mermaid check, root README commands | IT | `scripts/tests/check-docs.test.mjs` |
| Secret and personal-data scan, including the whole Git history | IT | `scripts/tests/check-secrets.test.mjs`; `npm run check:secrets:history` |
| Experience Centre reaches all five products incl. Core status; Replit ports consistent | IT | e2e `operations`, `scripts/tests/replit-ports.test.mjs` |

Nothing in this phase changes a simulated integration into a verified one.

## Phase 6.5 additions (5 Dec 2026)

| Function | Status | Evidence |
|---|---|---|
| Operations: emissions availability per period; no sample figures or sample exports in live mode; provenance on every live export | IT | e2e `operations` (Phase 6.5) |
| Operations: session expiry clears every role; late answers discarded; actions paused while refreshing | IT | `live-state.test.ts`, e2e |
| Energy: keyed latest-wins loading; site and account switching; fail-safe metadata | IT | `apps/energy/tests/load.test.ts`, e2e `energy` (Phase 6.5) |
| Energy availability KPIs need ≥95 % daylight telemetry | IT | `energy-integrity` |
| Read-only connector contract for every manufacturer | IT | `connectors-contract` |
| Payment exception cases: a capture reported after failure, settled on independent evidence, four eyes, applied once; system-attributed history (0035) | IT | `recon-cases` (Phase 6.5) |
| Transition: `months_incomplete` | IT | shared `transition`, `transition-completeness` |
| Driver: rejected session ends cleanly; offline keeps the session | IT | `session-expiry`, api-client `auth` |
| Secret scanner: git failure, merges, unusual names, allowlist validation | IT | `check-secrets.test.mjs` |

Simulated integrations remain simulated. Nothing here is externally validated.

## Phase 6.6 and 6.7 additions (6 Dec 2026)

| Function | Status | Evidence |
|---|---|---|
| Phase 6.6 QA: every-screen sweep (axe WCAG 2.0–2.2), failure matrix, keyboard, visual baselines, cross-browser CI job; 22 defects fixed | IT | docs/phase6.6-completion-report.md |
| Public-data source register with GREEN/AMBER/RED licence status and per-use permissions (store, display, API, export, derive, public repository) | IT | shared `public-data.test.ts` |
| World Bank snapshot integrity (per-response SHA-256, host, path, query, timestamps; whole-file checksum) | IT | shared and Core `public-data` tests |
| Versioned, immutable public observations; older snapshots ignored; same-version conflicts rejected; one current value per record, also under concurrent imports | IT (PGlite and PostgreSQL) | Core `public-data` (incl. concurrency) |
| Real World Bank data ingested: 2,912 observations, 14 countries, 8 indicators, 2000–2025, dataset 2026-11-11 | **Verified in a QA database** (not deployed) | docs/phase6.7-progress.md §2 |
| Transition Public data: Grenada profile, compare countries, quality view, sources and NDC document references | IT | e2e `transition` (Phase 6.7), sweep |
| Energy "Solar resource" (NASA POWER modelled climatology, preliminary PV estimate) | IT with **synthetic fixtures only**; no live data (source AMBER, host unreachable) | `public-data-power.test.ts`, e2e `energy` (Phase 6.7.3) |
| Driver "Other public chargers" and Operations "Public charging context" (Open Charge Map, read-only) | IT with **synthetic fixtures only**; no key, no live data | `public-data-ocm.test.ts`, e2e `driver-discovery`, `operations` (Phase 6.7.3) |
| Territory registry with membership evidence, coverage and climate-reporting route | Built; **membership unverified** | shared registry test, e2e `transition` |
| Replit external port for Transition 4200 (supported-port test) | IT; tested by the owner on Replit | `replit-ports.test.mjs` |

Public data is reference information: it is not verified by Tropos, not government-approved, and not Tropos-connected activity.
