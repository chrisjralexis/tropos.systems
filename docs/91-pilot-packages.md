# Pilot packages for every product (C.9.0.15)

One package per product, written so that the owner can decide which pilot to run first. The detailed acceptance steps stay where they are:
- [87](87-live-energy-pilot-package.md) for the live Energy pilot;
- [C.7 pilot readiness matrix](qa/c7-pilot-readiness-matrix.md) for integration test procedures.

For the first one, everything that has to be decided and signed is in one place: [108](108-first-pilot-review-package.md) (draft, not approved).

This page states the current scope, the prerequisites and the success measures. Where it differs from the C.7 matrix, this page is newer.

**Rules for every pilot:**
- Synthetic data in staging first.
- Real data only with written consent.
- No equipment control.
- No real payments until a provider is certified in sandbox.
- AI off unless OA-31 is recorded for that pilot.
- Every pilot has a named owner, a stop condition and an offboarding step.

| # | Pilot | Who takes part | Duration | Can start after |
|---|---|---|---|---|
| P1 | **Energy monitoring (live, read-only)** | 2–3 REAP-managed or client solar sites with Huawei FusionSolar | 14-day parallel run, then 60 days | Staging accepted (OA-09–OA-14, OA-27); Huawei northbound access and consent (OA-20); counsel's pilot agreement (OA-15) |
| P2 | **Energy reports and O&M** | Same sites | 2 monthly report cycles | P1 parallel run passed |
| P3 | **Charging network (bench)** | 1 test charger, 1 CitrineOS instance, payment sandbox | 4–6 weeks | Staging; authorised hardware-in-the-loop plan (docs/06); payment provider chosen (sandbox) |
| P4 | **Fleet readiness** | 1 depot, 10–40 vehicles, manual or CSV data (no telematics) | 6 weeks | Staging; fleet customer agreement |
| P5 | **Driver app (closed beta)** | 10–30 invited drivers on the web build, later native | 4 weeks | P3 (real charger), native builds (C9-DRV-01) for app-store testers |
| P6 | **Transition (institutional)** | 1 ministry or energy office, synthetic or public data first | 8 weeks | Institutional authorisation; IdP; disclosure methodology (OA-22) before any non-public data |
| P7 | **Energy Copilot (AI)** | P1 sites, administrators only | 4 weeks | P1 running; OA-16, OA-17, OA-31; budget ≤ the approved amount |

## P1 Energy monitoring (live, read-only)

- **Included (built):**
  - Portfolio, site overview, performance KPIs with provenance;
  - alarms → work orders, inspections, documents;
  - reporting consent, CSV import;
  - Huawei northbound adapter (read-only).
- **Excluded:**
  - control of inverters or batteries;
  - brands other than Huawei and CSV, until documented (OA-29);
  - AI.
- **Success measures:**
  - parallel run: daily energy within ±2 % of the vendor portal on at least 12 of 14 days, every larger difference explained ([87 §3](87-live-energy-pilot-package.md#3-14-day-parallel-run));
  - no missing interval shown as zero;
  - every KPI carries source and freshness;
  - an interruption test passes.
- **Stop condition:** any figure shown as measured that is not; any cross-tenant visibility; vendor rate-limit breach.

## P2 Energy reports and O&M

- **Included:** monthly report with sign-off, work-order lifecycle, inspection records, document store with virus scanning.
- **Success measures:**
  - the client's engineer accepts two consecutive monthly reports without manual correction of figures;
  - work orders closed with evidence.
- **Calculations:** verified against hand cases ([c9-calculation-verification](qa/c9-calculation-verification.md)). The client's engineer signs off the reference yield and the emission factor for the site.

## P3 Charging network (bench)

- **Included:**
  - sites, chargers, tariffs (including the first tariff from the UI, C9-OPS-01);
  - session lifecycle with interruption handling, disputes and refunds;
  - reconciliation;
  - support cases.
- **Excluded:** real money; public listing; remote commands beyond the authorised test plan.
- **Success measures:**
  - 20 bench sessions per the C.7 procedure: every session priced from the tariff version in force;
  - meter readings reconciled with CitrineOS records;
  - an interrupted session never billed on estimates.

## P4 Fleet readiness

- **Included:**
  - vehicles (CSV import), departments and budgets, assignments;
  - readiness with stale-data marking;
  - honest messages where the depot scheduler is not connected (C9-OPS-02).
- **Excluded:** automatic charging plans (no depot scheduler); OEM telematics.
- **Success measures:** the fleet manager plans departures for two weeks using Tropos, and readiness is correct against manual checks for ≥ 95 % of departures.

## P5 Driver app (closed beta)

- **Included:** map, charger detail, start and stop, wallet (sandbox), history, receipts, garage, notifications, privacy controls.
- **Excluded:** real card payments until certified; home charging; rewards (deferred features stay labelled).
- **Success measures:**
  - task completion of "find, start, stop, receipt" ≥ 90 % without help;
  - no crash in the beta period;
  - accessibility review passed (OA-28).

## P6 Transition (institutional)

- **Included:**
  - jurisdiction onboarding, institutional invitations (OIDC);
  - submissions with validation; review, approval and publication by different people;
  - MRV indicators, NDC tracker, public-data profile.
- **Excluded:** cross-product reporting (off by default; production refuses it until OA-22); commercial contributions.
- **Success measures:** one complete reporting cycle (submit → review → approve → publish) by institution staff, with every published figure traceable to its source and methodology version.

## P7 Energy Copilot (AI)

- **Included:**
  - explanations of P1 KPIs with cited evidence, observation/hypothesis labels and a data-basis pill;
  - hard budgets and the emergency switch;
  - usage visible in the platform console.
- **Data rule:** P1 site data is **customer data**. The gateway refuses to send it to an external provider ([84 §3](84-ai-governance.md#3-data-rules-for-this-phase)). Therefore:
  - with the in-process model, the pilot can run on real P1 sites;
  - with Anthropic or another external provider, it runs on **synthetic or public data only**, until the refusal is lifted for that organisation (data-processing agreement, retention and training review, contract terms, per-organisation opt-in).
  - No personal data; administrators only at first.
- **Success measures:**
  - ≥ 80 % of answers rated "useful and correct" by the site engineer;
  - zero answers citing evidence that was not supplied;
  - spend within budget, with no unresolved `unknown` reservations at month end.
- **Stop condition:** any invented figure or reference ⇒ emergency switch off, then review.

## Effort to make each pilot startable (engineering, excluding owner lead times)

| Pilot | Remaining engineering before start | Estimate |
|---|---|---|
| P1 | Staging deployment and acceptance; verify Huawei endpoints against the account's reference; parallel-run tooling | 8–12 engineer-days |
| P2 | None beyond P1 | 0–2 ed |
| P3 | CitrineOS staging instance; HIL test execution; payment provider sandbox adapter | 15–25 ed |
| P4 | None for manual data; telematics later | 2–4 ed |
| P5 | Native builds and device testing (Expo v57 review) | 15–25 ed |
| P6 | Institution-specific configuration; IdP for the institution | 5–10 ed |
| P7 | Enter prices; DPA review support; evaluation set for the site engineer | 3–5 ed |
