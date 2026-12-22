# C.10.1 · Product experience, design consistency and commercial readiness — report

22 December 2026. All organisations, people, equipment and readings are synthetic. External AI, equipment control,
payments and real integrations stay off. Nothing was deployed, tagged or published.

## 1. Commits and pull requests

| Step | Base | Pull request | Merged as |
|---|---|---|---|
| C.10 Tropos Intelligence (finished first, as asked) | `7b08d56` | #42, eight checks on `d9cba90` | `99b815c`; `main` run: eight of eight |
| C.10.1 part 1: typography and responsive corrections | `99b815c` | #43, eight checks on `97f2241` | `4af0572`; its content is identical to the tested commit |
| C.10.1 part 2: selected product refinements | `4af0572` | this pull request | — |

C.10 and C.10.1 add no database migration, no dependency and no version change. Part 2 adds two read-only API routes for
planning visits, and the period's refunds to the operator report.

## 2. Baseline and prioritised findings

The automated sweep opened every screen at 320, 390, 430, 768, 1024, 1440 and 1920 px. About fifty screens were looked at
as pictures, mostly at 390 and 1440 px. Every live Operations screen was compared with the design prototype's sample mode.

| Id | Priority | Finding | State |
|---|---|---|---|
| C101-01 | P1, integrity | Operations, national overview: a chart of energy per month, a target bar one-fifth full and "2 parishes below ratio" came from the prototype. The year-to-date table was headed "MTD" | Fixed |
| C101-02 | P1, integrity | Operations, site owner: another site's name, address, events and a 14-day notice term were shown to every site owner | Fixed |
| C101-03 | P1, integrity | Operations, driver's notice: retention periods that differ from those Tropos Core applies (90 days against 395); "outside working hours: not collected", which nothing enforces | Fixed. Final wording: OA-C101-01 |
| C101-04 | P1, integrity | Operations, support: response times nobody has set, and "pages someone" | Fixed. Targets: OA-C101-02 |
| C101-05 | P1, integrity | Site owner: withheld figures shown as "0 kWh" and "null"; two currencies shown as EC$ 0 | Fixed |
| C101-06 | P1, integrity | Fleet overview: a vehicle that is charging but will miss its departure was counted as charging, and the board said "0 action required" | Fixed |
| C101-07 | P1, integrity | Energy portfolio: "Vs expected" showed the performance ratio for a site with a sunlight sensor | Fixed |
| C101-20 | P1, integrity | Operations, revenue: "Refunds" and "Gross after refunds" of the month used the refunds of the latest 200 payments, of any month | Fixed, with a period total from Tropos Core. A failed source showed −0; it now shows "—" |
| C101-21 | P2 | Fleet costs: the list headed "this month" covers the last 30 days and only the ten highest vehicles | Fixed: it says both |
| C101-08 | P1 | Energy on a phone: dates under the daily chart stood under the wrong bars | Fixed |
| C101-09 | P1 | Operator overview: simulated figures without a label; "4 items" when there were more | Fixed |
| C101-10 | P1 | About 1,700 pieces of text were 8.5 to 10.5 px high, mostly in Operations | Fixed: 11 px is the smallest |
| C101-11 | P1 | Field work in Energy: a visit needed typed reference numbers, evidence could not be seen, and the page ran off a phone screen | Fixed |
| C101-12 | P2 | On a phone, two cards of the national overview and a column of the cost list were cut off at the edge (the sweep could not see it) | Fixed; the sweep now looks for it |
| C101-13 | P2 | Fleet overview: attention list third, facts repeated, an alarm-red "0", a chart without an axis (B33) | Rebuilt |
| C101-14 | P2 | Energy: two date formats; times cut from UTC gave evening alarms the next day's date | Fixed |
| C101-15 | P2 | Experience Centre in a substitute font on computers without Archivo | Fixed |
| C101-16 | P2 | Prototype sales language on two Operations pages; internal words ("above the fold", "MVP") | Fixed where found |
| C101-17 | P2 | The console reads the latest 500 sessions; a 14-day chart of a larger network is incomplete at its start | The chart now says so. Loading the rest: B47 |
| C101-18 | P3 | The site tabs in Energy take five rows on a phone | Open |
| C101-19 | P3 | `scripts/ui-gallery.mjs` lists three report screens that the demonstration no longer has | Open |

No P0 was found.

## 3. Screens improved

* **Energy (two):** Field work (plan, assign and review a visit by name, with photos, time and evidence) and the portfolio
  with its site charts and dates. Calculations, units, approvals and provenance are unchanged.
* **Operations (one dashboard):** fleet overview. The national, site-owner, notice, support and readiness pages had
  integrity corrections only.
* **Field:** the technician sees the dispatcher's instructions; the sign-in fits a 320 px screen. Offline storage,
  conflict recovery, evidence delivery and the Field–Edge workflow are untouched.
