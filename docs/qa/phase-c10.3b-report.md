# C.10.3B · Energy, Field and Edge, second part: report

22 December 2026. Synthetic data only. No real equipment, no external AI, no deployment. This page grows with each pull
request of the milestone.

## 1. Reports: an alarm's own dates, and words instead of codes

In 1.0.0-rc.2. The owner asked for the alarm dates to be right before anything is tagged.

**C103B-01, integrity.** A report printed the day an alarm was *raised* beside the word "cleared", and took that day from UTC.
An alarm raised at 21:00 on 6 November in Grenada and cleared on 12 November read "cleared (2026-11-07)": neither fact was
right. It now reads "Raised 6 Nov 2026, cleared 12 Nov 2026", in days at the facility. Found while the wording list for the
owner was made; the error was as old as the report itself. The counts, durations and figures were right.

**B55, wording.** The owner approved the 26 items below on 22 December 2026. The calculations, the CSV files, the API, the
applications and the statements about approval and certification are unchanged. Issued reports are stored and do not change. A
report approved but not issued goes back for review, because the renderer has a new version (2.3).

| # | Before | Now |
|---|---|---|
| 1 | cleared (2026-11-07) | Raised 6 Nov 2026, cleared 12 Nov 2026. Without a clear time: Raised 6 Nov 2026, still open |
| 2 | "minor currency units" beside an amount in dollars | No remark |
| 3 | No plane-of-array irradiance measured on site — not estimated (also where a sensor has gaps) | Not shown: needs measured plane-of-array irradiance for the whole period |
| 4 | Not available: the inputs do not exist | Not available: there was not enough data, and nothing was substituted |
| 5 | Battery cycles "—" without a reason | Not shown: no battery data was received. Or: battery capacity is not recorded |
| 6 | (migration 0060) | Removed |
| 7, 8 | no_telemetry, not_connected, pending_authorisation, active, error, revoked, simulated | No data connection, Not connected, Waiting for authorisation, Connected, Connection error, Access withdrawn, Simulated |
| 9, 12, 14 | in_progress, work ordered, pv array, major, industrial | In progress, Work order raised, PV array, Major, Industrial |
| 10 | (commissioning_record), (legacy_attested), (legacy_unverified) | (accepted commissioning record), (confirmed later by two people), (date not verified) |
| 11 | pq voltage, pq harmonics, pq flicker | Voltage quality, Harmonics, Flicker |
| 13 | Equipment id in warranty claims | Type, make and model |
| 15, 16 | 2026-11-01, 2026-11, 2026-12-22 04:36 UTC | 1 Nov 2026, Nov 2026, 22 Dec 2026, 04:36 UTC |
| 17 to 26 | Method notes such as "Σ import. covers 47 % of the period; …" | Sentences, in [report-words.ts](../../services/core-api/src/services/report-words.ts) |

**Three places where the approved words did not fit, and what was done:**

- **Item 10.** A few historical facilities have a date that *one* person stated and nobody confirmed. They carry the same code as
  those confirmed by two. For them the report says "single-person attestation", the term it already used.
- **Item 5.** With charge data and no discharge data, either fact can be the missing one. The report then names both.
- **Notes that were not in the list** keep their words, with a capital letter and a full stop.

**Evidence.** Ten new tests. The four that read a finished report failed on the earlier renderer. One checks every indicator with
every note it can have, so that a new code cannot reach a customer unseen. All 15 sample reports were made again by the
running system and hold no stored code and no date like 2026-11-01. Printed length is unchanged (3 and 4 pages).
[Before and after](../screenshots/c103b/report-words.png).

**Left as it is:** the value "0 count" in the Faults row, which was not in the approved list.

## 2. Energy and Edge

After 1.0.0-rc.2. The assessment and the limits are those of [C.10.3A](phase-c10.3a-report.md); nothing new was assessed.

| Id | Who, where | What was wrong | Now | Accepted when |
|---|---|---|---|---|
| C103B-02 | Anybody, a facility's page | **The page went blank** when a facility had consumption and no generation, or the reverse, for a whole hour, day, month or year of the chart. A facility with only a meter could not be opened. The shared type said that both values are always there, so the compiler could not warn | The missing value is "—". The type says that it can be missing | The page opens, and the value received is shown |
| B53 | Asset manager, a facility's chart | A day without data was left out, and the other bars moved together | Every hour, day, month or year of the period keeps its place, shaded "No data"; the table and the spoken label say it too. A day that has not come yet is not missing | 30 places for 30 days, whatever arrived |
| B54 | Asset manager, portfolio and Maintenance | Two lists with one name. The portfolio did not know overdue work; Maintenance did not know low output or data gaps | One rule and one list on both pages, most urgent first. When work orders cannot be loaded, or are not shown to a role, the list says so | Same facilities, same reasons, same order |
| B48 | Anybody, a facility on a phone | The ten sections took five rows | One menu, 44 px high, with all ten. Wider screens keep the links | The first answer is on the first screen |
| B49 | Technician at a gateway | The agent printed `health: false` and nothing else | It adds the reason, for example "It may be an older version: update Tropos Core before gateways" | Each refusal has its own sentence; nothing is forgotten |
| B56 | Developer, the API document | 18 descriptions ended at a comma | Complete. A test finds the next one | Nothing but descriptions differs |

Pictures: [chart](../screenshots/c103b/chart-days-without-data.png) · [portfolio](../screenshots/c103b/portfolio-attention.png) ·
[phone](../screenshots/c103b/phone-site-sections.png).

**API:** one field is added to the maintenance overview (`attention[].severeFindings`), so that the list need not read a sentence.
No route, database, dependency or version change.

**Mistakes of this work, found and corrected before it was offered:** the first list was a table that pushed the reason off a
phone's screen (seen in a picture; a test now measures it), and the portfolio asked for a page size that the API refuses (the
new notice said "could not be loaded", and a journey failed).

**Evidence.** Five browser journeys (the two about the chart failed on the previous page, one of them with a blank page), six unit
tests for the list and the chart, eight for the gateway's reasons. Complete local run: 1,195 Core API tests, every other
workspace, 258 browser journeys, 735 screen visits at seven widths without a finding. Three existing journeys were adapted: they
now name the table they count, and use the menu at phone width. Developer-verified only.

**Not done:** the Edge page in Energy cannot show why a health report was refused. Tropos Core does not keep that, and keeping it
needs a database change. The reason is at the gateway only.
