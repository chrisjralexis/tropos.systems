> **Historical (Phases 1–4).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [the Phase 6 roadmap and estimates (docs/65)](65-phase6-roadmap.md) in the [developer handbook](handbook/README.md).

# 22–25 · Effort, recruitment, beta plan and roadmap

## 22 · Estimated remaining effort and budget (rough order of magnitude)

Assumptions: work items as in [11-backlog.md](11-backlog.md); 1 person-week (pw) = 40 h; blended rates **US$45–75/h** for senior regional/near-shore full-stack and mobile engineers and **US$90–140/h** for OCPP/energy-integration specialists; excludes hardware, store fees, legal and pen-test fees; ±40% until a discovery sprint confirms scope.

| Phase | Scope | Effort | Indicative cost (US$) |
|---|---|---|---|
| 1 · Finish foundations | OIDC, staging, observability, retention, Driver state refactor | 6–10 pw | 11k–30k |
| 2 · Functional sandbox beta | Operations React port (27 screens), Driver API completion + EAS builds + push, Energy design application, tariff management, beta support | 26–40 pw | 47k–120k |
| 3 · First real integrations | CSMS + 1 charger (specialist), 1 inverter vendor, payment sandbox, vehicle eligibility study, methodology sign-off | 14–24 pw | 35k–110k |
| 4 · Controlled pilots | Hardening, support runbooks, monitoring, pilot onboarding | 12–20 pw | 22k–60k |
| External | Pen test / security review, legal (DPA, terms, tax invoices), accessibility audit | — | 15k–40k |

Running costs before production (to validate with current price lists): sandbox/staging hosting in the low tens of US$/month; production with HA Postgres, backups and monitoring in the low hundreds; per-charger CPMS or per-vehicle aggregator fees if those routes are chosen.

### Remaining effort after Phase 3 (re-estimated 30 Nov 2026)

Same assumptions as above (1 pw = 40 h; US$45–75/h full-stack/mobile; US$90–140/h integration specialists; ±40%).

| Work package | Effort | Indicative cost (US$) |
|---|---|---|
| Staging bring-up on REAP accounts (IdP, Postgres, storage, secrets, alerts, CI deploy, restore drill) | 3–5 pw | 5k–15k |
| Driver native: EAS builds, push, device QA, accessibility pass, store listings (internal tracks) | 4–6 pw | 7k–18k |
| Operations UIs for reconciliation and vendor connections; remove design fallbacks | 2–4 pw | 4k–12k |
| Beta support, fixes from closed beta (8–12 weeks) | 6–10 pw | 11k–30k |
| CSMS (CitrineOS) integration + first physical charger + offline reconciliation | 8–14 pw | 29k–78k |
| First real payment provider (sandbox → certification) | 4–8 pw | 7k–24k |
| First live vendor connector verification + 1–2 more vendors | 3–6 pw | 5k–18k |
| Telematics VIN study and first provider | 3–5 pw | 5k–15k |
| **Engineering subtotal** | **33–58 pw (≈1,300–2,300 h)** | **≈ 73k–210k** |
| External: penetration test, legal/privacy review, accessibility audit, QSA consultation | — | 20k–50k |

## 23 · Recruitment

- **Lead full-stack engineer** (TypeScript, React, Node, PostgreSQL incl. RLS, SaaS multi-tenancy, CI). Owns Core and the Operations port.
- **React Native / Expo engineer** (EAS, push, maps, accessibility). Owns the Driver.
- **OCPP specialist** for Phase 3 only (fixed-scope spike with lab evidence), not a generic front-end contractor.
- **Energy data engineer**, part-time from Phase 3 (vendor APIs, Modbus/SunSpec, data quality).
- Engagement: paid discovery/audit sprint (1–2 weeks) before any fixed bid. Written IP assignment, confidentiality and third-party licence warranties. REAP owns the GitHub org, cloud, store and IdP accounts; developers get least-privilege access, never owner passwords. Don't share the confidential business case unless required and authorised.

## 24 · Beta testing plan

| Stage | Who | Environment | Exit criteria |
|---|---|---|---|
| A · UX sandbox (now possible) | 5–10 REAP staff + friendly users | Replit/staging, synthetic data, `example.invalid` accounts | The 18 Operations UAT cases + Driver flows run; feedback logged (template in `apps/operations/docs/TEST-PLAN.md`) |
| B · Functional sandbox | 15–30 invited testers per persona (drivers, a fleet manager, an operator, a site owner, an energy client) | Staging with OIDC, persistent fixtures, simulators | Real sign-in; no P0 bugs for 2 weeks; cross-tenant tests green; privacy notice approved |
| C · Hardware pilot | REAP lab charger + 1 REAP energy client (read-only) | Staging, `SIMULATION=off` for those adapters only | Integration-test plan passed; meter and energy reconciliation within tolerance |
| D · Controlled commercial pilot | Selected sites, one fleet, one host, selected energy clients | Production | Security review done, backups restored, support rota, payment reconciliation zero-diff |

Recommended sequence: Driver + Operations (operator and fleet) in Stage A/B first, since they share the charging critical path. Then Energy with one real client read-only. Ministry reporting comes last, after methodology sign-off.

