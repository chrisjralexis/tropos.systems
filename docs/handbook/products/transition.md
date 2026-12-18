# Tropos Transition (apps/transition, services/core-api/src/modules/transition.ts)

**Purpose:** energy-transition monitoring, reporting and verification (MRV) for ministries, utilities, regulators, statistics offices and regional institutions.
- Institutions submit national energy data.
- It is reviewed, approved and published with an immutable, hashed release manifest.
- Indicators are computed with explicit coverage and stated uncertainty.
- NDC energy targets are tracked; reports and regional comparison are produced.

**Not official statistics:** Tropos publishes data approved through its workflow; it does not make statistics official. It does not satisfy UNFCCC obligations by itself, and it does not infer economy-wide progress from electricity data.

**Status:** a functional MVP on synthetic data. Grenada's figures are invented, and Islands A and B are fictional. No institution has agreed to anything (docs/69, docs/71).

## Structure

| Layer | Files |
|---|---|
| App | `apps/transition/src/TransitionApp.tsx` (sections, wizard, reports), `analytics.tsx` (series charts with gap markers), `charts.tsx`, `state.ts` (fail-closed sign-in, latest-request-wins), `server.mjs` |
| API | `services/core-api/src/modules/transition.ts` (routes), `services/transition-data.ts` (observations, period inputs, `yearBasis`, release manifests, reproduction) |
| Rules | `packages/shared/src/domain/transition.ts`: indicators, coverage, uncertainty, periods (`derivePeriod`), CSV validation, method register, factors |
| Database | migrations 0027–0032: tables `transition_*`; triggers for workflow, immutability, separation of duties and synthetic-only demo jurisdictions; database-computed manifest hashes |
| Fixtures | `packages/shared/src/fixtures/transition.ts` (synthetic) |

## Screen → code → API

All sections are in `TransitionApp.tsx` (`SECTIONS`); the routes are `#/<section>/<jurisdiction>`.

| Section | API |
|---|---|
| Country dashboard | `GET /v1/transition/jurisdictions/{code}/dashboard?period` (defaults to the latest complete year) |
| Monthly analytics | `/series?granularity=monthly\|annual&from&to&systems&bySystem` |
| Data quality | `/quality` (`format=csv` for the data-quality report) |
| Project register | `/register` (`format=csv` for the pipeline report) |
| NDC tracker | `/ndc` |
| Data submissions (five-step wizard) | `/templates/{scope}`, `POST /v1/transition/submissions/preview` (stores nothing), `POST /v1/transition/submissions`, `GET /v1/transition/submissions[/{id}]` |
| Review queue | `POST /v1/transition/submissions/{id}/decision` (review, approve, publish, return) |
| Methodology | `/methods`, `POST /method-decisions`, `POST /v1/transition/method-decisions/{id}/confirm` |
| Reports | `/report?period` (`format=csv\|evidence`), `/releases`, `GET /v1/transition/releases/{datasetId}`, monthly and annual `/series?format=csv` |
| Regional comparison | `GET /v1/transition/regional?period`; sharing: `POST /jurisdictions/{code}/sharing` |

## Roles (per jurisdiction, `transition_members`)

| Role | Can |
|---|---|
| viewer | Published data |
| contributor | Submit for their agency |
| reviewer | Review or return |
| publisher | Approve, publish, confirm method decisions (never their own), decide regional sharing |
| regional analyst | Published, opted-in data only |

Separation of duties is enforced in the database.

## Rules worth knowing before changing anything

- **Coverage.** Each row declares complete, partial or not applicable. A missing system or technology makes a national indicator **unavailable**, with the reason, never understated. Tropos never sets "not applicable" automatically.
- **Periods.**
  - A dataset is annual or monthly.
  - Annual figures come from an annual dataset, or from twelve monthly datasets.
  - Stocks (capacity, vehicles) are period-end levels, never summed.
  - A part year is year to date, through the last month with complete coverage.
  - The year's basis follows **generation** (`yearBasis`).
- **Uncertainty** uses worst-case intervals with no independence assumed. If any input lacks it, the result is "not quantified".
- **Releases.**
  - Publication writes a manifest in the same transaction; the database computes and checks its hash.
  - Corrections are new versions.
  - Historical outputs are never recalculated with newer methods.
  - Legacy releases have no manifest, and none is invented.
- **Methods.** Approval is per jurisdiction: proposed, then confirmed by a different publisher, append-only; synthetic in the demonstration jurisdiction.

## Limitations

- No API ingestion.
- No translations or small-count suppression.
- The public release page is designed but disabled (docs/72).
- Regional mappings (CCREEE, ICAT) are indicative and have not been reviewed.

## Tests

- **API:** `services/core-api/test/transition*.test.ts` (on PGlite and PostgreSQL).
- **Shared:** `packages/shared/test/transition.test.ts`.
- **App:** `apps/transition/tests/state.test.ts`.
- **Browser:** `tests/e2e/transition.spec.ts`.
