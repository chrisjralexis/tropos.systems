# Roadmap: C.9, C.9A, C.10, C.11, D and E (updated C.9I)

Owner actions (OA-…) are in the [owner action register](qa/owner-action-register.md). All costs are illustrative, in USD per month unless stated.

## C.9I update: the shortest credible path to REAP's first operational use

Assessed on 20 December 2026 against `main` `e4678c9` plus the local C.9I branch. **Development maturity is not
operational or commercial readiness**: a feature that passes its tests has still not been used by REAP's people, has no
customer, earns no revenue and, for Edge, has not touched a physical device.

| Step | What it means | Development maturity | Operational readiness | Commercial readiness | Waits on |
|---|---|---|---|---|---|
| 1 | Internal Energy monitoring and asset management (REAP's own and consenting clients' sites) | Built and tested (C.9.4–C.9R); connectors read-only, off | None: no staging, no live data | None | Staging (OA-09–OA-14, OA-C9V-06); one approved connector test plan (OA-20) |
| 2 | Internal Field service management (REAP staff on REAP sites) | Built and tested (C.9F.1, C.9EF); alpha | None: not used by staff | Not applicable yet | Staging with Field Mobile (ST-01); employee trial (OA-C9H-01) |
| 3 | Synthetic and laboratory Edge validation | Synthetic simulator, agent and protocol tested; laboratory plan drafted | None | None | Laboratory decision, hardware, electrical personnel (OA-C9H-02, OA-C9H-03) |
| 4 | Private staging acceptance | Deployment package exists; **predates Field and Edge** (ST-01 to ST-06) | Not started | — | Actions capacity, C.9I review, staging amendments, Gate C |
| 5 | Employee trial (docs/99) | Software ready for a trial on staging | Not started | — | Step 4; HR/legal review |
| 6 | Consenting Energy pilot (C.9A) | Pilot packages and acceptance documents exist | Not started | Pilot agreement wording (OA-15) | Steps 1 and 4; a consenting client; connector access |
| 7 | Commercial asset management and O&M offering | Reports, maintenance and Field records support it | Not started | No prices, terms or contracts (OA-18) | Steps 5 and 6 succeed; owner commercial decisions |

**Recommended order:** 4 (with ST-01; Edge host later) → 1 and 2 internally on staging → 5 → 6 → 7. Step 3 runs in
parallel when the owner funds it and joins at 6 only for consenting sites with bench-tested equipment.

**Independent workstreams (unchanged):** Operations and charging (D.1), Driver and fleet (D.2), Transition (D.3) and
Intelligence (C.10) do not wait for the Energy–Field–Edge path and it does not wait for them. No new product module is
proposed.

## C.9.4 update: what moved, and what can run in parallel

| Pathway | C.9.4 progress (built and tested) | Next step | Waits on |
|---|---|---|---|
| Private staging and release approval | OS-patch provenance; HAProxy-aware rolling restart; attribution off; history proposal (OA-41) | Gate B, then Gate C | OA-03, OA-41, OA-25 → OA-01 → OA-07 → OA-24; accounts |
| C.9A live Energy pilot | Commissioning and acceptance record; idempotent uploads | Staging, then pilot onboarding | Gate C, OA-15, OA-20 |
| C.10 Intelligence and advanced energy analytics | The model chooses among statements Tropos wrote; blocking evaluation with simulated replies ([docs/105](105-intelligence-evaluation.md)) | Evaluation of a real model; weather-adjusted performance; settlement (B19) | OA-16, OA-17, OA-31 for any external model; OA-C10-01 |
| C.11 Energy commercialisation | [Commercial readiness register](qa/c9.4-commercial-readiness-register.md) | Prices and terms | OA-18, OA-30 (outside the repository) |
| D.1 Operations and charging | Saved advisory fleet plans (B21 done) | Real chargers (A3) and payments (A2) | Hardware bench, payment provider, OA-36 |
| D.2 Driver and fleet | Honest charging analytics; manual home log | Device builds and tests (A8) | OA-35 |
| D.3 Institutional Transition pilot | Fiscal-year conventions; system lifecycle | An institution's agreement and methodology approvals | OA-22 |
| E Regional expansion | Period-aware regional comparison | — | D.3 |

