# Commercial guide and operating-cost model (C.8.12)

**Everything here is an assumption for planning.** Nothing is a validated result, a price list or an offer.

- No price is hard-coded in the software.
- Automatic subscription billing is not active (entitlements run in `report` mode outside production).
- Exchange-rate assumption: 1 USD = 2.70 XCD (the Eastern Caribbean dollar's fixed peg).

## 1. Assumption register

| ID | Assumption | Status | How it gets validated |
|---|---|---|---|
| A1 | Energy monitoring is sold per site per month | Assumption | Pilot client interviews; willingness to pay |
| A2 | Illustrative list price: USD 40 per site per month (XCD 108), small commercial | Assumption | Pilot pricing test |
| A3 | Larger sites (> 100 kWp): USD 100 per site per month (XCD 270) | Assumption | Same |
| A4 | Operations (fleet and charging) per vehicle or charger per month | Assumption | After payments and CSMS are verified |
| A5 | Transition: institutional licence by agreement | Assumption | Procurement rules of each institution |
| A6 | Gross margin target > 70 % after hosting and support | Assumption | Measured cost per site |

## 2. Revenue scenarios (illustrative, Energy only, monthly)

| Scenario | Sites | Mix (small / large) | USD per month | XCD per month | USD per year |
|---|---|---|---|---|---|
| Pilot | 3 | 3 / 0 | 0 (free pilot) | 0 | 0 |
| Early | 15 | 12 / 3 | 780 | 2,106 | 9,360 |
| Growth | 60 | 45 / 15 | 3,300 | 8,910 | 39,600 |
| Regional | 200 | 150 / 50 | 11,000 | 29,700 | 132,000 |

## 3. Cost model (monthly, illustrative)

| Item | Pilot | Early | Growth | Notes |
|---|---|---|---|---|
| Hosting (app server, managed DB, storage) | 45–180 | 100–250 | 250–600 | [80 §9](80-dokploy-staging-package.md#9-cost-estimate-illustrative-to-verify-before-purchase); production adds a second environment |
| Identity provider | 0–25 | 25–100 | 100–300 | per active user above free tiers |
| E-mail | 0 | 10–20 | 20–50 | provider not chosen |
| Monitoring and errors | 0–30 | 30–60 | 60–150 | |
| AI (§4) | 0 | 5–25 | 25–100 | only if approved |
| Support and operations (staff time) | not costed | not costed | not costed | the largest real cost; to be estimated by REAP |

## 4. AI operating-cost model

Cost per request = input tokens × input price + output tokens × output price, at the version-dated price entered in the console. Anthropic list prices are used below as the reference. They are cached in the vendor's SDK documentation as of 2026-11-03 and **must be re-checked and entered with their source before use**:

| Model (reference) | Input USD / M tokens | Output USD / M tokens |
|---|---|---|
| Claude Haiku 5.5 | 0.10 | 0.50 |
| Claude Sonnet 5.5 | 2.00 | 10.00 |
| Claude Opus 5.5 | 4.00 | 20.00 |

Illustrative Energy Copilot request: about 2,000 input tokens (instructions + evidence) and 400 output tokens.

| Model | Per request | 1,000 requests per month |
|---|---|---|
| Haiku 5.5 | ≈ USD 0.0004 | ≈ USD 0.40 |
| Sonnet 5.5 | ≈ USD 0.008 | ≈ USD 8 |
| Opus 5.5 | ≈ USD 0.016 | ≈ USD 16 |

So the illustrative pilot allowance of **USD 25–50 per month** covers several thousand explanation requests, even on the most capable model. The hard budgets ([83 §5](83-tropos-intelligence.md#5-budget-model)) cap the exposure whatever the usage. Prompt caching of the fixed instructions would lower input costs further; it is not modelled here.

## 5. Billing readiness

- Entitlements and plans exist in code (`packages/shared/src/entitlements.ts`), enforced in production and reported elsewhere.
- Invoicing, tax and payment collection are **not** automated. They need a payment provider ([82](82-api-guide-and-integration-register.md)), accounting advice on VAT in each territory, and the owner's approval of prices (OA-18).

## 6. Scenario framework (C.9.0.16)

This section gives a **structure** for each scenario the owner asked to model. It names the revenue streams and the costs that apply, so that REAP can enter its own figures.
- **No prices are proposed here** beyond the illustrative Energy assumptions A2 and A3 above.
- Cells marked *owner input* stay empty until REAP decides.
- REAP's confidential business case and real cost data stay **outside** this public repository (OA-30).

### 6.1 Revenue categories (kept separate; never summed across categories without labels)

| Code | Category | Unit | Billing state in the software |
|---|---|---|---|
| R1 | Energy monitoring subscription | per site per month | Plans and entitlements exist; no invoicing |
| R2 | Energy reports and O&M services (people's time) | per report or visit | Not billed by the software |
| R3 | Charging network software (Operations) | per charger per month | Plans exist; no invoicing |
| R4 | Charging session margin (energy sold to drivers) | per kWh | Belongs to the charge point operator, not Tropos; payments are simulated |
| R5 | Fleet management software | per vehicle per month | Plans exist; no invoicing |
| R6 | Transition institutional licence | per institution per year | By agreement only (A5) |
| R7 | Implementation, onboarding and training | one-off | Not billed by the software |
| R8 | AI-assisted features | included or per use | Off; cost recovery only, if ever approved |

R4 is a flow of money through the operator's account. It is **not** Tropos revenue, and it must never be added to R1–R8.

### 6.2 Cost categories

| Code | Category | Fixed or variable | Source of the estimate |
|---|---|---|---|
| C1 | Hosting: application server | fixed per environment | [80 §9](80-dokploy-staging-package.md#9-cost-estimate-illustrative-to-verify-before-purchase) |
| C2 | Managed PostgreSQL and backups | fixed, steps with size | same |
| C3 | Object storage and egress | variable (documents, reports) | same |
| C4 | Identity provider | variable per active user | §3 |
| C5 | E-mail sending | variable per message | §3 |
| C6 | Monitoring, uptime, error tracking | fixed | §3 |
| C7 | AI tokens | variable per request, hard-capped by budgets | §4 |
| C8 | Payment provider fees | variable per transaction | provider quotes (none held) |
| C9 | Vendor API access (inverter clouds, telematics) | per site or per vehicle, if charged | vendor terms (OA-20, OA-29) |
| C10 | Support and operations staff | fixed and stepped | REAP (not costed) |
| C11 | Security: penetration test, insurance | periodic | quotes (OA-21) |
| C12 | Legal and accounting (agreements, VAT, privacy) | periodic | counsel |
| C13 | Field work (inspections, commissioning) | variable per visit | REAP |

### 6.3 Scenarios

Hosting ranges come from §3 and [80 §9](80-dokploy-staging-package.md#9-cost-estimate-illustrative-to-verify-before-purchase). All are USD per month, illustrative, and to be verified before purchase. One production environment plus one staging environment is assumed from the 25-site scenario onwards.

| Scenario | Size | Revenue streams that apply | Revenue (USD/month) | Platform costs that apply | Indicative platform cost (USD/month) | Main unknowns |
|---|---|---|---|---|---|---|
| S1 Energy, 5 sites | 5 sites, 1 tenant or a few | R1, R2 | 5 × A2 = 200 (assumption A2) | C1–C6; C7 if approved | 45–180 (one environment) | Willingness to pay; vendor API fees (C9) |
| S2 Energy, 25 sites | 25 sites | R1, R2, R7 | e.g. 20 × A2 + 5 × A3 = 1,300 (assumptions) | C1–C7, C9, C10 | 150–430 (staging + production) | Support time per site (C10) |
| S3 Energy, 100 sites | 100 sites | R1, R2, R7 | *owner input* (volume pricing undecided) | C1–C7, C9–C11 | 300–800 | Database size step; on-call cover |
| S4 Small charging network | e.g. 10 chargers at 4 sites | R3, R7 (R4 belongs to the operator) | *owner input* × chargers | C1–C6, C8, C10 | 150–430 | Payment provider fees (C8); CSMS hosting; hardware-in-the-loop verification |
| S5 Commercial fleet | e.g. 40 vehicles, 1 depot | R5, R7 | *owner input* × vehicles | C1–C6, C9 (telematics), C10 | 150–430 | Telematics provider and its per-vehicle fee (C9) |
| S6 Institution (Transition) | 1 jurisdiction, a few agencies | R6, R7 | *by agreement* | C1–C6, C10–C12 | 150–430 (separate environment recommended) | Procurement rules; data-sharing approvals (OA-22) |
| S7 Regional deployment | several territories, all products | R1–R7 | sum of the above, by currency | all of C1–C13 | 800+ (scale-out per [50 §4](50-performance.md#4--horizontal-scaling-design-implemented)) | Data residency per territory; tax per territory; staffing |

### 6.4 How to use the framework

1. Enter REAP's real prices (after OA-18) and real cost quotes in a private spreadsheet that follows these codes.
2. Check the per-unit gross margin for each revenue category separately. A1–A6 are hypotheses to test in the pilot, not results.
3. Re-check AI and hosting prices with their sources on the day of the decision. Provider prices change.
4. Treat support staff time (C10) as the dominant cost until measured. The software cannot estimate it.
