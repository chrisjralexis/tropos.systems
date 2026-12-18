# 71 · Tropos Transition: data submission workshop package (draft for institutions)

**Status:** preparation material for a possible workshop with Grenada's energy institutions. Nothing has been agreed with any institution. Every example uses synthetic data, and the reporting deadlines are illustrative.

## 1 · Purpose

This package explains what each institution would submit, in what format and how often, so that national energy-transition indicators can be calculated **without guessing**. It also explains why Tropos asks for explicit "coverage declarations", and how much effort the guided templates take.

## 2 · Electricity-system boundaries (Grenada)

Each indicator is calculated for one or more of these systems. A national figure needs every one of them.

| System id | Boundary (to be confirmed with the utility and the regulator) |
|---|---|
| `GD-MAIN` | Mainland Grenada interconnected system |
| `GD-CARRIACOU` | Carriacou system |
| `GD-PM` | Petite Martinique supply |

## 3 · Who submits what

| Institution (example) | Dataset | Period | Illustrative deadline | Template (Data submissions → step 2) |
|---|---|---|---|---|
| Electricity utility | Generation by technology, plus diesel fuel use | Monthly (YYYY-MM) or annual | 45 days after the month; 31 March for the year | `generation` |
| Electricity utility | Imports and exports per system (usually "not applicable" for islands) | As above | As above | `imports_exports` |
| Regulator | Installed capacity by technology (MW AC) and storage (MW, MWh), at the end of the period | Quarterly (YYYY-MM) or annual | 31 March | `capacity` |
| Licensing authority or statistics office | Electric vehicles registered (battery-electric, plug-in hybrid), at the end of the period. Give a national total **or** per-island figures, never both added together | Annual | 31 March | `ev` |
| Regulator or ministry | Renewable project register: stage, capacity AC/DC, storage, milestones | Annual | 30 June | `projects` |
| Ministry | NDC and energy-policy targets with baseline, direction and evidence | When they change | 30 June | `ndc` |

## 4 · Coverage declarations: what every row must say

The template lists every system and technology, with the value, status and coverage left **blank**. Each row must be completed with exactly one of these:

| Situation | How to fill the row |
|---|---|
| A measured, reported or estimated value | the value, plus `data_status` (`measured`, `reported`, `estimated`, `verified`) |
| A confirmed zero (the technology exists but produced nothing) | `0` |
| The value is unknown | value empty, `data_status = unavailable`, and optionally `missing_reason` |
| The technology does not exist in this system | value empty, `coverage = not_applicable` |
| The value covers only part of the category (e.g. exports metered, self-use not) | the value, `coverage = partial`, and optionally `coverage_pct` |

**Why every row is needed.** If a fossil source is simply left out, the renewable share looks higher than it really is. A missing island is a similar case: the national figure would be wrong. Tropos therefore shows such an indicator as *unavailable*, with the reason, rather than calculating a figure. Tropos never marks a row "not applicable" for you. A note from the last release may be shown as a hint, but you must confirm it.

## 5 · Optional uncertainty and quality fields

- **Uncertainty:** `lower` and `upper` bounds, **or** `uncertainty_pct`.
- **Quality:** `confidence` (high, medium, low), `estimation_method`, `source_reliability` (metered, billing, survey, model, expert judgement, unknown) and `verification` (unverified, self-checked, third-party verified).
- **How they are combined:** conservative worst-case intervals; Tropos does not assume that errors are independent.
- **When an interval is shown:** only if every contributing value has stated uncertainty. Otherwise the indicator says "uncertainty not quantified".

## 6 · The five steps in the app

1. Choose the dataset and period.
2. Download the template for this country's systems.
3. Fill it in, then paste or upload it.
4. **Check the file.** Nothing is stored at this step. You get row-level problems with a suggested fix, the version this would create, and which indicators would be calculated.
5. Describe the source and submit.

After submission:
- a reviewer reviews it;
- a different publisher approves and publishes it;
- publication writes an immutable, hashed release manifest;
- a correction is a new version, and the earlier release stays readable.

## 7 · Questions for the workshop

1. Who is the authoritative source for each dataset, and for each system?
2. Can monthly generation be provided, and from what date?
3. How is distributed solar estimated (export metering, models)? What uncertainty is realistic?
4. Which definitions would the ministry formally approve, with what reference? Which emission factor applies to Grenada's diesel?
5. What are the right deadlines, and who confirms them?
6. Where must government data be hosted, and for how long must it be kept?

## 8 · What Tropos does not do

- It does not make statistics official.
- It does not satisfy UNFCCC reporting by itself.
- It does not infer economy-wide progress from electricity data.
- It does not approve definitions on any institution's behalf.
