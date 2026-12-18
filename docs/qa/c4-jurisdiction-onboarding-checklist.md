# Tropos Transition: jurisdiction onboarding checklist (Phase C.4.3, updated C.5.2 and C.6.2)

**What this is.** A reusable checklist for bringing one jurisdiction into Tropos Transition for an institutional pilot.

**What it is not.** It records no agreement and grants no access. Every "Owner" below is a role to be confirmed with the institutions concerned, not an assumption about who holds it.

**Legend for "How today":**
- **API/UI:** a supported product path exists. Since C.5.2 the onboarding API (`/v1/transition/admin/*`, platform administrators only) and the Transition **Onboarding** section cover jurisdictions, agencies, systems and roles, with Check (dry run) and Apply.
- **Developer:** needs SQL or a code change by a developer, reviewed and audited.
- **Manual:** outside the software (agreements, letters, meetings).

## A. Before any data

| # | Item | Owner (to confirm) | How today | Done |
|---|---|---|---|---|
| A1 | Written mandate or memorandum for the pilot: scope, duration, data use, publication rights, exit and deletion | Lead ministry and REAP | Manual | ☐ |
| A2 | Data-protection review: no personal data is expected in aggregate energy statistics; confirm, and name a controller | Ministry; data-protection officer | Manual | ☐ |
| A3 | Hosting and data-residency decision, and who may operate the platform | Ministry; REAP | Manual | ☐ |
| A4 | Identity provider for government users (MFA for reviewers and publishers) | Ministry IT; REAP | Developer (OIDC configuration; remaining work A1) | ☐ |

## B. Jurisdiction configuration

| # | Item | Owner | How today | Done |
|---|---|---|---|---|
| B1 | Jurisdiction code (ISO 3166-1 alpha-2), name, and "demonstration" or "real" flag. A real jurisdiction can never hold synthetic data | REAP with the ministry | **API/UI (C.5.2)**: `POST /v1/transition/admin/jurisdictions`; the status must be stated, and a real code must be in the territory registry; the status is fixed once data exists | ☐ |
| B2 | Participating agencies (statistics office, utility, regulator, energy ministry, licensing authority) | Ministry | **API/UI (C.5.2)**: `POST /v1/transition/admin/jurisdictions/{code}/agencies` | ☐ |
| B3 | Electricity systems: one per separately operated grid or island. Name, boundary note, isolated or interconnected. For Grenada the seeded `GD-MAIN`, `GD-CARRIACOU` and `GD-PM` are **synthetic** and must be confirmed | Utility; regulator | **API/UI (C.5.2)**: `POST …/systems`; the boundary is fixed once data refers to the system; unused systems can be removed. **The boundary itself must still be confirmed by the institutions** | ☐ |
| B4 | Reporting period convention: calendar year or fiscal year; monthly where available | Statistics office | Manual. The code assumes calendar months and years | ☐ |
| B5 | Units and conventions: net generation (MWh), capacity in MW AC (DC kept separately), storage MW and MWh, diesel in litres, EV stock at period end | Utility; statistics office | Built into the templates (`/templates/:scope`) | ☐ |
| B6 | Time zone and language | Ministry | Configuration (territory registry) | ☐ |

## C. People and roles (separation of duties)

| # | Item | How today | Done |
|---|---|---|---|
| C1 | Contributors, per agency: may submit only for their own agency and jurisdiction | **API/UI**: `POST …/members` for an existing Tropos account (C.5.2), or **`POST …/invitations`** for anyone else (C.6.2). An invitation is a single-use link, valid 7 days, giving exactly one role for one agency in one jurisdiction. It creates a Transition-only account, never a commercial membership. Never for oneself, never for a platform administrator | ☐ |
| C2 | Reviewers: review or return. They may not act on their own submission, and the reviewer of a dataset may not also approve it (enforced in the API and the database) | API/UI (C.5.2). In a **real** jurisdiction one person holds at most one of contributor, reviewer and publisher (API and database) | ☐ |
| C3 | Publishers: approve, then publish. They may not act on their own submission. Approval and review are always by different people, so every release involves at least the contributor, a reviewer and a different approver | API/UI (C.5.2). In a **real** jurisdiction one person holds at most one of contributor, reviewer and publisher (API and database) | ☐ |
| C4 | Viewers (read-only, published data only) | API/UI (C.5.2). In a **real** jurisdiction one person holds at most one of contributor, reviewer and publisher (API and database) | ☐ |
| C5 | Regional analysts: published, opted-in data only, never row-level | **API (C.5.2)**: `POST /v1/transition/admin/regional-analysts` with a regional institution | ☐ |
| C6 | At least two distinct people for review and publication, or the workflow cannot complete | Manual | ☐ |

