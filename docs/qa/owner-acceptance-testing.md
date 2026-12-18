# Owner acceptance testing guide (Phase 6.6)

**For:** Christopher Alexis Jr. and the REAP team (Parts A and B); an independent developer (Part C).

**Status:** **pending.** Owner acceptance has **not** taken place. It happens only when the owner performs these checks, or approves someone to perform them. Automated test results are in [test-results.md](test-results.md); they support acceptance but do not replace it.

**What you are testing.** A demonstration of the platform:
- it runs the real business logic on **synthetic data**;
- no chargers, payments, vehicles, inverters or government systems are connected;
- payments are simulated and receipts say "sandbox";
- real equipment control and public government reporting are disabled.

**Recording results.** Copy the tables into a document of your own. For each row, mark **Pass**, **Fail** (with what you saw) or **Not tested**. For a failure, a screenshot and the time help the developer find the request; error messages show a "ref" code.

## Starting the demonstration (5 minutes)

On a computer with Node.js 22 and the repository:

```
npm install
npm run demo
```

Then open **http://localhost:3000/start.html**, the Experience Centre. It links every application and every demonstration account. **Ctrl+C** stops everything.

| App | Address | Best viewed |
|---|---|---|
| Operations | http://localhost:3000 | Desktop |
| Energy | http://localhost:5174 | Desktop or tablet |
| Transition | http://localhost:5176 | Desktop |
| Driver (web build of the phone app) | http://localhost:8081 | Phone-sized browser window (390 × 844) |

The Driver phone app has **not** been tested on a real iPhone or Android device (see C.6).

---

## Part A · Executive overview (30–45 minutes)

| # | Time | Do this | You should see | Result |
|---|---|---|---|---|
| A1 | 3 min | Open the Experience Centre | Four applications, demonstration journeys, a "synthetic data" notice | |
| A2 | 8 min | **Driver**: sign in, open the map, choose Grand Anse, start a charge, stop it | Price shown before charging; live progress; a completion screen with energy, amount and a sandbox receipt | |
| A3 | 5 min | **Operations** as Charge operator → Sessions | The same session, with the same energy and amount, and its payment state | |
| A4 | 5 min | **Operations** → Tariffs: publish a new price; then in Driver look at the site again | Driver shows the new price before the next charge; the earlier session keeps its original price | |
| A5 | 8 min | **Energy** as Asset manager → a site → Performance, then Maintenance | Generation with its source label (measured, imported, simulated…); gaps shown as gaps, never as zero; a work order history | |
| A6 | 6 min | **Transition** as Statistics office → Country dashboard, then Reports | Figures marked synthetic and "not official statistics"; downloads with a release manifest | |
| A7 | 3 min | Make the browser window narrow (phone width) on Operations, Energy and Transition | Nothing is cut off; wide tables scroll inside their box; the page does not scroll sideways | |
| A8 | 2 min | Stop the API (Ctrl+C in the demo window, then reopen a page) | Each app says Tropos Core cannot be reached and offers Try again. **No sample figures appear as if they were real** | |

**What would be a failure:**
- a number that looks real but is not labelled;
- money that does not match between Driver and Operations;
- a blank screen with no explanation;
- anything suggesting a real charger, payment or government system is connected.

---

## Part B · Detailed walkthrough per application

### B.1 Driver (phone-sized window)

| # | Check | Expected | Result |
|---|---|---|---|
| B1.1 | Sign in; the home screen | Greeting, wallet balance, nearby chargers; SANDBOX marked | |
| B1.2 | Map: search, filter "Free now", "Fits CCS2" | Only matching chargers; offline ones are marked | |
| B1.3 | Charge with a wallet below EC$20 (Account → Wallet shows the balance) | Declined **before** charging starts, with the reason and a top-up option | |
| B1.4 | Complete a charge; open the receipt | Amount = net + VAT; tariff version; "sandbox receipt" | |
| B1.5 | Request a refund for part of a session | The request appears under Help; the decision appears after Operations decides (B2.3) | |
| B1.6 | Account → Garage: add, edit and remove a vehicle | Changes persist after reload | |
| B1.7 | Account → Privacy & data: download your data | A file with only your own (fictional) data | |
| B1.8 | Turn the network off (browser DevTools → Offline) | An offline notice; no fake availability; starts are refused clearly | |

### B.2 Operations (desktop)

| # | Check | Expected | Result |
|---|---|---|---|
| B2.1 | Each role in the top bar: Charge operator, Fleet, Organisation, Ministry, Site owner, Admin, Energy | Each opens its own screens; the data notice says where data comes from | |
| B2.2 | Chargers: a faulted charger | Status, last message time; reset is recorded in the audit log | |
| B2.3 | Disputes: decide the refund from B1.5 | Refund once only; a second click while updating is paused ("Updating…") | |
| B2.4 | Reconciliation: open an exception case | Provider evidence; conflicting provider records say "provider records disagree" and cannot be settled as captured | |
| B2.5 | Export CSV on a table; open it in a spreadsheet | Text starting with `=` shows as text, not a formula | |
| B2.6 | A screen without a table | Export is disabled and says why | |
| B2.7 | Fleet: assign a vehicle; then check Driver | The vehicle appears in the driver's garage; removing the assignment removes it | |
| B2.8 | Admin: deactivate a user; the user tries to act | Refused on the next request, in every app | |

