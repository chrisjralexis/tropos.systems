> **Historical (Phase 2).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [Launch prerequisites](handbook/13-launch-prerequisites.md) in the [developer handbook](handbook/README.md).

# 17 · Security pack and release gates

> **Superseded for current status (Phase 5.5, 3 Dec 2026).** This document is kept as the record of when it was written. For current status, read [62-developer-handover.md](62-developer-handover.md) and the feature-readiness matrix in [63-feature-readiness.md](63-feature-readiness.md).

This pack contains the threat model, security checklist, DPIA framework, incident response, backup
and recovery, and the readiness assessment against gates A–E. Status is as of 30 Nov 2026 on
`feature/tropos-ecosystem-beta-readiness`. For implemented controls and the regulatory position, see
`05-security-privacy.md`. This document doesn't repeat them.

## 1 · Threat model (STRIDE summary)

| Asset / flow | Threat | Mitigation in code | Residual / owner |
|---|---|---|---|
| Sign-in tokens | Spoofing, token replay after sign-out | OIDC JWKS (iss/aud/alg pinned); dev tokens carry a session epoch, and "sign out everywhere" or deactivation invalidates them immediately (tested) | Managed IdP tenant not yet chosen (REAP) |
| Privileged roles (platform admin, operator, gov) | Account takeover | MFA required by the `amr` claim for privileged roles in OIDC mode (tested with a mock JWKS) | Enrol the real IdP with MFA policies |
| Tenant data | Information disclosure across organisations | App checks **and** PostgreSQL RLS (`tropos_app`, tenant GUCs); `x-tropos-tenant` narrowing; cross-tenant negative test on every endpoint | Periodic RLS review |
| Money (wallet, refunds, receipts) | Tampering, double spend, repudiation | Integer minor units; idempotency keys; row-locked finalisation; outbox refunds; gap-free receipt sequence; append-only audit | Reconciliation with a real acquirer (not connected) |
| Tariffs | Tampering with prices or back-dating | Versions immutable to the app role; no back-dating; VAT from territory configuration | — |
| Charger commands | Elevation, unsafe operations | `chargers.command` permission, audited lifecycle, success never inferred; energy control has no permission and returns 403 | Real CSMS integration plan |
| Telemetry ingestion | Poisoned or replayed vendor data | Raw payload stored with SHA-256 (dedupe); normalisation errors recorded; `energy.write` required; simulation-only route | Signed vendor webhooks when real |
| Aggregate reports | Re-identification | Groups under 5 suppressed; no identifiers (leak-scan test) | Ministry methodology sign-off |
| Operations web | XSS, clickjacking | React app CSP without `unsafe-eval`; `frame-ancestors 'none'`; dotfiles 404; API proxy fails closed | Inline styles still need `style-src 'unsafe-inline'` |
| Availability | DoS | Per-IP rate limit, 64 KB bodies, timeouts | Shared rate-limit store and WAF at deployment |

## 2 · Security checklist (beta)

| # | Item | Status |
|---|---|---|
| 1 | Secrets never committed; scanner in CI | ✅ done |
| 2 | Production config guards (no dev auth, no simulation) | ✅ done (tested) |
| 3 | RLS enforced as a non-superuser in CI | ✅ done |
| 4 | Cross-tenant negative tests for every endpoint | ✅ done (OpenAPI contract test keeps routes documented) |
| 5 | MFA for privileged roles | ✅ enforced in OIDC mode · ⏳ real IdP |
| 6 | Session revocation (sign out everywhere, deactivation) | ✅ done |
| 7 | Data access logging (fleet telemetry views, statement exports, reports) | ✅ done |
| 8 | Dependency audit (high/critical) | ✅ 0 high/critical · 3 moderate in dev tooling (minimatch) |
| 9 | Encryption at rest, backups with tested restore | ⏳ depends on the host (gate D) |
| 10 | Central logging with PII redaction and alerting | ⏳ not started |
| 11 | Retention jobs and data-subject request workflows | ⏳ not started (needs counsel) |
| 12 | Independent penetration test | ⏳ before any real user data (gate C) |

## 3 · DPIA framework (to complete with counsel)

For each processing activity, record the purpose, lawful basis, data categories, data subjects,
recipients, retention, transfers, risks and mitigations.

| Activity | Data | Lawful basis (proposed) | Key risks | Mitigations already in code |
|---|---|---|---|---|
| Public charging account | Name, email, wallet, sessions | Contract | Payment fraud, profiling | Minimal fields; integer ledger; audit |
| Vehicle telemetry (consented) | SoC, odometer, location (separate scope) | Consent | Tracking individuals | Scoped, revocable consent; revocation erases the data; stale/unavailable shown honestly |
| Fleet management | Assignments, vehicle telemetry | Employer legitimate interest (verify) | Workplace monitoring | Fleet telemetry views are audited; location needs an explicit grant |
| Energy monitoring | Site generation and consumption | Contract (client) | Occupancy or business inference | Tenant and site scoping; technicians see no money |
| Government reporting | Aggregates only | Public task (verify) | Re-identification | Suppression below 5; leak-scan test |

Open items: confirm when the Grenada Data Protection Act 2023 commences, appoint a data-protection
owner at REAP, and approve the privacy notice text (the Driver privacy screen is still a design sample).

## 4 · Incident response (outline)

