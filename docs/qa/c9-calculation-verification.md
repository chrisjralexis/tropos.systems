# C.9.0 calculation verification matrix

Each engineering or financial calculation the products display is listed with:
- its formula;
- a hand-calculated reference case;
- the edge cases checked;
- the automated test that enforces it.

The values in "Hand result" were calculated by hand from the stated inputs before the test was written. They were not copied from the program's output.

**Scope.** This matrix checks that the software computes what its documented formula says, using synthetic inputs. It does **not** validate:
- that the formulas suit a particular plant;
- that the reference yield or emission factor is correct for a territory;
- that a vendor's data is accurate.

Those need the live pilot parallel run ([87](../87-live-energy-pilot-package.md)) and an engineer's sign-off.

## 1. Energy engineering KPIs (`packages/shared/src/domain/kpis.ts`)

**Reference case** (`packages/shared/test/c9-kpi-reference.test.ts`):
- One 10 kWp site in America/Grenada (UTC−4, no daylight saving), over one local day of 96 fifteen-minute intervals.
- **Daylight**, 06:00–18:00 local (48 intervals), per interval: generation 1.0 kWh; plane-of-array irradiation (POA) 0.15 kWh/m²; export 0.5 kWh; import 0.
- **Night** (48 intervals), per interval: generation 0; import 0.5 kWh.
- **Every interval:** consumption 0.5 kWh.
- **Configuration:** reference yield 4.0 kWh/kWp/day; import tariff 100 minor units/kWh; export tariff 50 minor units/kWh (confirmed); emission factor 0.8 kg CO₂/kWh.

| KPI | Formula | Hand calculation | Hand result | Test result |
|---|---|---|---|---|
| Generation | Σ generation over valid intervals | 48 × 1.0 | 48 kWh | 48 ✓ |
| Specific yield | generation ÷ DC capacity | 48 ÷ 10 | 4.8 kWh/kWp | 4.8 ✓ |
| Performance ratio | specific yield ÷ (POA ÷ 1 kW/m²) | 4.8 ÷ (48 × 0.15 = 7.2) | 66.67 % | 66.67 ✓ |
| Grid export | Σ export | 48 × 0.5 | 24 kWh | 24 ✓ |
| Grid import | Σ import | 48 × 0.5 | 24 kWh | 24 ✓ |
| Self-consumption | (generation − export) ÷ generation | (48 − 24) ÷ 48 | 50 % | 50 ✓ |
| Expected generation | capacity × reference yield × covered days | 10 × 4.0 × 1 | 40 kWh | 40 ✓ |
| Performance deviation | (actual − expected) ÷ expected | (48 − 40) ÷ 40 | +20 % | 20 ✓ |
| Generation losses | max(0, expected − actual) | max(0, −8) | 0 kWh | 0 ✓ |
| Plant availability | daylight intervals with generation ÷ daylight intervals | 48 ÷ 48 | 100 % | 100 ✓ |
| Data completeness | valid intervals ÷ expected intervals | 96 ÷ 96 | 100 % | 100 ✓ |
| Peak demand | max interval consumption × 4 (15 min → 1 h) | 0.5 × 4 | 2 kW | 2 ✓ |
| Avoided emissions | generation × emission factor, rounded | 48 × 0.8 = 38.4 | 38 kg | 38 ✓ |
| Estimated savings | self-consumed × import tariff + export × export tariff | 24 × 100 + 24 × 50 | 3,600 minor units | 3,600 ✓ |

**Edge cases** (same file):

| Case | Expected behaviour | Hand result | Test |
|---|---|---|---|
| 10 daylight intervals without generation (since C.10.8A counted in daylight, [53 §4b](../53-energy-data.md): 38 of 48) | Missing ≠ zero; generation over the rest; availability withheld below 95 % daylight coverage; expectation scaled to covered time | generation 38; availability null; expected 10 × 4 × 86/96 ≈ 35.8 | ✓ |
| One interval flagged missing (gap/suspect) | Excluded from every channel | generation 47; completeness 95/96 = 98.96 % | ✓ |
| A negative reading (KPI-02) | Treated as missing, never subtracted | generation 47 | ✓ |
| One generation interval without irradiance | PR withheld (unknown irradiance) | null | ✓ |
| Export missing for > 5 % of generation intervals | Self-consumption withheld | null | ✓ |
| Half a day reported | Expected yield covers reported time only, so missing time is not underperformance | generation 24; expected 20; deviation +20 % | ✓ |
| Simulated inputs (KPI-01) | Every derived result is labelled simulated (the model itself stays "estimated") | provenance `simulated` for 10 KPIs | ✓ |
| Generation shifted to UTC daylight | Daylight is local (06:00–18:00 site time), not UTC | availability 32 ÷ 48 = 66.67 % | ✓ |