## 25 · Commercial launch roadmap

1. **Q1** — Phase 1 complete; Stage A/B beta; CSMS and payment-provider decisions; vehicle eligibility study.
2. **Q2** — First authorised charger and first inverter vendor live in staging (Stage C); payment sandbox reconciled.
3. **Q3** — Controlled pilots (Stage D): REAP Charge sites, one fleet, one host site, 2–3 energy clients. Plans/entitlements become paid subscriptions using a provider available to Grenadian entities.
4. **Q4+** — Additional brands, Eastern Caribbean territories (per-territory privacy, tax and currency configuration), roaming (OCPI), supervised energy optimisation.

Critical path: **identity → staging → CSMS + first charger → payment provider → pilot**. Energy has its own shorter path: **design → first vendor adapter → client report**.

### Revised work breakdown after Phase 4 (30 Nov 2026)

Same assumptions as above: 1 pw = 40 h; US$45–75/h for full-stack/mobile and US$90–140/h for
integration specialists; ±40 %. **Estimated engineering value is not expenditure and not an audited
saving.** It is the external effort the completed work would have required, and REAP's actual cost may
differ entirely.

**A · Engineering completed in Phase 4** (estimated equivalent effort; see docs/40 for evidence)

| Package | Equivalent effort |
|---|---|
| Security hardening: platform least privilege, two-person approvals, support grants, BFF sessions, secret rotation, upload scanning, audit sealing, rate limits, privacy suppression | 3–4 pw |
| Deployment: bundled build, Docker image, compose topology, CI container smoke, migrations drift guard | 2–3 pw |
| Energy: KPI methodology, inspections, findings, warranty, report family, regional configuration, Huawei client, Energy UI | 5–7 pw |
| Operations platform console and reconciliation UI; Driver back navigation and native gate | 2.5–4 pw |
| CSMS-independent layer and CitrineOS adapter (specialist) | 3–5 pw |
| Payments (chargebacks, journal), SaaS structure, performance, beta package, docs | 4–6 pw |
| **Total** | **19.5–29 pw (≈ 780–1,160 h) ≈ US$40k–100k equivalent** |

**B · Remaining work**

| Category | Work package | Effort | Indicative cost (US$) |
|---|---|---|---|
| General engineering | Staging bring-up on REAP accounts (IdP, Postgres, storage, secrets, alerts, CI deploy, restore drill). Container and deploy work is done. | 2–4 pw | 4k–12k |
| General engineering | Driver native: EAS builds, device QA, store internal tracks. Navigation and native configuration are done. | 3–5 pw | 5k–15k |
| General engineering | Subscriptions admin UI, CSMS review UI, contrast fix after design sign-off (A-25), wallet/statement regionalisation (A-17) | 1.5–3 pw | 3k–9k |
| General engineering | Closed-beta support and fixes (8–12 weeks) | 6–10 pw | 11k–30k |
| Specialist | CitrineOS staging, first physical charger (HIL protocol, docs/48). The layer is built (was 8–14 pw). | 4–8 pw | 14k–45k |
| Specialist | First payment provider: WiPay adapter to its documentation, sandbox, certification | 2–4 pw | 4k–12k |
| Specialist | Huawei verification and parallel run; SolarEdge verification; 1–2 more vendors or the Modbus gateway | 3–6 pw | 6k–25k |
| Specialist | Telematics VIN study and first provider | 3–5 pw | 5k–15k |
| **Engineering subtotal** | | **24.5–45 pw (≈ 980–1,800 h)** | **≈ 52k–163k** |
| Hardware (to quote) | Test charger on a test circuit, or use of REAP's own; EV or load simulator access; edge gateway for a SunSpec/Modbus pilot | — | 3k–15k |
| External security | Penetration test of staging (API, web, mobile); scope in docs/25 | — | 8k–20k |
| Legal and privacy | DPA, terms, privacy notice, tax-invoice rules per territory, payment-provider agreements | — | 8k–20k |
| Other external | Accessibility audit; QSA (PCI SAQ-A) consultation | — | 5k–13k |
| Cloud (monthly, docs/43) | Closed beta: US$60–185. Small production: US$180–460. Medium: US$435–1,080. | — | per month |
| Maintenance after launch | Dependency and security updates, monitoring, small fixes | 0.5–1 pw / month | 1k–3k / month |

**Compared with the Phase 3 estimate** (33–58 pw; US$73k–210k), remaining engineering falls to 24.5–45 pw
(US$52k–163k):
- **CSMS and offline reconciliation:** the layer is built, so only the hardware-in-the-loop work remains.
- **Operations UIs:** delivered in Phase 4.
- **Deployment work:** delivered in Phase 4.

The largest remaining risks are external dependencies:
- charger and CSMS access;
- payment-provider onboarding;
- vendor API access;
- legal review.

### Revised work breakdown after Phase 5 (2 Dec 2026)

See `docs/phase5-completion-report.md` §18–19: remaining engineering 912–1,680 h (≈ 23–42 pw), US$53.6k–162.4k (XCD 144.7k–438.5k); the energy-only pilot path is 88–192 h.
