# C.10.4 · Developer handover readiness: report

22 December 2026. For REAP and for the developer who takes over. The milestone made the platform easier to understand, run and
change; it added no product. **Start reading at the [handbook](../handbook/README.md).** This page is a record of its date: the
present state is in [00 · Current status](../00-current-status.md).

**In one paragraph.** With the handbook alone, every product was started, the code behind a screen was found, the checks were run, a
small change was made and a backup was restored. That was done in fresh copies by the same automated process that wrote the handbook.
**No person outside the project has tried it yet**, and only a person can say whether the handbook is enough
([§9](#9-what-only-a-person-can-do)). Nothing is deployed, and no real equipment, money, AI or customer data is connected.

## 1. Where it started

| | |
|---|---|
| `main` | `bbcac2b` (#56), all checks passed |
| Release candidate | `v1.0.0-rc.2` on `609fed3`. Not deployed, no image published |
| Protection | `main` changes through a pull request only; eight required checks on the last commit and an up-to-date branch; squash only; nobody can bypass. **Unchanged by this milestone** |
| Open pull requests | None |
| Database | 74 migrations, 146 tables |
| Known open work | [Register](remaining-developer-work.md), [owner actions](owner-action-register.md) |

Before the handover work, one open defect was closed: Operations added up its totals from the latest 500 sessions only (B47, #57).

## 2. Documentation

| Found | Now |
|---|---|
| About 300 documents, and no way to see which still hold | Two indexes classify every one as current, generated, plan or historical ([docs](../README.md), [registers](README.md)). `npm run check` fails when one is missing |
| The handbook described the system of C.8 in places: other migration numbers, seven checks, fewer products | All 14 pages compared with the code and corrected; two pages added: [what to work on next](../handbook/15-developer-pathway.md), [technical ownership](../handbook/16-technical-ownership.md) |
| Five products had a guide, four did not | Nine guides (§3) |
| `npm install` and `npm ci` were both recommended | `npm ci`, everywhere |
| `.env.example` named some settings, and **stopped Core when used as written**: an empty `SESSION_SECRET=` counted as a value | It names every setting; an empty value counts as not set; both are tested |
| Three documents named a script that no longer exists | Corrected; a check refuses the next one |
| 31 tables without a description | Described in the database itself; the generator refuses a table without one |
| The status page repeated old phases | Shorter; one line for each merge |

History was kept: nothing was deleted, old reports are marked as such.

## 3. Product guides

Each has workflows, entry points, API and data, permissions, tests and fixtures, configuration, integration status, limitations and how to extend it safely.

| [Core](../handbook/products/core.md) | [Energy](../handbook/products/energy.md) | [Operations](../handbook/products/operations.md) | [Driver](../handbook/products/driver.md) | [Transition](../handbook/products/transition.md) | [Field](../handbook/products/field.md) | [Edge](../handbook/products/edge.md) | [Intelligence](../handbook/products/intelligence.md) | [Website](../handbook/products/website.md) |
|---|---|---|---|---|---|---|---|---|
| completed | completed | completed | completed | completed | new | new | new | new |

## 4. Maintainability

Evidence, corrections and what was left alone: [11 · Technical debt](../handbook/11-technical-debt.md). In short:

- **Corrected:** five copies of HTML escaping became one; one download without the protection against spreadsheet formulas; a second distance formula; one circular import; 26 unused names and 7 exports; a slow query (1 s → about 14 ms at 100,000 synthetic sessions, migration 0090).
- **Now prevented by a check:** unused names, undocumented tables, documents nobody lists, commands that do not exist, a visit rule that differs between code and database.
- **Left, with a way out:** the large classes of Operations and the Driver, an API document without schemas in many areas, Expo one version behind, no formatter.

## 5. Cold start

The commands of [the first-day page](../handbook/12-onboarding.md), in new clones with an empty npm cache. Linux, Node 22, 4 cores, 15 GB; a laptop
differs. Three clones were used while the last corrections were made; `npm run check` ran on the last one.

| Step, as written on the page | Took | Result |
|---|---|---|
| `git clone` from GitHub | 10 s | — |
| `node scripts/preflight.mjs` | 1 s | Says what is missing, changes nothing |
| `npm ci` | 15 to 21 s | No high or critical advisory |
| First `npm run demo`, until it prints the addresses | 28 s | Builds everything first; then every product answers |
| Later starts; stop with Ctrl+C | 11 s; at once | Every port is free afterwards |
| `npm run demo:smoke` | 12 s | Every link of the Experience Centre, every account, the Edge laboratory |
| Six journeys in a browser: Experience Centre, a charge with its receipt, operator, facility and reports, two countries, a technician's visits | 12 s | All completed, no error on a page |
| `npm run demo:edge -- offline`, then `online` | 1 s | The gateway keeps its readings and sends them afterwards |
| One application alone: `dev:api` with `dev:energy`; then Operations, Transition, Field | 9 s; 1 s each | — |
| `npm test -w @tropos/shared`; one API test file | 2 s; 12 s | Passed |
| `npm run check` | 22 minutes | Passed |
| Its longest step, the API suite, in four parts at once | 8 instead of 20 minutes | The same 1,237 tests passed |
| `npm run build`; `npm run e2e:prepare` (with both Driver exports) | 3 s; 50 s | — |
| One browser test file (`energy.spec.ts`) | 85 s | Passed |
| `npm run docs:generate` (API, database and client references) | 6 s | Nothing changed: the committed references are current |
| `node scripts/driver-web-check.mjs`; website preview | 14 s; 1 s | — |
| API suite on PostgreSQL 16, in three parts with a server each | 5 minutes | Passed |
| Backup and restore drill | 13 s | Rows, amounts, access rights and three documents equal in the copy |

**The small task** was a real one from the register: support cases did not say in which currency the disputed payment was made
(B57). It followed the documented steps: failing test, change in Core, both applications, API document, generated references, checks. That took
seven minutes of machine work, which says nothing about a person's time. The last step, looking at the screen, then found a second place
with the same fault (below).

### What went wrong, and what was corrected

| Found | Corrected |
|---|---|
| Core did not start with `.env.example` used as written | An empty value counts as not set; a test keeps the file and the code together |
| The page said that every link opens a product signed in. The Driver shows its welcome first | [12](../handbook/12-onboarding.md) and [04](../handbook/04-local-setup.md) say what to press |
| PostgreSQL: no word on where to get a server, commands for one kind of installation only, and no commands for the drill | [04 §4.7](../handbook/04-local-setup.md#47--postgresql-locally-as-ci-runs-it), tried line by line except the Docker command |
| The browser tests changed four pictures of an old report. They would have been in a newcomer's first commit | The tests write to a folder that Git ignores |
| `npm run check` takes 22 minutes and is silent for most of them. No page said so | The time is on the page, and how to run the API suite in four parts |
| "Look at the screen yourself" found what no test had: before a refund, Operations asked "US$ 18.50 EC$?" | One currency. A test renders the question |

The check for documents worked against its author: it refused this report until the index listed it.

**Particular to this machine:** the download of Playwright's browser is blocked, so an installed Chromium was used
(CI downloads it in every run); Expo's usage statistics (`cdp.expo.dev`) are blocked too, without consequence.

### What was not tried

- **Windows and macOS** beyond what [04](../handbook/04-local-setup.md#what-has-been-tried-on-which-system) says (B51).
- **Containers** on this machine: it has no Docker service. CI builds and tests them for every pull request.
- **A phone.** The native applications are compiled in CI, never run on a real device (A21).
- **PostgreSQL from the Docker image** as a developer would start it; the rehearsal used the system's package. CI uses the image.

## 6. Tests and builds

| What | Result | Where |
|---|---|---|
| `npm run check`: secrets, versions, references, documents, types, every unit and API test | Passed | A fresh copy of the last branch |
| API suite in the embedded database | 1,237 passed; 37 are skipped: 30 of them need a PostgreSQL server | The same copy |
| API suite on PostgreSQL 16 without superuser rights | 1,267 passed; 7 need a virus scanner or measure scale, and are skipped | A local server; CI for every pull request |
| Browser tests | 295 of 295 passed | All changes together. After the last correction in Operations, its 54 tests again |
| Two screens looked at, desktop and phone | Refunds and disputes; the Driver's reports | The branch |
| Production builds of the web applications, both Driver exports | Built | Fresh copy, and CI |
| Android and iOS compile; start on Windows; production containers with a pretend identity provider | Passed | CI |

**New tests:** the index of documents, scripts named in documents, settings and `.env.example`, blank settings, tables without a description,
one escaper, the index for sessions, visit rules in code and database, contracts of the adapters, currency of a case in Core, Operations and
the Driver. One existing assertion changed: the sign < is expected as `&lt;` instead of `&#60;`, which mean the same. No
test was removed or weakened.

## 7. Configuration and integrations

- **Settings:** [04 §4.5](../handbook/04-local-setup.md#45--configuration) for development, [docs/57](../57-reference.md) for all (generated), [09 · Deployment](../handbook/09-deployment.md) and the [staging guide](../78-staging-setup-guide.md) for a server. No credentials are in the repository, and development needs none.
- **Integrations:** [08 · Integrations](../handbook/08-integrations.md) says for each kind what exists, where the adapter goes, what the owner must supply first and how to test it. New **contract tests** hold every payment, charging and equipment adapter to the same rules: an unknown outcome is never retried, a repeated message counts once, equipment is only read.
- **Nothing was connected.** Where a manufacturer's document is missing, the guide says so and does not guess.

## 8. What remains

**Technical debt:** [11](../handbook/11-technical-debt.md), largest first: `OpsApp.tsx` and `live.ts`; the Driver's one state; schemas in the API document.

**Work a developer can start today:** [Priority 1 of the pathway](../handbook/15-developer-pathway.md#priority-1--can-start-today-small-useful).

**Owner decisions that hold up the most** ([register](owner-action-register.md)):

| Decision | Holds up |
|---|---|
| OA-C9V-02: a second administrator for GitHub | Today one lost account stops everything |
| OA-09 to OA-14: domain, hosting, database, storage, identity provider | Staging, and everything after it |
| OA-03: confirm secret scanning and push protection | Protection of a public repository |
| OA-24, OA-42: publish images; what to do about findings in third-party images | Staging |
| OA-C10-01, OA-16, OA-17, OA-31: review of the Copilot's statements; budget and provider | Tropos Intelligence with a real model |
| OA-ST-01, OA-C963-01 to 03: how long data is kept, who approves, response times | Rules that would otherwise be guessed |
| OA-35: company accounts for the app stores | The Driver on phones |

## 9. What only a person can do

| Who | What |
|---|---|
| **The incoming developer** | The [first day](../handbook/12-onboarding.md) without help from REAP or from earlier sessions, writing down every place where the handbook was not enough. **This is the real test of this milestone** |
| Independent security tester | A penetration test (A7) |
| A person who uses a screen reader | The eleven journeys of the [test package](c9.1-accessibility-test-package.md) (A20) |
| Somebody with an iPhone and an Android phone | [docs/70](../70-driver-native-testing.md) (A21) |
| REAP's engineering lead | The [Copilot worksheet](c10-engineering-review-worksheet.md); calculations against a real plant |
| Lawyer | Privacy, terms, employment questions of the Field trial, licence |
| Electrician and an instrument | Edge on real equipment ([docs/100](../100-c9h-edge-laboratory-plan.md)) |

## 10. First week for the incoming developer

[12 §12.2](../handbook/12-onboarding.md#122--first-week): day 1 everything runs; day 2 Core, data and isolation on PostgreSQL; day 3 one product in depth; day 4 a first change to an open pull request (suggestion: **B50**, one file and one test); day 5 release, rollback and restore, then a talk with REAP about [Priority 1 to 3](../handbook/15-developer-pathway.md).

Before day 1, REAP goes through [16 §3](../handbook/16-technical-ownership.md#3--when-a-developer-starts).

## 11. Pull requests, commits and checks

| Pull request | Checked commit → on `main` | Checks |
|---|---|---|
| [#57](https://github.com/chrisjralexis/troposEVapp/pull/57) Operations totals (B47) | `9ded5c6` → `2a9b81b` | 8 of 8, Android, iOS |
| [#58](https://github.com/chrisjralexis/troposEVapp/pull/58) Handbook and product guides | `dd87ab3` → `5398466` | 8 of 8 |
| [#59](https://github.com/chrisjralexis/troposEVapp/pull/59) Maintainability | `324efd7` → `068b163` | 8 of 8, Android, iOS, Windows |
| [#60](https://github.com/chrisjralexis/troposEVapp/pull/60) Integrations, pathway, ownership, settings | `ccdc034` → `a9ca32a` | 8 of 8 |
| [#61](https://github.com/chrisjralexis/troposEVapp/pull/61) Rehearsal, B57, this report | On the pull request's page: a report cannot contain its own merge | 8 required |

Each was up to date with `main`, merged by squash after every check had passed on that exact commit, and had no test that needed a
second try. In CI, 310 browser tests in Chromium and 44 in Firefox, WebKit and phone sizes ran for each of the four.

**`main`'s own runs:** passed after #57, #58 and #59; the one after #60 was still running when this was written. After #57 the Android build stopped after 27 seconds, because Gradle's
plugin server did not answer; nothing had been compiled. The same files had passed on the pull request, and the job passed when it was
run again.