**Defects found and fixed while building this matrix:**
- **KPI-01:** a ratio derived from simulated inputs was labelled "calculated", which made simulated results look like real measurements. Provenance is now the weakest input's.
- **KPI-02:** negative meter readings reduced totals.

Details are in the [refinement register](c9-refinement-register.md).

## 2. Charging money (Operations, Driver)

| Calculation | Rule | Reference / edge case | Test |
|---|---|---|---|
| Session price | energy × tariff + idle minutes beyond grace × idle rate + session fee, in integer minor units | covered since Phase 5.4; recalculated on finalisation | `charging-lifecycle`, `financial-integrity.test.ts` |
| Wallet debit | Never below the territory floor; concurrent finalisations cannot overdraw | N sessions, funds for k: exactly k capture, the rest fail and alert | `financial-integrity.test.ts` |
| Currency | No debit across currencies; statements never sum mixed currencies | EC$ wallet, USD session → review, not debit | `financial-integrity.test.ts`, `regional-money.test.ts` |
| First tariff (OPS-01) | A site can publish its first tariff; server defaults: idle 0, grace 10 min, session fee 0 | Previously a dead end in the UI | `tests/e2e` Operations tariff journey |

## 3. AI cost and budget (`services/core-api/src/services/intelligence.ts`)

| Calculation | Formula | Hand case | Test |
|---|---|---|---|
| Request cost | ceil(input tokens × input price + output tokens × output price), in micro-USD | 2,000 in × 4 µ$ + 400 out × 20 µ$ = 16,000 µ$ = USD 0.016 | `c8-intelligence.test.ts` (versioned prices) |
| Reservation | cost(estimated input, output cap) under row locks on every applicable budget | estimate = ceil(characters ÷ 2) + 16, or the provider's token count; deliberately conservative | `c9-ai-gateway.test.ts` |
| Month-to-date use | settled cost + reserved/unknown reservations, per UTC month of the reservation | A reservation from the previous month does not count in the new month | `c9-ai-gateway.test.ts` |
| Overrun | Actual tokens are billed uncapped; an alert fires when actual > reserved | output above cap → billed and alerted | `c9-ai-gateway.test.ts` |
| Alerts | once each at 50 %, 80 %, 100 % | | `c8-intelligence.test.ts` |

## 4. Transition MRV and disclosure

Already covered by:
- [c4-methodology-verification-matrix.md](c4-methodology-verification-matrix.md): MRV indicators, coverage, uncertainty;
- [c7-disclosure-assurance-matrix.md](c7-disclosure-assurance-matrix.md): disclosure control.

C.9.0 changed neither; both suites still pass.

## 5. Missing information (review of 31 December 2026)

The question for every calculation was: when a value was never recorded, can the reader be shown zero, 100 %, "complete", "in order", a confirmed saving, a verified reduction of emissions or a finished job? The expected values were worked out from what the records mean before the program was asked. All data is synthetic. The work was done by an AI agent and is no independent assurance.

The finances of a fleet (`modules/fleet.ts` and its screens) were corrected in separate work and are not in these tables.

### Found and corrected

