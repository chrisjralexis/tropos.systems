# 53 · Energy data integrity and CSV import/export (Phase 5)

The rules every energy reading follows, wherever it comes from (ADR-0008). Code:
- `services/core-api/src/modules/energy-import.ts`
- `packages/shared/src/csv.ts` (the reader of every CSV import)
- `packages/shared/src/provenance.ts`
- `services/core-api/src/services/import-columns.ts` (units and marks of a file)
- `packages/shared/src/domain/solar-use.ts` (solar use and savings, §2a)

Tests: `services/core-api/test/energy-import.test.ts`, `s1-units-and-forecasts.test.ts`, `s1-solar-parity.test.ts`, `s1-issuance.test.ts`; `packages/shared/test/s1-solar-use.test.ts`.

## 1 · Principles

| Rule | How it is enforced |
|---|---|
| **Missing is not zero** | Empty cells, gaps, suspect values and meter resets are stored as `NULL` and shown as "—". KPIs say how many intervals they rest on, and they are not computed when coverage is too low. |
| **One rule for every figure** | Page, chart, list, indicators, reports and the assistant take the same readings: a channel counts when it is neither missing nor suspect, and was read while the facility was in service (`services/core-api/src/services/energy-basis.ts`, since C.11A). A new figure uses these expressions and never its own |
| **Outside the time of operation** | Readings from before the first or after the last day are kept and exported (`in_service` = no), and are in no figure, bar or report. The page says how many there are |
| **A day is not always 96 intervals** | 92 or 100 when clocks change (`expectedIntervals`) |
| **Every value has a source** | Each interval carries:<ul><li>`source`: measured / reported / calculated / estimated</li><li>`quality`</li><li>`provider`</li></ul> |
| **Each channel has its own source** | `source`, `quality` and `provider` are those of the row. A channel that came from elsewhere has its own entry in `channel_provenance`. Imports and connectors decide precedence **for each channel** and never touch the origin of another (`mergeInterval`, since C.11A) |
| **Never negative** | Import and export, charge and discharge are channels of their own, each from 0 up. A file with a negative value is refused; a connector stores such a reading, or one above twice what the array can give, as `suspect` without a number; the database refuses it from every door (migration 0099, stage 5) |
| **A part says that it is one** | A sum over some of the days, and what is worked out from it (yield, deviation, losses, avoided emissions), carries which quarter hours it covers. Of a day of which only the night was read nothing is known: "—" and not 0 (stage 5) |
| **No invented resolution** | Hourly data split into 15-minute rows is marked `calculated`, never `measured` or `reported`. The same for the hourly values of a manufacturer's connection (since C.11A) |
| **Live data wins** | Intervals written by a live connector (`measured`) are never overwritten by an import. They are counted in the result as `keptMeasured`. |
| **Corrections are visible** | An import that changes an earlier one counts each replaced interval as `corrected` and writes an audit entry with the file's SHA-256. If a report was prepared for that time, the people who prepare reports see that its readings have changed since; the issued document stays what was issued. |
| **Read-only** | No import, export or connector can change equipment settings (`ENERGY_CONTROL_ENABLED = false`). |

## 1a · Readings from before the rule "never negative"

Migration 0099 refuses every new amount below zero. It is `NOT VALID`: rows that were there before are left exactly as they are, and applying it needs no long lock. Figures leave such a value out or refuse to judge the days; nothing repairs it by itself. Values that are "not a number" pass the rule of the database, so the check looks for them as well.

**Who.** A qualified engineer reads, and a second person agrees. Both have accounts in Tropos. The commands run with the login that owns the tables, on a computer that may reach the database, with the address in `DATABASE_URL` (or `--database-url-file`), never on the command line. A login that sees only some rows is refused, because "nothing found" would then mean nothing.

