# Energy reference cases (C.11A)

**SYNTHETIC.** Each case is a facility of 100 kWp, one or more files, and the answer worked out **by hand**. The expected numbers were written before the software was asked, and no function of Tropos took part in them. Anybody can check them with a pocket calculator.

`services/core-api/test/c11a-energy-reference.test.ts` imports every file through the API, on PGlite and on PostgreSQL 16, and asks for the same figure in five places: page, chart, list of facilities, indicators and report. **All five must give the number of this table.** A case is never changed to fit an answer: if one differs, either the software is wrong or the arithmetic is, and the change says which.

| Case | What it is | By hand |
|---|---|---|
| `complete-day` | A day with every reading | 96 × 0.25 = 24 kWh; 96 of 96 readings |
| `valid-zero` | A day on which the plant gave nothing, and said so | 96 × 0 = 0 kWh, which is not "unknown" |
| `missing-intervals` | One hour at noon is not in the file | (96 − 4) × 0.25 = 23 kWh; 92 / 96 = 0.958333 |
| `blank-cells` | The same hour is in the file, with blank cells: the same answer | (96 − 4) × 0.25 = 23 kWh; 92 / 96 |
| `nights-missing` | A portal that writes no rows between 18:00 and 06:00 | 48 × 0.5 = 24 kWh; 48 / 96 = 0.5; 48 / 48 by day = 1 |
| `suspect` | Two readings, 1 and 2 kWh; the second is marked as doubtful in the database | 1 + (2, not counted) = 1 kWh |
| `suspect-one-channel` | Generation is doubtful, consumption beside it came from a good file | generation: unknown; consumption: 3 kWh |
| `hourly` | One hour of 4 kWh | 4 ÷ 4 = 1 kWh in each quarter; 4 × 1 = 4 kWh, worked out and not reported |
| `repeated-and-overlapping` | A file, the same again, and one that overlaps | 1 + 2 + 3 = 6 kWh; the second file changes 0 of 2; the third writes 1 and leaves 1 |
| `decimal-comma` | "1,5" can be one and a half or fifteen hundred | refused: nothing is stored |
| `late-correction` | A later file corrects one reading | (1 → 5) + 2 = 7 kWh |
| `service-dates` | In service from 2 to 3 August; a reading from the day before, and a late file from the day after | (10, before) + 1 + 2 = 3 kWh; 1 reading outside; 20 kWh after the closing are refused |
| `planned` | A planned facility with one reading of 2 kWh | no date of service: no figure; 1 reading outside |
| `equipment-replaced` | The inverter is exchanged on 2 August; the plant goes on | 5 + 7 = 12 kWh over both inverters |
| `mixed-origin` | Consumption by the hour, then generation by the quarter (H01) | consumption 4 × 1 = 4, worked out; generation 4 × 2 = 8, reported |
| `mixed-origin-reversed` | The same two files the other way round | the same: 4 and 8 kWh |
| `mixed-origin-corrected` | The hourly consumption is corrected from 4 to 6 kWh afterwards | consumption 4 × 1.5 = 6; generation stays 8 |
| `mixed-battery` | Battery and irradiation by the hour beside generation by the quarter | charge 4 × 0.5 = 2; discharge 4 × 0.25 = 1; irradiation 4 × 0.2 = 0.8 |
| `clocks-back` | New York, 1 November 2026: the day has 25 hours | 25 × 4 = 100 readings × 1 kWh = 100 kWh; 100 of 100 |
| `clocks-forward` | New York, 8 March 2026: the day has 23 hours | 23 × 4 = 92 readings × 1 kWh = 92 kWh; 92 of 92 |
| `clocks-back-with-a-gap` | The same day of 25 hours with only 96 readings | 96 × 1 = 96 kWh; 96 / 100 = 0.96: not complete |

In [`cases.json`](cases.json): `zone` (default `America/Grenada`), `inServiceOn` (default 2026-01-01; `null`: planned), `closedOn`, `from` and `to` (default 1 to 2 August 2026, `to` not included), `files` in the order of import with `interval` in minutes, `after`: what is changed in the database afterwards, because no file can carry it. `buckets`: kWh and "complete" of each day with a value.
