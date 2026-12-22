# 95 · Integration activation register (C.9.1.9)

**Status: no external integration is active, and none was activated in C.9.1.** This register sets out what has to
happen, and who has to approve it, before each provider may be switched on. It **adds to** the verification levels in
[54](54-integration-register.md) and in `packages/shared/src/integration-register.ts` (which the API enforces); it
does not replace them. A level describes the **evidence** that exists. An activation state describes **what is
switched on, and where**.

## 1. Activation states

| State | Meaning | Who moves it here | Evidence to keep |
|---|---|---|---|
| **A0 Disabled** | Off in every environment except demo and test. This is the default | — | — |
| **A1 Approved to configure** | REAP has approved the provider, the account and the data classes | REAP (named approver) | Approval record in the owner register |
| **A2 Configured (staging)** | Credentials are in the **staging** secret store and the flag is on in staging only | Developer, with REAP present | Change log entry: date, who, flag (never the secret) |
| **A3 Verified (sandbox or staging)** | The verification test for this provider passed against the sandbox or test account | Developer | Recorded run (date, account type, result), linked from the register |
| **A4 Approved for pilot** | REAP approves use with named pilot participants, under the pilot agreement | REAP | Signed pilot agreement and data-sharing consent |
| **A5 Live (pilot)** | On in pilot production, read-only wherever possible, with monitoring and a kill switch tested | Developer, with REAP approval | First-week parallel-run or reconciliation report |
| **A6 Approved for production** | The register level is `approved_for_production`. The API only allows this level in production | REAP | Written approval linked from the register entry |
| **AX Suspended** | Switched off after an incident or a breached limit | Anyone on call (kill switch) | Incident record |

**Rules:**

* No state can be skipped.
* Every move to A1, A4 or A6 needs REAP's named approval.
* Credentials never go into the repository, issues or documents.
* Switching an integration off is always allowed and never needs approval.

## 2. Per-provider definitions

The "Switch" column is the configuration that turns the integration on. The "Kill switch" column turns it off
without a redeploy wherever possible.

### Energy data (read-only)

| Provider | Level today | Owner prerequisite | Switch | Verification test (A3) | Kill switch | Data classes |
|---|---|---|---|---|---|---|
| Huawei FusionSolar (northbound) | Synthetic contract tested | Northbound account and API host from Huawei or the installer; interface reference (OA-20) | `ENERGY_CONNECTORS=on` plus a connection record holding the account reference | The parallel validation procedure in [56 §4](56-huawei-pilot-plan.md) (not yet performed) on one REAP-owned plant | Disable the connection; `ENERGY_CONNECTORS=off` | Generation, alarms, device metadata of the customer's plant |
| Huawei SmartLogger (Modbus, local) | Planned | Modbus interface definitions for the firmware; site approval for an edge gateway | Edge gateway (not built) | Bench test with the gateway | Unplug or disable the gateway | Same |
| SolarEdge Monitoring | Official specification reviewed | One site API key from a REAP client | Connection record | 2-week parallel run | Disable the connection | Same |
| Victron VRM | Synthetic contract tested | Review of the VRM API documentation; a token from a REAP installation | Connection record | Parallel run | Disable the connection | Same |
| SunSpec Modbus / Fronius local | Synthetic contract tested | Gateway hardware and device model maps | Edge gateway | Bench test | Gateway off | Same |
| Deye / Sunsynk | Planned | Confirm that an official API programme exists | — | — | — | Same |
| Solis, Sungrow, Growatt, Sigenergy | Not started (OA-29) | The vendor's official API documentation and account terms | — | — | — | Same |
| CSV import | **Approved for production** | None | Always available to permitted roles | `energy-import.test.ts` | Role permissions | Uploaded readings |

**Control of equipment** (writing set-points) stays **disabled** in every state (`ENERGY_CONTROL_ENABLED=false`).
No state in this register enables it.

### Charging, payments, vehicles

| Provider | Level today | Owner prerequisite | Switch | Verification test (A3) | Kill switch |
|---|---|---|---|---|---|
| CitrineOS CSMS (OCPP 1.6J/2.0.1) | Official specification reviewed | Staging CitrineOS instance; the hardware-in-the-loop (HIL) protocol with one authorised charger (docs/06) | `CAP_CHARGING=live` plus the CitrineOS adapter settings | HIL test plan in [48](48-csms-integration.md): start, stop and meter values on one charger | `CAP_CHARGING=off` |
| WiPay | Planned | Read the official documentation; sandbox merchant account | `CAP_PAYMENTS=live` (**refused by configuration in this release**) | Sandbox card journeys and signed webhooks | `CAP_PAYMENTS=off` |
| PowerTranz / First Atlantic Commerce | Planned | Integration guide from the acquiring bank | As above (refused) | Bank certification | As above |
| Vehicle telematics | Planned | VIN study, provider choice | `CAP_TELEMATICS=live` (**refused in this release**) | Provider sandbox | `CAP_TELEMATICS=off` |