### B.3 Energy (desktop or tablet)

| # | Check | Expected | Result |
|---|---|---|---|
| B3.1 | Portfolio | Sites with status; the Conference facility is **planned**, with no KPIs | |
| B3.2 | Site → Data: check, then import a CSV with one bad line | Line-numbered errors; **nothing written** until the file is clean | |
| B3.3 | Performance with missing days | Gaps shown; availability only with enough daylight coverage | |
| B3.4 | Alarm → Raise work order → assign technician → close with findings | The alarm and device recover; every step is in the history | |
| B3.5 | Sign in as Technician | Only assigned sites; no money | |
| B3.6 | Reports: generate a monthly report; acknowledge or dispute it as the client | Provenance and methodology shown; savings labelled as estimates; the acknowledgement records the report digest | |
| B3.7 | Switch quickly between two sites | Never shows one site's numbers under the other's name | |

### B.4 Transition (desktop)

| # | Check | Expected | Result |
|---|---|---|---|
| B4.1 | Viewer: dashboard, analytics, data quality | Synthetic and "not official statistics" notices; gaps never zero | |
| B4.2 | Data submissions: submit a dataset as a submitter | Validation issues listed; nothing published yet | |
| B4.3 | Review as reviewer; approve; publish needs a second person | One person cannot publish alone | |
| B4.4 | Reports: download monthly, quality and evidence files; check the release manifest | Downloads verify against the manifest | |
| B4.5 | Regional comparison as the regional account | Only countries that opted in | |
| B4.6 | The public page | Disabled | |

### B.5 Experience Centre

| # | Check | Expected | Result |
|---|---|---|---|
| B5.1 | Every link on the start page | Opens the named app as the named persona | |
| B5.2 | Phone width | Readable; nothing cut off | |

---

## Part C · Technical checklist (independent developer)

| # | Check | How | Expected |
|---|---|---|---|
| C.1 | Clean install and checks | `npm ci && npm run check` | All pass (types, secrets scan, unit and API tests on PGlite) |
| C.2 | PostgreSQL with row-level security | Start PostgreSQL 16; `TEST_DATABASE_URL=… npm test -w @tropos/core-api` | All pass as a non-superuser role |
| C.3 | Browser suite | `npm run e2e:prepare && CI=1 npm run test:e2e` | All pass; a flaky test fails the run |
| C.4 | Every-screen sweep, all widths | `QA_SWEEP_WIDTHS=320,375,390,430,768,1024,1440,1920 npx playwright test tests/e2e/qa-sweep.spec.ts` | 0 findings |
| C.5 | Cross-browser | CI job "Cross-browser smoke" (Firefox, WebKit, mobile emulation) | Green |
| C.6 | Native Driver | Build with EAS; test on a real iPhone and Android device ([docs/70-driver-native-testing.md](../70-driver-native-testing.md)) | **Not yet done.** Needs devices and store accounts |
| C.7 | Security | Read [docs/handbook/06-security.md](../handbook/06-security.md); run `npm audit`; confirm `docs/security/privileged-paths.json` covers every `db.sys(` | No high or critical advisories in production dependencies; no unlisted privileged path |
| C.8 | Data honesty | Pick five numbers on screen; trace each to its API field and source | Source and freshness present; unknown values are `null` and show "—" |
| C.9 | Isolation | `services/core-api/test/isolation-matrix.test.ts`; try another organisation's IDs by hand | Always 404 or 403 |
| C.10 | Backups | `node scripts/backup-drill.mjs` against the chosen provider | Restore succeeds (to be run on the real provider) |
| C.11 | Accessibility (manual) | Keyboard only through a Driver charge, an Operations refund, an Energy import and a Transition review; a screen reader on one screen per app | Everything reachable, visible focus, meaningful names. Automated axe checks pass, but they do not establish WCAG conformance |
| C.12 | Open items | [docs/qa/defect-register.md](defect-register.md) and the handover backlog in [docs/phase6.6-completion-report.md](../phase6.6-completion-report.md) | No open P0 or P1 |

## Sign-off

| Part | Performed by | Date | Result | Notes |
|---|---|---|---|---|
| A · Executive overview | | | Pending | |
| B · Detailed walkthrough | | | Pending | |
| C · Technical checklist | | | Pending | |

**Passing this guide does not mean the platform is ready for a real-world pilot or for production.** That also needs:
- the external gates in [docs/handbook/13-launch-prerequisites.md](../handbook/13-launch-prerequisites.md);
- for Energy, the pilot checklist in [docs/74-energy-pilot-acceptance.md](../74-energy-pilot-acceptance.md).

Examples of external gates:
- authorised integration tests with a real payment provider, a real CSMS and a real inverter data feed;
- hosting and backups on the chosen provider;
- native device testing;
- owner decisions such as settlement rules.
