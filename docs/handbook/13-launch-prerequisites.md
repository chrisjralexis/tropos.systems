# 13 · Commercial launch prerequisites (single source of truth)

This page lists what must be true before each kind of real use, and the decisions only REAP can make. It summarises and links to the detailed documents:
- state today and gates: [docs/00](../00-current-status.md);
- every open owner action, with what it blocks: [owner action register](../qa/owner-action-register.md) (it wins over this page where they differ);
- risks: [docs/64](../64-risk-register.md);
- **the first pilot: every decision with its options, and the drafts to sign:** [docs/108](../108-first-pilot-review-package.md) (not approved);
- assessments by others: [docs/109](../109-independent-assessment-packages.md);
- costs: [docs/93](../93-infrastructure-schedule-and-budget.md); order of work: [docs/89](../89-roadmap-c9-to-e.md).

## 1 · Prerequisites by stage

| Prerequisite | Energy pilot (Energy-only production) | Operations pilot (charging, simulated payments) | Driver closed beta (real charging and payments) | Transition Grenada pilot |
|---|:-:|:-:|:-:|:-:|
| Independent review of the release candidate (an owner decision of December 2026 defers it; the consolidation on `main` is done) | ● | ● | ● | ● |
| Provider account; managed PostgreSQL, bucket, ClamAV, TLS and alerts; secrets in a secret manager (docs/67) | ● | ● | ● | ● (hosting of government data agreed) |
| Identity-provider tenant with MFA; first administrator bootstrapped | ● | ● | ● | ● |
| Backup drill passed on the chosen provider (rehearsed on a new server of our own in C.10.8, which does not replace it); RPO/RTO agreed (docs/58) | ● | ● | ● | ● |
| Privacy: retention periods and DPIA reviewed by counsel (docs/19); data agreements with clients or institutions | ● | ● | ● | ● |
| Pilot clients selected; CSV onboarding (docs/73), rehearsed with invented customers in C.10.8; Huawei only after commissioning and ±2 % validation | ● | | | |
| CitrineOS staging and HIL bench with one authorised charger (docs/48) | | ● | ● | |
| Payment provider chosen and integrated (sandbox, then a small live pilot); settlement lookup for reconciliation; top-up reconciliation role (P-1) | | | ● | |
| App-store accounts, EAS builds, licensed maps and routing, push notifications (docs/70, docs/55) | | | ● | |
| Display time zone per organisation (P-2), if any tenant is outside Grenada's zone | | ● | ● | |
| Institutional workshop held; definitions approved by the institutions; deadlines agreed (docs/71) | | | | ● |
| Terms of service, privacy notice and support procedure published | ● | ● | ● | ● |
| Repository settings: branch protection is in force; secret scanning, push protection and private vulnerability reporting still to be confirmed by the owner (OA-03) | ● | ● | ● | ● |
| Field and Edge, if a pilot uses them: employee trial (docs/99), laboratory and bench test (docs/100) | ● | | | |

## 2 · Decisions required from REAP

| # | Decision | Why it blocks | Reference |
|---|---|---|---|
| D-1 | **Decided and done, December 2026:** squash merge to `main`; the release candidates are tagged | — | docs/96 |
| D-2 | Hosting provider and region (and, for Transition, where government data may be hosted) | No environment can be created | docs/59, docs/67 §2 |
| D-3 | Identity provider (Entra ID, Auth0, Supabase Auth …) | Staging and production sign-in | docs/20 |
| D-4 | Payment provider (WiPay, PowerTranz/FAC, a bank gateway) | Real payments and reconciliation | docs/21 |
| D-5 | Who holds `finance_reconciler` (proposal P-1; the role exists since Phase 6.4 and is held by nobody) | Top-ups with an unknown outcome cannot be resolved | `docs/phase6.4-progress.md` §C |
| D-6 | Display time zone per organisation before a second territory (proposal P-2) | Wrong local times outside Grenada's zone | same |
| D-7 | Energy pilot clients and the data agreement | Pilot start | docs/68 |
| D-8 | Map tile and routing providers (licensed) | Driver maps beyond pins on a plain background | docs/55 |
| D-9 | Retention periods, and who approves an erasure (with counsel) | Privacy compliance | docs/19, OA-C108-02 |
| D-10 | Whether, and when, to approach Grenada's institutions for the Transition workshop | Transition pilot | docs/69, docs/71 |
| D-11 | Whether to rewrite the public repository's history to remove early invented contact details (no credentials were found) | Public exposure of old commits; a rewrite breaks the stacked PRs | `docs/security/history-scan.md` |
| D-12 | Licence and ownership wording for the public repository (no licence is granted today; "UNLICENSED") | IP position | README "Ownership and licence" |
| D-14 | Who may open and resolve payment exception cases (a capture reported after failure); the provider's settlement evidence format | Late captures cannot be settled in production | `docs/phase6.5-progress.md` §4 |
| D-15 | Energy pilot: confirm the Conference facility's as-built details and choose the first clients | Pilot start | docs/74 |
| D-13 | The provider settlement day used by daily reconciliation, and the billing time zone for subscriptions; any territory with a non-calendar fiscal or VAT period | Dates off by one day near midnight; tax periods | `docs/phase6.4-progress.md` §D |

## 3 · Not prerequisites (already done in code)

The following exist and are tested on synthetic data (evidence in [docs/00](../00-current-status.md)):
- isolation by database RLS;
- idempotent money handling with uniqueness backstops;
- reconciliation cases;
- audit sealing;
- production start-up guards;
- backup and restore tooling;
- CSV energy onboarding;
- Transition release integrity.

They have not been reviewed by an independent person.
