# Licensing and permissions matrix

The rule is implemented once, in `allowedUse()` and `USE_REQUIRES` (`packages/shared/src/public-data/licence.ts`). It is applied:
- in Core at ingestion (storage) and when it sets each indicator's per-use flags;
- in the database (display, through row-level security);
- in every API route and export;
- in `scripts/check-public-data.ts` for committed files.

## Fail-closed rule (Phase 6.7.3)

Each use needs **its own** confirmed permission: `permitted` or `conditional`. Anything else blocks the use, including a missing field, a misspelt value, `unknown` and `not_permitted`. An unrecognised licence status counts as RED, and an unrecognised use is refused.

**No use borrows another's permission.** The earlier rule `publicRepository ?? redistribution` let "may be sent to customers" stand in for "may be published to the world in a public GitHub repository". That fallback is removed: `publicRepository` must be confirmed on its own.

| Use | Needs (all confirmed) | Enforced by |
|---|---|---|
| Store in Tropos Core | storage | ingestion (not stored otherwise) |
| Display to signed-in customers | storage, commercial reuse, **commercial display** | `customer_visible` flag; row-level security; `/profile`, `/compare` |
| Derived figures (rankings, value-ordered comparisons, aggregates, modelled estimates) | display permissions + derivatives | `derivatives_permitted`; `rankable` in `/compare` |
| Customer API | display permissions + **API redistribution** | `api_permitted`; `/observations` |
| Download or export (CSV, reports), values as published | display permissions + redistribution + **download/export** | `exportable`; `/observations.csv` |
| Commit raw or derived data to the public repository | storage + **public repository** | `npm run check` (`scripts/check-public-data.ts`) |

**Licence status sets an upper limit:**
- RED: nothing, not even storage;
- AMBER (and unknown): storage for internal licence review only, if storage itself is confirmed;
- GREEN: each use as in the table.

## Browser payloads are copies

Splitting a "display" endpoint (`/profile`) from an "API" endpoint (`/observations`) does **not** settle the rights question on its own. To display a value, Tropos sends it to the user's browser as JSON, which leaves a copy on their device. So:
- display needs its own grant, `commercialDisplay`. It means: deliver values to authorised, signed-in users so they can view them inside Tropos;
- an indicator without that grant is not sent at all. `/profile` lists it under `restricted` as a **reference**: name, publisher, original provider, link and reason, with no values;
- every public-data response is `cache-control: no-store`, needs sign-in, and is scoped to one territory or one indicator;
- the display grant does not cover bulk extraction. Whether rate limits and no-store headers are enough for a display-only grant is question Q2 below.

## Where each World Bank indicator stands

**The three cleared for display** (CC BY 4.0 in the indicator's own metadata):

| Indicator | Store | Display | Derive | API | Export | Public repo |
|---|---|---|---|---|---|---|
| Population (SP.POP.TOTL) | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ (unknown) |
| GDP (NY.GDP.MKTP.CD) | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ (unknown) |
| Electricity access (EG.ELC.ACCS.ZS) | ✓ | ✓ | ✓ | ✓ | ✓ | ✗ (unknown) |

**The five IEA-derived series:** RNEW, RNWX, FEC.RNEW, USE.ELEC, ELC.LOSS.
- Storage: ✓, for internal licence review only.
- Display, derive, API, export: ✗ (unknown).
- Public repository: ✗.
- **Change in 6.7.3:** these were display-only in 6.7.2. Commercial display is now treated as unconfirmed, because the World Bank's CC BY 4.0 statement does not settle the IEA's own terms. They are now reference-only.

**Effect on the Grenada screens:**
- The renewable electricity share (1.97 %, 2021) and the renewable final-energy share (10 %, 2022) are stored but no longer shown. The profile names them and links to the World Bank page.
- The 6.7.1 verification of these values was done in the QA database, not on screen, and still stands.

## Permission values

| Value | Meaning |
|---|---|
| `permitted` | Allowed without conditions |
| `conditional` | Allowed with conditions, usually attribution (CC BY 4.0) |
| `not_permitted` | Not allowed |
| `unknown` (or missing) | Not allowed |

**Conditions always apply.**
- Every displayed or exported value carries the source's attribution, the licence name, the dataset version and the original provider.
- A source can be **suspended** at any time, for example after a licence change. Suspension stops ingestion and hides the source everywhere.

## Open questions for counsel or the data owner

These must be answered in writing before the related permission changes from `unknown`.

| # | Question | For | Unlocks |
|---|---|---|---|
| Q1 | Does the World Bank's CC BY 4.0 statement on IEA-derived WDI series let a commercial SaaS display those values to paying customers? Or do IEA terms apply to the WDI copy? | World Bank Data Help Desk; IEA | Display (and then API, export, derive) for the five IEA-derived series |
| Q2 | For a display-only grant: is sending values to a signed-in user's browser (no-store, rate-limited, one territory per request) within "display"? | Counsel | Any future display-only source |
| Q3 | May raw WDI snapshots (API responses, including metadata text) be republished in a public GitHub repository under CC BY 4.0, given the dataset terms page? | Counsel, after reading https://www.worldbank.org/ext/en/legal/terms-conditions/datasets | `publicRepository` for World Bank series |
| Q4 | NASA POWER: is the acknowledgement on the referencing page the only condition for commercial use, redistribution and modelled derivatives? | NASA POWER team (page review first) | GREEN for `nasa.power` |
| Q5 | Open Charge Map: which data providers' licences allow commercial display, caching and redistribution? Are records under the open-data filter uniformly CC BY 4.0? | Open Charge Map; individual providers | Customer display of public charging locations |
| Q6 | UNFCCC NDC documents: may specific figures be extracted and shown with attribution? | UNFCCC secretariat; Government of Grenada | Structured NDC data |
