> **Historical (Phase 3).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [the developer handbook](handbook/README.md) in the [developer handbook](handbook/README.md).

# 30 · Phase 3 final report — closed-beta readiness and product completion

For Christopher Alexis, REAP · 30 Nov 2026 · branch `feature/tropos-closed-beta-readiness` · draft PR #3

## 1 · Executive summary

Phase 3 built every closed-beta blocker that can be built without third parties:
- real sign-in (OIDC → Tropos sessions, MFA for privileged roles, instant revocation);
- staging/production safety guards;
- observability, durable jobs and shared rate limits;
- privacy tooling (export, erasure, retention);
- the remaining Operations screens and the Energy asset-management workflows;
- the Driver's live features with native build configuration;
- provider-neutral integration contracts for payments, solar vendors, telematics and OCPP.

A structured security review found and fixed a **high-severity rate-limit bypass** and a log-redaction gap.

Results:
- 218 unit/API tests, 179 on PostgreSQL 16 and 31 browser tests pass.
- A staging-profile smoke test against a mock identity provider runs in CI.

**Tropos is not ready for a closed beta yet.** The remaining blockers are owner decisions and
external work: an identity-provider tenant, counsel's privacy approval, an independent penetration
test, staging hosted on REAP accounts with tested backups, named operational owners, and native
builds on REAP's Apple/Google/Expo accounts.

## 2 · Changes by application

| Application | Phase 3 changes |
|---|---|
| **Core** | Profiles and guards; Tropos sessions with rotating refresh and reuse detection; MFA; invitations, recovery, deactivation, admin bootstrap; redacting logs, error reports, alerts, health; PostgreSQL rate limiting with trusted-proxy IPs; job queue; privacy export, erasure, retention; delete protection; object storage (local/S3) with validated uploads; maintenance plans, assignment, alarms, report schedules; notifications and push tokens; charger code resolution; receipts; client crash reports; payments (checkout, signed webhooks, reconciliation); read-only vendor polling (SolarEdge); telematics contract; EV-vs-solar balance; migrations 0007–0008 |
| **Operations** | All 27 screens on Core, including schedule, depot, roles & data access, privacy notice, decarbonisation and grid; organisation onboarding and access administration; sign-in for staging; prototypes, test controls and role switching hidden outside demo; corrected fleet status board and month labels |
| **Energy** | Sign-in for staging; site onboarding and equipment register; hourly/daily/monthly/annual views with freshness; documents and images; preventive plans, technician assignment, alarms → work orders, service history; scheduled client reports |
| **Driver** | OIDC + PKCE sign-in with keystore tokens; QR scanning and typed codes; session recovery; offline banner; notification inbox and preferences; push registration; receipts; privacy controls; telematics consent; deferred features labelled; design persona and sample figures removed from live builds; EAS profiles and native identifiers |

## 3 · Updated architecture

See `docs/02-architecture.md` (Phase 3 diagram):
- **Identity.** A managed IdP authenticates, and Core issues short, revocable sessions.
- **Data and jobs.** One PostgreSQL database holds data, sessions, jobs and rate limits, with RLS as the second authorisation layer.
- **Documents.** Object storage holds documents.
- **Integrations.** Each sits behind a read-only or provider-neutral contract, with simulators implementing the same contracts.
- **Observability.** Logs, error reports and alerts are redacted before leaving the process.

## 4 · Previous versus current functionality

| Area | End of Phase 2 | End of Phase 3 |
|---|---|---|
| Sign-in | Dev tokens; OIDC verification only | OIDC → Tropos sessions, MFA, revocation, recovery, invitations; dev sign-in refused outside demo |
| Operations screens on live data | 21 of 27 | 27 of 27 |
| Energy | Portfolio, site, work orders, reports | + onboarding, documents, 4 resolutions, plans, assignment, alarms, history, schedules |
| Driver live mode | Charging, wallet, history, support | + real sign-in, scanning, notifications, privacy, receipts, recovery, offline, EAS config |
| Payments | Capture/refund simulator, outbox | + hosted checkout, signed webhooks, reconciliation, failed payments |
| Vendors | 12 simulated normalisers | + polling framework and first live read-only connector (unverified) |
| Ops readiness | None | Logs, alerts, health, jobs, backups verified, staging smoke in CI |
| Tests | 144 unit/API, 106 on PostgreSQL, 20 e2e | 218 unit/API, 179 on PostgreSQL, 31 e2e, staging smoke, load test |

## 5 · Test results

The full table is in `docs/09-testing.md`. All suites pass:
- 218/218 unit and API tests;
- 179/179 on PostgreSQL 16;
- 31/31 e2e;
- 15/15 staging smoke checks;
- backup → restore → verify;
- load test: 377 req/s, 0 errors, p95 ≤ 145 ms on one local instance.

