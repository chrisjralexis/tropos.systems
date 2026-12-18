# 72 · Tropos Transition: reports, exports and regional mapping (Phase 6.2 §10)

**Status:** implemented for demonstration with synthetic data. Nothing here is an official national or regional statistic. No institution has agreed to any of it. No mapping below has been reviewed by CCREEE, ICAT or any national authority.

## 1 · Reports and exports

Every report has these properties:
- It is limited to one jurisdiction and requires membership: other countries and commercial users get 404.
- It is recorded in the audit log.
- It ends with its data basis ("not official", and why) and the disclaimer.
- Unknown values are empty, never `0`.

| Report | Where (Transition → Reports) | API | Content |
|---|---|---|---|
| Report card (year or month) | "Energy report card", **Print** and **Download CSV** | `GET /jurisdictions/{code}/report?period=` (`format=csv`) | Indicators with value, input status, coverage, method version; datasets with approval steps and release-manifest hash |
| Monthly national report | Reports and exports → **Monthly CSV** | `GET /jurisdictions/{code}/series?granularity=monthly&from=&to=&format=csv` | One row per month and indicator. A month without published data is `basis = gap` with an empty value. Stocks (capacity, storage, vehicles) are the level at month end and are never summed |
| Annual series | **Annual CSV** | `…/series?granularity=annual&format=csv` | Each year with its basis: `annual_dataset`, `derived_12_months`, `year_to_date` (never presented as a full year) or `annual_other` (only annual datasets of other kinds, such as capacity; no generation, so never a complete year), or `months_incomplete` (twelve monthly datasets are published, but at least one electricity system did not declare generation in every month; the notes name each month and system; national annual figures are unavailable) |
| Data-quality report | **Quality CSV** | `GET /jurisdictions/{code}/quality?format=csv` | Expected datasets against illustrative deadlines (overdue), coverage gaps, method approvals, revisions, unavailable indicators, stated-uncertainty coverage |
| Project pipeline report | **Pipeline CSV** | `GET /jurisdictions/{code}/register?format=csv` | Projects by stage, with `stage_group` installed / pipeline. No combined total. The capacity-share projection is labelled "SCENARIO, not installed capacity" |
| Methodology and evidence package | **Evidence JSON** | `GET /jurisdictions/{code}/report?period=&format=evidence` | The report, the method register, factors, the jurisdiction's recorded method approvals, and the **full release manifests** with their database-computed hashes |
| Release history | "Release history" table, **Manifest** per release | `GET /jurisdictions/{code}/releases`, then `GET /releases/{datasetId}` | Every current and superseded release, each hash re-checked by the database. Legacy releases (issued before manifests) are marked as having no manifest. None is invented |

**Print layout.** Printing the report card hides the navigation and the download controls. It adds a header line with the jurisdiction, period, print date and "Not official statistics", plus the disclaimer, in black on white.

## 2 · Regional comparison: compatibility

The CARICOM view now states, for each country:
- its **boundary** (its declared electricity systems, never adjusted);
- its **period basis** (annual dataset, monthly dataset, or N monthly datasets);
- the **method versions** used.

Overall it says whether the countries are **comparable**. If they are not, it lists the reasons:
- different methodology registers;
- differently built periods;
- different method versions;
- synthetic and submitted data mixed.

Opt-in, published-only and the absence of row-level data are unchanged from Phase 6.

## 3 · Public release page (design only, disabled)

A button in the app is shown disabled. No public route exists in the API and none is planned until the following are decided.

- **What would be shown:** published indicators for one jurisdiction and period, each with its data basis, method version, coverage and release-manifest hash, plus a link to verify that hash.
- **What would never be shown:** row-level observations, submitter or reviewer names, draft or returned data, synthetic data, or anything not published.

**Preconditions for enabling it**, each an institutional decision rather than a technical one:
1. The jurisdiction's publisher institution decides to publish publicly and names what appears.
2. The national statistics authority confirms how the page is labelled relative to official statistics.
3. Hosting and data-residency rules for government data are agreed (see docs/71 §7, question 6).
4. Accessibility and bilingual requirements are confirmed.
5. Caching and takedown are agreed, since a correction must supersede the earlier figures, not silently replace them.

## 4 · Indicative mapping to regional and international frameworks

This mapping is offered only so that institutions can discuss it. It has **not** been reviewed or endorsed by CCREEE (Caribbean Centre for Renewable Energy and Energy Efficiency), ICAT (Initiative for Climate Action Transparency), the UNFCCC secretariat or any government. Before use it must be checked against the current published guidance of each body.

