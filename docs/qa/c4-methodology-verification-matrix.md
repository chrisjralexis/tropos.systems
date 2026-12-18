# Tropos Transition: methodology verification matrix (Phase C.4.2)

**What this is.** A source-level audit of the Transition calculators with hand-calculated synthetic examples. Each row names the rule, the worked example and the test that holds it.

**Code audited:**
- `packages/shared/src/domain/transition.ts` (calculators);
- `services/core-api/src/modules/transition.ts` and `services/transition-data.ts` (period assembly);
- the Transition migrations.

**Status of every method.** Every method in the register is **draft**: proposed by Tropos and approved by no authority (`approvedBy: null`). The diesel emission factor `diesel_ipcc2006_v1` (2.68 kg CO₂/L) is **unverified**. Nothing here is an official statistic, an NDC target, or an approval.

**Tests:**
- unit, hand-calculated: `packages/shared/test/c4-methodology-matrix.test.ts` (M-numbers below), `c4-transition-mrv.test.ts`, `transition.test.ts`;
- API (PGlite and PostgreSQL): `services/core-api/test/c4-mrv.test.ts`, `transition*.test.ts`.

**Mutation check.** Counting battery discharge as renewable makes 6 of the 13 matrix cases fail, so the tests are sensitive to the rules they claim to hold.

## Worked example (synthetic)

| | System A (grid, imports) | System B (isolated island) |
|---|---|---|
| Generation, MWh | utility solar 100; distributed solar 20; diesel 300; battery discharge 40 | wind 30; diesel 50 |
| Every other technology | declared "not applicable" | declared "not applicable" |
| Imports / exports, MWh | 100 / 20 | not applicable |
| Operational capacity, MW AC | solar 10, diesel 30 (also 12 MWp DC solar) | wind 5, diesel 5 |
| Storage | 2 MW / 4 MWh | confirmed 0 / 0 |
| Diesel burned, L | 1,000 | 500 |
| EVs | national registry 120; island rows A 100 | island row B 15 |

## Matrix

| # | Item (brief §5) | Rule in the code | Hand calculation | Result |
|---|---|---|---|---|
| M1 | Renewable generation share | RE ÷ (RE + fossil). Battery and imports excluded. Every technology declared for every system, or unavailable | (100+20+30) ÷ (150+350) = **30.0 %** | Pass |
| M2 | Renewable capacity share | Operational MW AC, end-of-period stock | (10+5) ÷ 50 = **30.0 %** | Pass |
| M3 | Renewable supply share | RE ÷ (generation + imports). Imports counted as non-renewable. Exports not subtracted | 150 ÷ 600 = **25.0 %**. Unavailable imports make it unavailable, never zero (M3b) | Pass |
| M4 | Fossil generation share | Fossil ÷ the same generation denominator | 350 ÷ 500 = **70.0 %** | Pass |
| M5 | Electricity supplied vs demand | Generation + imports − exports, labelled "supplied, not measured demand" | 500 + 100 − 20 = **580 MWh** | Pass. **Demand is not calculated**: there is no customer-metering input |
| M6 | AC vs DC capacity | Only `capacity_mw_ac` counts; `capacity_mwp_dc` is stored but excluded | The 12 MWp row does not change M2 | Pass |
| M7 | Battery MW vs MWh | Storage power and energy are separate; neither is generation capacity | **2 MW** and **4 MWh** | Pass |
| M8 | Imports, exports, losses | Declared per system ("not applicable" for an isolated one) | As M3 and M5 | Pass. **Network losses are not estimated** (stated in the method) |
| M9 | Storage discharge double counting | Battery rows are excluded from generation | The 40 MWh is not in M1 | Pass |
| M10 | Distributed solar and self-generation | Counted once as generation, never also as exports | 20 MWh in M1 | Pass. **Unmetered self-consumption** is whatever the submitter reports; Tropos does not estimate it |
| M11 | National vs system boundary | Shares over the selected systems only; a selection is a validated set (MRV-01) | B alone 37.5 %, A alone 28.6 %, both 30.0 % | Pass. MRV-01 fixed in C.4.1 |
| M12 | Operational vs planned capacity | Shares use operational capacity; the project register keeps pipeline stages separate | — | Pass (`transition.test.ts` register test: commissioned 14.2 MW vs pipeline 30.2 MW) |
| M13 | Diesel and power-sector emissions | Litres × 2.68 kg/L (unverified). The power-sector figure is unavailable when another fossil fuel generates without fuel data | 1,500 L × 2.68 = **4.0 t**. With 10 MWh HFO: power sector unavailable, diesel still 4.0 t | Pass. CO₂ only (no CH₄ or N₂O); not an inventory |
| M14 | EV stock vs registrations | National registry total for "all systems"; island rows only for a subset. Never both added | All systems **120** (not 235); A alone **100** | Pass. **Registrations in the period are not modelled**: only the end-of-period stock exists |
| M15 | Monthly, YTD, annual | Flows summed over complete months only; stocks take the last month's level | 12 × 10 = **120 MWh**; Jan–Mar YTD **30 MWh** | Pass |
| M16 | Annual dataset vs 12 derived months | An annual dataset is used as is. Twelve months are a derived year only when every month is complete | — | Pass (`transition-year-basis.test.ts`) |
| M17 | Missing months, incomplete boundary | 11 months: annual unavailable. A system missing: national shares unavailable; technology totals become labelled subtotals (MRV-02) | Mix: solar **100** = reported subtotal, missing B | Pass. MRV-02 fixed in C.4.1 |
| M18 | Uncertainty and factor provenance | Worst-case interval arithmetic from submitter-stated bounds; no bounds means not quantified; the factor's own uncertainty is not quantified | RE [135,165], fossil [332.5,367.5]: 135 ÷ 502.5 = **26.9 %** to 165 ÷ 497.5 = **33.2 %** | Pass |
| M19 | Revisions and reproducibility | Corrections are new versions; published rows are immutable; release manifests carry database-computed hashes; outputs are reproduced from recorded inputs | — | Pass (`transition-release.test.ts`, `transition-integrity.test.ts`) |
| M20 | NDC progress and baselines | Gap = target − latest. Progress = (latest − baseline) ÷ (target − baseline). An observed baseline (same method) is preferred | 41.6 to go; (8.4−2) ÷ 48 = **13.3 %**; with an observed baseline 9.6 % | Pass. **C.4.2 addition:** a baseline taken from the NDC text is marked `definition_unconfirmed` with a note, because its definition cannot be checked |

## Reporting boundaries for Grenada

- The seeded systems are three separate configurable boundaries (`transition_systems`): `GD-MAIN`, `GD-CARRIACOU` and `GD-PM`.
- They are **synthetic configuration** for demonstration. The real reporting boundaries must be confirmed by the responsible institutions (see `c4-jurisdiction-onboarding-checklist.md`).
- National figures are the combination of every selected system, and only when every one meets the coverage rule.

## Limitations recorded (not defects)

- **Demand and losses:** not calculated (M5, M8).
- **Self-consumption:** behind-the-meter self-consumption is not estimated (M10).
- **EV registrations:** not modelled; only the stock exists (M14).
- **Emissions:** CO₂ only, with an unverified factor and no factor uncertainty. Not an inventory and not UNFCCC reporting (M13, M18).
- **NDC baselines:** compatibility of a declared baseline cannot be checked by Tropos (M20).
- **Approval:** every method is draft. Approval needs a recorded decision by the responsible institution.
