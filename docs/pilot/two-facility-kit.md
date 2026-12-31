# Two facilities, three months: the kit for the first pilot

> **DRAFT — NOT APPROVED.** Checklists for REAP's people, for two solar facilities whose readings come as CSV files. Nothing here allows a pilot to begin: that needs the owner, counsel, an engineer and an accepted staging system ([108](../108-first-pilot-review-package.md)).
> **Fill the forms in outside this repository, which is public.** No names, addresses, serial numbers, tariffs or signed copies belong here.

Each list says who does it and what counts as done. **Tropos** marks what the software checks by itself; everything else is a person's word. To practise: [two synthetic facilities](../samples/energy/two-facilities/README.md) with figures worked out by hand.

| When | Use |
|---|---|
| Before anything is imported | [1 Facility](#1--the-facility) · [2 Equipment](#2--the-equipment) · [3 Tariff](#3--the-tariff) |
| Every import | [4 Mapping a file](#4--mapping-a-file) · [5 Quality of the readings](#5--quality-of-the-readings) |
| First fourteen days | [6 Against a meter](#6--against-a-reference-meter) |
| When the output is low | [7 Investigation](#7--when-the-output-is-low) · [8 Visit](#8--the-visit) |
| Every month | [9 Report](#9--before-a-report-leaves) |
| At the end | [10 Completion and lessons](#10--completion-and-lessons) |

## 1 · The facility

One form for each. *Energy manager, with the customer.*

- ☐ The permission is signed, by somebody who may ([108 §3](../108-first-pilot-review-package.md#3--permission-to-connect-a-facility))
- ☐ Organisation, and who may see it: with or without amounts of money. **Two facilities of two owners are two organisations**, never two facilities of one
- ☐ Installed power in kWp, from a document and not from memory. A wrong value makes every expectation wrong
- ☐ Time zone, and whether the portal writes local time or UTC
- ☐ In service since, with the document that shows it. One person enters it, another confirms it (**Tropos** refuses the same person)
- ☐ Expected yield in kWh for each kWp and day, with its source. **An engineer confirms it.** Without it there is no statement about low output
- ☐ Anything that explains less output: shading, a limit of the grid operator, planned work

## 2 · The equipment

*Energy manager or technician, on site or from photographs.* One line for each piece.

| Kind | Manufacturer, model | Serial number | Power or capacity | Installed on | Warranty until | Photograph of the plate |
|---|---|---|---|---|---|---|
| Inverter 1 | | | | | | ☐ |
| Meter: generation, consumption, import, export | | | | | | ☐ |
| Battery | | | | | | ☐ |

- ☐ The powers of the strings add up to the installed power of part 1, or somebody wrote down why not
- ☐ Current transformers: ratio, and **which way they count**. Import and export exchanged is the most frequent mistake
- ☐ Equipment that is no longer there is not entered as if it were. An exchange is recorded as an exchange (**Tropos** keeps both, with the day)

## 3 · The tariff

Without a confirmed tariff Tropos shows no savings as confirmed. That is right: leave it so rather than guess. *Customer, then energy manager.*

- ☐ A bill of the last three months was seen, and its date noted
- ☐ Price for each imported kWh **as the customer pays it**, and what it holds: fuel surcharge, taxes, steps
- ☐ Credit for exported kWh, and the contract that says so. No contract: no credit
- ☐ Fixed charges and demand charges are **not** in the price for a kWh
- ☐ Valid from, and when it may change. A new tariff does not change a report that was issued
- ☐ The customer confirmed the figures in writing: date and place of the note

## 4 · Mapping a file

**Tropos converts nothing and guesses nothing.** Whoever prepares the file decides, once for each portal, and writes the decision down. *One person maps, another compares one day by hand.*

| Tropos reads | Its heading | Without it |
|---|---|---|
| Beginning of the interval | `timestamp`: `2026-10-12 08:00` in the local time of the facility, or with an offset `2026-10-12T08:00:00-04:00` | The file is refused |
| Generation | `Generation (kWh)` or `generation_kwh` | No figure of generation |
| Consumption · from the grid · to the grid | `consumption_kwh`, `grid_import_kwh`, `grid_export_kwh` | Own use, savings and export stay unknown, not zero |
| Battery | `battery_charge_kwh`, `battery_discharge_kwh` | What of the generation was used on site stays unknown |
| Irradiation in the plane of the modules | `poa_irradiation`, kWh/m² | No performance ratio |

| The portal writes | Do this | Otherwise |
|---|---|---|
| Semicolons between columns, a comma for decimals | Save with commas between columns and a **point** for decimals | Refused, with the line |
| `12.10.2026` or `10/12/2026` | Write `2026-10-12`. **Ask which number is the month** before the thirteenth of a month | Refused |
| Wh or MWh | Divide or multiply every value, then change the heading. Compare one day with the portal | Refused; and more than the modules can give is refused as well |
| **Power** (kW) | Export the energy instead. An average power is not a reading of energy, even when the arithmetic is easy | Refused, or ignored beside a column in kWh |
| A counter that only grows | Import as `cumulative` | A day of thousands of kWh |
| The end of the interval | Move every time back by one interval. Midnight shows it: generation at 05:45 or 18:15 where there is no sun | Every day is shifted, and the comparison of part 6 fails at the edges |
| One hour in a row | Import with 60 minutes | The values stay marked as calculated |
| Empty cells, `-`, `N/A` | Leave the cell **empty**. Never write 0 | Unknown becomes zero |
| Zeros while the portal had no contact | Ask the portal or the customer. If nobody knows, empty the cells | An outage looks like a night |
| Forecast, budget, "expected" | Take the column out | Refused |
| Several inverters, one column each | Add them up only where **all** have a value; otherwise leave the row empty | A partial sum passes as the whole |

Write down for each portal: name of the export, who made it, which settings, each heading and what it became, the time zone, and the day that was compared by hand.
**This is no description of any manufacturer's export.** When a real one is there, this page is filled in with it, outside the repository, after the owner of the account agreed.

## 5 · Quality of the readings

At each import, before *Import* is pressed. *Whoever imports.*

- ☐ *Check file* first. First and last time are the ones that were expected, in **local** time (**Tropos** shows both)
- ☐ Intervals: 96 for each whole day of 15 minutes. "Days complete" fits the period
- ☐ Every gap that Tropos names has a reason, or is written down as open
- ☐ No generation at night, no noon without generation, no value that repeats for hours
- ☐ *Unchanged*, *corrected* and *new* are what was expected. A correction that nobody expected is looked at before the next step
- ☐ One day compared with the portal by hand, for each new kind of file
- ☐ Generation = own use + export + charging, where all are there. More than 5 % beside it: do not import, ask

## 6 · Against a reference meter

Fourteen days, before the first report. *Engineer.*

1. Export the readings of Tropos for the period; get the daily values of a meter **that did not feed Tropos**.
2. `node scripts/pilot-reconcile.mjs --tropos … --reference … --zone America/Grenada --from <first day> --site … --name … --source "…" --out record.csv`
3. Every day beyond 2 %, and every day without a value, needs a sentence and a name. Twelve of fourteen days within 2 %, and none open: the criterion is met. **People decide on acceptance.**

Too much on one day and as much too little on the next: a time zone or the end of the interval (part 4). The same share too much every day: a transformer ratio or a unit. Whether 2 % is the right measure is a question for the engineer.

## 7 · When the output is low

Tropos says "below the mark" after seven whole days under 90 % of the expected yield. It knows neither the weather nor the cause. *Energy manager.*

1. Is it the readings? Gaps, a new export, a changed clock.
2. Is it the expectation? Installed power, expected yield, a season.
3. Is it the weather? Another facility nearby, a public source. Write down which.
4. Is it known? Planned work, a limit of the grid, alarms.
5. Still open: order a check on site with the finding. **The customer decides whether the service company may see it.**

Write what was excluded, and how. "Dirt" is a guess until somebody has looked.

## 8 · The visit

*Technician, supervisor.* The steps in the application: [first steps](first-steps.md#for-a-technician).

- ☐ Before: permission to enter, protective equipment, second person where REAP's rules ask for one, package downloaded on the telephone
- ☐ On site first: is it safe? **Tropos never says that something is.** Not safe: leave, and write why
- ☐ What was found, with a photograph before anything is changed
- ☐ What was measured, with which instrument, and when it was last calibrated
- ☐ What was done, with a photograph after
- ☐ What was **not** done or not reached
- ☐ *Submit for review*; the telephone says "0 changes waiting to send"
- ☐ The supervisor, who is another person, reads the record against the photographs

"Completed" is not "recovered": Tropos says so only after seven whole days with readings.

## 9 · Before a report leaves

*The second person, who did not prepare it.*

- ☐ The right facility, customer and period; the time zone of the facility
- ☐ How much of the time is known, and which days are not whole. Can the reader see that without asking?
- ☐ Generation compared with the comparison of part 6 or with the portal
- ☐ Each figure has the right name: reported, calculated, estimated. Nothing is called measured that came from a file
- ☐ Savings: the tariff of part 3 is confirmed, or the report says that it is not
- ☐ CO₂: the factor and its source are named and fit the country; otherwise there is no figure
- ☐ Open work and safety findings are in it, also the unpleasant ones
- ☐ No promise, no certificate, no word about another customer
- ☐ Would I sign this for a reader who relies on it? If the work needs a licence: does the person have it?

After the issue: the customer accepts or disputes in Tropos. When readings arrive later, Tropos tells whoever prepares reports; they decide on a new revision and write a word to the customer.

## 10 · Completion and lessons

*Both sides, in the last week. One copy for each facility, outside this repository.*

| | Facility A | Facility B |
|---|---|---|
| Days with whole readings, of all days | | |
| Comparison with the meter: days within 2 %, explained, open | | |
| Reports: issued, accepted, disputed, corrected | | |
| Findings: right, false, noticed by somebody else first | | |
| Visits: ordered, done, and did the output recover? | | |
| Hours of REAP: mapping and import · review · site · questions | | |
| Hours of the customer | | |

- What did the customer do differently because of Tropos? One example, or "nothing".
- Which figure was not believed, and by whom?
- What was looked for and not found?
- What was entered twice, or kept in a spreadsheet beside Tropos?
- What went wrong with the data, and who noticed it?
- What must be true before a third facility?
- Would the customer pay for it, how much, and for which part? Write the answer down as it was given.
- Leaving or going on: [108 §8](../108-first-pilot-review-package.md#8--leaving-the-pilot), D11, D12.

## What was tried

`services/core-api/test/s5-two-facilities.test.ts` runs both synthetic facilities as two customers: figures as worked out by hand, a report each, a service company let in by each. Neither customer opens any of eleven addresses of the other, nor imports, orders or decides there. When one takes the
access of the service company back, its visit ends and the other's goes on. **No real facility, portal or customer took part.**

Three months of both were simulated in Stage 6A, with a fault, a repair, late readings and the end of an access: [what it showed](simulation-outcome.md).
