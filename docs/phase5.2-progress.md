> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Phase 5.2 · Progress checkpoint

- **Branch:** `feature/tropos-phase5.2-integrity-polish`, from Phase 5.1 `1f3b458` (CI green on all four jobs)
- **Resume rule:** work through the list below in order. Each item is committed and pushed when it is verified.

## Status

| # | Workstream | State |
|---|---|---|
| 1 | Energy data accuracy and integrity | **Done** (commit below) |
| 2 | CSV import and customer reporting (UI, proxy limits, report digest and versions, dispute form) | **Done** |
| 3 | `npm run demo` reliability, Driver server and map security, demo smoke test | **Done** |
| 4 | Institutional reporting and privacy (suppression, territories) | **Done** |
| 5 | Targeted polish; charger-message concurrency register entry | **Done** |
| 6 | Completion report, PR against 5.1 | **Done**: `docs/phase5.2-completion-report.md`, PR #7 |

## 1 · Energy integrity: confirmed defects and fixes

| Defect (confirmed in code) | Fix |
|---|---|
| `computePerformance` treated a null channel as 0, and one flag (`hasImpExp`) covered both import and export. Import-only metering showed export = 0 "measured" and self-consumption ≈ 100 % | Every channel is independent. Ratios and savings use only paired intervals, and only when the pairs cover ≥ 95 % of generation intervals |
| An interval without generation was dropped entirely, hiding its consumption | Only `missing` or `suspect` intervals are excluded |
| All totals were labelled "measured", including imported or hourly-split data | Provenance is the weakest input (`reported` was added to the KPI provenance type). Dashboard, performance, reports and exports carry it |
| Peak demand from hourly-split data was presented as a 15-minute peak | A note says the true 15-minute peak may be higher |
| Fixed UTC offsets: `-4` defaults in KPIs, connector polling, the simulator and SQL `AT TIME ZONE 'America/Grenada'` | The site's IANA zone everywhere (`localHour`, `zoneOffsetHours`, SQL parameter) |
| Dashboard summary turned missing channels into 0 (`num(sum())`), computed self-consumption and savings from unpaired data, and counted planned sites as generation 0 | Totals are null when there is no data; paired sums; per-channel provenance; planned sites show `null` |
| CSV import replaced vendor-reported rows, and a partial-column file erased the row's other channels | Precedence rule (below). Channels missing from the file are kept only from an earlier import |
| The vendor simulator overwrote real data with simulated data | Simulated data writes only where the row is empty, simulated or missing |
| Connector writes could replace measured rows | Same precedence rule in SQL |
| Raw-payload de-duplication was global on `(adapter, sha256)`: identical bytes for another customer's plant were dropped | Unique on `(adapter, source_ref, site, sha256)` (migration 0019) |
| CSV import ran one SQL statement per interval (a 1-year file meant 35,040 round trips) | A bulk `unnest` upsert per 1,000 intervals. A 1-year, 15-minute file (35,040 rows) is tested |

**Precedence policy** (`packages/shared/src/domain/data-precedence.ts`, SQL `tropos_interval_rank`; a test checks the two agree):

| Rank | Data |
|---|---|
| 50 | Measured |
| 40 | Vendor-reported |
| 30 | Manually imported |
| 20 | Calculated |
| 10 | Estimated |
| 0 | Simulated or missing |

A row is replaced only by equal or higher rank.

**Assertions corrected, not weakened:**
- `energy.test.ts` expected the planned site's `generationKwh` to be `0`. It is now `null`, which is stricter: it encoded the defect.
- `energy-import.test.ts` "never overwrites connector-measured intervals" used a seeded *simulated* row as if it were measured. The fixture now sets a genuinely measured row. The assertion is unchanged.
- `energy-services.test.ts`: the fixture field `utcOffsetHours: -4` became `timeZone: 'America/Grenada'`.

**Known limitation (to be addressed in a later phase):** API period parameters (`from`, `to`) are UTC calendar days, not the site's local days.

**Tests:**
- `test/energy-integrity.test.ts`: 15 tests, passing on PGlite and on PostgreSQL 16 with RLS.
- Full `npm run check`: 306 Core API, 23 shared, 4 API client and 21 Driver tests.
- Energy and Operations e2e: 30 passing.

## 2 · CSV import and customer reporting: confirmed defects and fixes

| Defect (confirmed) | Fix |
|---|---|
| The production web proxy (`tools/bff.mjs`, used by the Energy and Operations servers) limited every API body to 64 KB. Any realistic CSV failed outside Vite, while Core allowed 15 MB | One 8 MB import limit in the proxy and in Core, with a clear message. A year of 15-minute data is about 3 MB |
| On a 413 the proxy answered while the client was still uploading, then reused the socket; the next request on that connection failed (found by the new test) | The 413 response is JSON with `Connection: close` |
| The proxy dropped `x-report-sha256`, so report sign-off could not work through the production server | The header is forwarded. Tested in the proxy tests and in e2e through the built Energy server |
| The report digest depended on the viewer's role (savings rows), so two people acknowledged different versions of the same report | The digest is computed over the full material content. Each viewer still sees only what their role allows. Tested: client, manager and technician get the same digest |
| The import UI kept a validation after the file, interval, mode or site changed, and imported without binding to what was checked | Any change clears the check. The import sends the server's `validationToken`, bound to the bytes, settings and site (409 on mismatch). A confirmation summary lists channels, ignored columns, missing cells and hourly handling |
| The sign-off card showed an old acceptance as current even after the data changed. It used `window.prompt` for disputes and ignored blocked pop-ups and load errors | The card compares against the current digest on load: a superseded sign-off is shown as history and the new version can be signed off. An inline, labelled dispute form replaces the prompt. The tab opens before the fetch, and a blocked tab falls back to a download. Errors are shown |