1. **Look.** `npm run db:energy-preflight`, before a production migration and again after it. It only reads (a `READ ONLY` transaction) and names for each organisation, facility and channel how many intervals, from when to when, and from which source; no value of a reading. Exit 0: clean. 1: something to review. 2: it could not be run. Findings do not prevent the migration.
2. **Find the reason.** Compare the days with the export (§3), the kept file or the portal: a reversed counter, import and export in one column, a register that began again. A copy of the database is needed before anything is corrected.
3. **Decide, for each facility and time.** `npm run db:energy-mark-suspect -- --site esite_… --from 2026-03-01T04:00:00Z --to 2026-03-02T04:00:00Z --by usr_… --approved-by usr_… --reason "…"` says how many intervals it would mark and changes nothing. With `--expect <that number> --confirm` it takes away only the impossible value and marks its channel `suspect`; the other channels stay. **The whole row as it was** goes into the audit log in the same transaction (`energy.reading.marked_suspect`: reason, both people, original). If the number has changed meanwhile, nothing happens.
4. **Bring the right values, if there are any,** as a corrected file (§2). Never turn the sign around in the database: whether −1.5 was meant as 1.5 or belongs to another channel is a statement about the meter.
5. **Validate.** Only when the check is clean: `npm run db:energy-validate -- --by usr_… --approved-by usr_… --confirm VALIDATE`. It runs the check once more in the same transaction and refuses if anything is left. It changes no reading, and reading and writing go on meanwhile. The audit log has `energy.rule.validated`. It is no part of a migration on purpose.

Issued reports are not touched. A draft whose figures change is refused as always (§4). What a developer may not do: a migration that corrects or deletes readings. Tests: `services/core-api/test/energy-history.test.ts`.

## 2 · Import: `POST /v1/energy/sites/{id}/import`

Requires `energy.write` on the site. The body is `text/csv`, at most 100 000 rows; split larger files.

| Query | Values | Meaning |
|---|---|---|
| `interval` | `15` (default) or `60` | The interval length of the rows in the file |
| `mode` | `interval` (default) or `cumulative` | `interval`: energy in each interval. `cumulative`: register readings, differenced row to row |
| `dryRun` | `1` | Validate and return the report without writing anything |

**Columns.** The file needs `timestamp` and one or more of:
- `generation_kwh`
- `consumption_kwh`
- `grid_import_kwh`
- `grid_export_kwh`
- `battery_charge_kwh`
- `battery_discharge_kwh`
- `poa_irradiation_kwh_m2`

**Units (stage 1).** A file holds kWh, irradiation in kWh/m². What says otherwise is refused with what to do, and nothing is converted:
- the heading: `Generation (MWh)`, `generation_wh`. The same channel in another unit beside a heading that says kWh is an extra column and is listed as ignored;
- a column *Unit*, *Units*, *Unit of measure* or `generation_unit`: every filled cell must say kWh;
- a line of units under the heading, a *Multiplier* or *Scale* other than 1, a unit such as MWh in any other column;
- kW is refused as well: it is power, and Tropos does not turn power into energy;
- kWh/m² is the unit of the irradiation and of nothing else (stage 5).

No unit is ever concluded from the size of a value. **What remains:** a file that says nothing about its unit and holds MWh cannot be recognised. The check of the file shows the total before anything is stored: compare it with the portal.

Two columns for one channel are refused, and unknown columns are reported (`ignoredColumns`, also in the audit entry of the import). Two columns for the time, the irradiation or, in an export of Tropos, the quality are refused too.

**Rows and quotes (C.10.8A).** One reader serves this import, the fleet import and the submissions of Transition:
- A row with more cells than the header is refused, also when the last one is empty: `08:00,1,5,` is a decimal comma as often as a comma too many.
- A row may end early. Spreadsheets leave out empty cells at the end of a line; what is not there is missing. The report says so (`short_rows`) when it concerns a column of energy.
- A last line that ends early and without a line break is refused: the file was cut off.
- A quotation mark inside a cell, text after a closing one, or one that is never closed stops the reading at that line. Write `"a, ""b"" c"`.

