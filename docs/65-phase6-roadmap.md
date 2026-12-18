# 65 · Phase 6 roadmap: from internal acceptance to pilots and a closed beta (3 Dec 2026)

> **Historical (Phase 6).** For the current state and remaining work see [00-current-status.md](00-current-status.md) and [qa/remaining-developer-work.md](qa/remaining-developer-work.md).

**Status: a plan with indicative ranges, not quotes or commitments.** Nothing in it has been provisioned, purchased or authorised.

## Shape of Phase 6

Three stages, each with its own entry and exit evidence. Each stage can stop without wasting the previous one.

| Stage | What goes live | Deployment profile | Real external systems |
|---|---|---|---|
| **A · Energy pilot** | Tropos Energy for 1–3 consenting clients: CSV imports first, then verified Huawei data | `energy_production` | Hosting, IdP, object storage, ClamAV, alerting; Huawei FusionSolar after verification |
| **B · Operations pilot** | Tropos Operations for REAP's own team and one partner organisation: organisations, fleets, sites, maintenance. Charging is proven on one charger in staging | `energy_production` in production; `beta_staging` for charging | CitrineOS in staging, one authorised physical charger (hardware-in-the-loop) |
| **C · Integrated charging and Driver closed beta** | Driver on internal store tracks for invited testers. Real charging on authorised chargers. Real payments in the provider's sandbox, then live only with explicit REAP authorisation | `beta_staging`, then an approved production profile | Payment provider, app stores, push, maps; telematics optional |

Live charging and live payments stay **off** until Stage C's entry criteria are met **and** REAP authorises them in writing.

## Assumptions behind every number

- **Effort:** hours of a competent human engineer. 1 person-week = 40 h. Uncertainty is ±40 % until a discovery sprint confirms the scope.
- **Rates** (unchanged from docs/12 and the Phase 5 report): general full-stack or mobile **US$45–75/h**; OCPP and energy-integration specialist **US$90–140/h**. These are planning ranges for regional or near-shore contractors, not market research.
- **Currency:** XCD at the ECCB peg of 2.70 per US$.
- **Cloud prices:** docs/43, taken from official pricing pages checked 30 Nov 2026. Confirm them before committing.
- **External service fees** (penetration test, legal, accessibility) are the Phase 5 planning ranges, not new quotes.
- **AI-assisted work:** Claude can do much of the coding, testing and documentation. Phase 5.x was produced this way. The estimates are **not** reduced for that, because the binding work in Phase 6 is physical, contractual or requires independent humans. The section "Claude vs human work" separates the two.

## Stage A · Energy pilot

| Work package | Hours | Rate class | Notes |
|---|---|---|---|
| Staging and pilot bring-up on REAP accounts: IdP with MFA, managed PostgreSQL with point-in-time recovery, object storage, ClamAV, secrets, alerts, CI deploy, provider restore drill | 60–140 | General | The runbook (docs/58) and container are ready |
| Energy pilot support: onboarding clients, import corrections, report clarifications, fixes (4 weeks) | 80–160 | General | |
| Energy follow-ups: report wording for non-technical owners, provenance rollups if volume needs them | 20–40 | General | |
| Huawei FusionSolar verification and 14-day parallel run (docs/56) | 16–32 | Specialist | Plus about 4 h of REAP staff time for daily comparisons |
| *Optional:* SmartLogger edge gateway | *40–60* | *Specialist* | Only if the portal API is insufficient |
| **Stage A total (without the optional item)** | **176–372 h** | | **US$8.6k–30.0k · XCD 23.3k–80.9k** |

**Entry criteria:**
- REAP has approved this plan;
- hosting and IdP accounts exist in REAP's name;
- a privacy notice and client data agreements have been reviewed by counsel;
- the restore drill has passed on the provider.

**Exit criteria:**
- each pilot client has had at least 4 weeks of reports;
- there has been no Severity 1 incident;
- import corrections are audited;
- the Huawei parallel run is within ±2 % (or Huawei is kept on CSV);
- each client confirms in writing that the reports are understood.

## Stage B · Operations pilot

