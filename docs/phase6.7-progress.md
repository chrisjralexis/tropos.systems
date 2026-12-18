# Phase 6.7 progress: Caribbean public data integration and intelligence

| | |
|---|---|
| **Branch** | `feature/tropos-phase6.7-public-data`, stacked on Phase 6.6 (`feature/tropos-phase6.6-quality-ux`, PR #17), with 6.6 merged forward by an ordinary merge commit |
| **Phase 6.7.1** | **Complete.** Real World Bank data validated and ingested into QA databases, with integrity, licence and revision controls |
| **Phase 6.7.2** | **Complete,** except membership verification (network). CI run 47651885159 on `18b155e`: all 5 jobs green |
| **Phase 6.7.3** | **Done, with blocked items:** version integrity (0039), fail-closed licensing, territory registry restructure, NASA POWER and Open Charge Map adapters (**fixture-tested only**), Energy solar resource, Driver and Operations public charging, branding foundations. Full report: [phase6.7.3-completion-report.md](phase6.7.3-completion-report.md) |
| **Not started** | 6.7.4: live NASA POWER and Open Charge Map retrieval, membership verification, scheduled refreshes |

## 1 · The supplied dataset, independently verified

Retrieved in GitHub Actions run **47605480902**; artifact **15969281656** (`worldbank-snapshot`); supplied to this session as a file and verified here byte by byte.

| Check | Expected (brief) | Found |
|---|---|---|
| File SHA-256 | `1db648fbbd342b5f56407ca3138b239b6863a637d952981078fa9fb9f9d93781` | identical |
| Responses | 120 × HTTP 200 | 120 × 200, all to `api.worldbank.org` |
| Per-response SHA-256 | all valid | 120 of 120 match their bodies |
| Metadata / data responses | 8 / 112 | 8 / 112 |
| Countries × indicators | 14 × 8 | 14 × 8 |
| Observations | 2,912 (2,210 values, 702 unavailable) | identical |
| Dataset version / years | 2026-11-11 / 2000–2025 | identical |
| Licence in metadata | CC BY-4.0 × 8 | CC BY-4.0 × 8 (`License_URL` datacatalog.worldbank.org/public-licenses#cc-by) |

## 2 · Real ingestion (6 December 2026)

**Command:**
```
npm run public-data:ingest -w @tropos/core-api -- worldbank-snapshot.json --expect-sha256 1db648fb…3781
```

**Database:** a disposable PostgreSQL 16 QA database (`tropos_qa_public`). The same file also loaded into the development demo (PGlite) and the backup-drill database.

| Run | Result |
|---|---|
| 1 | `succeeded`: seen 2,912, **inserted 2,912**, rejected 0, conflicts 0 |
| 2 (same file) | `succeeded`: inserted 0, unchanged 2,912 (idempotent) |
| 3 (wrong `--expect-sha256`) | `refused`: nothing read |

**Reconciliation, from the database:**

| Indicator | Rows | With value | Not published |
|---|---|---|---|
| SP.POP.TOTL | 364 | 364 | 0 |
| NY.GDP.MKTP.CD | 364 | 363 | 1 |
| EG.ELC.ACCS.ZS | 364 | 350 | 14 |
| EG.ELC.RNEW.ZS | 364 | 307 | 57 |
| EG.ELC.RNWX.ZS | 364 | 308 | 56 |
| EG.FEC.RNEW.ZS | 364 | 318 | 46 |
| EG.USE.ELEC.KH.PC | 364 | 100 | 264 |
| EG.ELC.LOSS.ZS | 364 | 100 | 264 |
| **Total** | **2,912** | **2,210** | **702** |

**By territory** (208 rows each; with value / not published):

| Territories | With value | Not published |
|---|---|---|
| AG, BB, BZ, DM, GD, GY, KN, LC, VC | 144 | 64 |
| BS | 143 | 65 |
| HT, JM, TT | 193 | 15 |
| SR | 192 | 16 |

**No differences from the expected counts.** Nothing was excluded by rights: every indicator may be stored and displayed. Rights decide only what is served by API, exported, used for derived figures, or committed (§3).

**Grenada, verified in the database:**

| Indicator | Year | Value |
|---|---|---|
| Population | 2025 | 117303 |
| GDP | 2025 | 1420173228.56948 USD |
| Electricity access | 2024 | 95.6 % |
| Renewable electricity output | 2021 | 1.96573875802998 % |
| Non-hydro renewable output | 2021 | 1.96573875802998 % |
| Renewable final energy | 2022 | 10 % |

- **Electricity consumption per capita and transmission and distribution losses:** 26 years each, every one `unavailable`, none stored as 0. Shown as "—" and "Not published by the source for this country".
- **The 2021 renewable share** is labelled "historical, not current" on screen, with a note that it is not current penetration, capacity, or progress against an emissions target.

## 3 · Licence and attribution evidence

**From each indicator's own metadata:**
- all 8 state `License_Type: CC BY-4.0`;
- the original providers are preserved as stated: UN Population Division, national statistics offices and OECD, World Bank/ESMAP, and the IEA.

**Five indicators come from IEA data:** RNEW, RNWX, FEC.RNEW, USE.ELEC and ELC.LOSS. A World Bank licence string does not settle the IEA's own terms, so the clearance is:

| Indicators | Display | Customer API | Export | Derived figures | Public repository |
|---|---|---|---|---|---|
| Population, GDP, electricity access | Yes | Yes | Yes | Yes | **No** (pending review) |
| The five IEA-derived | **No since 6.7.3:** listed as references (name, provider, link), values stored for internal licence review only | No | No | No | No |

In 6.7.2 the IEA-derived series were displayed. Phase 6.7.3 (finding B) treats commercial display as unconfirmed, because a screen's JSON payload is also a copy on the user's device. They are now AMBER.

**Attribution on every view and export:**
- "Source: World Bank, World Development Indicators (CC BY 4.0), dataset version 2026-11-11. Original data: … Shown by Tropos without endorsement by the publisher or the data provider."
- Also shown: definition, limitations, methodology (where the metadata has them), original URL, retrieval date and year.

**Terms pages not opened.** The World Bank dataset terms pages named in the brief could not be opened from this environment (network policy), so that review is pending. **The raw bundle is not committed.** `npm run check` refuses it, and the approved copy lives in the gitignored `data/public-local/`.

## 4 · Integrity defects found and resolved (6.7.1 closeout)

| # | Finding | Fix | Test |
|---|---|---|---|
| 1 | `/v1/public-data/observations` (customer API) returned display-only indicators, contrary to the licensing matrix (API needs redistribution) | `api_permitted` flag (0038); `/profile` serves Tropos screens | "REPRODUCED and fixed…" |
| 2 | Bundle integrity was not checked: an altered response or foreign host would be ingested | Shared `validateWbSnapshot` (per-response SHA-256, host, path, query, timestamps, duplicates), used by ingestion **and** the commit guard; `--expect-sha256` | Shared and Core tampering tests |
| 3 | An older snapshot could supersede newer data | Version comparison; older ignored and counted | "an OLDER snapshot never supersedes" |
| 4 | Same dataset version with a different value was silently treated as new | Reported conflict, not applied | "reported conflict" |
| 5 | Concurrent imports could leave two current values (no database guarantee) | Advisory lock per source; deferred exclusion constraint (one current row per key); `superseded_by` only to a newer version of the same record | Concurrent-import test on real PostgreSQL; constraint and trigger tests |
| 6 | Licence evidence could be upgraded or lost by a partial snapshot | Terms rebuilt from stored licence and provider when metadata is absent; downgrades take effect | "licence downgrade… hides it everywhere" |
| 7 | IEA provider not preserved; attribution named only the World Bank | Provider, definition, methodology and limitations stored (0038); dual attribution | IEA attribution test |
| 8 | Transition showed "Grenada figures are invented" above real statistics | Section-aware banner | e2e |
| 9 | Small shares rounded to "2 %" (1.97 %) | Two decimals below 10 % | e2e |

## 5 · Screens implemented and tested (Transition → Public data)

| Screen | Contents |
|---|---|
| Country profile | Latest-value tiles with year; year-range selector; one gap-aware chart per indicator (hatched = not published); data gaps and limitations; display-only marking; CSV for exportable indicators |
| Compare countries | One indicator; same year or trend; up to 22 territories; coverage line ("not complete CARICOM coverage"); "no series" vs "not published"; STALE flag; no regional average; ranked only where derived figures are licensed; export only where licensed |
| Data quality | Sources; cleared vs uncleared; records, values, missing; territories; latest year; per-use permission table; ingestion runs, errors and revisions for platform admins only |
| Sources and documents | Register; NDC references (Grenada NDC 3.0: link, dates, version; extraction pending clearance); territory registry with separate CARICOM, OECS, World Bank and UNFCCC attributes and the membership source |

**Testing:**
- **Automated:** e2e with synthetic routed data, axe WCAG 2.0–2.2, and the screen sweep.
- **By hand:** reviewed with the real data in screenshots (profile, comparison, quality).

## 6 · Territories and documents

**Territories:** the registry now holds the 15 CARICOM full members and 7 associate members:
- Anguilla, Bermuda, British Virgin Islands, the Cayman Islands and the Turks and Caicos Islands, from repository knowledge;
- Martinique and French Guiana, from the owner brief.

**Membership is not verified.** caricom.org could not be reached, and the screens say so. The registry also records:
- **World Bank series:** none for Montserrat, Anguilla, Martinique or French Guiana;
- **UNFCCC Party:** territories have no standalone NDC.

**Documents:** Grenada NDC 3.0 is registered as a reference only. Its reported figures, a conditional 40 % economy-wide GHG target against 2010 and about 6.2 MW of solar PV at the end of 2024, are **not** entered as data.

## 7 · Replit

- Transition's external port is now **4200**, changed in `.replit`, `start.js` and handbook §4.8.
- `replit-ports.test.mjs` now requires every external port to be one Replit supports, and unique. It fails on 3004.

The Experience Centre now has:
- three testing modes (synthetic sandbox, public-data intelligence, and authorised operational data, future and disabled);
- a "Public data · Grenada" entry.

Transition and Energy link back to the Experience Centre in development sign-in. Instructions are in handbook §4.8.

## 8 · Tests (6 December 2026)

| Suite | Result |
|---|---|
| `npm run check` | Pass: Core (PGlite) 525 + 2 skipped; shared 77; api-client 9; Driver 48; scripts 11 |
| Core on PostgreSQL 16 (non-superuser, RLS) | **527/527** |
| Browser suite, CI mode | **158 passed**, 4 skipped (opt-in visual), 0 flaky; sweep 160 visits, 0 findings |
| Visual baselines (`VISUAL=1`) | 4/4. The Experience Centre baseline was updated deliberately after review (new testing-modes section) |
| Upgrade preflight | "safe to migrate" |
| Backup and restore drill (PostgreSQL) | Verified, including 2,912 public observations restored |
| Cross-browser | CI run 47651885159 on `18b155e`: success (sweep 160 visits, 0 findings) |

**Phase 6.7.3 (6 December 2026):**
- `npm run check`: pass.
- Core on PostgreSQL 16: 550 passed, 1 skipped.
- Upgrade preflight: safe to migrate.
- Backup drill: verified.
- Browser suite and CI on the final head: see the 6.7.3 report §12 and PR #18.

New public-data tests: shared 15 and Core 20, including concurrency on real PostgreSQL and the reproduced API licensing defect. All use synthetic fixtures; CI needs no network.

## 9 · Outstanding permissions and blockers

See docs/public-data/permission-requests.md. The key ones:

| # | Request | Unlocks |
|---|---|---|
| 1 | IEA / World Bank: confirmation for the five IEA-derived series | API, export and derived figures for those series |
| 1a | World Bank: publication of the raw snapshot in the public repository | Committing the bundle |
| 7 | UNFCCC: reuse of extracted NDC figures | Structured NDC data |
| Network | Allow caricom.org, oecs.int, the World Bank terms pages and power.larc.nasa.gov | Membership verification, licence review, NASA POWER |

## 10 · Phase 6.7.3 outcome and what remains

**Built in 6.7.3, fixture-tested only:**
- NASA POWER adapter, with Energy's "Solar resource" tab;
- Open Charge Map adapter, with Driver's "Other public chargers" and Operations' "Public charging context";
- Driver return link.

**Remaining for 6.7.4:**
- live retrieval of both sources, with documentation and licence review;
- membership verification;
- scheduled refreshes and a suspension UI;
- third-party listings on the Driver map;
- handover refresh.

The full list is in the 6.7.3 report §20.

**No closed-beta or commercial readiness is claimed.** Public figures are reference statistics, not verified by Tropos.

## Resume instructions

1. Check out `feature/tropos-phase6.7-public-data` and run `npm ci`.
2. Place the approved snapshot in `data/public-local/worldbank/`, and verify its SHA-256.
3. Run `npm run demo`.
4. Run the tests: `npm run check`, then `CI=1 npm run test:e2e`.