Not executed, with reasons: native builds and devices, screen readers, real external services,
the Docker image build, and an independent pen test.

## 6 · GitHub commits and pull request

Draft **PR #3** `feature/tropos-closed-beta-readiness → feature/tropos-ecosystem-beta-readiness`,
about 20 commits in priority order (auth → observability → privacy → Operations → Energy →
Driver → integrations → security → docs). No merges, no force-pushes, `main` untouched. CI failures
were fixed at the cause (version-matched pg tools; sign-in limiter scope; e2e rate-limit config).

## 7 · Deployment readiness

- **Code: ready for staging.** Guards, migrations, the bootstrap CLI, health checks, backup scripts and the compose template with a migrate step are in place.
- **Infrastructure: not provisioned.** It needs REAP's approval and REAP-owned accounts (`docs/20-environments.md`).
- **Not built here:** the Docker image (no daemon available). Native apps need EAS accounts.

## 8 · External beta readiness

**Not met. Gate C, by item:**

| Item | Status |
|---|---|
| Authentication | Built; real IdP tenant pending |
| Privacy review | Pack prepared; counsel pending |
| Independent security testing | Not started |
| Hosted infrastructure with backups | Templates and scripts only |
| Operational ownership | Not named |

Gates:

| Gate | Status |
|---|---|
| A — internal integrated demo | Met |
| B — engineering maturity | Met for the code base |
| C — closed beta with invited users | Not met |
| D — staging under REAP accounts | Procedure ready, not provisioned |
| E — real equipment and payments | Not started, by policy |

## 9 · Outstanding technical and security risks

- No independent penetration test.
- Energy hosting must add a CSP.
- Host-level small counts.
- No upload malware scanning.
- Session-secret rotation logs everyone out.
- Web tokens in `sessionStorage`.
- Simulated integrations hide real-world variability: OCPP firmware quirks, provider webhook formats, vendor quotas.
- The OCPP offline reconciliation job is not built.
- Moderate Expo tooling advisories.

Register: `docs/25-security-review.md`, `docs/11-backlog.md`.

## 10 · Required third-party accounts and services (all in REAP's name)

- Identity provider (with MFA and PKCE clients).
- Hosting for the API and web apps.
- Managed PostgreSQL 16 with point-in-time recovery.
- S3-compatible storage.
- Secret manager.
- Error reporting and alerting/uptime.
- Expo/EAS, Apple Developer and Google Play.
- Payment provider (merchant account plus sandbox).
- CSMS hosting (CitrineOS) or a managed CPMS.
- Inverter vendor API access.
- Telematics aggregator trial.
- Domain/DNS.

## 11 · Decisions and approvals required from REAP

1. Choose the IdP and approve staging hosting (paid services; no public URL without approval).
2. Name the incident, operations and data-protection owners.
3. Counsel approves the privacy notice, retention periods and DPIA.
4. Commission the penetration test.
5. Choose the payment provider and confirm tax-invoice requirements with the accountant.
6. Confirm which inverter manufacturers are installed, and authorise the first read-only key.
7. CSMS: CitrineOS self-hosted or managed CPMS, plus a list of the charger models.
8. Set the host-level small-count suppression threshold.
9. Approve internal Android and TestFlight builds (store submission stays off until approved).
10. Approve merging PRs #1 → #2 → #3 in order.

## 12 · Estimated remaining development hours and costs

About **1,300–2,300 engineering hours (33–58 person-weeks)**, roughly **US$73k–210k**. External
reviews (pen test, legal/privacy, accessibility, QSA) are an extra US$20k–50k. All figures ±40%.
The breakdown is in `docs/12-plan.md`.

## 13 · Recommended developer skill set

- Senior TypeScript full-stack: Hono/Node, PostgreSQL with RLS, React.
- React Native/Expo with EAS and store-release experience.
- Part-time integration specialist: OCPP 1.6J/2.0.1 and a CSMS; inverter vendor APIs; payment gateways in the Caribbean.
- Security-minded DevOps: IaC, secrets, backups, monitoring.
- Access to a privacy lawyer and a pen-test firm.

## 14 · Next development milestones

1. **Staging live** on REAP accounts: IdP, database, storage, alerts, restore drill (≈ 2–3 weeks after approval).
2. **Driver internal builds** on Android and iOS via TestFlight, plus device QA and accessibility (≈ 3–4 weeks).
3. **Pen test and privacy sign-off**, then fixes. Gate C review.
4. **Closed beta** (8–12 weeks) following `docs/27-beta-handbook.md`.
5. **First real integrations** under authorised test plans: payment provider sandbox, CSMS with one bench charger, and one verified inverter connector.
6. **Production launch checklist** (`docs/28-launch-checklist.md`), then a controlled pilot.