| Work package | Hours | Rate class | Notes |
|---|---|---|---|
| CitrineOS staging, first physical charger, hardware-in-the-loop protocol (docs/48) | 160–320 | Specialist | Needs an authorised charger and site access |
| Operations view-model split of `OpsApp.tsx`, with component tests first | 60–120 | General | Reduces risk R-18 before more people depend on it |
| Operator role set-up, alert routing, operational training material | 20–40 | General | |
| Operations pilot support (4–6 weeks) | 80–160 | General | |
| **Stage B total** | **320–640 h** | | **US$21.6k–68.8k · XCD 58.3k–185.8k** |

**Entry criteria:**
- Stage A is stable;
- a charger owner has authorised the test in writing;
- the integration-test plan is approved (docs/06).

**Exit criteria:**
- the hardware-in-the-loop protocol has passed: start, stop, meter values, offline recovery, remote reset and firmware quirks recorded;
- multi-instance CSMS ingest has been confirmed on the staging database (R-01 regression);
- the operators have completed the pilot tasks without engineering help.

## Stage C · Integrated charging and Driver closed beta

| Work package | Hours | Rate class | Notes |
|---|---|---|---|
| Payment provider: adapter, sandbox, provider idempotency keys, webhook reconciliation, refunds, certification | 80–160 | General | Exactly-once execution at the provider is only as strong as the provider's own idempotency support |
| Driver native: EAS builds, device QA on iOS and Android, VoiceOver and TalkBack, internal store tracks | 120–200 | General | Needs REAP's Apple and Google developer accounts |
| Device location, push notifications, licensed maps and routing | 40–80 | General | Location permission rationale is required; configuration check updated |
| Closed-beta support and fixes (8–12 weeks) | 240–400 | General | |
| **Stage C total** | **480–840 h** | | **US$21.6k–63.0k · XCD 58.3k–170.1k** |
| *Optional:* telematics study and first provider | *120–200* | *General* | *US$5.4k–15k* |

**Entry criteria:**
- Stage B has passed;
- an **independent penetration test** has been done and high findings fixed;
- the tax-invoice format has been approved by REAP's accountant;
- consumer terms and the privacy notice have been reviewed by counsel;
- the payment provider has been chosen and its sandbox integration passed;
- REAP has given written authorisation for live charging on named chargers.

**Exit criteria (to consider commercial production):**
- 8–12 weeks of beta, with reconciliation matching provider settlement every week;
- no unresolved Severity 1 or 2 incidents;
- device accessibility pass;
- support playbook in use;
- REAP approval at each gate (docs/60).

## Totals

| | Hours | USD | XCD |
|---|---|---|---|
| Stages A + B + C (without optional items) | **976–1,852 h (≈ 24–46 person-weeks)** | **51.8k–161.8k** | **140.0k–436.8k** |
| Optional: SmartLogger gateway, telematics | 160–260 h | 9.0k–23.4k | 24.3k–63.2k |

**Comparison with the Phase 5 estimate** (912–1,680 h):
- Phase 5.5 removed the "remaining fixes" package and resolved R-01;
- this plan adds pilot support for Stages A and B and the Operations refactor;
- it moves telematics to optional.

## External services and one-off costs (indicative, from the Phase 5 report)

| Item | USD | XCD | Stage |
|---|---|---|---|
| Independent penetration test | 8k–20k | 21.6k–54k | Before C |
| Legal and privacy (data processing agreements, terms, notice, tax-invoice rules) | 8k–20k | 21.6k–54k | A (notice), C (terms) |
| Accessibility audit and PCI SAQ-A consultation | 5k–13k | 13.5k–35.1k | C |
| Hardware (charger access, edge gateway): to be quoted | 3k–15k | 8.1k–40.5k | B |
| App store accounts | Apple US$99/year, Google US$25 one-off | | C |

## Infrastructure and operating costs (monthly, docs/43)

| Period | USD / month | XCD / month |
|---|---|---|
| Stage A pilot (staging + `energy_production`, small, ClamAV included) | 60–185 | 162–500 |
| Stages B–C (adds CitrineOS hosting: its own PostgreSQL and broker) | 120–300, plus CSMS hosting | 324–810, plus CSMS hosting |
| Small production after the beta | 180–460 | 486–1,242 |
| Maintenance engineering after launch | 1k–3k | 2.7k–8.1k |

