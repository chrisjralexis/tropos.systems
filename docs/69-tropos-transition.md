# 69 · Tropos Transition: product specification, Grenada institutional pilot concept and CARICOM roadmap (Phase 6T)

**Subtitle:** Energy Transition & Climate Intelligence.

**Status:**
- **Functional MVP on synthetic data.** No government, utility, regulator or regional institution has supplied data, and none has an agreement with REAP.
- **Not official:** nothing in Tropos Transition is an official statistic. It does **not** by itself satisfy any UNFCCC reporting obligation.

## 1 · What it is, and for whom

A fourth Tropos product, separate from Driver, Operations and Energy. It serves:
- governments (ministries responsible for energy and climate);
- utilities;
- regulators;
- statistics offices;
- approved renewable-energy developers;
- regional institutions.

It measures, reports and supports verification of energy-transition progress: first for Grenada (including Carriacou and Petite Martinique), then across CARICOM.

It reuses Tropos Core: identity and MFA, audit, RLS, deployment and design tokens. **Its data is not commercial tenant data:**
- isolation is by jurisdiction;
- access is per agency, through roles (viewer, contributor, reviewer, publisher; regional analyst);
- no Transition query reads Driver, wallet, vehicle, payment or private Energy-client records.

## 2 · MVP scope (built)

| Module | Built | Notes |
|---|---|---|
| A · National energy dashboard | Yes | Renewable **generation** share, renewable **capacity** share (separate indicators), fossil-fuel dependency, electricity supply, battery storage (MW and MWh), power-sector CO₂ estimate, EVs. System scoping (Grenada main grid, Carriacou, Petite Martinique). Generation mix and annual trend; reporting status per dataset |
| B · National renewable energy register | Yes | Residential distributed, C&I and utility-scale; planned, under construction and operational. Commissioned totals and pipeline never added together. AC, DC, storage power and storage energy separate |
| C · NDC tracker | Yes (energy-linked targets) | Versioned targets with conditionality, baseline and target years, responsible institution, implementation status and evidence. Progress shown only where an energy indicator is linked. **Economy-wide targets are never assessed from energy data** |
| D · Energy MRV and emissions | Partial | Methodology register (versioned, draft status); power-sector CO₂ from diesel (default factor, status *verify*). No economy-wide inventory and no carbon-credit registry (out of scope) |
| E · Data submissions | Yes (CSV) | Utility, regulator, ministry, statistics office and approved developers, per agency. Validated **before** storage, with line-level reasons. Missing values must be marked unavailable (never zero). A correction is a new version. API integrations: future |
| F · Review and verification | Yes | Submitted → Validated (automatic) → Reviewed → Approved → Published → Superseded, or Returned with a note. Distinct roles; nobody decides on their own submission. Approved and published data is immutable (database trigger). Each release records its source, methodology version, approvals and period |
| G · CARICOM regional intelligence | Yes (architecture and comparison) | Only **published** data of countries that **opted in** (a country-owned decision by its publisher), with harmonised methodology versions. Countries not shared are listed as excluded, with the reason. Two to four countries side by side, with differences, comparability per indicator and completeness (C.10.3C). No ranking and no regional average |
| H · Reports and exports | Yes (report card JSON and CSV) | Indicators, datasets and approval records (evidence package), methodology register, data basis, disclaimer. Formula-safe CSV |

**Data standards:**
- Every value carries one of: measured, reported, independently verified, estimated, projected, simulated, unavailable.
- A computed indicator takes the weakest status of its inputs.
- The renewable generation share has:
  - **numerator:** net renewable generation;
  - **denominator:** total net generation plus imports;
  - an explicit **period** and **system boundary**.
- Battery discharge is excluded from generation.
- Distributed solar is counted once.
- An "all technologies" total is never mixed with per-technology rows.
- A missing system or value makes the national figure **unavailable**. It is never partial or zero-filled.

**Synthetic data:**
- The MVP uses synthetic data, labelled on every page: the figures of Grenada, Barbados, Saint Lucia and Jamaica are invented, and Islands A and B (codes XA and XB) are fictional. Naming a country does not mean that it has adopted or endorsed Tropos, or supplied data.
- With `REPORTS_INCLUDE_SYNTHETIC=off` (the default outside demo), synthetic datasets are excluded and **cannot be submitted or published**.
- The capability `transition_mrv` is **off** in staging and every production profile. It must be enabled explicitly (`CAP_TRANSITION_MRV=live`) after its own approval.