| Where | What a person saw | Now | Test |
|---|---|---|---|
| Session without the reading at its start: list of sessions, evidence of a support case, receipt | The whole register of the charger as the energy of one session, for example 5,000 kWh | "—"; the receipt says that a reading is missing | `missing-data` |
| Pricing of such a session (`services/charging.ts`) | Would have been priced and captured for the whole register. No door led there except an empty `meterStart`, which was read as 0 | Held as *interrupted* with an alert; nothing is priced or captured, whatever the way of paying | `missing-data` |
| Messages of a charger (OCPP): `null` or an empty text as a reading | 0 Wh: a bill for the whole register (start), or a session completed with 0 kWh (end) | No reading | `missing-data` |
| End of a transaction without a reading after the start, or with one below it | Completed with 0 kWh and a price; or the message failed and the session went on for ever | *Interrupted*, and on the list of transactions for review with the reason | `missing-data` |
| Reports of the operator, of a day, of a charger, statement for the owner of a site (also CSV) | 0 kWh, EC$ 0.00, a share of EC$ 0.00 and 0 % use for sessions of which nothing was recorded | Empty when no session has the value; otherwise the figure and how many sessions are not in it | `missing-data`, `missing-readings` (Operations) |
| National report, decarbonisation report, load by hour | 0 MWh, 0 t avoided, 0 kW | Empty, source "unavailable"; `energyComplete` says when a part is missing, without a number | `missing-data` |
| Spending of a driver, Home, Garage, the page after a session | 0 kWh, 0.00; an unpriced session counted as unpaid; "0.0 kWh delivered", and 0 kg of CO₂ | "—", counted as unpriced | `missing-data`, `missing-readings` (Driver) |
| Charging beside a facility (`ev-balance`) | 0 kWh "measured" for five sessions when the facility itself had no readings | The energy of the chargers; the solar share only when nearly all of it up to the newest reading can be compared | `missing-data` |
| Load of a depot | A vehicle that charges with an unknown power counted as 0 kW, so the connection had room | Load and room not known, with the reason | `missing-data` |
| Cycles of a battery | A second battery without a recorded capacity was left out of the division: too many cycles | "—" with the reason | `missing-data` |
| Usage per day (input to invoices) | 0 kWh for a day that nobody measured | No figure for that day, and an alert | `missing-data` |
| Journal for accounting | An amount whose VAT was never recorded stood as revenue without VAT, without a word | The same lines, marked, and listed in `vatNotRecorded`. No rate is guessed | `missing-data` |
| Emission factor | "To verify" only; nothing said that its validity is over, and a factor marked approved would have counted for ever | Unit, years, validity, days and approval are fields; without a recorded approval inside its validity a figure is an estimate and no report is official | `factor-and-tariff` |
| Tariff of a facility | A rate confirmed today was "confirmed" for every earlier year | Source, days, who and when; a period outside these days is not confirmed | `factor-and-tariff` |
| Electricity supplied in a country, exports partly reported | "A lower bound", although it can be too high | Says that it can be too high | |
| Register of projects | Projects without a stated capacity were counted, and missing from the MW without a word | How many state none | |

### Examined and right

| Where | Why the zero or the default is right |
|---|---|
| Energy page, portfolio, indicators, reports, chart by day | Each channel is empty without a reading; coverage, daylight and "only the night" are said; a sum of facilities says how many are in it. A bar without a value is not drawn, and the day is marked |
| Availability of the plant and of inverters | Needs 95 % of the daylight; empty when nothing reports faults |
| Savings and change of the bill (`solar-use.ts`, `solar-use-sql.ts`) | The `coalesce(…, 0)` there measure what a missing meter could hide; the figure is withheld when that is too much (stage 1) |
| Output finding, recovery after a repair | "Not known" with a reason; never "normal" without readings |
| Import and export of readings | Blank stays blank, in both directions |
| Transition: shares, totals, twelve months, fiscal years, uncertainty | Undeclared is not zero; a confirmed zero is its own statement; partial totals are named |
| Contributions between products | Sessions without readings are left out and stated as a band |
| Intelligence: session, chargers, output, period, Copilot | Unknown energy is "not the same as none"; a silent charger is missing data; empty indicators are listed as such. The Copilot now also gets the remarks about factor and tariff |
| Home charging entered by hand | Entries without a cost are counted apart |
| Energy flow and revenue charts in Operations | `?? 0` only sets the height of a bar whose text is "—", or runs behind a check that everything is known |
| Work orders | Tropos holds no costs of maintenance; none is shown |
| Counts, versions, refunds of a payment, `num()` of columns that are never NULL | Nothing is missing: no row is zero |

### Not changed, for somebody to decide

- A new facility still gets the placeholder rates of the database (1.00 and 0.40 a kWh). They are called placeholders wherever an amount stands; removing them would leave new facilities without an estimate until somebody enters the rates of the bill.
- A session that ended without a reading waits for a person. Tropos has no page yet on which an operator enters a reading by hand; the transaction can be marked as resolved.
- The displaced petrol car (8.1 l for 100 km) and 6.1 km for a kWh are assumptions written in the code and named in each report. They need the ministry's approval like the factor.
