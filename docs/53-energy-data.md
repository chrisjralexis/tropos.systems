# 53 · Energy data integrity and CSV import/export (Phase 5)

The rules every energy reading follows, wherever it comes from (ADR-0008). Code:
- `services/core-api/src/modules/energy-import.ts`
- `packages/shared/src/csv.ts` (the reader of every CSV import)
- `packages/shared/src/provenance.ts`

Tests: `services/core-api/test/energy-import.test.ts`.

## 1 · Principles

| Rule | How it is enforced |
|---|---|
| **Missing is not zero** | Empty cells, gaps, suspect values and meter resets are stored as `NULL` and shown as "—". KPIs say how many intervals they rest on, and they are not computed when coverage is too low. |
| **One rule for every figure** | Page, chart, list, indicators, reports and the assistant take the same readings: a channel counts when it is neither missing nor suspect, and was read while the facility was in service (`services/core-api/src/services/energy-basis.ts`, since C.11A). A new figure uses these expressions and never its own |
| **Outside the time of operation** | Readings from before the first or after the last day are kept and exported (`in_service` = no), and are in no figure, bar or report. The page says how many there are |
| **A day is not always 96 intervals** | 92 or 100 when clocks change (`expectedIntervals`) |
| **Every value has a source** | Each interval carries:<ul><li>`source`: measured / reported / calculated / estimated</li><li>`quality`</li><li>`provider`</li></ul> |
| **Each channel has its own source** | `source`, `quality` and `provider` are those of the row. A channel that came from elsewhere has its own entry in `channel_provenance`. Imports and connectors decide precedence **for each channel** and never touch the origin of another (`mergeInterval`, since C.11A) |
| **No invented resolution** | Hourly data split into 15-minute rows is marked `calculated`, never `measured` or `reported`. The same for the hourly values of a manufacturer's connection (since C.11A) |
| **Live data wins** | Intervals written by a live connector (`measured`) are never overwritten by an import. They are counted in the result as `keptMeasured`. |
| **Corrections are visible** | An import that changes an earlier one counts each replaced interval as `corrected` and writes an audit entry with the file's SHA-256. If a report was prepared for that time, the people who prepare reports see that its readings have changed since; the issued document stays what was issued. |
| **Read-only** | No import, export or connector can change equipment settings (`ENERGY_CONTROL_ENABLED = false`). |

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

A unit in brackets is understood (`Generation (kWh)`). Another unit is never converted, two columns for one channel are refused, and unknown columns are reported. Two columns for the time, the irradiation or, in an export of Tropos, the quality are refused too.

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
| A reading that its file calls simulated, synthetic, a test, a forecast or planned, in any file and in any column | It would come back as a real one |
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

A customer acknowledges or disputes a report against that digest (docs/49 and §5). If the data
changes after review, the acknowledgement is refused.

## 4a · Availability of inverters, and faults (C.11I)

Tropos works out the availability of inverters from their major and critical alarms between 06:00 and 18:00. Alarms of one inverter that overlap are one stop and count once; two inverters that stop together are two.

**Today no connector, gateway or file brings alarms of the equipment into Tropos.** Only the demonstration has them. For every other facility the availability of inverters is therefore not known and stands as "—", however the readings arrive. The number of faults is that of the faults somebody recorded, marked as reported; without any it is "—" too, because nobody looked. The availability of the plant comes from the readings and is not affected. A connector that reads alarms must also record from when to when it did; until then this rule stays (`sitePerformance`, `faultsWatched`).

What counts as an outage, and whether 06:00 to 18:00 is the right measure, is for a qualified engineer to confirm ([109 §5](109-independent-assessment-packages.md#5--energy-calculations-and-reports)).

## 5 · Maintenance workflow (alarm → work order → customer acknowledgement)

1. An alarm (from a connector, or raised manually) is linked to a corrective work order, either "Raise work order" on the alarm or `alarmId` on `POST /v1/work-orders`.
2. The technician schedules the work, starts it and closes it **with findings**, which are required. Closing clears the linked alarm and returns the device to service.
3. The customer (energy owner) confirms or disputes the completed work once (`POST /v1/work-orders/{id}/customer-acknowledgement`, permission `reports.acknowledge`; the staff who did the work cannot). A dispute needs a reason and alerts REAP. It never alters the technician's record.

Evidence:
- e2e "workflow 6" and "asset manager … runs a work order to closure";
- `test/acknowledgement.test.ts`.

## 6 · What is not claimed

- No vendor connector has been verified against real equipment. See docs/54 and docs/56.
- Emissions figures use the territory's configured factor, with its source and year. They are estimates of avoided emissions, not measured savings, and no factor is invented for territories without one (docs/47).