**Timestamps.**
- Use ISO 8601 with an offset, or local time as `2026-11-01 08:00`. Local time is read in the site's IANA time zone (Grenada: `America/Grenada`, UTC−4, no DST).
- Each row must start on an interval boundary. Out-of-order rows are accepted.
- Where the clocks change: the hour that comes twice needs its times with an offset; an hour that does not exist is refused.

**Refused, with line and reason (C.10.8).** Nothing is written while one remains, and nothing is repaired by a guess:

| | Why it is not guessed |
|---|---|
| A comma that can be read in two ways: `1,5`, `12,345` | One and a half for half of the world. It used to be stored as 15 |
| A day or an hour that does not exist: 31 February, 25:00 | It used to become 3 March |
| A time in the future | One such row made a facility look current for years |
| Generation above twice the installed DC power for the interval | The usual reason is Wh written as kWh. If the capacity in Tropos is wrong, correct that first |
| A misaligned or repeated time, a negative value, a text | The message names the other line |
| A time with a fraction of a second, or an offset that no clock has (`-04:60`, `+15:00`) | The interval would move without a word |
| A local time in the hour that comes twice, without its offset | Two instants, one hour apart |
| A value that the database cannot hold | The unit is wrong |
| A reading that its file calls simulated, synthetic, a test, a forecast, a budget or planned: as a word in any column, in the heading of the values, or as yes, true, 1 or ✓ in a column such as *Forecast* | It would come back as a real one. Before stage 1 a column *forecast: yes* was only listed as ignored, and 96 kWh of a forecast were reported as generation |
| A word for the quality of a reading that Tropos does not know (`Quality: B7`) | It may mean that the reading is doubtful. The message says what to write instead |

The report lists the first 200 problems and counts all (`errorCount`).

A header without data, and a register file without two consecutive readings, hold nothing to import and are refused too (422).

**Said before the import, not refused (`warnings`):**
- `short_rows`: rows that end before a column of energy.
- `marked_readings` (C.11I): how many rows the file itself marks as estimated, calculated or doubtful. The first two keep that mark in every figure and in the report; the value of a doubtful one is not taken over. Tropos reads this from a column such as *Quality*, *Source* or *Estimated: yes*, or from such a word in another column. A source that only names a place (`portal A`) is an ignored column.
- `no_values`: no cell of the file is filled. It would record only that readings are missing.
- `interval_gaps` (interval files): how many timestamps are absent between the first and the last row, whole days among them, and the longest gap. Gaps that are all overnight are described as such. Nothing is inserted, and an absent timestamp is neither zero nor a failure of the facility. Tropos may already hold readings for those times. What is missing before the first or after the last row cannot be known from the file.
- `empties_readings` (check only): readings of an earlier file that this one would remove, because their cell is empty while the rest of the row is filled. A row without any value removes nothing.
- `register_gaps`: a gap between register readings. How much was generated in it is known, when is not, so no day contains it.
- `before_service`: days before the facility's date of service. They are kept; no figure contains them.
- `not_in_service`: the facility has no date of service and counts as planned. The readings are kept; no figure and no report contains them.

The report also gives the first and the last interval on the facility's own clock and how many days are complete (all expected intervals on that local day; usually 96, or 92/100 for a one-hour daylight-saving change).

**A source without readings at night.** Many portals write no rows after sunset. Data completeness is then about 50 %, which is true: energy used and bought at night is not in the figures. Generation is not affected. The page and the report say "none at night" instead of leaving a figure that looks like a fault. If consumption matters, export the whole day.

**Hours and quarters.** The hourly value is rounded once, to the precision of the database (four decimals of a kWh, five of a kWh/m²), and then divided. The four quarters add up to it and differ by at most one unit. Register readings are rounded before they are subtracted, so the intervals of a period add up to its last reading minus its first. Before C.11H each quarter was rounded on its own, and an hour could change by up to 0.0002 kWh. Stored readings were not rewritten: importing such a file again corrects them, and counts them as corrected.

**Cumulative registers.** A register that decreases is treated as a reset or a meter replacement. That interval is stored as missing, and `report.resets` counts it.

**Provenance on write:**