**Real payments are not activated, and cannot be in this release.** The configuration refuses `live`.

### Platform services

| Provider | Level today | Owner prerequisite | Switch | Verification test (A3) | Kill switch |
|---|---|---|---|---|---|
| OIDC identity provider | Synthetic contract tested (mock IdP in CI) | OA-13; see [94](94-identity-and-email-activation.md) | `AUTH_MODE=oidc` plus `OIDC_*` | `cli.mjs verify` ([docs/67](67-deployment-runbook.md)) (discovery, keys), then the first-administrator bootstrap | Disable the client at the IdP |
| Transactional e-mail (SMTP) | Synthetic contract tested | OA-19: provider, sending domain, SPF, DKIM and DMARC | `MAIL_PROVIDER=smtp` plus `SMTP_*` | One approved test invitation to a REAP mailbox | `MAIL_PROVIDER=off` (outbox keeps queuing) |
| Object storage (S3) | Required in staging and production | OA-12: private bucket with versioning | `OBJECT_STORAGE=s3` plus bucket and credentials | `cli.mjs verify`: write, read back, delete | — (required) |
| Malware scanning (ClamAV) | Rehearsed locally (C.9.1) | None (open-source daemon on the VM) | `UPLOAD_SCANNER=clamav` (pinned) | `cli.mjs verify` EICAR check; `rehearsal-checks.mjs` | — (required) |
| Anthropic (AI) | Synthetic contract tested (mock HTTP) | OA-16, OA-17, OA-31: budget, governance lead, data classes | `AI_PROVIDER=anthropic` + `AI_EXTERNAL_APPROVED=yes` + key | A small, budget-capped run on synthetic data in staging | `ai_controls.emergency_off` (console) or `AI_PROVIDER=off` |

### Public data (no customer data leaves Tropos)

| Source | State | Licence | Switch | Kill switch |
|---|---|---|---|---|
| World Bank indicators | Snapshot ingestion run (6.7.1) | CC BY 4.0, enforced by the licence guard | Scheduled snapshot workflow | Stop the snapshot job |
| NASA POWER (solar resource) | Adapter built (6.7.3) | Public, attribution required | Adapter setting | Adapter off |
| Open Charge Map | Adapter built (6.7.3) | Open Charge Map licence terms; checked by the licence guard | Adapter setting | Adapter off |

## 3. Order of activation (recommended)

1. **Staging:** S3, ClamAV and OIDC (all required to run staging at all).
2. **Staging:** SMTP (A2 → A3) with one test invitation.
3. **Pilot:** Huawei FusionSolar, read-only, on REAP's own plant first. REAP's planned Conference 200 kW AC / 223.2 kWp DC facility is a **future reference project**. It is not operating, and it is not a data source until it is commissioned.
4. **Pilot:** the AI provider, only if REAP approves a budget (the illustrative USD 25–50 per month is **not** approval).
5. **Later phases:** charging (CitrineOS HIL), then payments and telematics. Each needs a further release, because `live` is refused today.

## 4. C.9.3: services for first private staging (exact requirements)

All accounts are opened by REAP (Gate C). Nothing below has been created or connected.