1. **Detect**: alerts on health, error rate, failed sign-ins, outbox failures (MAX_ATTEMPTS reached)
   and unusual exports. *Alerting is not wired yet.*
2. **Triage** (owner: REAP technical lead, to be named): set the severity (S1 data exposure or money
   at risk; S2 service down; S3 degraded) and open an incident log.
3. **Contain**: deactivate accounts (`POST /v1/users/:id/deactivate`, effective immediately), revoke
   sessions, set `SIMULATION`/feature flags, and block origins.
4. **Investigate**: the append-only audit log, with correlation ids on every response, and raw
   telemetry hashes.
5. **Notify**: affected organisations, and the regulator if the Act requires it. Counsel decides
   the timing.
6. **Recover and review**: restore (section 5), write a post-incident report, and add a test for the
   cause.

## 5 · Backup and recovery (target, not yet provisioned)

| Item | Target |
|---|---|
| Database | Managed PostgreSQL 16 with daily snapshots and point-in-time recovery (7–35 days) |
| RPO / RTO (beta) | ≤ 15 min / ≤ 4 h |
| Restore drill | Before gate C, then quarterly. Restore into a scratch environment and run `npm test -w @tropos/core-api` against it with `TEST_DATABASE_URL` |
| Migrations | Forward-only SQL in `database/migrations`, applied in order and recorded |
| Audit and receipts | Never deleted. Receipt sequences continue after a restore (gap-free per tenant and year) |

## 6 · Readiness gates A–E: assessment

Gate definitions follow the programme brief. This is a summary; the evidence is in the linked docs.

| Gate | Meaning | Status | Evidence | Blocking items |
|---|---|---|---|---|
| **A** | Internal integrated demo on synthetic data | ✅ **Met** | All three apps on one Core; scenarios A–E automated (`16-interoperability.md`); e2e 20/20 | — |
| **B** | Engineering maturity: CI, tests, docs, security baseline | ✅ **Met for the code base** | CI (types, unit, API on PGlite and PostgreSQL, web builds, e2e, secret scan, audit); this pack | Central logging and alerting (checklist item 10) |
| **C** | Closed beta with invited real users (synthetic chargers and payments) | ⏳ **Not met** | — | Managed IdP + MFA, approved privacy notice, pen test, staging host with backups, named on-call owner |
| **D** | Staging infrastructure under REAP accounts | ⏳ **Templates only** | `deploy/` (Dockerfile, compose); config guards | REAP approval and provisioning; secrets manager; restore drill |
| **E** | Real equipment and payment integrations | ❌ **Not started (by policy)** | Adapters and simulators; integration register | Authorised integration-test plans (`06-integrations.md`), acquirer onboarding (PCI SAQ-A), CSMS/OCPP certification, vendor API agreements |

### Phase 3 reassessment (30 Nov 2026)

| Gate | Status | New evidence | Still blocking |
|---|---|---|---|
| **A** Internal integrated demo | ✅ Met | Workflows 1–10 automated (`16-interoperability.md`); e2e 31/31 | — |
| **B** Engineering maturity | ✅ Met for the code base | CI: types, 218 unit/API tests, PostgreSQL 179/179, e2e, backup/restore, **staging smoke with mock IdP**, secret scan, audit; structured logging, alerts, jobs; security review with regression tests | Error/alert destinations to be provisioned |
| **C** Closed beta with invited users | ⏳ **Not met** | Auth (OIDC, MFA, sessions, revocation), privacy tooling, staging guards, beta handbook — all built and tested against mocks | ⛔ IdP tenant chosen and tested · ⛔ privacy notice and retention approved by counsel · ⛔ independent pen test · ⛔ staging hosted on REAP accounts with backups and a restore drill · ⛔ named incident/operational owners · native Driver builds on REAP accounts |
| **D** Staging under REAP accounts | ⏳ Procedure ready, not provisioned | `20-environments.md`, compose with migrate step, staging smoke | ⛔ REAP approval and provisioning |
| **E** Real equipment and payments | ❌ Not started (by policy) | Contracts + simulators: payments (signed webhooks, reconciliation), read-only SolarEdge connector, telematics, OCPP/CSMS strategy | ⛔ Provider/vendor/CSMS choices, credentials and authorised test plans |

**Closed-beta readiness is not declared.** Authentication is built but unverified against a real IdP;
privacy review, independent security testing, hosted infrastructure, backups and operational
ownership remain outstanding.

## 7 · Release gate checklist (per release)

1. `npm run check`, the e2e suite and the PostgreSQL API job are green on the release commit.
2. No open critical or serious accessibility violations on the Energy and Operations pages tested.
3. Every new endpoint is in `docs/api/openapi.yaml` and has a cross-tenant negative test.
4. Every visible figure has a source and freshness, or is labelled demo, sandbox or design sample.
5. The migration has been reviewed and has a rollback note. A backup was taken before applying it.
6. REAP has approved the release, and merges follow the order in `docs/18-merge-sequence.md`.

### Phase 4 reassessment (30 Nov 2026)

See `docs/40-phase4-report.md` §22.
- **A and B:** met. Gate B now includes the container image and smoke test in CI, the privileged-path and migration drift guards, and scale evidence.
- **C:** not met. Blocked by hosted staging, a real IdP, privacy review, a pen test and an on-call owner.
- **D:** ready to provision, not provisioned.
- **E:** not started by policy. The integration layers (CSMS, Huawei, chargebacks/journal) are ready for authorised tests.