* **Driver:** no code change. The Expo documentation host is blocked in this environment, so native work is deferred.
* **Transition, Intelligence, Experience Centre:** checked for regressions. Text size in Transition analytics and fonts
  in the Experience Centre changed; the product-first order and six journeys did not.

Before and after (synthetic data):

| Screen | Picture |
|---|---|
| Fleet overview | [picture](../screenshots/c101/operations-fleet-overview.png) |
| National overview | [picture](../screenshots/c101/operations-national-overview.png) |
| Site owner | [picture](../screenshots/c101/operations-site-owner.png) |
| Operator overview on a phone | [picture](../screenshots/c101/operations-operator-overview-phone.png) |
| Energy chart on a phone | [picture](../screenshots/c101/energy-chart-phone.png) |
| Field work, opened directly | [picture](../screenshots/c101/energy-field-work.png) |

## 4. Design System adoption

Measured with `node scripts/ds-adoption.mjs 99b815c`. It counts source patterns; it is not a visual audit.

| Measure | Before | After |
|---|---|---|
| 13 priority screens | 72 % (185 of 256) | 72 % (185 of 256) |
| Every React file | 25 % (474 of 1,893) | 28 % (525 of 1,903) |
| Energy / Operations / Transition / Driver | 54 / 16 / 0 / 7 % | 57 / 18 / 0 / 7 % |

The rise comes from Field work, the fleet overview and the shared figures. Nothing was moved only to raise the number.
B27 stays open at 15–25 engineer-days. B33 is closed for the fleet overview; the enterprise (portfolio) dashboard remains.

## 5. Accessibility

Checked on the changed screens: axe (WCAG 2.0, 2.1 and 2.2, A and AA) at every width with no serious or critical finding,
keyboard-only journeys, focus, one heading per screen, names of controls (repeated buttons now name their item), a table
behind each chart, and scroll regions. No animation was added; reduced motion was not tested separately.

**Still to do, by people:** a screen-reader review (A20), and real iPhones and Android phones (A21). Automated checks do
not establish conformance.

## 6. Verification

| Check | Result |
|---|---|
| Secrets, versions, scripts, documentation, generated references, public data, types | Pass |
| Core API (PGlite), in two parts | 1,175 passed, 37 skipped (they need PostgreSQL and run in CI) |
| Unit tests: Operations 55, Energy, Field, Transition | Pass |
| Browser suite, including Field offline and phone, Field–Edge with the real agent, keyboard journeys, Copilot and failure cases | 247 passed |
| Every-screen sweep at 320, 390, 430, 768, 1024, 1440 and 1920 px | 735 screen visits, no findings |
| Visual references (`VISUAL=1`) | One changed in part 1 (Experience Centre: typeface only; inspected). None changed in part 2 |
| `npm run demo:smoke` | Pass |
| New tests run against the old code | They fail there: chart dates, fonts, labels, text size, cut-off content, and the five pages with prototype values |
| GitHub: #42 and #43, each on its exact commit, and `main` after #42 | Eight of eight required checks. `main` after #43 and this pull request: see GitHub |

**What the checks found on the way.** The first version of the "cut off" check found nothing on the old code, where two cards
were cut off. Corrected, it found three more places. A stricter outage test found the "−0". Two mistakes in the new work
were found by looking at the pictures and corrected before merging: a last date under the wrong bar, and an empty list
without a hint.

## 7. Remaining risks

* **Prototype values under live screens.** Operations still draws the prototype first and lays live values over it. The
  known leaks are fixed and tested, but the design allows new ones. Removing the prototype layer from live mode is B46.
* **B42:** a Firefox page load that sometimes does not answer in CI (accepted by the owner).
* **Edge:** a data-loss report without its optional `id` is still counted twice when repeated. This belongs to the
  independent Edge work; it was not changed here. No branch or pull request for that work is visible yet.
* **No real AI model, equipment, payment or customer data** has been used. Results come from synthetic tests.

## 8. Commercial readiness

**Not ready for customers.** What changed: a person signed in to Operations no longer sees figures or commitments that
Tropos cannot support, which was a reason not to demonstrate it to a ministry, a site owner or a fleet. What still
stands in the way is unchanged: staging, an identity provider, live connections, and the owner decisions in the
[register](c9.4-commercial-readiness-register.md).

## 9. Owner decisions

* **OA-C101-01:** have counsel review the driver's notice, then give it a new version so that everybody reads it again.
* **OA-C101-02:** decide support response times, if any, and who answers a stranded driver.
* Unchanged: OA-16, OA-17 and OA-31 (external AI), OA-C10-01 (review of the Copilot's statements), OA-ST-01 (how long
  Edge readings are kept), and allowing `docs.expo.dev` for this environment.

## 10. Recommended next milestone

**C.10.2, one to two weeks, still synthetic:** remove the prototype layer from live Operations screens (B46), load
complete session periods (B47), and move the portfolio dashboard and the largest Operations tables to the shared
components (part of B27). In parallel, the owner arranges the screen-reader review and phone tests, because these need
people and not code. C.11 is not started.
