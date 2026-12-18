# C.9.0 ecosystem refinement register

Every finding from the C.9.0 audit, with its severity, the products it affects, the remedy, and how acceptance is checked.

**How findings were found:**
- an independent review of the C.8 AI gateway and deployment package (briefed findings);
- a browser sweep of 93 screens × 9 widths (837 visits);
- hand-calculated KPI reference cases;
- a walk through each product's main workflows looking for dead ends and misleading messages;
- CI results on `release/1.0`.

**Status values:**
- **Fixed:** corrected in C.9.0, with a regression test.
- **Open:** confirmed and not fixed; the reason is given.
- **Blocked:** needs an external dependency or an owner decision.

**Severities:**
- **High:** a security, money or data-honesty failure.
- **Medium:** a broken workflow or a misleading statement.
- **Low:** clarity or hygiene.

The summary is in the [consolidated defect register](consolidated-defect-register.md#c9-defects-ecosystem-refinement).

## 1. Fixed in C.9.0

| ID | Severity | Product | Finding | Remedy | Acceptance criterion and evidence | Commit |
|---|---|---|---|---|---|---|
| AI-01 | High | Intelligence (all) | A cached answer was served **before** the emergency switch and entitlement checks: switching AI off, or removing an organisation's budget, did not stop cached answers | `admit()` runs before any cache lookup and again under the budget lock | Emergency off or budget removed ⇒ the same question is refused. `c9-ai-gateway.test.ts` | `2419241` |
| AI-02 | High | Intelligence | The reservation used a 4-characters-per-token estimate, which can under-reserve (non-English text, JSON) | Uses the provider's token count when available; otherwise ceil(characters ÷ 2) + 16, an upper bound | Estimate ≥ actual for the test corpus; provider count preferred. `c9-ai-gateway.test.ts` | `2419241` |
| AI-03 | High | Intelligence | Output tokens were capped at the reservation when recorded, so overruns were understated | Actual usage is billed uncapped; an overrun alert is raised | Output above cap ⇒ billed in full and alerted. `c9-ai-gateway.test.ts` | `2419241` |
| AI-04 | Medium | Intelligence | Raw provider error text was stored in usage and audit records (it may echo prompt content) | Only a short classification code is stored | No provider text in `ai_usage` or audit. `c9-ai-gateway.test.ts` | `2419241` |
| AI-05 | Medium | Intelligence | Concurrent requests with the same idempotency key could produce a 500 error. A reservation abandoned by a crashed worker stayed `reserved` for ever | `ON CONFLICT DO NOTHING` ⇒ `duplicate`. A sweeper marks old reservations `unknown` (still counted). Administrators resolve them as billed or not billed (audited) | Concurrent duplicates ⇒ one run, others `duplicate`, no 5xx. Abandoned reservation ⇒ `unknown` ⇒ resolved. `c9-ai-gateway.test.ts` | `2419241` |
| AI-06 | Medium | Intelligence | A zero budget counted as an entitlement; budgets could not be removed; the budget month was unlabelled | A zero budget is not an entitlement; remove action (POST, audited); "UTC month" label; usage stays in the month of its reservation | Zero budget refused; removal revokes at once; month rollover test. `c9-ai-gateway.test.ts`, `c8-intelligence.test.ts` | `2419241` |
| DEP-01 | High | Deployment | The validator checked compose files one by one, not the merged configuration actually deployed | `check-deploy --resolved` validates `docker compose config` output: ports, networks, database container, pinned switches, TLS URL, proxy hops, ClamAV | CI resolves staging + Dokploy and fails on any violation. `scripts/tests/check-deploy.test.mjs` (9) | `d198b8b` |
| DEP-02 | High | Deployment | The local rehearsal override (loopback ports, local database) could pass as a staging deployment | Rehearsal must be named (`--rehearsal`); CI asserts the rehearsal **fails** when validated as staging | CI step "Resolved deployment configuration" | `d198b8b` |
| DEP-03 | High | Core | Staging and production accepted a database URL without TLS | Staging and production refuse a URL without `sslmode=require`/`verify-*`. `TROPOS_REHEARSAL=local` is the only exception, and production refuses it | `config.test.ts`; CI production smoke runs over `verify-full` with a throwaway CA | `d198b8b`, `7006ef0` |
| KPI-01 | High (data honesty) | Energy | Ratios and derived figures computed from **simulated** data were labelled "calculated", so in the UI they looked like real results | Every derived KPI takes the weakest provenance of its inputs (API and UI tiles) | 10 derived KPIs stay `simulated` for simulated input. `c9-kpi-reference.test.ts`; `energy-services.test.ts` | `306335b` |
| KPI-02 | Medium | Energy | A negative meter value reduced totals | Negative values are excluded like missing values | Generation 47, not 46 or less. `c9-kpi-reference.test.ts` | `306335b` |
| COP-01 | Medium | Energy Copilot | Savings evidence was a bare integer in minor units (3600 instead of 36.00 EC$) | Major units with the site currency; omitted when the currency is unknown | `c8-intelligence.test.ts` "COP-01" | `306335b` |
| C9-OPS-01 | Medium | Operations | A site without a tariff could not be priced from the UI; the screen pointed at the API (a dead end for a new charging customer) | The first tariff can be published from the Tariffs screen (energy price only; idle and session fees start at none) | New customer prices a new site in the browser; Core stores idle 0, session fee 0. `operations-phase-c2.spec.ts` "C.9" | `306335b`, test in C.9 docs commit |
| C9-OPS-02 | Medium | Operations (fleet) | "Accept plan" said the plan was "recorded locally"; nothing was recorded | Message now states that the plan is not stored and what to do instead | Accept ⇒ "Nothing was changed …" shown, no "recorded locally". `operations.spec.ts` fleet readiness test | `306335b`, test in C.9 docs commit |
| TRN-01 | Low | Transition | Invitation renew/revoke errors used `window.alert`, which is inaccessible and blocks the page; revocation had no confirmation | Inline error banner; revocation confirmed | Cancel ⇒ unchanged; server failure ⇒ inline `role=alert`; confirm ⇒ revoked; no `alert()` dialog. `transition.spec.ts` "C.9" | `306335b`, test in C.9 docs commit |
| PORT-01 | Low | Energy | The portfolio's "status" and "data" column headings were undefined abbreviations | `abbr` with titles and an extended footnote | Visual check; axe clean | `306335b` |
| CI-01 | Medium | Release | The container job ran the validator before `npm ci`, so the `yaml` import failed | `yaml` is loaded lazily, only for YAML input | Container jobs green on `7006ef0` | `7006ef0` |
| CI-02 | Medium | Release | The PostgreSQL job's production-profile smoke used a non-TLS URL, which DEP-03 now refuses | CI Postgres runs TLS with a throwaway CA; the smoke uses `verify-full` | PostgreSQL job green on `7006ef0` | `7006ef0` |
| CI-03 | Low | Release | The licence inventory flagged the new website workspace (`UNKNOWN`) because it was missing from the list of own packages | Added `website` to Tropos's own packages; inventory regenerated (0 flagged) | `node scripts/license-inventory.mjs --check` | C.9 docs commit |

## 2. Open (confirmed, not fixed in C.9.0)

| ID | Severity | Product | Finding | Why not fixed | Remedy and acceptance |
|---|---|---|---|---|---|
| C9-PERF-01 | Low | Core | Fleet vehicles and AI-usage queries use sequential scans (1.05 ms and 0.04 ms at tier X) | Fast at 10,000 vehicles; an index now would be speculative | Add `vehicles (tenant_id)` and `ai_usage (tenant_id, created_at)` if a pilot reaches 100,000 rows; `perf-scale.mjs x` shows an index scan |
| C9-DEP-04 | Medium | Release | The image publication workflow is an inactive example (`deploy/publish-image-workflow.example.yml`). Two actions are not pinned to SHAs (`<PIN>`) | Publishing needs owner approval (OA-07, OA-08). Pinning needs a reviewed release of each action | Owner approves; SHAs pinned; the file moved to `.github/workflows/`; a dry run without push passes |
| C9-SEC-01 | Low | Driver toolchain | `npm audit`: 3 moderate `minimatch` advisories via `expo` → `@expo/fingerprint` (build-time only) | The suggested fix downgrades Expo (breaking). Not in the server image | Expo update in the Driver native phase (needs the v57 documentation) |
| C9-AI-01 | Low | Intelligence | The Anthropic adapter has no server-side fallback model | Settlement per model is not built; a fallback would be billed at the wrong price | Build per-model settlement first; then allow an approved fallback list |
| C9-MAIL-01 | Low | Core | SMTP: nodemailer reports the same `CONN` code for "refused before sending" and "dropped after DATA" | Classified conservatively: only provably unreachable is retried; the rest is `unknown` and never resent | Choose a provider with an idempotency key (HTTP API) at OA-19 |
| C9-A11Y-01 | Medium | All web apps | Only automated checks were run (axe, overflow, headings) at 9 widths; there was no screen-reader or keyboard-only walkthrough by a person | Needs a human tester | Manual audit per `ux-audit.md` §manual checks before pilot sign-off |
| C9-DRV-01 | Medium | Driver | Native iOS/Android builds and device tests have not been done (web build only) | Expo v57 documentation unreachable here; EAS account needed | Native phase with device matrix |

## 3. Classification of multi-brand energy integrations (C.9.0.3)

Levels:
- **live-verified:** tested against real equipment with the owner's consent.
- **simulated:** a test double of the vendor's documented interface, exercised by tests.
- **specification-reviewed:** the vendor's official documentation was read and mapped.
- **implemented:** adapter code exists and is tested against a synthetic server.
- **planned:** nothing built.

| Brand / interface | Classification | Evidence | Next step |
|---|---|---|---|
| CSV import | implemented (approved for production use) | `energy-import.test.ts` | — |
| Huawei FusionSolar northbound | implemented (synthetic contract) | `huawei.test.ts` | Account and reference per plant; 14-day parallel run ([87](../87-live-energy-pilot-package.md)) |
| SolarEdge Monitoring API | specification-reviewed + simulated | synthetic tests | Site API key; parallel run |
| Victron VRM | simulated | simulated adapter | Documentation review; token |
| Fronius Solar API, SunSpec Modbus | simulated | simulated adapters | Gateway pilot |
| Huawei SmartLogger (Modbus TCP) | planned | — | Edge gateway; register map |
| Deye / Sunsynk | planned | — | Confirm an official API, else Modbus via gateway |
| Solis, Sungrow, Growatt, Sigenergy | planned | — | Obtain official API documentation; no claims until then |

**None is live-verified.** Equipment control is disabled for every brand.
