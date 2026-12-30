# Stage 1: figures that can be defended

**30 December 2026.** Four findings about issued figures, reproduced on `0e8d9c5` and corrected. All data is synthetic. The work is a pull request for review ([#121](https://github.com/chrisjralexis/tropos.systems/pull/121)): nothing was published and no issued report was touched.

What this page is not: the approval of an engineer. The software, the reference cases and the hostile tests were written by AI in separate roles. That finds errors; it does not make a figure right for a customer ([109 §5](../109-independent-assessment-packages.md#5--energy-calculations-and-reports)).

The facility of the examples: 50 kWp, in service, 31 October 2026 in Grenada, 96 quarter hours, import EC$ 1.00, export EC$ 0.40.

| | What the file or the day was | An issued report said on `0e8d9c5` | It says now | Why |
|---|---|---|---|---|
| **F01** | 240 kWh, written as 0.005 a quarter hour with a column *unit: MWh* | generation 0 kWh, losses 220 kWh, 100 % complete | the file is refused: *"unit" says "MWh", not kWh: convert the values first* | Nothing is stored |
| **F02** | a forecast of 96 kWh with a column *forecast: yes* | generation 96 kWh, losses 124 kWh | the file is refused: *this reading is simulated or planned* | Nothing is stored |
| **F03** | the grid charges a battery at night (20 kWh), the sun covers the building (48 kWh), the battery is exported in the evening (16 kWh) | self-consumption 66.7 %, savings EC$ 38.40; self-sufficiency 58.33 % on the page | self-consumption 100 %, savings from solar energy EC$ 48.00, change of the bill EC$ 34.40 | 48 × 1.00; 48 − 20 + 16 × 0.40 |
| **F04** | the only energy of the day at 12:00 (10 kWh generated and used), its export reading missing | savings EC$ 0.00, self-consumption "—" without a reason, "All 1 days in the period were complete" | both "—": *grid export was read for 0 % of the solar energy (needs 95 %)*; the day is not complete | With a measured zero: 100 % and EC$ 10.00 |

The rules, with everything that is still a decision of policy: [53 §2 and §2a](../53-energy-data.md). A report that was prepared before, or whose readings have changed, is not submitted, approved or issued: [53 §4](../53-energy-data.md#4--reports).

## Who did what

| Role | Work | What it changed |
|---|---|---|
| Metering engineer (AI), without sight of the code | 66 cases of solar use with expected values, a proof by trying 488 flow patterns, 20,000 random days. After the second challenge a new rule for comparing the meters, 47 more cases, and simulated healthy and faulty sites | Corrected its own rules three times: a test of single quarter hours would have withheld most healthy days; a limit in proportion to all energy let a third of the solar energy disappear at a hotel; one faulty night took the whole month. Found that charging from the grid in weak morning sun was subtracted from the solar energy (78.3 % instead of 99.8 %) |
| Tester (AI), before any correction and without reading the calculation | 554 hostile tests through the real interfaces; 299 failed on `0e8d9c5`. Then a second round against the first correction: 173 tests, 68 failed, [25 findings](#the-second-challenge) | Showed that approved revisions of the earlier version could still be issued, that the readings could change between approval and issue, and that a gap in the *generation* also gave EC$ 0.00 |
| Developer (AI) | The corrections, their tests, the comparison of database and program | |

## What shows it

| Claim | Evidence |
|---|---|
| The four findings and their variants | `services/core-api/test/s1-challenge-*.test.ts` (554), `s1-second-*.test.ts` (173), `s1-units-and-forecasts`, `s1-issuance` |
| The rule against expected values of somebody else | `packages/shared/test/s1-solar-use.test.ts` with its `fixtures`: 113 cases. And 24,000 figures of 4,800 random periods with faults, gaps and batteries, compared once with that reviewer's own program: no difference left. The comparison had found one ("Infinity %" where nothing could be compared), which is now a test |
| One rule on the page, in the portfolio, the indicators, reports and for the assistant | `s1-solar-parity.test.ts`: the sums of the database and of the program, day by day, over random readings: nine cases in six zones, clocks that change, a battery that comes or goes |
| Every number of an issued document: money, percentages, kilograms and tonnes, dates, source, dash with reason, no amount for people who may not see money | `s1-issuance.test.ts`, read from the stored artifact |
| An outdated revision does not go out, at none of the three steps, also from a schedule; the issued one stays byte for byte | the same |
| No zone matters | 341 tests with the process in UTC, Grenada, Tokyo and New York, each against a PostgreSQL 16 with each of the four as its default (16 pairs, the effective zones recorded): 0 failed, and the 308 values that the hostile tests write down are the same in all pairs, except for the random part of a report number |
| Read on a telephone, on paper and without colour | Previews of the cases F03 and F04, with the export missing and with a measured zero: no sideways scroll at 320, 390, 768 and 1440 px (at 320 px it was up to 19 px until this work), printed on A4 in shades of grey. A missing figure is "—", *Not available* and its reason; a zero is a number |

## Can the tests fail?

Each correction was undone, and each scale changed, one at a time in a copy that was thrown away. Every copy still compiled (`tsc` clean), so no failure below is a failure to build. The unchanged copy: 935 passed, 0 failed, before and after.

| Defect put in | Tests that fail | The reason they give |
|---|---|---|
| F01: the unit column is ignored | 91 of 935 | 0.24 kWh stored where 240 were produced |
| F01: `generation_mwh` is taken as kWh | 43 of 935 | the same |
| F02: `forecast: yes` is ignored | 78 of 935 | 96 forecast values held as readings |
| F03: every export is solar energy, whatever the battery did | 32 of 935 | the reference case gives no 100 %; page, portfolio and report disagree |
| F04: coverage counts rows, not energy | 46 of 935 | EC$ 0.00 is shown and issued |
| F04: a missing export counts as zero | 37 of 935 | 100 % self-consumption without an export reading |
| F04: a day is complete although a meter was silent | 2 of 935 | "1 of 1 days were complete" |
| An outdated revision goes out | 12 of 935 | 200 instead of 409 at each of the three steps |
| The method of a revision is not compared | 1 of 935 | 200 instead of 409 |
| Printed percentages halved | 28 of 935 | 32.5 % where 65.0 % was worked out by hand |
| Kilograms ÷ 100 instead of ÷ 1,000, table | 2 of 935 | 6.09 t where 0.61 t was worked out |
| The same in the tile and the sentence | 2 of 935 | the same |
| The new amount is not hidden from people without a right to money | 2 of 935 | the amount stands in the restricted document |
| The database adds up by another rule than the program | 4 of 935 | 184.8 against 191.5 kWh |

On `0e8d9c5` halving the percentages, and dividing by 100, failed none of the 325 tests in the 31 files that touch reports: nothing read the numbers of an issued document.

**Again on the corrected version, after the second challenge.** The same defects and five new ones, against 1,161 tests: the unchanged copy passes all of them, before the first change and after the last.

| Defect put in | Tests that fail | The reason they give |
|---|---|---|
| F01: the unit column; the heading | 91; 44 | 0.24 kWh stored where 240 were produced |
| F02: `forecast: yes` | 82 | forecast values held as readings |
| F03: the battery is not looked at | 44 | the reference case gives no 100 % |
| F04: rows instead of energy; a missing export as zero; a silent meter in a complete day | 56; 36; 2 | a zero in place of an unknown amount |
| **New:** the meters are never found to contradict each other | 6 | self-consumption 100 %, in truth 66.67 % |
| **New:** the limit is a share of all energy, as in the first correction | 44 | the hotel of finding 1 |
| **New:** a generation meter that is dead and reads 0 | 19 | a share of 0 kWh where the building bought less than it used |
| **New:** a battery counts for the whole month, whatever its dates | 11 | no 65 % for October because of a battery of November |
| **New:** that nothing confirms a figure is not said | 26 | the remark is missing |
| An outdated revision goes out; the method is not compared | 25; 1 | 200 instead of 409 |
| Printed percentages halved | 61 | 48.1 % where 96.2 % belongs |
| Kilograms ÷ 100, in the table; in the tile and the sentence | 2; 2 | 6.09 t instead of 0.61 t |
| The second amount is not hidden | 20 | the amount stands in the restricted document |
| The database adds up by another rule than the program | 7 | the two sums of a day differ |

## The second challenge

The tester attacked the first correction (`9d081c9`) once more. 25 findings, all reproduced:

| | Finding | What happened to it |
|---|---|---|
| 1, 6 | **High.** A battery nobody recorded, or a dead export meter, at a building with a large load or a very small plant: a third of the solar energy was wrong and no remark said so | **Corrected.** The meters are compared in proportion to the solar energy ([53 §2a](../53-energy-data.md#do-the-meters-agree)) |
| 2 | **High.** The generation was not read while the export counted 18 kWh: 100 % shown | **Corrected.** What the other meters show in a gap counts, by day and by night |
| 3, 4 | **High.** A report made while its month was running went out after the month had ended, or after a new tariff | **Corrected.** The revision keeps the figures of the days that were over, and is compared by its figures. After the end of the period it has to be regenerated |
| 5, 21 | **High.** A battery installed in November took October's figures; one installed within the month took all of it | **Corrected.** Each day by its own rule |
| 7 | A partial amount entered the sum of a portfolio | **Corrected.** Left out, and the sum says how many facilities it has |
| 8 | A maintenance report is refused after a new tariff | **Stays.** Its document does print the tariffs, and its CSV the savings: a test shows it |
| 9, 19, 24 | 26 harmless files were refused; a comment "Estimated repair cost" made a reading an estimate; German, Spanish and French marks and names of software were not understood | **Corrected**, except headings in languages that nobody listed. An unknown heading is named in the result of the import, not guessed |
| 10 | The efficiency of a battery counted rows | **Corrected.** Counted in energy |
| 11 | A portfolio of 60 facilities over 400 days takes 12 to 15 seconds | **Open**, see below |
| 12 | A tariff has no date. A report of October that is regenerated after a new tariff uses the new one | **Open**, for the backlog. The refusal now says so: *A tariff has no date in Tropos* |
| 13, 14, 17, 18 | No reason where nothing was read; the assistant kept a remark to itself; two roundings of one number; the last digit depended on the order of the rows | **Corrected** |
| 15, 16 | The gate looked at times of arrival: false refusals, and one way around it | **Corrected.** It compares the figures |
| 20 | Without a consumption meter nothing can be checked, and nothing said so | **Corrected.** Said beside each figure |
| 22 | A plant whose generation is read before the inverter had no figure at all | **Corrected.** Shown up to 5 %, with the difference and its likely cause |
| 23 | A maintenance report approved with an open work order went out as "Open" after it was completed | **Corrected.** Work orders, alarms and findings of the document are compared as well |
| 25 | Amounts of tariffs in the audit log were visible to people who may not see money | **Corrected.** Older than Stage 1 |

A test of the first round then found what the new rule had lost: a generation meter that is dead and reads 0 gave "EC$ 0.00". The metering role added it, with twelve cases.

**What the comparison costs healthy sites** (simulated, meters of 1 % and 2 %, 75 months each): from 5 kWp 0 to 9 % of the months get no figure; the first correction refused up to 57 %. At 1.5 kWp with 0.1 kWh steps and a small load it is 41 to 43 %, because such a meter reads weak sun as nothing. These rates come from a model and not from sites.

## Earlier findings, looked at again

| | State on `0e8d9c5` |
|---|---|
| C.11I F01 (labels *quality*, *source*), F02 (overlapping alarms), F03 (availability without a source), F04, F05, F15 (time zones) | **Fixed, confirmed.** Their tests pass before and after, in all 16 pairs of zones. A word was heard, but not a unit and not a yes: that gap is F01 and F02 of this page |
| C.11I F16 (cards of a depot at 320 px) | **Fixed**, not affected |
| C.11I F09 (emission factor under verification), F11 (large files) | **Open**, unchanged. The report keeps its warning beside the emissions |
| C.11H (hours and quarters, registers, blank and zero, equipment) | **Fixed, confirmed** by their tests. The rule "more exported than generated" is part of the new policy |
| Expected generation weighs every daylight quarter hour the same: gaps at noon make a healthy plant look weak | **Open**, a question of method for the engineer |

## What was changed in older tests, and why

| Test | Change |
|---|---|
| `c9-kpi-reference` "withheld when export is missing" | Missing at night no longer withholds the figure, missing by day does. The metering engineer's case F04-03 says the same |
| `c9-kpi-reference` "two meters that differ a little", `energy-services`, `c103b-report-words` | Their invented readings contradicted themselves (for example 6 kWh in, 5 kWh out). One value of the input was corrected, not the expectation |
| `domain`, `c9-kpi-reference` | They tested formulas that are gone (`selfConsumption`, `estimatedSavingsMinor`); the same values are now asked of the policy |
| `c961`, `c962`, `c103b`, `phase2-energy`, `c10-intelligence-eval`, `portfolio-attention` | New names, sentences and versions |

## New sentences in reports

The words of reports were approved by REAP's owner on 22 December 2026. New or changed since: "Readings received" (was "Data completeness"), "Estimated savings from solar energy" (was "Estimated energy savings"), "Estimated change of the bill, solar and battery", the table "What the figures rest on", every sentence that begins with "Not shown:" for the savings and the self-consumption, "Covers … What is missing is not in this figure", "Alarms by severity: not known". They wait for approval (OA-S1-02).

## What remains

- **A file that says nothing about its unit and holds MWh cannot be recognised.** The check of the file shows its total; somebody has to compare it.
- **For a battery that the sun charges there is no self-consumption and no saving from solar energy**, only the change of the bill. It is the most common battery. A rule that shows a number would have to assume where the stored energy came from.
- **What no comparison of meters finds** is listed in [53 §2a](../53-energy-data.md#do-the-meters-agree): above all consumption that a portal has calculated, and an export meter that counts too little where consumption is not read.
- **Tariffs have no date**, and a new facility begins with EC$ 1.00 and 0.40, marked as placeholders until somebody confirms them.
- **A long portfolio is slow.** 60 facilities on PostgreSQL 16, one request: 1.3 s for a month and 15.5 s for 400 days, while other tests ran on the same machine; one facility 0.03 and 0.4 s. On `0e8d9c5` it was about 0.5 and 5 s. The days could be kept when readings arrive; they are now a table of their own that everything is decided from.
- **The limits are policy**, tried on synthetic days only (OA-S1-01).
- Files imported before this version can be checked again, not automatically ([53 §2](../53-energy-data.md)).
- Reports issued before this version stay as they are. Which of them are concerned: every one of a facility with a battery, and every one whose period had missing export readings.