| Rows | Stored as | Provider |
|---|---|---|
| 15-minute rows | `reported` | `csv_import` |
| Hourly rows | Four `calculated` quarters that add up to the hourly value | `csv_import` |
| A row that its file marks, or of an export of Tropos | `estimated` or `calculated` when one of its values was; otherwise `reported` | `csv_import` |

The response holds the validation report, plus the counts `written`, `corrected`, `unchanged` and `keptMeasured`. An interval that is already there exactly so is left alone: the same file twice, or months that overlap, change nothing.

**A facility whose latest reading came with a file** (`dataByFile` in the answers of `/v1/energy/sites`) has no connection that could say what happens now. The pages say up to when there are readings and ask for the next file; the days after the last file are not counted as a gap. Overdue work and low output come before that.

**Files that were imported before stage 1.** Until then a column *unit* or *forecast* was listed as ignored and the values were taken as kWh readings. What the file said is not stored, so Tropos cannot tell today which imports were concerned. To find out:
1. List the imports: every one has an audit entry `energy.import.csv` with its date, the facility, the number of intervals and the SHA-256 of the file (Administration → audit log, or `GET /v1/audit-events`).
2. Take the original file, compare its SHA-256 with the entry, and check it again with `dryRun=1` or "Check the file". A check writes nothing. If the file is refused for its unit or its forecast, the readings of that import are wrong.
3. Import a corrected export of the same period. It replaces the earlier values of the same columns and counts them as `corrected`. An empty cell in a filled row removes a value: that is how a forecast is taken out when no reading exists.
4. Reports of that period that are not issued yet are stopped until they are regenerated (§4). For issued ones, start a corrected revision and say why; the issued document stays as it was.

If the original file no longer exists, compare the totals of the period with the utility's bill or the portal, and say in the correction that the origin of the earlier values could not be shown. Do not write that they were checked.

## 2a · Solar energy used on site, and what it is worth (stage 1, `tropos.energy.v2`)

Until `tropos.energy.v1` the solar energy used on site was generation minus export. With a battery that is wrong: what the grid put into it at night leaves the site in the evening and was counted as solar export. In a day in which every kWh of the sun was used on site, a report said 66.7 %. The same rule, by rows, called savings "EC$ 0.00" when one missing export reading hid the only energy of the day.

The rule is now one function, `solarUse()` in `packages/shared/src/domain/solar-use.ts`. The quarter hours are added up for each day, for the page and the portfolio in the database, for the indicators, the reports and the assistant in the program; a test compares the two over random readings. Everything after that is decided in that one function. **A figure is shown when the meters prove it, otherwise "—" with the reason.**

| Figure | Is | Is not known when |
|---|---|---|
| Self-consumption (`self_consumption`) | the share of the generation that the building used directly | solar energy also charged the battery, or was exported in the same quarter hours as the battery (each above 1 % of it); the battery or the export was not read; readings contradict each other; no more was generated than the counting steps of a meter make up |
| Solar share of the consumption (`selfSufficiency` in the API) | the share of the consumption that the generation of the period supplied. What a battery gave from the grid, or from before the period, is not solar | as above, or consumption or import are missing |
| Savings from solar energy (`estimated_savings`) | that energy × import tariff + solar energy exported × export credit. The tariffs count as placeholders until somebody confirms them on the page of the facility ("Edit site details"), and again after each change; there is one pair of rates for every period, with the days on which they hold (§4c) | as above |
| Change of the bill, solar and battery (`system_savings`), only with a battery | (generation + discharge − charge − export) × import tariff + export × export credit, and consumption − import where one of the first four was not read. The two are the same energy, but the second is a small difference of two large readings: with meters of class 1 at a large consumer it was off by 16 %, up to 57 %. It needs no answer to the question where the energy in the battery came from, and is negative when the bill went up | more than 5 % of the energy that makes it up could be missing |
| Efficiency of the battery (`battery_round_trip`) | discharge ÷ charge | more than 5 % of the energy into it, or out of it, could be missing; fewer than 7 days |

