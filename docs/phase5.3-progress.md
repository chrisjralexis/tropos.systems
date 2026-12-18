> **Historical phase record.** Describes the state at the end of that phase. Current reference: the [developer handbook](handbook/README.md).

# Phase 5.3 · Progress checkpoint

- **Branch:** `feature/tropos-phase5.3-enterprise-experience`, from Phase 5.2 `a3169ad` (CI green on all four jobs)
- **Resume rule:** work through the list below in order. Each item is committed and pushed when it is verified.

| # | Workstream | State |
|---|---|---|
| 1 | Walkthrough; Operations data fixes (Organisations counts, period labels, org portfolio); Energy site tabs | **Done** |
| 2 | Experience Centre guided demonstrations (7 personas); addressable screens | **Done** |
| 3 | `OpsApp.tsx` maintainability (extract navigation, roles and titles) | **Done** |
| 4 | Responsive and accessibility sweep at the 5 sizes; screenshots | **Done** |
| 5 | Completion report, PR against 5.2 | **Done**: `docs/phase5.3-completion-report.md` |

## Walkthrough method

`npm run demo`, then an automated click-through of **every sidebar screen for every Operations role** (31 screens). For each screen:
- screenshot at 1440 × 900;
- console errors;
- horizontal overflow at 1440 and 1024;
- hard-coded EC$, raw IDs, "—" density and placeholder text.

Contact sheets were reviewed by eye.

**Result:** 0 console errors and 0 horizontal overflow on all 31 screens.

**Findings:**

| Screen | Finding | Action |
|---|---|---|
| Admin › Organisations | Sites, chargers and "MTD energy" columns were "—" for every organisation | **Fixed:** `/v1/tenants` returns inventory counts (charging sites, chargers, energy sites, members), platform admins only. "MTD energy" became "Energy sites": platform staff have no standing access to customer usage. Test: `platform-orgs.test.ts` (counts present, no usage or money fields, 5 roles refused) |
| Operator › Revenue, Host › Site performance | "September (EC$)" was hard-coded in live mode | **Fixed:** the label is derived from the report's own period ("December 2026 to date"); the host site name comes from data |
| Operator › Tariffs | "EC$/kWh" was hard-coded in the form label and validation message | **Fixed:** taken from the tariff currency |
| Organisation › Portfolio | Energy and uptime per site, and Energy MTD, uptime, spend and CO₂ KPIs, were "—" | **Fixed:** energy and utilisation come from the operator report (RLS-scoped). The rest explain why they are unavailable (uptime needs status history; CO₂ is in the aggregate report) |
| Audit log, Subscriptions | Show raw IDs (`usr_…`, `ten_…`) | Kept: these are record references in an audit context (a design note for 5.4) |
| Payment reconciliation | Shows provider references (`pay_…`) | Kept: these are needed for reconciliation |
| Fleet screens | "sample" text | Kept: the fixture organisation's name is "(sample)" |
| Demo-mode design samples (`OpsApp.tsx` "September" values) | Prototype sample data | Kept: demo mode only, labelled as samples |

## Energy site sections

- The long site page is split into 8 tabs: Overview · Performance · Equipment · Alarms & maintenance · Inspections · Documents & warranty · Reports · Data & integrations.
- The tab is part of the URL (`#/site/<id>/<tab>`), so deep links, reload and Back all work.
- The Alarms & maintenance tab shows a count of open alarms.
- Existing components are reused unchanged; each block declares which tabs show it.
- The equipment table scrolls inside its card on narrow screens.
- **Tests:**
  - Energy e2e 14/14. Existing tests now open the right tab first; their assertions are unchanged, and the technician test was strengthened to check the Equipment tab.
  - A new test covers deep links, Back, no horizontal scroll at 768 px on every tab, and the planned 200 kWac facility showing no telemetry.

## 2 · Experience Centre and navigation

