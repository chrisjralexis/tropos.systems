# Release notes: Tropos 1.0.0-rc.1 (release candidate)

**Status:**
- Candidate only, on branch `release/1.0` (draft PR #26 to `main`).
- **Not merged, not tagged, not published, not deployed.** Merging, tagging and publishing an image each need the owner's approval: OA-01, OA-07 and OA-24 in the [owner action register](qa/owner-action-register.md).
- Passing CI does **not** make this release production-ready; see the readiness gates in [00-current-status](00-current-status.md).

## What 1.0 contains

The first consolidated release of the Tropos ecosystem. Everything from the foundation phase to C.9.0 is in one branch:

| Product | In this release | Not in this release (simulated, off or not built) |
|---|---|---|
| **Tropos Core** | Multi-tenant API on PostgreSQL 16 with row-level security; roles, invitations, audit; jobs; outbox for messages; OIDC sign-in through the web servers; entitlements; backup and restore scripts; container image | A selected production identity provider; e-mail provider (SMTP adapter exists, off) |
| **Tropos Energy** | Portfolio, site overview and performance KPIs with provenance (hand-verified), alarms and work orders, inspections, documents with virus scanning, monthly reports with sign-off, reporting consent, CSV import, Energy Copilot card (demo model) | Live vendor connections (Huawei adapter built and tested synthetically); equipment control (disabled) |
| **Tropos Operations** | Charging network (sites, chargers, tariffs including the first tariff, sessions, disputes and refunds), support cases, maintenance, fleet (vehicles, CSV, readiness), organisation onboarding, platform console (approvals, incidents, jobs, messages, AI controls) | Real chargers (simulator; CitrineOS adapter not live-tested); real payments (sandbox); depot scheduler |
| **Tropos Driver** | Web build: map, charging journey, wallet (sandbox), history, receipts, garage, notifications, privacy | Native store builds and device testing; real payments; telematics |
| **Tropos Transition** | Jurisdiction onboarding, institutional invitations, submissions, four-eyes review and publication, MRV indicators, NDC tracker, public-data profile, regional comparison | Institutional use; cross-product reporting (off; production refuses it) |
| **Tropos Intelligence** | AI gateway with budgets, reservations, alerts, emergency switch; Anthropic adapter (off, mock-tested); in-process mock for demos | Any paid or external AI use |
| **Corporate website** | Static 11-page site, accurate status labels, strict CSP | Publication (built `noindex` by default); enquiries |

## Changes in C.9.0 (since C.8, `71a0f07`)

**Security and AI gateway:**
- AI-01: cached answers checked against the emergency switch and entitlements first.
- AI-02: token estimates.
- AI-03: uncapped settlement with overrun alerts.
- AI-04: error codes only.
- AI-05: concurrent idempotency and an abandoned-reservation sweep with administrator resolution.
- AI-06: budget removal; a zero budget is not an entitlement.

**Deployment assurance:**
- Validation of the resolved compose configuration.
- A rehearsal override that can never pass as staging.
- The database must use TLS in staging and production; CI tests `verify-full`.

**Energy:**
- Provenance honesty for derived KPIs (KPI-01).
- Negative readings excluded (KPI-02).
- Hand-calculated reference cases.
- The Copilot UI.
- Savings shown in currency (COP-01).
- Portfolio column definitions.

**Operations:**
- The first tariff of a site can be published from the UI (C9-OPS-01).
- Honest fleet-plan message (C9-OPS-02).

**Transition:** inline errors and confirmation for invitation revocation (TRN-01).

**Adapters (off by default, mock-tested):**
- Anthropic Messages API.
- SMTP e-mail.

**Release engineering:**
- Version `1.0.0-rc.1`.
- Release manifest.
- Inactive image publication workflow (scan, SBOM, provenance, approval).
- Licence inventory fix.
- Performance tier X (1,000 energy sites, 1,000 chargers, 10,000 vehicles).

**Documentation:**
- Owner's domain and hosting guide.
- Pilot packages for every product.
- Commercial scenario framework.
- Calculation verification matrix.
- Refinement register.
- Security and AI assurance report.
- Dependency-based roadmap.

## Upgrade notes

- **Schema:** migrations 0001–0052. C.9.0 adds no migration, so upgrading from C.8 needs none.
- **New configuration** (all optional; the defaults keep features off):
  - `AI_PROVIDER` (`off`), `AI_EXTERNAL_APPROVED` (`no`), `ANTHROPIC_API_KEY`, `AI_MODEL`;
  - `MAIL_PROVIDER` (`off`), `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURITY`, `SMTP_USER`, `SMTP_PASSWORD`;
  - `TROPOS_REHEARSAL` (local rehearsal only).
- **Breaking for staging and production:** `DATABASE_URL` must carry `sslmode=require`, `verify-ca` or `verify-full`; use `verify-full` with the provider's CA (`sslrootcert=`). A URL without TLS is refused at start-up.
- **API:** two new platform-administrator operations, `POST /v1/platform/ai/budgets/{id}/remove` and `POST /v1/platform/ai/usage/{id}/resolve`. Both are additive within `/v1`.

## Known limitations

These are listed in the [refinement register §2](qa/c9-refinement-register.md#2-open-confirmed-not-fixed-in-c90):
- Manual accessibility review pending.
- No native Driver builds.
- Image workflow inactive.
- Moderate Expo build-tool advisories.
- No AI fallback model.
- SMTP cannot de-duplicate.
- Two tables without tenant indexes, which will matter only at larger scale.