**Security (tested):**
- cross-country access refused (404);
- commercial users have no access;
- unreleased submissions invisible to viewers at API **and** database level;
- unauthorised publication refused;
- separation of duties enforced;
- regional view limited to published, opted-in data;
- every read and decision audited.

Evidence: `services/core-api/test/transition.test.ts` (14, PGlite and PostgreSQL 16), `packages/shared/test/transition.test.ts` (9), `tests/e2e/transition.spec.ts` (3, including axe).

## 2a · Phase 6.1 changes (3 Dec 2026)

The full detail is in docs/phase6.1-progress.md §1–4. In summary:

**Database rules (migrations 0028–0029)**
- Published, approved and superseded datasets cannot be changed by any role, including direct database access with the application's credentials.
- Rows must belong to their dataset's jurisdiction.
- Contributors see only their own agency's unpublished submissions.
- Synthetic data is accepted only in demonstration jurisdictions.
- The reviewer of a dataset cannot also approve it.
- Each publication writes an immutable, hashed release manifest.

**Coverage**
- Each system must declare every technology: a value, a confirmed zero, or "not applicable".
- Undeclared or unavailable inputs make an indicator unavailable.
- With partial coverage, totals are shown as lower bounds and shares are not calculated.

**Definitions**
- The generation share now uses generation only. The former definition, which added imports, is retired and kept in the register.
- The renewable share of supply is a separate indicator.
- Electricity supplied replaces "demand".
- Diesel CO₂ is separate from power-sector CO₂.
- EV stock never adds national and island figures together.
- No definition is approved. The diesel factor stays unverified.

**Periods**
- Periods are years or months, with one granularity per dataset.
- An annual figure is derived from months only when all twelve are present: flows are summed; stocks are taken at December.

**NDC targets**
- A target's unit must match its linked indicator's unit.
- Progress shows the baseline (observed or as declared in the NDC), the gap, coverage, and the provenance of both the target and the indicator.

**Three statements kept separate**
- Published through Tropos.
- Approved by the institution's designated officer.
- Official national statistic: always "no". Only the national statistics authority can designate one.

## 2b · Phase 6.2 changes (3 Dec 2026)

- **Release integrity (migration 0030).** The database computes row hashes and manifest hashes. A manifest can be written only in the transaction that publishes its dataset, and every published release has a manifest or an explicit legacy record. Reproduction never substitutes newer methods.
- **Monthly analytics.** There is a series API and charts. Missing months are gaps, never zeros. Stocks are never summed. A part year is labelled year to date.
- **Methodology governance (0031).** Approvals are recorded per jurisdiction, are append-only, and need two different people. Approvals in the demonstration jurisdiction are synthetic.
- **Stated uncertainty and data quality.** Uncertainty uses conservative interval arithmetic with no independence assumed; if any contributing input has no stated uncertainty, the result is "not quantified". A national data-quality dashboard was added.
- **Submissions.** Per-country templates, a check that stores nothing, a five-step wizard, and a workshop package (docs/71).
- **Policy and projects (0032).** A policy workspace covers milestones, actions, deadlines, versioned policies, projections and contributions. Project stages run from proposed to decommissioned, and a pipeline scenario is labelled as a scenario.
- **Reports and exports.** Monthly, quality, pipeline and evidence downloads; release history; print layout; regional compatibility statement; public page designed and disabled (docs/72).

## 2c · Phase C.4 assurance (6 Dec 2026)

- **Defects fixed** (detail in `qa/phase-c4-defects.md`):
  - MRV-01: a repeated electricity system was double counted;
  - MRV-02: technology totals were shown without coverage;
  - MRV-03: regional comparability was declared without usable data.
- **Methodology verification matrix** with hand-calculated examples: [`qa/c4-methodology-verification-matrix.md`](qa/c4-methodology-verification-matrix.md).
- **Jurisdiction onboarding checklist:** [`qa/c4-jurisdiction-onboarding-checklist.md`](qa/c4-jurisdiction-onboarding-checklist.md).

## 3 · Not built (identified as future)