- **Seven guided demonstrations:**
  - hotel (Coral Cove);
  - commercial energy customer (Harbour Foods);
  - charging network operator;
  - government fleet manager;
  - REAP technician;
  - government energy analyst;
  - platform administrator.

  Every step links to the exact Operations screen (`?role=&view=`) or Energy section (`?as=` + `#/site/<id>/<tab>`). "Not yet" notes state what Tropos cannot do today: no hotel fleet in the data, no physical chargers, simulated telematics, network data rather than national statistics.
- **Operations screens are addressable:**
  - `?view=` opens a screen;
  - the URL follows navigation, so reload and shared links keep the screen and Back/Forward move between screens;
  - a view outside the role's own navigation is ignored (falls back to its overview).
- **Energy persona links:**
  - **Fixed:** a persona link always signs in as that persona. Before, an existing demo session silently kept the previous persona.
  - **Fixed:** sign-in now keeps the requested section; it used to clear the hash.
- **Data honesty:** dashboard totals built on simulated intervals are labelled **Simulated** (new badge). They were labelled "Measured" because the seed stores `source=measured, quality=simulated`. Reports and exports carry the same label.

**Tests:**
- New Operations e2e: addressable screens and Back; every guided Operations link (≥ 15) opens its screen with an active navigation item.
- New Energy e2e: persona links switch persona and open the requested section.
- `energy-integrity`: simulated totals are labelled simulated.
- Totals: Energy and Operations e2e 36/36; Core API 317.

## 3 · Maintainability

- **Extracted** the navigation (which screens each role has) and the screen titles and descriptions into `apps/operations/src/model/screens.ts`. It is a typed module (`NavItem`, `Phase`) of 84 lines; `OpsApp.tsx` drops from 1,511 to 1,455 lines. Behaviour is unchanged: Operations e2e 22/22.
- **Found during the extraction:** live mode showed prototype descriptions that overstate what Tropos knows:
  - "The whole country, across every licensed operator";
  - "What charging does to the national load curve";
  - "28 vehicles across …".

  `LIVE_DESCRIPTIONS` replaces these in live mode only; demo mode keeps the prototype. Tested.
- **Not done (deferred, see report):** a wider split of `OpsApp.tsx` (view-model per role) and of `live.ts`. A wholesale rewrite was out of scope and risky without broader component tests.

## 4 · Responsive and accessibility sweep

**Method:** a Playwright script loaded 15 pages (11 Operations screens across 6 roles, the Experience Centre, and the Energy portfolio and three site sections) at 1920×1080, 1440×900, 1280×800, 1024×768 and 768×1024: 75 checks. It looked for horizontal page overflow and ran axe (WCAG 2 A/AA) at every size.

**Result before fixes:** no horizontal overflow at any size. Axe found serious issues:

| Issue | Where | Fix |
|---|---|---|
| Colour contrast 3.99:1 | Amber alert tags (`#B4700A` text) | Tag text darkened to `#8A5A08`; the dot keeps the brand amber |
| Colour contrast | Fleet notes rendered with `opacity .8` | Opacity removed |
| Colour contrast 2.7:1 | National "NO EV DATA" (`#9A9DA8`) | `#5F6270`, the A-25 grey |
| `scrollable-region-focusable` | Wide tables at 768 px could not be scrolled by keyboard | Every table wrapper is a focusable, labelled region with a visible focus ring (`.ops-scroll`) |
| `nested-interactive` | Energy chart had `role="img"` but contains buttons | `role="group"` |
| Equipment table pushed the card wider than the tablet viewport | Energy equipment section | Card is `minWidth:0` with its own focusable horizontal scroll |

**Result after fixes:** 75/75 checks with no overflow and no serious or critical axe violations.

**Regression tests added:**
- `operations.spec.ts`: five key screens at 1280, 1024 and 768 wide, with no overflow and no serious axe violations.
- `energy.spec.ts`: four site sections at 768 × 1024, with no serious axe violations.

**Screenshots:** `docs/screenshots/phase5.3/`, `before-*` and `after-*`.

**Not tested:** real screen readers, physical tablets, and browser zoom at 200 %.