**Concurrency.** C.9A, D.1, D.2 and D.3 are independent once staging exists. Energy commercialisation does not wait for
the other products, and the other products do not wait for the Energy pilot.

## C.9.3 update: parallel product pathways

C.9.3 engineering is complete:

* the release blocker is resolved (patched runtime, 0 findings);
* the release workflow protects proprietary artifacts;
* the API runs as two replicas with rolling restarts;
* authentication continuity is verified;
* readiness checks migration integrity;
* the owner can test the whole platform from a fresh clone.

**What remains is owner-driven:** Gate B (merge, tag, publish), then Gate C (accounts), then the actual staging deployment and its acceptance ([plan](qa/c9.3-deployment-execution-plan.md)).

**Energy commercialisation does not wait for the other products.** After staging acceptance, C.9A → C.11 can proceed on its own, while D.1, D.2 and D.3 run in parallel as their prerequisites arrive.

| Phase | Prerequisites | Engineering (engineer-days) | Independent professionals | Owner decisions |
|---|---|---|---|---|
| **C.9.3 staging deployment** | Gate B; accounts (OA-09…OA-14, OA-33, OA-39) | 8.5–14.5 | DevOps reviewer (optional) | OA-37 sign-off |
| **C.9A** live Energy pilot ([plan](qa/c9a-live-energy-pilot-plan.md)) | Staging accepted; consenting **operating** sites; Huawei access or CSV | 6–10 | Electrical engineer for reconciliation; counsel (agreement) | OA-15, OA-20 |
| **C.10** Intelligence pilot | C.9A running; approved provider and budget; data-governance approval | 5–9 (structured claims, evaluation set, per-model settlement, weather-adjusted analytics; forecasting and anomaly detection only on accumulated real data) | AI governance lead | OA-16, OA-17, OA-31 |
| **C.11** Energy commercialisation | C.9A results; pricing | 3–6 (manual invoicing support, onboarding templates, support process tooling) | Accountant; counsel (terms) | OA-18, OA-30, support SLA |
| **D.1** Operations (charger, CSMS, payments, host agreements) | Staging; one OCPP charger; payment sandbox; host-share policy | 20–35 (CSMS 10–20, payments 10–15, host settlement 4–6 after OA-36, fleet plan 2–3) | OCPP engineer; PCI review | OA-36, payment provider |
| **D.2** Driver and fleet | EAS, Apple and Google accounts (OA-35); D.1 for live charging | 9–14 (native builds, device acceptance, QR, payments, analytics extensions) | Device test lab (optional) | OA-35 |
| **D.3** Transition | An approved institutional partner; methodology (fiscal year, retirement) | 6–11 | Statistics or methodology reviewer | OA-22, DEC-C92-02 |
| **E** Regional | D results; penetration test | Per territory | Regional counsel; drone operators | Territory approvals |

## C.9.2 update: phases, parallel workstreams and estimates

C.9.2 closed the release-hardening work: a distroless image, promotion-based publication, CA delivery, a coordinated DR rehearsal, the schema-compatibility policy, graceful drain and the corporate website. **No further broad software phase is needed before the first deployment.** What follows is mostly deployment execution, owner decisions, and integration work with real accounts.

**Estimates** are engineer-days. **Shared** work serves every product; **product** work serves one product. Owner and vendor lead time is excluded.

