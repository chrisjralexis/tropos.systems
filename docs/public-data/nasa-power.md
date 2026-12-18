# NASA POWER: solar resource for Tropos Energy (Phase 6.7.3)

**Status:** adapter, ingestion, API and Energy screen built and tested **against synthetic fixtures only**.
- **No live data.** `power.larc.nasa.gov` was refused by the development environment's egress proxy on 6 December 2026. The fetcher was run, and all 3 requests failed with "fetch failed".
- **Docs unread.** The official documentation could not be read. The endpoint, parameter names, units and fill value are the team's understanding of the public API, marked `verifiedAgainstDocs: false`.
- **Licence AMBER.** All permissions are unknown, so ingestion refuses to store real data, and screens show no values.

## What it is, and what it is not

**What it is:** modelled, satellite- and reanalysis-derived long-term monthly averages for **one model grid cell around a registered point**.

**What it is not:**
- not a measurement at any site;
- not a country-wide figure;
- not a forecast for a particular year.

**Kept apart from:**
- **national statistics** (World Bank): they have their own routes; point data never appears in profile, compare, CSV or quality counts;
- **measured telemetry:** site production is in `energy_intervals`, which this code never reads or writes.

## Architecture and data flow

1. **Retrieve.** `scripts/public-data/fetch-nasa-power.mts` builds requests only from registered points and parameters (`packages/shared/src/public-data/nasa-power.ts`). It sends them through `safeFetch`:
   - HTTPS only, host allowlist, no redirects;
   - 30 s timeout per attempt, 2 MB limit, 3 attempts at most.

   It writes a snapshot bundle in which every response carries its SHA-256. Retrieval is not ingestion.
2. **Ingest.** `npm run public-data:ingest -w @tropos/core-api -- <bundle.json> [--expect-sha256 <hex>]` picks the adapter from `sourceId`. `ingestPowerBundle` (`services/core-api/src/services/public-data-power.ts`) then:
   - takes the per-source advisory lock;
   - syncs the register and the POWER parameters (as `public_indicators` of `nasa.power`, with per-use flags from the licence policy);
   - validates the bundle (`validateSnapshotBundle`, `POWER_SNAPSHOT_RULES`);
   - refuses it if the source is suspended or **storage is not confirmed**;
   - parses each response (`parsePowerResponse`) and records values through the shared `recordObservation`, which uses the newest-confirmed-version rule.
3. **Store.** Values go in `public_observations` (migration 0040) with:
   - `boundary 'point'`, `point_id`, latitude and longitude;
   - `temporal 'climatology'`, periods `CLIM-01`…`CLIM-12` and `CLIM-ANN`;
   - `provenance 'modelled'`, or `'unavailable'` for the fill value.

   The rows are immutable and versioned. The dataset version is the retrieval date; the API version and averaging window go in `method_version`.
4. **Serve.** `GET /v1/public-data/solar-resource?point=<id>` returns values only for parameters cleared for display. Row-level security also enforces this. Other parameters are listed under `restricted` without values. `uses.derive` gates PV estimates from the values.
5. **Show.** Tropos Energy, site tab **Solar resource** (`apps/energy/src/SolarResource.tsx`):
   - monthly chart and table (missing = "no data" / "—");
   - point and limitations;
   - optional explicit comparison point;
   - preliminary estimate.

**Why this design:** NASA POWER reuses `public_observations` rather than a new table, so one integrity model covers every source: immutability, one current row, confirmations, row-level security and licence flags. A parallel table would have to re-implement each of them.

## Validation

| Check | Behaviour |
|---|---|
| Coordinates | Every registered point must lie inside its territory's bounding box (test). Response coordinates must match the requested point to ±0.01°, or the response is rejected |
| Units | `parameters.<CODE>.units` must equal the expected unit (`kW-hr/m^2/day`, `C`, `m/s`), or that parameter is skipped and reported |
| Missing | The fill value (−999 if `header.fill_value` is absent), `null` or a non-number becomes `null` / `unavailable`, never 0 |
| Range | Values outside a physical range (for example GHI 0–12 kWh/m²/day) are rejected, not clipped |
| Integrity | Tampered body, foreign host or path, duplicate request or wrong source: the whole bundle is refused |
| Version | Same values on a later date: confirmation only. A late, older retrieval never replaces newer values. A same-date disagreement is a reported conflict |

## Preliminary PV estimate

**Formula:** estimated daily generation = installed capacity (kWp) × equivalent peak sun hours (h/day) × performance ratio (0.50–0.95, default 0.75).

**Annual estimate:** daily × 365.

**Where the peak sun hours come from:**
- **From the modelled data,** only if every month is present and the licence allows derived figures. The day-weighted annual mean of the monthly GHI is used.
- **Otherwise from the user,** who types their own value, labelled "user-supplied inputs".

**What it is not:**
- not an engineering yield assessment, forecast or guarantee;
- no tilt, orientation, shading, temperature, soiling, degradation, clipping or downtime model;
- no financial figures.

## Environment variables

None. NASA POWER needs no API key. `PUBLIC_DATA_DIR` (seed) applies to World Bank files only.

## Failure modes and troubleshooting

| Symptom | Cause | Action |
|---|---|---|
| Fetcher: `failed after 3 attempts: fetch failed`, or HTTP 403 from the proxy | Host not allowed in the environment | Allow `power.larc.nasa.gov`, or run the fetcher from a GitHub Actions workflow as for the World Bank |
| Ingest `refused: storage not permitted by the nasa.power licence` | Source AMBER with storage unknown (the current register) | Review the referencing page and record the permissions in `sources.ts`, with evidence and reviewer |
| Errors `unit "…" is not the expected` | The assumed unit is wrong, or the API changed | Read the documentation, fix `POWER_PARAMETERS`, set `verifiedAgainstDocs: true` |
| `coordinates … do not match point` | POWER snapped the point to a grid centre | Confirm on the docs whether coordinates are echoed or snapped; if snapped, store both the requested and the returned coordinates |
| Screen: "No public resource values shown" | Expected while AMBER | — |

## Before the first live run

1. Read `/docs/services/`, the API getting-started page and `/docs/referencing/`. Confirm the endpoints, community `RE`, parameter names, units, fill value, spatial resolution, coverage start years and request limits.
2. Record the data-use conditions in `sources.ts` (each permission, with evidence and reviewer). Replace the acknowledgement in `POWER_ATTRIBUTION` with the exact wording.
3. Check the three Grenada points against an official gazetteer.
4. Run the fetcher, then ingest with `--expect-sha256`, then compare a few values by hand with the POWER web viewer.

## Extension points

**To add a point:** add it to `POWER_POINTS` and, if needed, `TERRITORY_BOUNDS`.

**To add a parameter:** add it to `POWER_PARAMETERS` with its unit and range.

**Monthly time series:** `temporal 'monthly'` is parsed and storable. The API serves climatology today.