## D. Data ownership, sources and methods

| # | Item | How today | Done |
|---|---|---|---|
| D1 | Data owner per dataset kind (generation, capacity, projects, EV, NDC, policy) and its source register entry | Manual; record in the submission's evidence reference | ☐ |
| D2 | Methodology approval: every method is **draft**. An approval needs the institution's decision reference | API: `POST /method-decisions` and `/confirm` (two different people) | ☐ |
| D3 | Emission factor: the diesel factor is **unverified**; confirm a national factor or keep the label | Manual, then a developer adds it to the factor register | ☐ |
| D4 | NDC targets: entered only from the published NDC text, with the reference; no targets are invented | API: policy and NDC submissions | ☐ |
| D5 | Data quality expectations: completeness per system, declaration of "not applicable" and confirmed zeros | Templates and validation preview (API/UI) | ☐ |

## E. Regional sharing

| # | Item | How today | Done |
|---|---|---|---|
| E1 | Opt-in to regional comparison, decided by the ministry and recorded | API: `POST /jurisdictions/:code/sharing` (audited) | ☐ |
| E2 | Which indicators may be compared; comparability is assessed per indicator (C.4 MRV-03) | Built in | ☐ |

## F. Before the first publication

| # | Item | Done |
|---|---|---|
| F1 | Template downloaded, CSV prepared, preview clean (no errors; warnings understood) | ☐ |
| F2 | Submission → review → approval → publication by different people; the release manifest is generated | ☐ |
| F3 | Report and evidence export checked by the data owner | ☐ |
| F4 | Correction rehearsal: a correction creates a new version; the earlier release stays reproducible | ☐ |
| F5 | Backup and restore rehearsal in the target environment | ☐ |

## Software status after C.5.2

| Done in software (tested) | Still needed |
|---|---|
| Jurisdiction, agency, system and role configuration through the API and the Onboarding section, with dry run, idempotent repeats, audit records and clear refusals | **Institutional:** the mandate, agreements, data-protection review, confirmed boundaries, methodology approval and a national emission factor (A1–A3, B3 content, D2–D3) |
| History protection: demonstration status, used boundaries and used systems cannot change (API and database triggers) | ~~Invitation flow for Transition-only people~~ **Done in C.6.2** (API, Onboarding UI, acceptance screen, tests). With a production identity provider, the invited person signs in first and the e-mail must match (verified) |
| Separation of duties in real jurisdictions; no self-grant; platform administrators cannot hold institutional roles | **Software:** fiscal-year reporting convention (calendar periods only); about 2–4 days |
| Software readiness checks per jurisdiction (agencies, systems, roles, distinct reviewer and publisher) | **Software:** retiring a used system (only unused systems can be removed); about 1–2 days |

## How to invite a person (C.6.2)

1. A platform administrator opens Transition → **Onboarding** → the jurisdiction → **Invite a person**.
2. Enter the e-mail, agency and role, then press **Check** (nothing is written) and **Apply**.
3. In development and staging, the screen shows a single-use acceptance link (`/?invite=…`). In production the token is never returned: it must be delivered by e-mail. **E-mail delivery is not built** (external dependency).
4. The person opens the link, gives their name and accepts. In an identity-provider deployment, they must be signed in as the invited address, and it must be verified.
5. Invitations can be revoked until accepted. After acceptance, revoke the role instead (`…/members/revoke`).
6. In a real jurisdiction, separation of duties is checked at invitation time and again at acceptance.