| Phase | Goal | Starts after | Shared | Product-specific |
|---|---|---|---|---|
| **C.9.3** First private staging | The approved digest runs on REAP infrastructure; acceptance and recovery drill ([plan](qa/c9.3-deployment-execution-plan.md)) | Gate B (merge, tag, image) and Gate C (accounts) | 8–14 | — |
| **C.9A** Live Energy pilot | 2–3 consenting sites with real data (read-only Huawei), parallel run, monthly reports | C.9.3 accepted; OA-15, OA-20 | 2–4 (identity and e-mail finishing) | Energy 6–10 |
| **C.10** Intelligence pilot | Copilot on synthetic data, then on consenting sites, under budget | C.9A running; OA-16, OA-17, OA-31 | 1–2 (gateway settlement) | Intelligence 3–6 (evaluation set, per-model settlement) |
| **C.11** Commercial readiness | First paid Energy customers: invoicing, terms, support | C.9A results; OA-18, OA-30 | 3–5 (billing, support process) | Energy 2–4 |
| **D.1** Charging bench and CSMS staging | One real charger on a bench via CitrineOS; payment sandbox | C.9.3; payment provider; charger access | 2–3 | Operations 10–20 + payments 10–15 |
| **D.2** Driver native beta | Internal and TestFlight builds, device tests, store readiness | D.1 for live charging (the beta can start against the simulator) | — | Driver 8–12 |
| **D.3** Institutional Transition pilot | One jurisdiction under an institutional agreement; disclosure methodology | C.9.3; OA-22 | 2–4 (cross-product reporting policy) | Transition 6–11 (fiscal year, retirement, indicators) |
| **E** Regional platform | Multi-territory production, data residency, partner APIs, UAV stages | D results; penetration test (OA-21) | 10–20 per territory set-up (plus legal) | Per product, as demanded |

### Parallel workstreams

* **Critical path:** OA-25 → OA-06 → review → OA-01 → OA-07 → image (A14 refresh) → C.9.3 → C.9A.
* **Can run in parallel with C.9.3:**
  * D.2 native builds against the simulator (needs EAS and store accounts);
  * the manual accessibility review (OA-28);
  * payment provider selection (for D.1);
  * counsel review of the website and pilot agreements (OA-15);
  * the AI governance decisions (OA-16, OA-17).
* **After C.9.3 acceptance, in parallel:** C.9A (Energy), D.1 (charging bench), D.3 (Transition). Each needs only its own owner decisions and a separate engineer or a time-sliced one.
* **AI is not on the critical path.** C.10 follows a running Energy pilot, so that Copilot evaluation uses consenting real data.

### Commercial opportunities (no prices; pricing is an owner decision, OA-18)

| Opportunity | Product | Earliest | Evidence needed first |
|---|---|---|---|
| Asset-monitoring subscriptions for C&I and hotel PV owners | Energy | After C.9A | Pilot reports accepted by the pilot clients |
| O&M company tooling (work orders, inspections, client reports) | Energy | After C.9A | One O&M partner using it for a month |
| Charge point operator software (network, tariffs, disputes) | Operations | After D.1 | A bench test with a real charger and a payment sandbox |
| Fleet charging management | Operations + Driver | After D.1/D.2 | A fleet pilot with vehicles' consent |
| Institutional energy-transition MRV | Transition | After D.3 | An institutional agreement and an approved methodology |
| Analytics add-on (Copilot) | Intelligence | After C.10 | Evaluation thresholds met; budget controls proven in staging |

## Phase table (C.9.0, kept for reference)