**Not included:**
- payment fees per transaction;
- vendor API and telematics fees;
- SMS and domains;
- REAP staff time.

## Security and compliance track (runs across all stages)

1. Private staging that mirrors production, with backups, alerting and restore drills on the real provider (A).
2. A real IdP with MFA for privileged roles. Platform-admin access is reviewed quarterly (A).
3. Privacy notice, data processing agreements with pilot clients, and retention periods confirmed by counsel (A).
4. Independent penetration test, with fixes and a retest (before C).
5. PCI scope kept to SAQ-A through hosted checkout. No card data touches Tropos (C).
6. Tax invoices: format and numbering approved by REAP's accountant. Until then, receipts stay "sandbox, not a tax invoice" (C).
7. Incident response exercised once in staging, with a tabletop for a payment incident (B–C).

## Commercial decisions REAP must make

| Decision | Needed by |
|---|---|
| Hosting provider and region; who holds the accounts | Stage A start |
| IdP (managed OIDC provider) | Stage A start |
| Pilot clients and their data agreements | Stage A start |
| Energy pricing to clients (SaaS tiers in docs/49 have no prices) | Before invoicing anyone |
| Charger hardware and site for the hardware-in-the-loop test; CSMS build or buy (docs/24) | Stage B start |
| Payment provider and merchant account | Stage C start |
| Charging tariffs, idle-fee policy, refund policy | Stage C start |
| Penetration-test vendor | Before C |
| Second territory (only with verified tax and legal inputs) | After the beta |

## Claude vs human work

| Claude can do (with human review) | Humans must do |
|---|---|
| Application code, migrations, tests, adapters written against provider documentation and sandboxes | Open accounts and sign contracts (hosting, IdP, payments, app stores, vendors) |
| Refactors behind tests (for example `OpsApp.tsx`) | Physical work: connecting a charger, site access, the hardware-in-the-loop run, edge gateways |
| Documentation, runbooks, test plans, release notes | Testing on real phones with real accessibility settings and field connectivity (Carriacou) |
| Analysing logs and incidents and proposing fixes | **Independent** penetration testing (it cannot be done by the party that wrote the code) |
| Preparing reconciliation reports for review | Legal, privacy, tax and accounting judgements; authorising live charging and live payments |
| Load-test scripts and their analysis | Senior engineering review of the full stack before production (R-21); on-call and incident command |

## Update at the end of the Phase 6 session (3 Dec 2026)

**Done in code:**
- WS1 (release consolidation and preflight);
- WS2 (`cli.mjs verify`, runbook, provider matrix);
- WS3 (data-integrity fixes);
- WS4–5 (owner onboarding, REAP facility record, backfill, pilot programme);
- WS7 (Driver testing procedure);
- the WS8 MVP (Tropos Transition on synthetic data);
- first WS6 steps (Operations extraction, HIL verifier).

**Effect on the Stage A estimate:** bring-up and pilot preparation are smaller.
- Verification tooling, templates, onboarding and the pilot programme now exist.
- **Revised Stage A: 140–320 h (US$7.0k–26.1k; XCD 19.0k–70.4k)**, down from 176–372 h. The packages:
  - bring-up 40–110 h (was 60–140);
  - pilot support 80–160 h (unchanged);
  - Energy follow-ups 4–18 h (was 20–40);
  - Huawei verification 16–32 h specialist (unchanged).

**Added stage: 6T · Tropos Transition, Grenada institutional pilot:**
- 300–580 h (US$13.5k–43.5k; XCD 36.5k–117.5k), from docs/69 §7;
- excludes institutional time, legal agreements and any in-country hosting.

**Revised total for A + B + C + 6T (without optional items):**
- **1,240–2,380 h (≈ 31–60 person-weeks);**
- **US$63.7k–201.4k; XCD 172.0k–543.7k.**
- Assumptions as above: general US$45–75/h, specialist US$90–140/h, ±40 %.

## Update at the end of Phase 6.2 (3 Dec 2026)

**Done in code:**
- Transition release integrity, monthly analytics, methodology governance, stated uncertainty and data quality;
- templates and the wizard, plus a workshop package;
- policy and project intelligence;
- reports and exports;
- Operations finance view models and payment reconciliation cases;
- Energy onboarding by segment, with synthetic samples.