| Tropos element | Possible use in a regional or international context | Gap or caution |
|---|---|---|
| Renewable generation share, renewable capacity share (method register `re_*`) | Electricity-sector renewable energy indicators of the kind tracked in regional renewable-energy progress reporting (for example, CCREEE work with member states) | Definitions must be agreed with the regional body. Tropos's per-jurisdiction approval record is where that agreement would be cited |
| Diesel-generation CO₂ and power-sector CO₂ (factor `diesel_ipcc2006_v1`, unverified) | Inputs to an energy-sector GHG inventory or to tracking an electricity-sector mitigation action | The factor is unverified. These are **not** economy-wide emissions. Inventory compilation belongs to the national inventory team |
| NDC targets, milestones, mitigation actions, projections (policy dataset) | Structured tracking of energy-sector NDC components, in the spirit of transparency guidance such as ICAT's policy-assessment and tracking approaches | Tropos records declared status and observed indicators separately, and does not estimate the impacts of policies. Assessing impact needs a separate, documented methodology |
| Release manifests, approvals, evidence package | Quality assurance and quality control documentation and traceability for national reporting under the Enhanced Transparency Framework | Tropos does not by itself satisfy any UNFCCC reporting obligation |
| Stated uncertainty (conservative intervals) | Reporting uncertainty qualitatively and quantitatively | Intervals are worst-case bounds, not statistical confidence intervals. No independence is assumed |

## 5 · What these reports do not do

- They do not make statistics official, or substitute for the national statistics authority.
- They do not infer economy-wide emissions or progress from electricity data.
- They do not fill gaps: a missing month stays a gap, and a missing system makes a national indicator unavailable.
- They do not approve definitions or factors on any institution's behalf.

## Methodology summary for institutional review (Phase 6.5)

**Audience:** government energy divisions, the utility, the regulator, climate-reporting specialists, regional institutions and development partners.

**Source of truth.** The authoritative definitions are the method register in Tropos (`packages/shared/src/domain/transition.ts`, shown in the app under Methodology). This section summarises it; where they differ, the register wins.

**Status.** Every definition is a **draft**. None has been approved by a Grenadian institution. Tropos is REAP's software, not an officially authorised government reporting platform; public national reporting is not enabled.

| Indicator (version) | Numerator | Denominator | Notes |
|---|---|---|---|
| Renewable electricity **generation** share (2.0) | Net renewable generation in the period (MWh) | Total net **generation** (renewable + fossil), imports excluded | Generation-based; not the same as capacity share |
| Renewable share of electricity **supply** (1.0) | Net domestic renewable generation | Generation **plus imports** | The renewable content of imports is unknown and not counted |
| Fossil-fuel generation share (2.0) | Diesel, HFO, other fossil (MWh) | As generation share | |
| Electricity supplied (1.0) | Generation + imports − exports (MWh) | — | **Not** measured customer demand (network losses differ) |
| Renewable installed **capacity** share (1.0) | Operational renewable capacity at period end (MW AC) | Total operational capacity at period end (MW AC) | Capacity-based; pipeline projects are never added |
| Battery storage capacity (1.0) | MW and MWh at period end, reported separately | — | Battery discharge is never counted as generation |
| Emissions | Diesel litres × an unverified IPCC 2006 factor | — | Diesel-only figures are never presented as complete power-sector emissions |

**What these indicators are NOT:**
- **Not economy-wide.** A renewable *electricity* share is not the economy-wide renewable *energy* share; transport and heat fuels are outside it.
- **Not assessed against economy-wide NDC targets.** For NDC tracking, Tropos records each target's baseline (year and value), target year, target indicator and its definition, conditional or unconditional status, sectoral scope, declared implementation status and evidence. It shows progress only where a **comparable** energy indicator exists: same unit, method version and coverage. It never infers achievement.
- **Not official statistics.** Every report and export says so, with its data basis.

**Coverage and completeness rules (summary):**
- Missing is never zero.
- A technology must be declared for every electricity system: a value, a confirmed zero, or "not applicable".
- A national figure needs every system.
- A year is complete only from an annual generation dataset, or from twelve months in which **every system** reported (Phase 6.5). Otherwise the year is year to date, `months_incomplete` or `annual_other`, never "complete".

**Decisions that need institutional approval (nothing here is assumed):**

| # | Decision | Who |
|---|---|---|
| M-1 | Approve or amend each indicator definition and version above | Energy division with the regulator |
| M-2 | Electricity-system boundaries (Grenada mainland, Carriacou, Petite Martinique) and who reports for each | Utility, regulator |
| M-3 | Grid emission factor and diesel factor to use, and their source (the current factors are unverified) | Energy division / climate focal point |
| M-4 | Which NDC targets to track, with their official definitions, baselines and conditionality | Climate focal point |
| M-5 | Submission deadlines (the current ones are illustrative) | Energy division |
| M-6 | Whether, how and to whom data may be published, and the regional (CARICOM) sharing opt-in | Each publishing agency |
| M-7 | Treatment of distributed (behind-the-meter) solar where it is not metered | Utility, regulator |
| M-8 | Uncertainty reporting expectations (stated bounds, confidence) | Energy division |

These complement the workshop questions in [docs/71](71-transition-submission-workshop.md) §7.