- Direct API ingestion from a utility or SCADA.
- Avoided-emissions methodology approved by an authority.
- An energy-efficiency indicator set.
- Translations.
- Public (unauthenticated) publication pages: designed, but disabled until an institution decides (docs/72 §3).
- Configurable small-count suppression for Transition (the MVP shows only national aggregates).
- Hosting in-country.
- Exports formatted to a specific external platform's template. The CCREEE/ICAT mapping in docs/72 §4 is indicative and has not been reviewed by either.
- Statistical (non-worst-case) uncertainty propagation, which needs evidence about correlations from the institutions.

## 4 · Interoperability (to assess with the institutions; nothing integrated)

Tropos should **feed**, not duplicate, existing institutional platforms. Before any build, confirm each system's current scope, data model and data-sharing terms with its owner.

| System | Likely relationship | What to confirm |
|---|---|---|
| CCREEE CARICOM Energy Knowledge Hub | Tropos as a source of approved, harmonised national energy indicators for regional knowledge products | Indicator definitions, submission format, licence and attribution |
| UNDP-supported national climate transparency platforms | Tropos as the energy-sector MRV input; the national platform remains the reporting system of record | Whether Grenada operates one; sector scope; import format |
| ICAT (Initiative for Climate Action Transparency) | Methodological alignment (e.g. renewable-energy and transport impact assessment guidance) | Which guidance Grenada has applied; whether Tropos methods should cite it |
| UNFCCC Enhanced Transparency Framework (BTR) | Tropos can provide supporting energy data and evidence packages; it **does not** produce a BTR or satisfy reporting obligations | The national inventory team's needs and formats |

## 5 · Grenada institutional pilot concept (proposal; nothing agreed)

**Purpose:** prove, with one country, that approved energy-transition data can be submitted, reviewed, approved and published with full traceability, and that the indicators are defined well enough to be trusted.

**Participants** (to be invited by REAP; illustrative roles only):
- the ministry responsible for energy (publisher);
- the utilities regulator (reviewer);
- the electricity utility (contributor);
- the statistics office (contributor and viewer);
- optionally, a regional institution (regional analyst, read-only, opt-in only).

**Scope:**
- two to three years of annual generation and capacity data;
- the renewable project register;
- energy-linked NDC targets.

**Duration:** about 12 weeks.

**Prerequisites:**
- a data-sharing agreement or MoU;
- a decision on hosting and retention (possibly in-country, see docs/67);
- named users with MFA;
- the methodology register reviewed and approved by the ministry;
- the capability enabled in a dedicated environment.

**Exit:**
- one published release per dataset, with approval records;
- the ministry confirms the indicators and their definitions;
- a decision on regional opt-in.

## 6 · CARICOM expansion roadmap (indicative)

1. **Grenada pilot** (above). Methodology v1 approved nationally.
2. **Harmonise:**
   - align indicator definitions with regional practice (CCREEE);
   - version the methodology (v2) where needed;
   - keep v1 releases unchanged.
3. **Second and third countries:** per-country onboarding, with that country's own agencies, roles, hosting decision and sharing decision. Regional comparisons include a country only after it opts in.
4. **Regional institution access:** read-only, opted-in, published data only; regional report exports.
5. **Integrations:**
   - API submissions from utilities;
   - exports to the regional knowledge hub and to national transparency platforms in their formats.

## 7 · Effort to take the MVP to a Grenada pilot (indicative; human-engineer hours)

Revised in Phase 6.2:
- monthly series, uncertainty fields, templates, a workshop package and report exports now exist;
- the public page is designed but not built.

| Package | Phase 6.1 estimate | Revised (Phase 6.2) |
|---|---|---|
| Hardening: small-count rules, translations if needed, public release page (if wanted), review of the Phase 6.2 features with the institutions | 120–200 | **50–110** |
| Institution onboarding: methodology workshops (package exists), data-template support, user set-up | 60–120 | **50–100** |
| Hosting variant (if in-country or dedicated) and security review | 40–100 | 40–100 |
| Pilot support (12 weeks) | 80–160 | 80–160 |
| **Total** | 300–580 h | **220–470 h** (US$9.9k–35.3k at US$45–75/h; XCD 26.7k–95.2k) |

**Excluded:** institutional time; legal agreements; any in-country hosting costs.