The two amounts are different and are never added. In the day above they are EC$ 48.00 and EC$ 34.40.

**Coverage is counted in energy, not in rows.** Four things that used to be one number:

| | Counted | Used |
|---|---|---|
| Readings received (`data_completeness`) | rows that arrived ÷ rows expected | shown; says nothing about the meters in them |
| Usable readings of a channel | readings ÷ quarter hours, for each channel | consumption: 95 % for the share |
| Quarter hours with every reading that is needed | pairs ÷ quarter hours | shown |
| Solar energy that has those readings beside it | kWh ÷ kWh | 95 % for self-consumption and savings |

A missing reading counts by the most that it can hide, by the other meters: an export reading missing at night hides nothing, and one charging quarter hour of four hides a quarter of the charge. Generation missing by day: from 95 % a figure stands with a note, the percentage down to 90 % and the money above 50 % as a **partial** figure (`partial`), because money can only be too low, and a percentage can be wrong both ways. A partial figure names what it covers, and is not to be scaled, compared with another period or added to a year without that. Where the other meters show that energy was generated in the gap, by day or by night, that energy counts and not the number of rows. It is never filled in.

**A battery that comes or goes.** Each day follows its own rule, with a battery from the day of its installation in the register to the day before it was taken out, and on every day on which one was read. Where the days with the battery cannot be told, the others stand alone as a partial figure. Without a date a battery counts for the whole period: enter the date.

### Do the meters agree?

There are two routes to the solar energy used on site: generation − export − charge, and consumption − import − discharge. The figure uses the first, and the second checks it, in sunlight and in proportion to the **solar energy**. (Until the second challenge the limit was a share of all energy: at a hotel with a large load a third of the solar energy could disappear without a word.) A consumption meter that shows 1 % too much does so day and night, so the nights are the reference. A battery that nobody recorded takes at night what it gives by day, and has the opposite sign.

| The other meters | Shown |
|---|---|
| contradict the figure: on days that hold more than 5 % of the solar energy, over the period, or because energy was exported with neither sun nor battery | "—" and the reason |
| contradict it on single days | the figure without these days, and how many there are |
| differ by more than 3 % | the figure, and by how much. Generation that is read before the inverter looks like this |
| are too coarse for the size of the plant | the figure, and how much could be missing without being noticed |
| were not read, as in most installations without a consumption meter | the figure, and that nothing confirms it |

These remarks are part of the figure: they stand beside it on the page, in the report and in its CSV, and as numbers in `solarEvidence.comparison`. A sum over facilities says for how many of them nothing confirms the solar energy. Most figures of a hotel or a factory carry one.

| Limit | Why |
|---|---|
| 5 % of the solar energy may stay unexplained | at most 5 points in the figure; the same 95 % as elsewhere; above the usual loss of an inverter |
| 2 % of the energy through the large meters, 3 % without usable nights | two meters of class 1 that are compared; more is allowed at low load |
| 8 counting steps a day (0.1 or 0.01 kWh) | rounding of three or four meters over the daylight |
| these three are doubled for a single day, and grow by 1/n for n days | one day proves less than a month |
| 25 % of the consumption in sunlight, for a night to be a reference | a small night cannot show an error of 2 % |
| 1 % export with neither sun nor battery | clocks that differ at dusk |
| 1 kWh or 5 % of a day, 2 % of the period, for export above its sources | as before |
| 1 kWh for each kWp and day | what a working plant makes on a dull day: decides only whether "nothing was generated" is called confirmed |

