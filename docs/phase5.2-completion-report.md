> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Tropos by REAP · Phase 5.2 completion report: product integrity, reliability and targeted polish

- **Branch:** `feature/tropos-phase5.2-integrity-polish`
- **Draft pull request:** [#7](https://github.com/chrisjralexis/troposEVapp/pull/7), against `feature/tropos-phase5.1-product-polish`
- **Date:** 2 December 2026

Detailed defect tables are kept in `docs/phase5.2-progress.md`. This report summarises them.

## 1 · Starting repository condition

- Phase 5.1 head `1f3b458`; draft PR #6; all four CI jobs green.
- 291 Core API tests and 41 browser tests were passing.
- The issues raised in the brief were checked in code before any change. All but one were confirmed (§2).

## 2 · Confirmed defects

| Area | Defect |
|---|---|
| Energy KPIs | A null channel was summed as 0. Import and export shared one availability flag, so import-only metering produced "export 0 (measured)" and self-consumption near 100 %. Every total was labelled "measured". A fixed UTC−4 was used. |
| Energy dashboard | Missing channels became 0. Ratios and savings used unpaired data. The planned site showed generation 0. SQL used `America/Grenada`. |
| Energy writers | CSV import replaced vendor-reported rows. A partial CSV erased the row's other channels. The simulator overwrote real data. Connectors could replace measured rows. Duplicate detection was global (`adapter, sha256`), across customers. Imports ran one SQL statement per interval. |
| Production web proxy | A 64 KB body limit made realistic CSV imports fail outside Vite. A 413 left a broken keep-alive socket. `x-report-sha256` was dropped, so report sign-off could not work. |
| Report sign-off | The digest depended on the viewer's role. A stale acceptance was shown as current. Disputes used `window.prompt`. Blocked pop-ups and load errors were not handled. The import UI kept its validation after settings changed. |
| Demo | No port, health or development-only checks. Stale Driver builds were reused. Shutdown left processes behind (the 5.1 `EADDRINUSE`). |
| Driver web | Static containment could be escaped through a sibling prefix (`dist-evil`). A malformed URL crashed the request. The map iframe was same-origin and unsandboxed. Messages were trusted on a flag alone. |
| Institutional reports | Suppressed hours still returned values. A single withheld group could be recovered by subtracting the others from the total. The grid profile published hours based on 1–4 sessions. Reports mixed territories and used a fixed time zone. Solar and simulated flags were invented. |
| Charging (CSMS) | Concurrent frames from one charger raced. On PostgreSQL 16, meter updates were lost. |

**Not confirmed:**
- The report CSV contained no timestamp, so the digest was already stable over time.
- The concern in this area was the role dependence, which *was* confirmed and is listed above.

## 3 · Improvements implemented

| # | Workstream | Commit |
|---|---|---|
| 1 | Energy integrity and one data-source precedence policy (migration 0019) | `8d14048` |
| 2 | CSV import and report sign-off through the production server | `c7d2e8c` |
| 3 | One-command demo reliability; Driver web server and map hardening | `5e7fd47` + `412736f` |
| 4 | Institutional reports: territory scope, primary and secondary suppression | `925d329` |
| 5 | Per-charger serialisation of CSMS frames; wording; screenshots | `2d5150b` |

## 4 · Changes by application

**Energy**
- Tiles show real provenance per channel.
- The import card adds:
  - invalidation when anything changes;
  - a token-bound import;
  - a confirmation summary;
  - clear errors and an 8 MB limit.
- The sign-off card adds:
  - comparison with the current version;
  - history of earlier sign-offs;
  - an accessible dispute form;
  - pop-up and error handling.

**Operations**
- The national and grid views are null-safe and show withheld groups as "withheld (privacy)".
- The production proxy limits and headers were fixed. It is shared with the Energy server.

**Driver**
- Sandboxed map iframe with validated messages.
- Hardened web server.

**Core API**
- Every item in §5.

**Demo**
- Rewritten `scripts/demo.mjs`.
- `npm run demo:smoke`, which also runs in CI.

## 5 · Data integrity and security improvements

**Data integrity**
- Precedence policy: measured 50 > vendor-reported 40 > manually imported 30 > calculated 20 > estimated 10 > simulated or missing 0.
  - Implemented once in TypeScript and once in SQL.
  - A test checks that the two agree.
  - Every writer uses it.
- Missing data is null everywhere: API, dashboards, reports and exports.
- Ratios use paired data with at least 95 % coverage.
- Provenance is the weakest input.
- Site and territory IANA time zones replace fixed offsets in KPIs, connectors, the simulator, dashboards, recommendations and institutional reports.

**Security and privacy**
- Raw-payload de-duplication per adapter, source, site and payload.
- The report digest is role-independent, so every viewer signs off the same version.
- Institutional reports:
  - analysts are confined to their own territory;
  - secondary suppression;
  - withheld values are never sent.
- Driver static-path containment and a sandboxed map frame.

**Privileged paths:** two new reviewed paths, in `services/aggregate.ts`.

## 6 · Testing results (local, 2 December 2026)

**Executed**

| Suite | Result |
|---|---|
| `npm run check` (secret scan, bundle and reference freshness, typecheck) | Pass |
| Core API (PGlite) | **314 passed**, including new files: `energy-integrity` (15), `reports-privacy` (6), new tests in `acknowledgement` and `csms` |
| Core API on PostgreSQL 16 with RLS | `energy-integrity`, `energy-import`, `reports-privacy`, `acknowledgement`, `energy` and `csms`: all passing |
| Shared · API client · Driver unit | 23 · 4 · 23 passed |
| Operations and Energy proxy tests | 14/14 passed (2 new) |
| Playwright e2e | Energy 13/13 (new: invalid CSV, changed settings, sign-off lifecycle through the **production** server). Operations and Driver 30/30. The full suite also ran in CI |
| Demo | `npm run demo:smoke` passed locally and in CI. Occupied port: exit 3, the other process was untouched. Production refusal verified. Ctrl+C left zero processes |
| CI (GitHub Actions) | All four jobs green on `412736f` and `925d329`, including the demo-smoke step. Final head: see the PR |

**Not executed**
- A real Replit workspace.
- Physical devices.
- An independent penetration test.
- Load testing.
- Live equipment or payments: not permitted.

**Assertions corrected, not weakened**
- `energy.test.ts`: the planned site now expects `null` instead of `0`.
- `energy-import.test.ts`: the fixture is now a genuinely measured row; the assertion is unchanged.
- One fixture field changed from `utcOffsetHours` to `timeZone`.

**Error in this phase:** `5e7fd47` was pushed with a Driver typecheck failure. I had not read the check result first. It was fixed in `412736f`.

## 7 · Screenshots

`docs/screenshots/phase5.2/`:

| File | Shows |
|---|---|
| `energy-site-kpis.png` | Provenance on the KPI tiles |
| `energy-import-confirmation.png` | The import confirmation |
| `energy-report-signoff-dispute.png` | The dispute form |
| `ops-national-withheld.png` | The national view with withheld groups |

"Before" screenshots: `docs/screenshots/phase5.1/`.

## 8 · Remaining limitations

- **R-01 (release-blocking for multi-instance charging):** per-charger serialisation works within one API process. Running several instances needs CSMS ingest routed to one instance, or the ingestion moved into one transaction with `pg_advisory_xact_lock`. Live charging remains disabled.
- **API periods:** `from` and `to` are UTC calendar days, not the site's local days.
- **Row-level provenance:** an interval row has one source. A vendor-reported generation row blocks an imported consumption value for the same interval; the import reports it as kept, not merged.
- **Fleet planning:** the evening-peak window is defined for Grenada; per-fleet zones are not yet implemented.
- **Replit:** compatibility is not verified in a real workspace.
- **Driver basemap:** none until a tile provider is contracted.

## 9 · Outstanding polishing (Phases 5.3–5.5)

- **5.3 Operations:**
  - consistent loading, empty, error and permission states across all views;
  - the Organisations table "—" columns (counts, or remove them);
  - splitting `OpsApp.tsx`;
  - tablet layouts.
- **5.4 Driver:**
  - tab-bar icons;
  - the station sheet on small phones;
  - offline banner placement;
  - EC$ wording in app copy;
  - device testing.
- **5.5 Energy and cross-app:**
  - site-page sections or tabs;
  - equipment-table density on tablets;
  - local-day periods in the API;
  - a shared status and provenance badge component.

## 10 · Updated readiness assessment

| Gate | Status | Change |
|---|---|---|
| Local development | Met | One-command demo is now reliable and CI-tested |
| Internal sandbox | Met | — |
| Private staging | Partially met | Production-style proxy paths are now exercised in e2e. Still not provisioned |
| Energy-only pilot | Partially met | Data-integrity blockers in this brief are resolved. REAP actions from Phase 5 §17 remain |
| Closed beta | Not met | — |
| Charging and payment field testing | Not met | R-01 added to the register |
| Commercial production | Not met | — |
| Regional expansion | Partially met (engineering only) | Institutional reports are now territory-scoped |

## 11 · Running the current ecosystem

```
git checkout feature/tropos-phase5.2-integrity-polish
npm install
npm run demo        # open http://localhost:3000/start.html  (Ctrl+C stops everything it started)
npm run demo:smoke  # start, verify every Experience Centre link, shut down
```

- Ports: Core API :4000 · Operations :3000 · Energy :5174 · Driver web :8081.
- The demo uses synthetic data only and runs in development only.

## 12 · Commits and pull request

- Commits: `8d14048`, `c7d2e8c`, `5e7fd47`, `412736f`, `925d329`, `2d5150b`, plus this report.
- Draft PR [#7](https://github.com/chrisjralexis/troposEVapp/pull/7) against Phase 5.1. Nothing is merged; `main` is untouched.
