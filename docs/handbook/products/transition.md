# Tropos Transition (apps/transition, services/core-api/src/modules/transition.ts)

**Purpose:** energy-transition monitoring, reporting and verification (MRV) for ministries, utilities, regulators, statistics offices and regional institutions.
- Institutions submit national energy data.
- It is reviewed, approved and published with an immutable, hashed release manifest.
- Indicators are computed with explicit coverage and stated uncertainty.
- NDC energy targets are tracked; reports and regional comparison are produced.

**Not official statistics:** Tropos publishes data approved through its workflow; it does not make statistics official. It does not satisfy UNFCCC obligations by itself, and it does not infer economy-wide progress from electricity data.

**Status:** a functional MVP on synthetic data. The figures of Grenada, Barbados, Saint Lucia and Jamaica are invented, and Islands A and B are fictional. No institution of any country has agreed to anything, endorsed anything or supplied data (docs/69, docs/71).

## Structure

| Layer | Files |
|---|---|
| App | `apps/transition/src/TransitionApp.tsx` (shell, sections, sign-in), `dashboard.tsx` (country dashboard, monthly analytics), `regional.tsx` (comparison), `governance.tsx` (submissions, review, methods, reports), `public.tsx`, `identity.tsx` (name, codes and colour of a country), `analytics.tsx` and `charts.tsx`, `state.ts` (fail-closed sign-in, latest-request-wins, the comparison in the address), `server.mjs` |
| API | `services/core-api/src/modules/transition.ts` (routes), `services/transition-data.ts` (observations, period inputs, `yearBasis`, release manifests, reproduction) |
| Rules | `packages/shared/src/domain/transition.ts`: indicators, coverage, uncertainty, periods (`derivePeriod`), CSV validation, method register, factors. `domain/transition-comparison.ts`: what may be compared across countries, and differences |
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
| Regional comparison | `GET /v1/transition/regional?period&jurisdictions` (both optional); sharing: `POST /jurisdictions/{code}/sharing` |

## Roles (per jurisdiction, `transition_members`)

| Role | Can |
|---|---|
| viewer | Published data |
| contributor | Submit for their agency |
| reviewer | Review or return |
| publisher | Approve, publish, confirm method decisions (never their own), decide regional sharing |
| regional analyst | Published, opted-in data only; no country's own dashboard |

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

## Comparing countries (C.10.3C)

Two to four countries, one period, any of ten indicators. The choice is in the address (`#/regional?c=GD,BB&p=2025&r=GD`), so it can
be sent to a colleague, who sees it with their own access.

- **What is shared:** generation, capacity and vehicle data that a country **published** and **opted in** to share. Never a
  submission that awaits review, never targets, projects or policies. A country that did not opt in is named as not shown.
- **What a figure rests on:** registered indicators, or an amount or ratio taken from their inputs (`comparisonValues`). Each states its
  method. A partial figure is a lower bound, so it is not compared.
- **What is not shown:** no ranking, no regional average, nothing per person or per unit of GDP. Tropos holds no population or economic data.
- **When it is comparable:** `assessComparability` judges every indicator over exactly the chosen countries: same method, unit, register and
  way the period was built. Differences appear only then. Shares differ in percentage points.
- **A country looks the same everywhere:** its name, its code and one colour (`--tt-country-XX` in `styles.css`). The colours were
  checked together for colour blindness and contrast. A country without a line gets the neutral colour. No screen knows a country by name;
  only the country a deployment opens with is set (`HOME_COUNTRY`).

**To add a synthetic country:** add it to `fixtures/transition.ts` (jurisdiction, system, agencies, three different people, datasets) and, if
wanted, one colour. **To add a real one:** the onboarding workflow (docs/71); never a fixture.

## Limitations

- CO₂ is estimated from diesel only. A country that burns another fuel has no power-sector CO₂ until that fuel has a registered factor.

- No API ingestion.
- No translations or small-count suppression.
- The public release page is designed but disabled (docs/72).
- Regional mappings (CCREEE, ICAT) are indicative and have not been reviewed.

## Tests

- **API:** `services/core-api/test/transition*.test.ts` (on PGlite and PostgreSQL).
- **Shared:** `packages/shared/test/transition.test.ts`.
- **App:** `apps/transition/tests/state.test.ts`.
- **Comparison:** `packages/shared/test/c103c-transition-comparison.test.ts`, `services/core-api/test/c103c-regional-comparison.test.ts`.
- **Browser:** `tests/e2e/transition.spec.ts`, `tests/e2e/c103c-transition.spec.ts`.
