> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Tropos by REAP · Phase 6 session report: pilot deployment, production integration and Tropos Transition

- **Date:** 3 December 2026
- **Branch:** `feature/tropos-phase6-pilot-transition`, from RC-1 `15e89c5`
- **Draft PR:** [#11](https://github.com/chrisjralexis/troposEVapp/pull/11), against Phase 5.5 (#10)
- **Merges:** nothing merged, retargeted or force-pushed. `main` untouched.
- **External systems:** no paid infrastructure, credentials, real equipment, live payments or live charging.

**Phase 6 is not complete.** This session delivered Phase 6A in code and the Phase 6T MVP. Phases 6B and 6C were prepared, not activated. The resume point is at the end of this report.

## 1 · Executive summary

**Data-integrity findings: every one reproduced by a failing test before the fix.**
- A card-paid session was **captured 9 times** after a provider timeout. The capture ran inside the database transaction, and every engine tick retried it.
- Top-ups and charger commands could be repeated after an unconfirmed outcome.
- Institutional reports:
  - counted synthetic data;
  - labelled it "measured" or "reported";
  - used hard-coded provenance text;
  - silently substituted Grenada's emission factor for an unknown one.
- The Energy portfolio and site page gave different totals for the same site (1,442.5 vs 1,548.0 kWh).
- Sites without data showed 0 avoided emissions and 0 specific yield.
- Operations revenue summed mixed-currency sites as 0.
- Vendor outages longer than one window left permanent gaps.

**All are fixed.**

**Energy pilot (6A):**
- an owner onboarding checklist derived from records;
- record kinds (synthetic, project, client);
- REAP's St Andrew facility recorded correctly as a **planned project record**. The old fixture invented a site, a capacity and a commissioning date.
- vendor backfill;
- a four-week pilot programme;
- `cli.mjs verify`, so a developer can prove a deployment on REAP's accounts is wired correctly;
- a provider decision matrix;
- a release candidate with an executable upgrade preflight.

**Tropos Transition (6T):** a fourth product, with a working MVP on synthetic data:
- country dashboard;
- renewable register;
- NDC tracker;
- CSV submissions;
- review → approval → publication with separation of duties and immutable releases;
- regional comparison limited to published, opted-in data;
- report cards.

It is isolated by jurisdiction (not commercial tenancy) and switched off outside demo.

**Readiness:**
- Internal acceptance of the Phase 6 code: ready (§9).
- Energy pilot, closed beta, commercial production and official government reporting: **not ready**. The blockers are accounts, agreements and external specialists.

## 2 · Starting and ending repository status

| | Start (RC-1 `15e89c5`) | End of session |
|---|---|---|
| Migrations | 0001–0025 | 0001–0027 (0026 energy record kinds; 0027 Tropos Transition) |
| Applications | Driver, Operations, Energy | + **Tropos Transition** (`apps/transition`) |
| Core tests (PostgreSQL 16, RLS) | 366 | **409 + the new capability test (Transition file 15/15 on PostgreSQL)**; PGlite 408 + 2 PostgreSQL-only |
| Shared · client · Driver | 28 · 4 · 45 | **37** · 4 · 45 |
| Web app server and unit tests | Operations 14, Energy 3 | Operations 14 + **2** (view models), Energy 3, Transition **3** |
| Browser (Playwright) | 77 | **80** |
| RLS tables | 53 | **60** |
| API paths (contract-tested) | 166 | **178** |
| Dependency audit | 3 moderate (build-time) | unchanged; triaged and accepted with the reason (docs/66 §4) |

## 3 · Completed workstreams

| # | Workstream | Status |
|---|---|---|
| 1 | Release consolidation | **Done.** RC-1 defined; ancestry and CI verified; `npm run db:preflight` tested on real data (fails, then rollback, then pass); rollback compatibility; reviewer checklist (docs/66) |
| 2 | Infrastructure and deployment readiness | **Done in code.** `cli.mjs verify`, staging template, deploy workflow example, runbook with provider matrix (docs/67). Nothing provisioned |
| 3 | Data-integrity findings | **Done** (§6) |
| 4 | Energy pilot | **Done.** Onboarding checklist and card; AC capacity, surveyed location, commissioning on update; pilot programme (docs/68) |
| 5 | REAP facility and Huawei | **Done in code.** Project record; backfill and outage recovery; docs/56 update. Connector still unverified; no connection |
| 6 | Operations architecture | **Started.** First extraction behind tests (and a money fix); HIL verifier. `OpsApp.tsx` split continues |
| 7 | Driver preparation | **Done (procedure).** Readiness review and TestFlight / Android procedure (docs/70); emulator API port fixed. No builds (accounts needed) |
| 8 | Tropos Transition | **MVP done** on synthetic data (§5; docs/69) |
| 9 | Experience Centre | **Done.** Four platforms plus administration; the five requested journeys mapped (demo guide); demo smoke covers Transition |
| 10 | Handover and report | **Done.** Handover index, readiness, risks, roadmap, this report |

## 4 · Improvements by platform

**Core:**
- every ambiguous external outcome kept and never retried (`outcome_unknown`, HTTP 502);
- institutional reports state their data basis;
- `REPORTS_INCLUDE_SYNTHETIC` (production refuses `on`);
- no factor fallback;
- `cli.mjs verify`;
- the upgrade preflight;
- the `transition_mrv` capability and `/v1/transition`.

**Energy:**
- one calendar rule for the portfolio and the site page;
- missing data never 0;
- record kinds;
- onboarding;
- the corrected REAP facility;
- backfill;
- "n of m sites reporting" totals.

**Operations:**
- revenue never mixes currencies or zero-fills;
- first view-model extraction with tests;
- the ministry methodology note shows why a report is not official.

**Driver:**
- the native testing procedure;
- the development build reaches Core.

**Transition:** new (§5).

## 5 · Tropos Transition development status

- **Built:** see the module table in docs/69 §2. In short:
  - indicators with explicit numerator, denominator, boundary and method;
  - generation share kept separate from capacity share;
  - battery discharge excluded and no double counting;
  - unavailable instead of fabricated values;
  - immutable, versioned releases;
  - separation of duties;
  - jurisdiction isolation;
  - regional opt-in.
- **Tests:**
  - API 15, including negatives for cross-country access, commercial users, unreleased leakage (API and database), unauthorised publication, separation of duties and immutability;
  - shared 9;
  - e2e 3, including axe.
- **Not built:** monthly series, uncertainty, API ingestion, public release pages, platform-specific exports, configurable suppression.
- **Requires REAP or institutions:** data agreements, methodology approval, hosting and retention decisions, named users. Nothing is official.

## 6 · Bugs identified and corrected (this session)

1. Card capture repeated on every tick after a provider timeout: **9 captures** for one session.
2. Top-up after a provider timeout: the idempotency claim was released, so the same key could capture again. The first capture had no record.
3. Charger command dispatch timeout: the claim was released, so a same-key retry sent `hard_reset` again.
4. Synthetic data counted in institutional reports in every profile.
5. Simulated data labelled measured or reported; hard-coded "simulated chargers in this build" text.
6. Unknown territory emission factor silently replaced by Grenada's.
7. Portfolio vs site totals differed for a site in another time zone.
8. Sites without data: avoided emissions 0, specific yield 0, PR and underperformance computed on 0. Portfolio totals counted missing sites as 0.
9. Energy portfolio response hard-coded `simulated: true`; site summaries hard-coded `source: 'measured'`.
10. Vendor polling clamped its window, so outages longer than one window left permanent gaps.
11. REAP facility fixture wrong: site, capacity, equipment and an invented commissioning date.
12. Operations Revenue MTD and waterfall counted mixed-currency sites as 0, under one currency.
13. EAS development profile pointed the emulator at the CitrineOS lab port.
14. (Found while building Transition) a nested transaction deadlocked on PGlite. Also, `FOR UPDATE` without the UPDATE policy returned 404 instead of 403.
15. (Found by CI on the first push) the Driver map's single-network cluster badges failed WCAG AA contrast: light text on the base Green Power colour, with the small label at 75 % opacity. Clusters now use each network's own `deep` shade, and the label is fully opaque.
    - The CI accessibility check was also intermittent: it audited the map while Leaflet pop-ups and clusters were still fading in.
    - The test now waits for a stable, fully opaque marker layer, runs axe once, and reports the offending elements by name.
    - Verified 60/60 over 10 repetitions.
16. (Found by CI) the licence inventory flagged the new `@tropos/transition` workspace package as unknown. Our own packages are allow-listed by name, so it was added (proprietary, `UNLICENSED`, as for the other apps).

**Assertions corrected because they encoded defects, not weakened:**
- `planning.test`: "measured" became "simulated", plus the data basis;
- `energy.test`: the invented commissioning date became `null`;
- Energy e2e: the facility subtitle.

## 7 · Test results (3 Dec 2026, this sandbox)

| Check | Result |
|---|---|
| `npm run check` | Pass. Core 408 + 2 PostgreSQL-only; shared 37; client 4; Driver 45; Operations 14 + 2; Energy 3; Transition 3 |
| Core on PostgreSQL 16 (RLS, non-superuser, two instances) | **409/409** full suite; then the Transition file **15/15** after the last test was added |
| Playwright | **80/80**, including Transition with axe and Energy with axe |
| Upgrade RC-1 (0025, seeded) → Phase 6 | Preflight safe; 0026–0027 applied; counts unchanged; second run up to date |
| Preflight negative | Injected duplicate → FAIL (exit 1) → migration rolled back completely → resolved → pass |
| Backup and restore drill | Pass. 60 RLS tables; grants intact; documents verified |
| Production-profile smoke · staging smoke | Pass · pass |
| Demo smoke | Pass. 5 apps; Transition personas checked through `/v1/transition/me` |
| `cli.mjs verify` (bundled) against local PostgreSQL | Pass (demo profile) |

**Not executed:**
- local Docker build (no daemon; CI builds the image, now including Transition);
- `verify` against real services;
- native builds;
- the hardware-in-the-loop test;
- any real vendor, payment or charger;
- load tests on target infrastructure;
- an independent penetration test.

## 8 · Screenshots and demonstration

- **Screenshots:** `docs/screenshots/phase6/`:
  - Experience Centre;
  - Transition dashboard, register, NDC, review queue, regional and methodology;
  - the REAP facility onboarding.
- **Run:** `npm install && npm run demo`, then open `http://localhost:3000/start.html`. Transition is at `http://localhost:5176`.
- **Narrated script:** `docs/demo-guide.md`, Phase 6 guided journeys.

## 9 · Deployment readiness (method as in Phase 5.5: blocking criteria decide; scores show distance)

| Stage | Verdict | Blocking items outstanding |
|---|---|---|
| Internal acceptance (Phase 6 code) | **Ready** (pending green CI on the final head) | — |
| Energy-only pilot | Not ready | Hosting and IdP on REAP accounts; `verify` passing there; privacy notice and client agreements; provider restore drill |
| Operations pilot / charger hardware-in-the-loop | Not ready | Authorised charger and site; CitrineOS staging; HIL phases 0–4 |
| Driver closed beta | Not ready | Penetration test; device builds and tests; payment provider; terms; tax-invoice format |
| Tropos Transition institutional pilot | Not ready | Data agreement; methodology approval; hosting and retention decision; named users |
| Official government reporting | **Not claimed** | Requires the above plus national approval of each release |

## 10 · Outstanding owner decisions

1. Merge strategy for RC-1 (docs/66, docs/18).
2. Hosting provider and region; whether Energy client data may be hosted outside Grenada (counsel).
3. IdP; account ownership; alert and error destinations.
4. Pilot clients and data agreements; client pricing.
5. Confirm the St Andrew facility facts: coordinates, serials, meter, irradiance sensor, commissioning date.
6. Huawei northbound account and specification (or the SmartLogger route).
7. Charger and site for the hardware-in-the-loop test; CSMS build or buy.
8. Apple, Google and Expo accounts for Driver.
9. Tropos Transition:
   - whether to approach the Government of Grenada;
   - which agencies;
   - hosting and retention policy;
   - regional engagement (e.g. CCREEE).
10. Emission factor and methodology approval before any external figure is presented as more than an estimate.

## 11 · Updated security and commercial risks

See docs/64.
- **Closed this session:** R-24 to R-29.
- **New:**
  - R-30, Transition perceived as official;
  - R-31, government data governance;
  - R-32, indicator definitions;
  - R-33, facility facts unconfirmed;
  - R-34, `OpsApp.tsx` size.
- **Still open and highest:**
  - R-10, penetration test;
  - R-11, real charger;
  - R-12, payment provider;
  - R-13, provisioning;
  - R-14, devices;
  - R-21, key person.

## 12 · Revised development and operating costs

Basis: docs/65 (end-of-session update) and docs/69 §7. Rates: general US$45–75/h, specialist US$90–140/h; ±40 %; XCD at 2.70.

| Stage | Hours | USD | XCD |
|---|---|---|---|
| A · Energy pilot (revised) | 140–320 | 7.0k–26.1k | 19.0k–70.4k |
| B · Operations pilot and charger HIL | 320–640 | 21.6k–68.8k | 58.3k–185.8k |
| C · Driver and integrated charging beta | 480–840 | 21.6k–63.0k | 58.3k–170.1k |
| 6T · Transition Grenada institutional pilot | 300–580 | 13.5k–43.5k | 36.5k–117.5k |
| **Total** | **1,240–2,380** | **63.7k–201.4k** | **172.0k–543.7k** |

**Operating costs (docs/43, docs/67):**
- pilot hosting US$60–185/month, ClamAV included;
- small production US$180–460/month.

**External services:**
- penetration test US$8k–20k;
- legal US$8k–20k;
- accessibility and PCI US$5k–13k;
- hardware US$3k–15k;
- App Store US$99/year; Google Play US$25 one-off.

## 13 · Next-phase recommendations

1. REAP provisions staging and the IdP. Run `cli.mjs verify`, then the restore drill on the provider.
2. Start the Energy pilot (docs/68) with one or two clients on CSV, while the Huawei account is obtained.
3. Independent senior review of RC-1 and of this branch.
4. Continue the `OpsApp.tsx` extractions.
5. Prepare the charger hardware-in-the-loop test (B) in parallel.
6. Present the Tropos Transition MVP to the ministry, using synthetic data only, to test interest before any data agreement.

## 14 · Commits, branch and draft PR

| Commit | Content |
|---|---|
| `db22c6b` | WS1 release consolidation, preflight, RC checklist |
| `ba6d910` | WS3 data-integrity findings reproduced and fixed |
| `4070446` | WS2 deployment verification, staging template, runbook |
| `d650041` | WS4–5 Energy onboarding, REAP facility record, backfill |
| `b46dd29` | WS8 part 1: Transition Core API, data model, MRV methods |
| `ab1301d` | WS8 part 2: Transition app, demo, Experience Centre |
| `7963502` | WS6–8: Operations money fix, HIL verifier, Driver procedure, Transition spec |
| this commit | Acceptance results, handover updates, this report |

**Draft PR [#11](https://github.com/chrisjralexis/troposEVapp/pull/11)** against `feature/tropos-phase5.5-ecosystem-acceptance`. CI results are recorded on the PR.

## 15 · How to resume

**Read:** `docs/phase6-progress.md` (workstreams, evidence, next action).

**Start the local PostgreSQL 16:**

```
rm -f /var/lib/postgresql/tropos-test2/postmaster.pid
su postgres -c "/usr/lib/postgresql/16/bin/pg_ctl -D /var/lib/postgresql/tropos-test2 -l /var/lib/postgresql/pg.log -o '-p 55432 -k /tmp' -w start"
```

**Gate:** `git add -A && npm run check`.

**Next specific tasks:**
1. WS6: extract session and charger view models from `OpsApp.tsx` and `live.ts` behind tests.
2. Transition: monthly series and uncertainty fields.
3. Run `cli.mjs verify` the day staging exists.
