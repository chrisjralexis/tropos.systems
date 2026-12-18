# Public data in Tropos (Phase 6.7)

**What it is.** Tropos can now hold public, legally reusable reference data alongside its synthetic demonstration
data and, later, authorised operational data. World Bank indicators come first. Each value says:
- who published it;
- under what licence;
- which dataset version it came from;
- when it was retrieved.

**What it is not.** Public figures describe countries. They are not activity on Tropos-connected assets, and Tropos
has not verified them independently. Publicly accessible is not the same as openly licensed.

| Document | Contents |
|---|---|
| [source-register.md](source-register.md) | Every source, with its licence status and evidence (GREEN / AMBER / RED) |
| [licensing-matrix.md](licensing-matrix.md) | What each status allows: storage, display, API, export, committed files |
| [nasa-power.md](nasa-power.md) | NASA POWER adapter, solar-resource API and Energy screen: data flow, validation, PV estimate, failure modes, live-run checklist |
| [open-charge-map.md](open-charge-map.md) | Open Charge Map adapter: public vs managed vs simulated chargers, per-record licensing, data minimisation, key handling, live-run checklist |
| [data-dictionary.md](data-dictionary.md) | Tables, fields, provenance values, indicators |
| [permission-requests.md](permission-requests.md) | Institutional permissions still needed |
| [../phase6.7-progress.md](../phase6.7-progress.md) | Progress, blockers and next steps |

## Architecture

```
packages/shared/src/public-data/    the source register, licence policy (allowedUse), territories, World Bank parser
scripts/public-data/fetch-worldbank.mts   fetches a snapshot bundle (allowed hosts only; raw bodies + SHA-256)
.github/workflows/public-data-snapshot.yml  runs the fetcher on GitHub Actions; the bundle is a build artifact
services/core-api/src/services/public-data.ts   ingestion: validates, licence-checks, versions, reports
database/migrations/0037_public_data.sql        public_* tables, RLS (customer_visible), immutable history
services/core-api/src/modules/public-data.ts    GET /v1/public-data/sources | observations | observations.csv
scripts/check-public-data.ts                    `npm run check`: no data file without licence evidence
apps/transition  →  "Public data" section        country profile + source register
```

**Public data is kept separate from everything else.**
- It lives in its own `public_*` tables, with no tenant column and no link to sites, sessions or customer records.
- The application role can only read it, and only for indicators whose licence allows display; row-level security enforces this.
- History is never overwritten. A new dataset version with a different value adds a row and supersedes the old one.
- A year the publisher left empty is stored as `null` with provenance `unavailable`, and shown as "—".

## Ingestion procedure

1. **Retrieve.** Run the "Public data snapshot" workflow, by hand or on a change to the fetcher. It writes `worldbank-snapshot.json` as a build artifact.
   - The workflow prints nothing secret and commits nothing.
   - Locally, with network access: `npx tsx scripts/public-data/fetch-worldbank.mts --out snapshot.json`.
2. **Verify** the file before anything else: `sha256sum worldbank-snapshot.json`. Compare it with the checksum recorded for the artifact.
3. **Ingest** into the target database:
   `npm run public-data:ingest -w @tropos/core-api -- worldbank-snapshot.json --expect-sha256 <hex>`.
   - The bundle is refused whole unless:
     - the file checksum matches;
     - every response's SHA-256 matches its body;
     - every request is to `api.worldbank.org` with the expected path and query;
     - timestamps are consistent.
   - The output lists every indicator's licence status, permitted uses and evidence.
   - The run and its quality report are kept in `public_ingestion_runs`.
4. **Review** the evidence before showing anything to customers. An indicator is GREEN only when its own World Bank metadata states CC BY 4.0. IEA-derived indicators are display-only until the IEA terms are confirmed.
5. **Keep it for the demo.** Copy the approved bundle to `data/public-local/worldbank/`. That folder is gitignored, and the demo seed loads it at every start, idempotently. Tests never read it.
   - Commit a bundle under `data/public/worldbank/` only if `npm run check` accepts it. Today it refuses every World Bank bundle, because publication in the public repository is not cleared.
6. **Suspend a source** whose terms change: set `suspended` on `public_data_sources`. Ingestion stops, and nothing from it is shown or exported until it is cleared.

**Re-running is safe.** The same bundle inserts nothing. An older bundle never replaces newer data. A different value for an already-recorded dataset version is reported as a conflict and not applied.

### The first real import (6 December 2026)

| | |
|---|---|
| Source | GitHub Actions run **47605480902**, artifact **15969281656** (`worldbank-snapshot`) |
| File SHA-256 | `1db648fbbd342b5f56407ca3138b239b6863a637d952981078fa9fb9f9d93781` |
| Content | 120 HTTP 200 responses (8 metadata, 112 data); 14 countries × 8 indicators; 2000–2025; dataset version 2026-11-11 |
| Result | 2,912 observations (2,210 values, 702 not published); 0 rejected; re-run inserts 0; a wrong `--expect-sha256` is refused |

### Reproducing and verifying the import (developer)

```
# disposable PostgreSQL database (or leave DATABASE_URL unset for embedded PGlite)
createdb tropos_qa_public
export DATABASE_URL=postgres://<user>:<password>@localhost:5432/tropos_qa_public TROPOS_ENV=development
npm run public-data:ingest -w @tropos/core-api -- worldbank-snapshot.json --expect-sha256 1db648fbbd342b5f56407ca3138b239b6863a637d952981078fa9fb9f9d93781
psql "$DATABASE_URL" -c "SELECT count(*), count(value), count(DISTINCT territory), count(DISTINCT indicator_code) FROM public_observations"
#   expected: 2912 | 2210 | 14 | 8
psql "$DATABASE_URL" -c "SELECT indicator_code, period, value FROM public_observations WHERE territory='GD' AND (indicator_code, period) IN (('SP.POP.TOTL','2025'),('EG.ELC.ACCS.ZS','2024'),('EG.ELC.RNEW.ZS','2021'))"
#   expected: 117303 · 95.6 · 1.96573875802998
```

**Restoring the QA environment:**
- Drop and recreate the QA database (`dropdb tropos_qa_public && createdb tropos_qa_public`), then repeat the ingestion.
- For the demo, delete `data/public-local/` to return to synthetic-only. Public tables are never truncated by the seed, and synthetic operational records are never touched by ingestion.

## Testing

All tests use clearly labelled **synthetic** fixtures (dataset versions dated 2099) and need no network:

| Test file | What it covers |
|---|---|
| `packages/shared/test/public-data.test.ts` | Licence policy, parser, commit guard |
| `services/core-api/test/public-data.test.ts` | Ingestion, revisions, immutability, licence gating, suspension, API, CSV, cross-tenant |
| `tests/e2e/transition.spec.ts` ("Phase 6.7") | Rendering rules and accessibility |