| Phase | Goal | Deliverables | Decisions | Professional requirements | Accounts | Costs | Acceptance criteria | Security gate | Commercial goal |
|---|---|---|---|---|---|---|---|---|---|
| **C.9** Release 1.0 and private staging | One release on `main`; staging running | Consolidation merge, tag `v1.0.0-rc.1`, Dokploy staging, IdP, managed DB, backups, monitoring | OA-01…OA-14, OA-19 | DevOps review of the host | Host, DB, storage, IdP, DNS, e-mail | 45–180 | Staging acceptance S1–S12 ([80 §10](80-dokploy-staging-package.md#10-staging-acceptance-tests)) | Ports and TLS verified; secrets only in the store; branch protection on | Ready to onboard pilot clients |
| **C.9A** Live Energy pilot | 2–3 consenting sites with real data | Huawei northbound (read-only), parallel run, backfill, interruption test, monthly reports | OA-15, OA-20 | Counsel (agreement); electrical engineer for reconciliation | Huawei northbound per site | + 0–20 | [87 §8](87-live-energy-pilot-package.md#8-acceptance-criteria) P1–P6 | Credentials in the store; per-site consent; S12 passed | Pricing interviews; first letters of intent |
| **C.10** Intelligence pilot | Copilot UI on synthetic data, then consenting sites | Copilot panel, evaluation set, one external provider adapter, prices and budgets entered | OA-16, OA-17 | AI governance lead | Provider account (only with approval) | 25–50 (cap) | Evaluation thresholds met; budgets and emergency switch tested in staging | Data-class policy enforced; no real data to external AI without a DPA | Intelligence as an add-on, priced after the pilot |
| **C.11** Commercial readiness | Paid Energy customers | Pricing, invoicing, payment provider (sandbox → live), terms, support process | OA-18 | Accountant (tax/VAT), counsel | Payment provider merchant account | Provider fees | Invoices correct for a test month; support SLA defined | PCI scope review; payment webhooks verified | First paid contracts |
| **D** Operations and institutional scale | Charging (CitrineOS), fleets, Transition institutional pilot | HIL test with one charger, CSMS staging, Transition pilot under institutional agreement, disclosure methodology | OA-22 | Statistics authority; OCPP engineer | CitrineOS host, charger access | 100–400 | HIL plan passed; institutional sign-off | External penetration test (OA-21) before production | Operations subscriptions; institutional licence |
| **E** Regional platform | Multi-territory production | Territory activation, data residency review, drone and digital-twin stages ([86](86-uav-and-digital-twin-roadmap.md)), partner APIs | Territory approvals, OA-23 | Regional counsel; drone operators | Per territory | Scales with sites | Per-territory acceptance | Annual pen test; incident drills | Regional revenue scenario ([88 §2](88-commercial-guide-and-cost-model.md#2-revenue-scenarios-illustrative-energy-only-monthly)) |

## Dependency graph (C.9.0)

C.9.0 finished the software side of "C.9 Release 1.0": the consolidation PR (#26), the RC version, the release manifest, the image workflow and the owner's guide. What is left for C.9 is **owner actions**, then a deployment. The arrows below are hard dependencies: a step cannot start before the steps that point to it.

```mermaid
flowchart TD
  OA01[OA-01 approve merge of release/1.0] --> TAG[OA-07 tag v1.0.0-rc.1]
  OA06[OA-06/25 branch protection, CODEOWNERS] --> TAG
  TAG --> IMG[OA-24 publish image by digest]
  OA09[OA-09 domain + Cloudflare] --> STG
  OA10[OA-10 server + Dokploy] --> STG
  OA11[OA-11 managed PostgreSQL, TLS CA] --> STG
  OA12[OA-12 object storage] --> STG
  OA13[OA-13 identity provider] --> STG
  IMG --> STG[Staging deployment]
  STG --> ACC[Staging acceptance S1-S12, restore drill]
  OA27[OA-27 incident owner] --> ACC
  OA19[OA-19 e-mail provider] --> ACC
  ACC --> P1[P1 Energy live pilot]
  OA15[OA-15 counsel: pilot agreement] --> P1
  OA20[OA-20 Huawei access + consent] --> P1
  P1 --> P2[P2 Energy reports]
  P1 --> P7[P7 Copilot pilot]
  OA16[OA-16/17/31 AI approval] --> P7
  ACC --> P3[P3 Charging bench]
  PAY[Payment provider sandbox] --> P3
  P3 --> P5[P5 Driver beta]
  NAT[Native builds, Expo v57] --> P5
  ACC --> P4[P4 Fleet]
  ACC --> P6[P6 Transition institution]
  OA22[OA-22 disclosure methodology] --> XR[Cross-product reporting]
  P6 --> XR
  OA21[OA-21 penetration test] --> PROD[Production]
  ACC --> PROD
  OA18[OA-18 prices, billing] --> PAID[First paid customers]
  PROD --> PAID
```

**Critical path to a first live pilot:** OA-01 → tag → image → staging (needs OA-09 to OA-13) → acceptance (needs OA-27) → P1 (needs OA-15 and OA-20). About 8–12 engineer-days sit on this path ([91](91-pilot-packages.md)); the rest is owner and vendor lead time.

**Can run in parallel with the critical path:** native Driver builds; the manual accessibility review (OA-28); the payment provider selection; the AI governance decisions.