**Tests:**
- Proxy tests: 14/14, including two new ones.
- Core: `acknowledgement.test.ts`, with a new test for the role-independent digest.
- Energy e2e: 13/13. New scenarios:
  - an invalid CSV;
  - changing the settings invalidates the check;
  - import confirmation;
  - the full sign-off lifecycle through the **production** Energy server (dispute, then data change, then superseded, then accept).

## 3 · Demo reliability and Driver web security

| Defect (confirmed) | Fix |
|---|---|
| `npm run demo` raced servers without health checks or port checks, reused stale Driver builds, ran the Energy dev server instead of the built app, and its shutdown left grandchild processes (the cause of the `EADDRINUSE` in 5.1) | Development-only guard; a port preflight that names the port and app and never kills; Energy and Operations built each run; the Driver export rebuilt when sources are newer; per-app health wait with a status table; any failure stops everything it started; each app runs in its own process group, so shutdown is complete |
| Driver server containment used `startsWith(dir)`, so a sibling directory such as `dist-evil` passed; a malformed URL threw; any method was served | `resolveStatic` uses `root + sep`, refuses NUL and dot-files, answers 400 on malformed URLs, and allows only GET/HEAD for static files |
| The web map iframe was same-origin (`srcDoc` without a sandbox), so the map page could reach the app's storage and DOM; messages were trusted by a flag only | `sandbox="allow-scripts"` gives the map an opaque origin. postMessage is used both ways: the frame accepts only the parent and the `apply` shape; the app accepts only its own frame, and `parseMapMessage` validates the shape. Native WebView behaviour is unchanged |

**Tests actually executed:**
- `npm run demo:smoke`: all four apps healthy; 12 Operations role links, 8 Energy personas, the API link and the Driver all resolve; a traversal probe was refused; clean shutdown with zero processes left. Now a CI step.
- Occupied port (dummy listener on :3000): exit 3 with an explanation, and the dummy process kept running.
- `TROPOS_ENV=production`: refused.
- Driver unit tests for messages and containment.
- Driver and Operations e2e: 30/30.

**Not verified:** a real Replit workspace (recorded in docs/08).

**Error recorded:** commit `5e7fd47` was pushed with a failing Driver typecheck (an unused `@ts-expect-error` in the new test). I committed before reading the check result. It was fixed in `412736f`.

## 4 · Institutional reporting and privacy

| Defect (confirmed) | Fix |
|---|---|
| The national load profile returned `avgKw` for hours flagged `suppressed` | Withheld hours return `null` |
| With one small parish, network or hour withheld, its value could be recovered by subtracting the other groups from the published total | Secondary suppression (`services/aggregate.ts`): when exactly one group is withheld, the next smallest is withheld too. Withheld totals also withhold the derived CO₂ figure |
| The grid report's hourly charging profile published hours built from 1–4 sessions | Per-hour session counts, with primary and secondary suppression |
| The national, grid and emissions reports mixed every territory, used a fixed UTC−4 or `America/Grenada`, and called themselves Grenada-wide | Territory scope: analysts are limited to their own organisations' territories (403 otherwise); platform staff choose one. Hours use the territory's IANA zone. Scope text names the territory and says it is Tropos network data, **not** national or utility data |
| Solar generation used `coalesce(sum, 0)` and was labelled "measured" even when synthetic; utilisation was hard-coded `simulated: true` | No data is null; the source reflects the data (`simulated` / `reported`); the simulated flag is computed |
| Operations: the national and grid views assumed numbers (`toFixed` on a possibly null value) and labelled withheld groups "suppressed <5", which is wrong with secondary suppression | Null-safe; labelled "withheld (privacy)" |

**Tests:**
- `test/reports-privacy.test.ts`: 6 tests on PGlite and PostgreSQL 16, covering the suppression rule, withheld hours and groups, a forced small parish, cross-territory refusal, organisations without rights, and the grid wording.
- Operations e2e: 19/19.

## 5 · Charger-message concurrency and targeted polish

**Concurrency (confirmed by test):**
- Ingestion read the transaction, then inserted or updated it, outside any lock. Concurrent frames from one charger raced.
- With serialisation disabled, the new test on PostgreSQL 16 **lost meter updates**: the last reading was 1000 Wh where it should have been 1500 Wh.
- **Fix:** frames from one charger are applied strictly in arrival order, using a per-station chain in the API process. The test passes on PGlite and PostgreSQL 16, and redeliveries are counted once.
- **Remaining, release-blocking (R-01):** with more than one API instance, CSMS ingest must be routed to one instance, or ingestion must move into one transaction with `pg_advisory_xact_lock(station)`. Live charging stays disabled.

**Polish:**
- Correct plurals in the import summary.
- Before and after screenshots in `docs/screenshots/phase5.2/`. The "before" set is in `phase5.1/`.

**Next task for a new session:** Phase 5.3 (Operations polish). See completion report §9. R-01 stays release-blocking.