**The limits are policy, not a standard**, chosen by reasoning and tried on synthetic sites (`packages/shared/test/fixtures/solar-use-cases*.json`: 113 cases with expected values by a reviewer who did not see the code; 24,000 random figures compared with that reviewer's own program). A qualified engineer has to confirm them before a customer relies on them ([109 §5](109-independent-assessment-packages.md#5--energy-calculations-and-reports)):
- the table above, and the 95 %, 90 %, 50 % and 1 %. They fit meters of class 1; the meters and transformers that are used here have to be named;
- that a meter errs alike by day and by night;
- that a figure is shown at all where 25 to 40 % of the solar energy could be missing unnoticed, as at hotels. A cap would take it from healthy hotels;
- that no percentage is shown for the most common battery, charged by the sun and used in the evening. Counting the energy it gives back as solar would assume that nothing from before was in it: in synthetic days that was up to 14.5 points too high.

**What no comparison finds:** consumption that a portal calculates from the other meters (it always agrees: ask for the meter when a source is connected); an export meter that counts too little where consumption is not read; meters that offset import against export within a quarter hour, or whose phases are not added up; a battery that nobody recorded and that charges and sells while the sun shines; faults of up to 5 % of the solar energy.

## 3 · Export: `GET /v1/energy/sites/{id}/intervals.csv`

Requires `energy.read`. It returns one row per interval, with UTC start, every metric, `source`, `quality`,
`provider`, `channel_provenance` and `in_service`. Missing values are empty cells, never zero. The export can be imported again
for 15-minute data (since C.10.8): gaps stay gaps, missing and doubtful values (including irradiation) become gaps, simulated ones are refused.
A channel with its own entry in `channel_provenance` is judged by that entry, not by the row.

## 4 · Reports

Client reports (`/v1/energy/sites/{id}/report`):
- state each KPI's provenance and data basis;
- call the basis (`dataBasis`) `measured` only when a meter or device delivered every reading. Readings of a file or of a manufacturer's portal are `reported`, also when they are only a part (since C.10.9; until then both were called measured);
- return `x-report-sha256` (the digest of the CSV form).

**Nothing goes to a customer that its evidence no longer supports (stage 1).** Before a controlled report is submitted, approved and issued, Core compares it with what it holds now; drafts of a schedule go the same way. It is refused with 409, and says what is different, when
- it was prepared with an earlier method of calculation (`methodology`, now `tropos.energy.v2`);
- a figure, a tariff or a day of its period has changed since. The same file once more, or readings of another period, change nothing and do not stop it;
- its period was still running when it was prepared, and readings of a day that was already over have changed.

The way on is in the message: regenerate a draft, return a revision that is in review, withdraw an approved one and start a corrected one. If the readings contradict each other (§2a), the approver has to say in a note what was checked. Issued documents are never compared, changed or taken back by this.

A customer acknowledges or disputes a report against that digest (docs/49 and §5). If the data
changes after review, the acknowledgement is refused.

**How a report reads (renderer 3.2, stage 6A).** It begins with a summary in three parts: what the readings show, what is estimated, what needs review. Every figure in it stands in the tables below. It says whether the tariff was compared with a bill, for how long nothing was
generated, and on which days work was ordered and completed; after a finished repair it asks for the recovery and does not advise to send somebody. Times are on the clock of the facility, with its distance from UTC. A corrected report names the revision that it replaces and what the customer was told;
the edition without amounts of money leaves that message out, because it may name one. A report that was approved in the earlier form and not issued goes back for review. Issued documents stay as they were, byte for byte.

**The first pages and the last seven days (stage 6A).** The list of facilities and the page of one carry `recentLow`: the last seven whole days that were read, when the output check calls them low. The page of a month can say 91 % while the last week gave 65 %.

## 4a · Availability of inverters, and faults (C.11I)

Tropos works out the availability of inverters from their major and critical alarms between 06:00 and 18:00. Alarms of one inverter that overlap are one stop and count once; two inverters that stop together are two.

**Today no connector, gateway or file brings alarms of the equipment into Tropos.** Only the demonstration has them. For every other facility the availability of inverters is therefore not known and stands as "—", however the readings arrive. The number of faults is that of the faults somebody recorded, marked as reported; without any it is "—" too, because nobody looked. The availability of the plant comes from the readings and is not affected. A connector that reads alarms must also record from when to when it did; until then this rule stays (`sitePerformance`, `faultsWatched`).

What counts as an outage, and whether 06:00 to 18:00 is the right measure, is for a qualified engineer to confirm ([109 §5](109-independent-assessment-packages.md#5--energy-calculations-and-reports)).

## 4b · Three definitions that were not written down (stage 5)

- **Expected generation counts quarter hours of daylight.** Capacity × reference daily yield × the days with data, where 48 quarter hours between 06:00 and 18:00 with a generation reading are one day. Eight missing quarter hours at noon make 40 of 48: 33.3 of 40 kWh. A night without readings takes nothing away.
- **The solar share of the consumption does not always need the export.** Without a battery, consumption − import is the solar energy that was used, so the share can be shown while self-consumption cannot.
- **On the day of an exchange the new inverter counts**, not the old one. The capacity of a battery that was exchanged is the average over the days of the period.

These are descriptions of what Tropos does. An engineer has to confirm that they are what a customer should read (OA-S1-01).

## 4c · What an emission factor and a tariff rest on

| | Emission factor of a territory (`packages/shared/src/domain/emissions.ts`) | Tariff of a facility (`energy_sites`, migration 0101) | Price at a charger (`tariff_versions`) | Factor and method of Transition |
|---|---|---|---|---|
| Geography | `territory`; never used for another one | the territory of the facility | the site | the jurisdiction of the decision |
| Value and unit | `gridKgCo2PerKwh`, `unit` | two rates, minor units of the territory's currency for a kWh | minor units with currency, tax rate | value and unit |
| Source, method | `source`, `method`, `vintage` | `tariff_source` | the operator's own decision | `source`, register of methods |
| Years of the data | `dataPeriod` | not applicable | not applicable | in the source |
| In force | `validity`, `effectiveFrom`, `effectiveTo` | `tariff_effective_from`, `tariff_effective_to` | `effective_from`, `effective_to` | `effective_from`, `effective_to` of the decision |
| Confirmed, approved | `status` and `approval` (institution, reference, day) | `tariffs_confirmed`, by whom and when | `created_by`, audit log | decision and confirmation by two people |
| Kept in what was issued | in the snapshot of the report | in the snapshot of the report | the session names its version, which never changes | in the manifest of the release |

- **A factor stands only** with a recorded approval, inside its validity (`factorStands`). Otherwise every report, indicator and answer says that the figure is an estimate and no verified reduction, and no institutional report is official. The factor of Grenada stands for neither: its source calls the validity lapsed, and nobody has approved it for Tropos. No other factor is entered or proposed here.
- **To enter a factor or its approval:** a change of `emissions.ts` as a pull request, with the document of the authority named in it; a new factor gets a new identifier, and the old one stays for the reports that name it.
- **A tariff is confirmed for a period** only when somebody compared both rates with a bill and the period lies within the days that were given (`tariffStanding`). Without days it counts for every period, as before 0101. Another rate forgets source, days and confirmation unless they are given again; the audit log keeps what stood there.
- **An empty field means "not recorded".** Migration 0101 fills nothing in.

## 5 · Maintenance workflow (alarm → work order → customer acknowledgement)

1. An alarm (from a connector, or raised manually) is linked to a corrective work order, either "Raise work order" on the alarm or `alarmId` on `POST /v1/work-orders`.
2. The technician schedules the work, starts it and closes it **with findings**, which are required. Closing clears the linked alarm and returns the device to service.
3. The customer (energy owner) confirms or disputes the completed work once (`POST /v1/work-orders/{id}/customer-acknowledgement`, permission `reports.acknowledge`; the staff who did the work cannot). A dispute needs a reason and alerts REAP. It never alters the technician's record.

Evidence:
- e2e "workflow 6" and "asset manager … runs a work order to closure";
- `test/acknowledgement.test.ts`.

## 6 · What is not claimed

- No vendor connector has been verified against real equipment. See docs/54 and docs/56.
- Emissions figures use the territory's configured factor. The report gives its value, method, source and years, and says when it is not confirmed or its validity is over (renderer 3.2, §4c). They are estimates of avoided emissions, not measured savings. A territory without a factor has no such figure, and the factor of another one is never used (docs/47).
