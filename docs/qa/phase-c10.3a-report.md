# C.10.3A · Energy, Field and Edge: report

22 December 2026. All organisations, people, equipment and readings are synthetic. No real equipment, no equipment control,
no external AI, no deployment, no version change, no release.

**Base:** `main` at `edeeee1` (#47). **Delivered in** one pull request.

## 1. How it was assessed

The complete demonstration was used as an asset manager, an energy engineer, a maintenance supervisor, a field technician
and a customer. 27 screens were captured at 1440 and 390 px and 13 of them examined closely; the code behind each finding was
read; a report was printed to PDF as the app tells people to do. Commissioning, inspections, documents and the solar resource
were not assessed this time.

## 2. The five improvements

| Id | Who, starting where | Objective | What was wrong | What changed | Accepted when |
|---|---|---|---|---|---|
| C103-01 | Customer or asset manager, site overview | Know what to do | "No action needed", in green, stood above an open repair, and above a finished job only the customer can confirm | The answer includes overdue work, open work and work to confirm. A customer is asked only for what a customer can do | No waiting work and "No action needed" together; the link leads to the button |
| C103-02 | Asset manager, portfolio, then a site | Trust one figure | "30 days" was 30 days in the portfolio and 31 on the site page: 31.2 against 32.4 MWh, and different savings | One period, counted by Tropos Core. Both pages say which days | Same period, same generation |
| C103-03 | Energy engineer, Edge and connectivity | See what is true now | With the gateway out of contact, the open panel said **Online**, the inverter "Answered last poll", and its power was "instantaneous". Nothing beside the inverter said that it is a simulator. A reading days old had no remark | The panel follows the list. Out of contact, facts are "last known" with their age. Old readings are marked by the same rule as monitoring. The simulator is named beside the equipment. The gateway list comes before the form | Five situations can be told apart: out of contact; in contact with old readings; no reading; simulator; current |
| C103-04 | Field technician, a visit on a phone | Finish without losing work | One tap submitted the visit. A finding typed and not recorded was left behind without a word, and later deleted. Offline, an incomplete form was refused only after leaving the site | What would be lost or refused is named first. A clean visit still takes one tap. No rule was relaxed; Tropos Core decides as before | Typed text is named; nothing is submitted until the technician answers |
| C103-05 | Customer, an issued report | Rely on the document | Days without any data were left out of the count and the chart: a month with data on 14 of 30 days read "All days in the period were complete". Printed, page 1 was three-quarters empty, REAP's header faded and the chart lost its key | Every day and month of the period is counted and drawn; a gap is a band marked "no data". Printed in three pages instead of four, with header and key | "Complete" only when every day is |

Pictures: [site answers](../screenshots/c103a/energy-what-should-i-do.png) ·
[gateway out of contact](../screenshots/c103a/edge-out-of-contact.png) ·
[before submitting](../screenshots/c103a/field-before-submitting.png) ·
[printed report](../screenshots/c103a/report-printed.png) (top: before; bottom: after).

**Reports already approved or issued do not change.** Issued documents are stored. The renderer has a new version (2.2); a
report approved in the old wording is refused at issue and goes back for review, as designed in C.9.6.3. The calculations and
the methodology are untouched: the completeness figure was always right.

The Edge correction of C.10.2 (a loss is forgotten only on a receipt) was kept and its tests pass.

## 3. Evidence

- Six browser journeys, one or more per improvement: **all six fail on the previous applications** and pass now.
- 17 new unit tests: what a site asks for (2), periods and age of readings (3), before submitting (4), reports (8).
- Two mistakes of this work itself, both corrected, each with a test that was seen to fail:
  - with an empty first day, the report's bars were drawn over each other (found by looking at the picture);
  - on a slow connection, a finding just sent was called "Nothing has been recorded" (found by CI, on the first run of the
    pull request; not rerun, but reproduced by delaying the answer).
- Complete local run: 1,185 Core API tests; every other workspace; 253 browser journeys; 735 screen visits at seven widths
  with no finding; the four visual references unchanged.
- Pull request: the eight required checks on the exact commit. Two earlier commits did not pass. The first failed on the
  Field mistake above. On the second, seven passed and the cross-browser check failed: Firefox did not open its first page
  (B42). That happened before any changed page was loaded, but it is now more frequent than our register said, so B42 was
  recounted and corrected.

## 4. Performance

Measured before any change, on the demonstration, one browser: every page of the assessment was ready in under a second with
5 to 11 requests and 4 to 26 KB of data. Nothing was changed for speed.

| Edge panel open for one minute | Requests | The panel is up to date |
|---|---|---|
| Before | 4 | No |
| Now | 12 | Yes |

A panel that keeps up costs requests: two for each refresh. The first version of this change also read the equipment and
profile lists every time (20 a minute); they are now read once.

## 5. Scorecard

For the selected workflows. **Developer-verified: nobody else has validated any of it.**

Scale: 3 = works in part and can mislead · 5 = usable, with a material defect · 7 = good, with known limits · 8 = good, and
tested when things go wrong · 9 = confirmed by somebody else in real use · 10 = proven in production. Nothing here can score
above 8.

| Criterion | Before | After | Evidence | What still limits it |
|---|---|---|---|---|
| Functional correctness | 5 | 8 | C103-01, 02 and 04 reproduced and tested | Synthetic data only |
| Visual quality | 7 | 7 | Print layout better; screens as in C.10.1 | Site tabs take five rows on a phone (B48) |
| Ease of use | 6 | 7 | The first answer is the right one; a clean visit takes one tap | No test with REAP's own people |
| Engineering credibility | 5 | 7 | Reports and Edge state what is known | Causes and checks not reviewed by REAP (OA-C10-01) |
| Data integrity | 4 | 8 | C103-02, 03 and 05; receipt of C.10.2 | On-screen charts still leave out days without data (B53) |
| Performance | 8 | 8 | §4 | Not measured on a slow connection |
| Accessibility | 7 | 7 | No serious automated finding on the changed screens; the new question takes the focus | No screen-reader review (A20) |
| Security | 8 | 8 | No change to rights; isolation tests pass | No independent penetration test (OA-21) |
| Operational resilience | 5 | 7 | Typed work is protected; contact loss is shown at once | No real phone or gateway (A21, docs/100) |
| Commercial usability | 4 | 6 | A printed report can be handed over | Report approval matrix and SLA are open (OA-C963-01, 03) |

## 6. Known limits, and what I recommend for C.10.3B

1. **B53: charts on the site page** leave out days without data, as the reports did. The completeness figure beside them is right.
2. **B54: two attention lists.** The portfolio counts alarms, low output and gaps; Maintenance also counts overdue work. On the
   same data they name different sites.
3. **B48:** site tabs on a phone.
4. **B55: wording inside reports.** Raw codes ("no_telemetry"), dates as 2026-11-01, notes that begin in lower case. A change of
   approved wording, so it needs REAP's agreement. *(Agreed and done in [C.10.3B](phase-c10.3b-report.md).)*
5. **B49:** say on the Edge page why a health report was not accepted.
6. **B42:** Firefox sometimes does not open its first page in CI. Try the current Playwright in a pull request of its own.