| Service | Tropos setting(s) | Requirements to verify **before** selecting a provider | Acceptance in staging |
|---|---|---|---|
| Managed PostgreSQL 16 | `DATABASE_URL` (`sslmode=verify-full&sslrootcert=/run/secrets/pg-ca.crt`); `PG_CA_CERT` (the provider's CA, PEM); `DB_POOL_MAX` (default 6) | Version 16; TLS with a downloadable CA; **non-superuser roles can be created** (C91-DB-01); at least 25 connections; point-in-time recovery; restricted inbound addresses | `scripts/db-tls-assurance.mjs`: TLS 1.3, wrong CA refused, plaintext refused; role checks |
| S3-compatible object storage | `OBJECT_STORAGE=s3`, `S3_ENDPOINT`, `S3_BUCKET`, `S3_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | Private bucket; **versioning**; server-side encryption; a key scoped to that bucket only | Upload, scan and download through the app; a direct anonymous GET of an object is refused |
| OIDC identity provider (**one issuer**) | `OIDC_ISSUER`, `OIDC_JWKS_URL`, `OIDC_AUDIENCE`, `OIDC_CLIENT_ID` (+ `OIDC_CLIENT_SECRET` on the web servers only, if confidential); `OIDC_EMAIL_VERIFIED=required` | Authorization code with **PKCE**; `email` and `email_verified` claims (or only verified addresses); an **`amr`** claim that shows MFA (privileged roles are refused without it); an access-token **audience** equal to `OIDC_AUDIENCE`; logout endpoint; self-service account recovery | The IdP checks of [78 §5](78-staging-setup-guide.md) repeated against the real IdP: invitation acceptance; MFA refusal without `amr`; sign-out |
| Transactional e-mail | `MAIL_PROVIDER=smtp`, `SMTP_*`, `MAIL_FROM` | SMTP with STARTTLS; SPF, DKIM and DMARC for the sending domain (OA-34); bounce handling. An HTTP-API adapter only if the provider offers **idempotency keys** (C.9.0 decision) | One test invitation to a REAP mailbox (OA-34); the outbox shows delivered |
| Monitoring and alerts | `ALERT_WEBHOOK_URL`, `ERROR_REPORT_URL`; uptime checks on `/readyz` of each web server through the proxy | Alerts reach the incident owner (OA-27) | A test alert received |
| Container registry | GHCR private package `tropos`; `TROPOS_IMAGE=ghcr.io/…@sha256:…` | The package stays **private** (the workflow checks it); a read-only pull token for the VM | Pull by digest on the VM; an anonymous pull is refused |

**Identity:** use **one** managed OIDC issuer for the first deployment. The API verifies tokens from a single configured issuer and JWKS. Multiple simultaneous identity providers are **not supported or tested**, so do not plan for them.

## 5. C.9.3: integration packages (no live activation in initial staging)

| Integration | Implementation status | Credentials needed | Possible fees | Limits | Acceptance test |
|---|---|---|---|---|---|
| Huawei FusionSolar (northbound) | Built, read-only, off; contract-tested | Northbound API user per plant (site owner) | Per vendor terms (OA-20) | API rate limits; 5-minute data granularity on some plants | [C.9A](qa/c9a-live-energy-pilot-plan.md) steps 2–6 |
| Huawei SmartLogger (local Modbus/TCP) | **Not built** (planned; a local gateway would be needed) | Site network access | Gateway hardware | Needs on-site equipment; equipment control stays disabled | To be specified |
| SolarEdge monitoring API | Simulated; specification-reviewed | API key per site (owner) | Per vendor terms | Daily request quota | Parallel run as C.9A |
| Other inverter brands (Victron, Fronius/SunSpec; Solis, Sungrow, Growatt, Sigenergy) | Victron and Fronius simulated; others planned | Per vendor | Per vendor | — | Per vendor, after documentation (OA-29) |
| CitrineOS / OCPP 1.6J–2.0.1 | Adapter built, refused in staging (`ALLOW_UNVERIFIED_CSMS=off`) | CSMS host and charger access | CSMS hosting; charger connectivity | Firmware differences | Hardware-in-the-loop with one charger (D.1) |
| Payments | Sandbox simulation only | Merchant account (provider not chosen) | Transaction fees | PCI scope | Sandbox capture, refund and dispute, then reconciliation (D.1) |
| EV telematics | Simulated provider only | OEM programme | Per vehicle | Consent per vehicle | Per programme (D.2) |
| Weather and public datasets (NASA POWER, World Bank, Open Charge Map) | Adapters built; fixture-tested; snapshots with licence checks | OCM API key | None or low | Host reachability; licence terms | Snapshot refresh and licence guard |
| Anthropic (Tropos Intelligence) | Adapter built, off; mock-HTTP tested | API key (REAP account) | Per token, capped by budgets | Data-class rules: no customer data or typed text to an external provider | OA-16/OA-31, then C.10 evaluation |

## 6. C.9.4 changes

No provider was activated, no account was created and no live connection was attempted.

| Integration | C.9.4 change | State |
|---|---|---|
| Home EV chargers | None: the Driver home-charging log is **manual** (`source = 'manual'`, fixed by the schema). A connected home charger would be a new, separately reviewed source | Not built |
| Document storage and malware scanning | Uploads accept an Idempotency-Key; orphaned objects are deleted on a failed insert (alert if deletion fails) | Built, tested locally and in CI |
| Debian security archive (build time) | OS-patch manifest records each .deb hash and the Release date | Build-time only, verified in CI |
| ClamAV, Traefik, PostgreSQL images | Rescanned ([C.9.4 security](qa/c9.4-security-and-infrastructure.md)); rehearsal database moved to a pinned Alpine image | Third-party; OA-42 for derived images |
| Anthropic (AI) | None; claim checking strengthened offline | Built, **off** |
| Energy vendors (Huawei, SolarEdge, Victron, Fronius; planned brands) | None | Unchanged (read-only, off, or planned) |

## C.9R update (17 Dec 2026)

No integration was activated. Huawei FusionSolar northbound remains built, read-only and untested against a live
account; its activation prerequisites (vendor access, plant and device mapping, credential by `env://` reference,
rate limits, kill switch `ENERGY_CONNECTORS=off`, reconciliation) are in the
[C.9R pilot pack §4](qa/c9r-energy-pilot-pack.md#4-huawei-fusionsolar-northbound-readiness-f4). The CSV import is the
verified fallback (§5 there). Malware scanning: the ClamAV digest rehearsed in CI is the staging default (scanner
acceptance OA-C9R-01). Destructive orphan deletion is off outside development (`STORAGE_RECONCILE_DESTRUCTIVE`).