**Effect on the estimates:**

| Stage | Phase 6 estimate | Revised | Why |
|---|---|---|---|
| A · Energy pilot | 140–320 h | 136–312 h | Onboarding checklist and samples exist. Pilot support unchanged |
| B · Operations pilot | unchanged | unchanged, minus 4–8 h | The reconciliation workflow exists. A provider integration is still needed and is unchanged |
| 6T · Transition Grenada pilot | 300–580 h | **220–470 h** | docs/69 §7 |

**Revised total for A + B + C + 6T (without optional items):**
- **≈ 1,152–2,254 h (≈ 29–56 person-weeks);**
- **≈ US$59.7k–192.0k; XCD 161.3k–518.4k.**
- Same assumptions: general US$45–75/h, specialist US$90–140/h, ±40 %.

Nothing has been provisioned, purchased or authorised.

## Update at the end of Phase 6.3 (3 Dec 2026)

**Newly costed required items:**
- the top-up reconciliation role (P-1): 4–8 h;
- display time zone per organisation (P-2): 6–10 h.

**Revised total for A + B + C + 6T:**
- **≈ 1,162–2,272 h;**
- **≈ US$60.2k–193.4k; XCD 162.4k–522.0k** (previously 1,152–2,254 h).

**Optional maintainability package** (docs/handbook/11-technical-debt.md): 82–139 h. It covers:
- module splits;
- OpenAPI request and response schemas;
- Mermaid validation in CI;
- reconciling the design samples.

**Onboarding:**
- The roadmap had no explicit ramp-up allowance. The handbook is estimated to save 24–64 h per incoming developer (`docs/phase6.3-completion-report.md` §12).
- Treat that as reduced overrun risk, not a lower estimate.

## Update at the end of Phase 6.4 (5 Dec 2026)

**Done in code (tested):** least-privilege reconciliation role (P-1, granted to nobody), local reporting periods (most of P-2), API schemas for the money paths, Operations data states, documentation checks.

**Effect on the estimates:**
- P-1 is reduced from 4–8 h to a REAP decision and a 1–2 h grant with a test.
- P-2 is reduced from 6–10 h to 4–6 h (display formatting per organisation only).
- OpenAPI schemas: 16–30 h becomes 8–16 h for the remaining areas.
- The Stage A–C and 6T totals are otherwise unchanged. This session does not re-estimate them.

Nothing has been provisioned, purchased or authorised. Closed-beta and commercial readiness are **not** claimed.

## Update at the end of Phase 6.5 (5 Dec 2026)

**Done in code (tested):**
- P0 data-integrity and session fixes across Operations, Energy and the Driver;
- payment exception cases;
- Transition completeness;
- Energy pilot pathway and checklist (docs/74);
- scanner reliability.

**Effect on the estimates:**
- Stage A (Energy pilot) loses about 8–16 h of pilot-preparation engineering;
- no other stage changes;
- this phase does not re-estimate the totals (docs/65, Phase 6.2 update).

No readiness beyond "implemented and tested on synthetic and imported data" is claimed.

## Update at Phase 6.7.2 (6 Dec 2026)

**Done:**
- Phase 6.6 QA (22 defects);
- Phase 6.7.1: real World Bank ingestion with licence and integrity controls;
- Phase 6.7.2 (core): Transition public-data profile, country comparison, quality view, document references.

**Next:**

| Micro-phase | Scope | Indicative effort | Depends on |
|---|---|---|---|
| 6.7.2 completion | CARICOM/OECS membership verified on the official pages; more document references (NDCs per Party, energy policies) | 1–2 days | Network access or owner check |
| 6.7.3 | NASA POWER adapter (resource, modelled PV kept apart from measured); Open Charge Map adapter against fixtures; Operations and Driver reference layers | 1–2 weeks | Hosts allowed; OCM API key; licence reviews |
| 6.7.4 | Scheduled refresh and suspension UI; Experience Centre modes; handover | 1 week | — |
| Clearances | IEA terms (unlocks API/export of 5 energy series); public-repository publication of World Bank data | Owner and legal | Permission requests 1, 7 |
