# Phase 6.7.3 completion report: public intelligence, data integrity and ecosystem foundations

**Branch** `feature/tropos-phase6.7-public-data` · **Draft PR** [#18](https://github.com/chrisjralexis/troposEVapp/pull/18) (stacked on #17) · **Date** 6 December 2026

## 1 · Executive summary

**Fixed.** Both integrity findings from the independent review:
- **A, dataset versions:** reproduced and fixed, with a database-level record of confirming versions.
- **B, licensing:** the policy now fails closed per use. The public-repository fallback is gone. Display-only data no longer reaches browsers.

**Registry.** The Caribbean territory registry was restructured: membership, coverage and climate reporting are kept separate, each with evidence. **No membership could be verified:** caricom.org and oecs.int were refused by the environment's network proxy.

**NASA POWER and Open Charge Map.**
- **Built:** adapters, ingestion, APIs and screens: Energy "Solar resource"; Driver and Operations public-charging views.
- **Tested against labelled synthetic fixtures only.** Neither source could be reached, and no Open Charge Map key exists.
- **Real data refused.** Both sources stay AMBER, so ingestion refuses real data until their licences are reviewed. That is the intended fail-closed behaviour, not a defect.

**Branding.** Light-touch Tropos Systems branding was added (one configuration file and page metadata), with a domain plan for Phase 6.8. Driver gained its Experience Centre return link.

**Readiness.** The platform is **not** production-ready or closed-beta-ready. §19 gives the evidence.

## 2 · Initial repository state

| Item | State found |
|---|---|
| Head | `18b155e` (Phase 6.7 docs), clean working tree, no later commits |
| CI on `18b155e` | Run **47651885159**: all 5 jobs green, including cross-browser (QA sweep 160 visits, 0 findings) |
| Outstanding from 6.7.2 | Membership unverified; World Bank terms page unread; IEA confirmation pending; Driver return link deferred |
| Network | `caricom.org`, `pressroom.oecs.int`, `power.larc.nasa.gov`, `openchargemap.org`, `api.openchargemap.io`, `docs.expo.dev`: all refused (HTTP 403 from the egress proxy). The environment cannot be changed from this session |

## 3 · Work completed

| Checkpoint | Commit | Content |
|---|---|---|
| A | `405e6a1` | Version integrity (0039); fail-closed per-use licensing; IEA series reference-only; territory registry restructure |
| B | `322ea59` | Shared contracts (`decideVersion`, snapshot validation, staleness, health, `safeFetch`); NASA POWER adapter and ingestion; migration 0040; `/solar-resource`; Energy "Solar resource" tab with preliminary estimate |
| C | `6086fe7` | Open Charge Map adapter and ingestion; migration 0041; `/charging-sites`; Driver "Other public chargers"; Operations "Public charging context" |
| D/E | this commit | Branding configuration and metadata; Driver return link; handbook import procedure; domain plan; reports; verification |

## 4 · Work deferred, and why

| Item | Why |
|---|---|
| Official verification of CARICOM and OECS membership; the 8th CARICOM associate member | Sites refused by the network proxy. The owner-reported count (8) is shown against the registry's 7 as a known gap, not guessed |
| Live NASA POWER retrieval; checking parameter names, units, fill value and limits against the docs | Host refused. The fetcher was run: 3 of 3 requests failed. Everything is marked `verifiedAgainstDocs: false` |
| Live Open Charge Map retrieval; API and terms review | Host refused, and no API key: creating one needs the owner's authorisation |
| Display of IEA-derived World Bank series | Commercial display unconfirmed (licensing-matrix Q1) |
| Third-party chargers on the Driver map (list view only today) | Map tile terms and listing licences both need confirming first |
| Further Transition work: dataset freshness badges per tile, a confidence scale, historical comparison views | Prioritised integrity and licensing. Coverage, membership and attribution improvements did land (§11) |
| Reading the Expo v57 docs (AGENTS.md rule) before Driver changes | `docs.expo.dev` refused. The Driver changes use only React Native primitives already in the code (View, Text, Pressable, ScrollView, Linking, Platform) and no Expo module |

## 5 · Bugs identified and corrected

| # | Finding | Fix | Regression test |
|---|---|---|---|
| A1 | A late, older snapshot could supersede a value that a newer snapshot had confirmed. Sequence: v1 A, v3 A, v2 B | Migration 0039 `public_observation_confirmations`; comparison with the newest published-or-confirmed version (`decideVersion`, shared by every adapter) | "REPRODUCED and fixed: v1 says A, v3 repeats A, a late v2 says B" (Core); unit cases in shared |
| A2 | A same-version disagreement with a confirmation or a superseded row was not detected | Conflict on any recorded version | "conflicts: … confirmation, or … superseded version" |
| B1 | `commit` used `publicRepository ?? redistribution`, equating customer redistribution with worldwide publication | Each use needs its own confirmed permission (`USE_REQUIRES`); no fallbacks | "every use needs its OWN confirmed permission" |
| B2 | Missing, misspelt or ambiguous permission values, unknown statuses or unknown uses were not all refused | `ok()` accepts only `permitted` or `conditional`; unknown status counts as RED; unknown use refused | "fails closed on missing, misspelt or ambiguous values" |
| B3 | The `/profile` JSON delivered display-only IEA-derived values to browsers. The display/API split did not settle the rights question | New `commercialDisplay` permission. IEA series are AMBER and stored for internal review only. `/profile` lists them under `restricted` without values | "IEA-derived … no payload carries its values" (6 routes × 2 roles) |
| B4 | IEA-derived indicators were labelled GREEN while every customer use was blocked | Status AMBER (unknown is AMBER) | shared terms test |
| C2 | The Driver connector filter used `role=radio`, but React Native Web did not emit `aria-checked` (axe critical; caught by the sweep) | Toggle buttons with `aria-pressed` | Driver accessibility test, QA sweep |
| C1 | The OCM confirmation column was named `site_id`, which reads as a managed-site key. Caught by the separation test on PostgreSQL | Renamed `listing_id` before commit | "public data stays apart from synthetic operational records" |

## 6 · Architecture changes

- **Contracts (`packages/shared/src/public-data/contracts.ts`):**
  - `ParsedRecord` and `QualityClass`;
  - `decideVersion`, a pure function used for every source;
  - `validateSnapshotBundle`, with per-source host, path, query and size rules;
  - `staleness`, which never reports fresh without a time;
  - `sourceHealth`;
  - `safeFetch`: HTTPS, host allowlist, no redirects, timeout, size limit, bounded retries; keys are sent in headers, never URLs.
- **Separation of concerns:**
  - **adapters** build requests and parse;
  - **`licence.ts`** decides uses;
  - **Core services** store, under a per-source advisory lock;
  - **Core modules** choose which flag each route needs.
- **Shared storage:** `recordObservation` (Core) stores every numeric source the same way. National routes take only `official_statistic` sources and non-point rows, so modelled point data never mixes with national statistics.
- **No arbitrary URLs:** adapters cannot fetch URLs supplied by users. Requests are built only from registered points, parameters and territories.

## 7 · Database and migration changes

**Migrations:**

| Migration | Change |
|---|---|
| 0039 | `public_observation_confirmations`: append-only; a confirmation must be newer than the observation; row-level security as for the observation |
| 0040 | `public_observations` gains `point_id`, `temporal`, latitude and longitude. Boundary adds `point`; climatology periods `CLIM-01`…`CLIM-ANN`. The record key and one-current constraint are widened; the guard is updated. Existing rows are unchanged (defaults) |
| 0041 | `public_charging_sites` and its confirmations: no FK to managed tables, no tenant, immutable and versioned; row-level security on `display_permitted` and the source not being suspended; read-only for the app role |

**Upgrade evidence:**
- **Preflight:** safe to migrate.
- **QA database:** migrated 0039, 0040 and 0041 in turn. The real World Bank snapshot re-ingested idempotently each time (2,912 unchanged).
- **Backup drill:** verified, including "public data: observations 2912 (current 2912), version confirmations 0".

## 8 · Public datasets validated

| Dataset | Validation |
|---|---|
| World Bank WDI snapshot (SHA-256 `1db648fb…3781`, version 2026-11-11) | Re-ingested after each migration: 2,912 unchanged, 0 conflicts. Grenada values re-checked in the database: population 2025 117,303; GDP 2025 1,420,173,228.56948; access 2024 95.6; RNEW/RNWX 2021 1.96573875802998; FEC 2022 10; USE.ELEC/LOSS 26 years each, all null, none 0 |
| NASA POWER | Not retrieved (host refused) |
| Open Charge Map | Not retrieved (host refused; no key) |

## 9 · Licence permissions and outstanding questions

**Current state:**
- **Three WDI indicators** (population, GDP, electricity access): GREEN for store, display, derive, API and export.
- **Five IEA-derived WDI series:** AMBER, stored only.
- **Public repository:** unknown for all sources.
- **NASA POWER and Open Charge Map:** AMBER with every permission unknown, so storage is refused.
- **Open Charge Map provider licences:** none verified.

**Questions Q1–Q6** for counsel or the data owners are in `docs/public-data/licensing-matrix.md`:
1. IEA display;
2. the scope of a display-only grant;
3. raw WDI in a public repository;
4. NASA POWER terms;
5. Open Charge Map provider licences;
6. NDC extraction.

## 10 · Live integrations versus fixture-tested integrations

| Integration | Live | Fixture-tested |
|---|---|---|
| World Bank WDI | **Retrieved in GitHub Actions (6.7.1) and ingested from the verified file.** No live call from this environment | Yes |
| NASA POWER | **No** (attempted: refused) | Yes: adapter, ingestion, API, Energy screen |
| Open Charge Map | **No** (refused; no key) | Yes: adapter, ingestion, API, Driver and Operations screens |

**No external integration is declared operational.**

## 11 · Improvements by product

**Tropos Core:**
- version integrity;
- fail-closed licensing;
- shared contracts;
- `/solar-resource` and `/charging-sites`;
- per-source ingestion CLI (`public-data:ingest` picks the adapter);
- commit guard for every source.

**Tropos Energy:** site tab "Solar resource":
- modelled monthly profile, only when cleared;
- an explicitly chosen comparison point;
- limitations;
- preliminary estimate (kWp × peak sun hours × PR) labelled with its input source; no financial figures; measured telemetry untouched.

**Tropos Driver:**
- "Other public chargers": third-party listings below Tropos chargers, with a connector filter, provider and licence, reported (not live) status, stale or never-verified flags, and loading, failure and empty states. No actions.
- Experience Centre return link (web, development sign-in).

**Tropos Operations:** "Public charging context" for operator and ministry. Read-only, apart from Chargers, with an explained empty state.

**Tropos Transition:**
- the territory table shows political status, CARICOM and OECS classifications with effective dates and evidence links, World Bank coverage, and the climate-reporting route;
- reported against registered membership counts;
- known gaps listed;
- reference-only indicators named with provider and link;
- the profile header states membership and reporting accurately.

**Ecosystem:**
- `brand.ts`;
- page metadata;
- Experience Centre title and description;
- handbook procedure for a disposable snapshot import.

## 12 · Test results and CI status

All results from 6 December 2026, in this environment.

| Suite | Command | Result |
|---|---|---|
| Full check (secrets, script tests, generated references, docs, public-data guard, types, unit and API on PGlite) | `npm run check` | Pass: Core 549 + 2 skipped; shared 94; api-client 9; Driver 50; scripts 11 |
| Core on PostgreSQL 16 (non-superuser, RLS) | `TEST_DATABASE_URL=… npx vitest run` (services/core-api) | **550 passed, 1 skipped** (the two-database restore test runs on PGlite) |
| Browser suite, CI mode | `npm run e2e:prepare && CI=1 npx playwright test` | Full run: 161 passed, 2 failed, 4 skipped (opt-in visual). Both failures came from the new Driver connector chips (`aria-required-attr`: React Native Web emits no `aria-checked` for `role=radio`). Fixed with `aria-pressed` toggle buttons. Rerun of the affected Driver suites and the sweep: 22 passed; **sweep 164 visits, 0 findings** |
| Visual baselines | `VISUAL=1 CI=1 npx playwright test tests/e2e/visual.spec.ts` | 4/4, baselines unchanged |
| Upgrade preflight | `node scripts/upgrade-preflight.mjs` | safe to migrate |
| Backup drill | `node scripts/backup-drill.mjs` | verified |
| Live NASA POWER fetch attempt | `npx tsx scripts/public-data/fetch-nasa-power.mts` | 0 of 3 HTTP 200 (proxy) |

**New tests this phase:**
- **shared:** contracts 14, licence 3 added, registry 1;
- **Core:** version integrity 6, restore 1, licence/IEA 2, NASA POWER 7, Open Charge Map 6, brand 3;
- **Driver:** 2 unit tests;
- **browser:** Energy 2, Driver 2, Operations 1, Transition 4 updated.

**Not performed:** native app builds and real-device tests.

### 12a · CI

The CI run on the final head is referenced in PR #18. Cross-browser (Firefox, WebKit, mobile) runs only in CI.

## 13 · Remaining security considerations

- **Ingestion path:**
  - The `terms` and `allowedLicences` options of the NASA POWER and Open Charge Map ingestion exist for tests. The CLI never passes them, so production uses the code register.
  - A future admin UI must not expose them.
- **OCM key:** `OCM_API_KEY` must live in a secret store on the machine running the fetcher. It is a header, never in a URL, bundle or log; the fetcher redacts it from error messages.
- **Privileged path:** `/charging-sites` adds one privileged read, a count of withheld listings (recorded in `docs/security/privileged-paths.json`).
- **Display-only grants:** the browser payload of a display-only grant is still a copy. Q2 asks counsel whether no-store, sign-in and per-territory scoping are enough.
- **Bulk scraping:** public-data endpoints rely on the platform rate limits; no extra per-route limit was added.

## 14 · Browser testing instructions

1. `npm ci`, then `npm run demo`.
2. Open `http://localhost:3000/start.html`.
3. **Energy:** REAP asset manager → a site → **Solar resource**. Expect "No public resource values shown" (AMBER). Enter peak sun hours to see an estimate labelled "user-supplied inputs".
4. **Driver:** Demo driver → Map → LIST → scroll to **Other public chargers**. Expect "No third-party listings to show". Account → "← Tropos Experience Centre".
5. **Operations:** Charge operator → **Public charging context**. Expect "THIRD-PARTY · READ-ONLY" and an explained empty table.
6. **Transition:**
   - Public data · Grenada → Country profile: three indicators with values, five references without values.
   - Sources and documents → Territories: 24 rows, membership evidence, known gaps.
7. **Automated:** `npm run e2e:prepare && CI=1 npx playwright test`.

## 15 · Replit compatibility assessment

**Not tested on Replit from this session:** no Replit access was available.

**What is in place:**
- The configuration is unchanged from 6.7.2: Transition on external port 4200; the port test passes.
- New features need no new ports, accounts or keys.
- A clean checkout starts with `npm run demo` without external commercial accounts. NASA POWER and Open Charge Map show explained empty states.

**Snapshot import:** see handbook §4.8.

## 16 · Developer handover considerations

**Start with:**
- `docs/public-data/README.md`, `licensing-matrix.md`, `data-dictionary.md`;
- `nasa-power.md` and `open-charge-map.md`: architecture, data flow, validation, environment, failure modes, live-run checklists, extension points.

**Adding a source:**
1. Write an adapter that produces `ParsedRecord`s.
2. Add snapshot rules.
3. Add a register entry with every permission explicit.
4. Ingest through `recordObservation`.
5. Add a route that requires the right flag.
6. Write the tests: fail closed, tamper, versions, cross-tenant.

## 17 · Remaining owner decisions

1. Trademark clearance for "Tropos Systems"; purchase of the domains (docs/branding/domain-architecture.md).
2. Authorise an Open Charge Map API key, and a secret store for it.
3. Send the permission requests (docs/public-data/permission-requests.md), and answers to Q1–Q6.
4. Allow the hosts listed in the permission requests in the development environment. Or run the fetchers in GitHub Actions, as was done for the World Bank.
5. Confirm the 8th CARICOM associate member and the membership effective dates from the official pages.

## 18 · Commits and pull request

- **Phase 6.7.3 commits:** `405e6a1`, `322ea59`, `6086fe7`, and the D/E commit on the PR.
- **Draft PR:** https://github.com/chrisjralexis/troposEVapp/pull/18, base `feature/tropos-phase6.6-quality-ux` (PR #17). Not merged.

## 19 · Evidence-based readiness assessment

| Area | Assessment | Evidence |
|---|---|---|
| Public-data integrity | Strong for what is stored | Version, concurrency, restore and tamper tests on PGlite and PostgreSQL; backup drill |
| Licensing controls | Fail closed, but rights are largely unresolved | 5 of 8 WDI series, and all of NASA POWER and Open Charge Map, are blocked pending review |
| NASA POWER and Open Charge Map | **Not operational** | Fixture-tested only; assumptions unverified against the docs |
| Regional membership | **Unverified** | Official pages unreachable |
| Overall | **Not closed-beta-ready and not production-ready** | Plus the open items carried from earlier phases (real-device tests, external integrations, legal reviews) |

## 20 · Recommended scope for Phase 6.7.4

1. Run the NASA POWER and Open Charge Map fetchers from a GitHub Actions workflow with the hosts reachable (as for the World Bank). Verify the adapters' assumptions against the docs, and record the licence reviews.
2. Verify CARICOM and OECS membership. Add the 8th associate member with evidence and effective dates.
3. Scheduled refreshes with source health in the quality view, and a suspension UI for platform admins.
4. Transition: per-tile freshness and confidence, and historical comparison views.
5. Draw third-party listings on the Driver map once tile and listing licences are confirmed.
6. Handover pack refresh, and closing the CI run on the final head.
