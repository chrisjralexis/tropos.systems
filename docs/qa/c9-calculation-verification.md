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
