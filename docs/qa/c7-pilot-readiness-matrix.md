# C.7 pilot readiness matrix and integration acceptance packages (C.7.7)

> **Partly superseded (C.9.0).** The integration test procedures below remain current. For pilot scope and prerequisites, see [91](../91-pilot-packages.md). For the per-product assessment, see the [C.9.0 report](phase-c9-report.md#3-product-by-product-assessment). The "Readiness summary" percentages at the end are C.7 history.

**Purpose.** For each product, this document says what exists today and what is only simulated. It also lists what still has to be built, what REAP must supply, how each part is tested and accepted, and the expected effort.

**This is not a readiness claim.** Nothing below is connected to real equipment, payments or vehicles. No customer has accepted anything. Effort figures are engineering estimates for a professional team, in engineer-days (ed), excluding vendor and legal lead times.

Legend: **Built** = in code and tested here. **Simulated** = works against a simulator or sandbox only. **Not built** = still to develop.

## Package 1: Tropos Operations (charging network)

| Area | Exists | Simulated | Still to develop |
|---|---|---|---|
| CitrineOS / OCPP 1.6 and 2.0.1 | CSMS adapter (`integrations/charging/citrineos.ts`); ingestion of transaction events with an authenticated token; stale-transaction detection; command time-outs; interruption handling (C.6.1); 24-ocpp-csms and 48-csms-integration docs | All chargers (built-in simulator); the adapter has not been run against a live CitrineOS | Run against a real CitrineOS instance; message-level conformance (boot, heartbeat, status, meter values, remote start and stop); firmware and diagnostics are not built |
| Test-charger commissioning | Site lifecycle planned → commissioning → live; charger registration; alarms → work orders (C.6.1) | Yes | A commissioning checklist screen (today a work order with findings) |
| Communications interruption and recovery | Sessions marked "charger lost, awaiting reading"; no estimated billing; reconciliation when the reading arrives | Yes | Behaviour when a transaction resumes after a gap (**DEC-C5-02**) |
| Meter-value reconciliation | Start and stop meter readings; excluded and never estimated when missing; dispute and refund workflow | Yes | Reconciling against the CSMS's own transaction records (daily report) |
| Payments | Provider interface; sandbox provider; signed webhooks; daily reconciliation job; refunds | **Sandbox only, no money** | A real provider adapter and its sandbox certification (**provider not chosen**) |

**Credentials and equipment REAP supplies:**
- a CitrineOS instance (REAP-hosted or vendor), with an admin account and an ingestion token;
- **at least one physical test charger** (OCPP 1.6J or 2.0.1) on a bench or test site, with a SIM or network;
- the charger's OCPP identity and security profile;
- a payment provider account in **sandbox** mode, with test cards.

**External dependencies:** CitrineOS hosting, the charger vendor's OCPP conformance, and the payment provider's onboarding (KYC, merchant agreement).

**Test procedure** (authorised test plan required, docs/06-integrations.md):
1. Connect the test charger to CitrineOS and confirm boot and heartbeats.
2. Enable the adapter in staging (`CHARGING_ADAPTER=citrineos`, `ALLOW_UNVERIFIED_CSMS=on` in staging only).
3. Run 20 sessions: normal start and stop, remote start, remote stop, connector fault, cable pulled.
4. Cut the network mid-session for 5, 30 and 120 minutes, then restore it.
5. Compare every session's meter readings with the charger display and the CitrineOS records.
6. Run the payment sandbox: 10 payments, 2 refunds, 1 dispute, 1 failed card; check reconciliation the next day.

**Acceptance criteria:**
- every session appears in Operations within 60 s;
- energy matches the charger meter to within 0.5 % or its stated accuracy class;
- no estimated energy is ever billed;
- interrupted sessions recover or are flagged, never lost;
- reconciliation balances;
- alarms create work orders;
- no live payment occurs.

**Effort:** CitrineOS live verification 8–12 ed; commissioning checklist 2–3 ed; payment provider adapter and certification 10–15 ed; DEC-C5-02 implementation 2–4 ed. **Total 22–34 ed.**

## Package 2: Tropos Energy (solar and storage)

| Area | Exists | Simulated | Still to develop |
|---|---|---|---|
| Huawei FusionSolar (read-only) | Connector built: northbound API, read-only, polling off by default; data-quality flags; 45-huawei-fusionsolar and 56-huawei-pilot-plan docs | Yes; not run against a live account | Run against REAP's FusionSolar northbound account; rate limits and token refresh under real conditions |
| Other inverter brands | SolarEdge connector (read-only, off); CSV import with a line-by-line dry run for any brand | SolarEdge: yes | Fronius, SMA, Sungrow, Growatt and others, one adapter each (46-energy-vendor-roadmap) |
| Historical and real-time telemetry | Interval storage (15 min); backfill by CSV; monthly analytics; reports with sign-off | Yes | Live backfill from the vendor API for an existing site's history |
| Data-quality validation | Quality labels (measured, reported, calculated, estimated, simulated); missing and suspect intervals excluded and counted, never filled; "—" for unknown | n/a | Vendor-specific plausibility rules after seeing real data |
| Equipment commissioning | Commissioning work orders, inspections, documents, warranty records | n/a | A commissioning test-sheet template agreed with REAP's engineers |
| Reporting consent (C.7.4) | Energy-only consent screen, own figures, where used | n/a | Nothing (reporting itself stays disabled) |

**Conference solar PV project (REAP).** This is a **planned** project and a **potential future** pilot site. It is **not commissioned, not connected and not registered in Tropos**, and no data from it exists. Once REAP decides to include it:
1. register it as a **planned** site;
2. attach design documents;
3. raise commissioning work orders as it is built;
4. connect monitoring only after commissioning, under the Huawei (or relevant vendor) test plan.

**Credentials and equipment REAP supplies:**
- a FusionSolar northbound API account (read-only), and the list of stations it may read;
- for each further brand, the vendor API access and one test site;
- each site's nameplate data (DC kWp, AC kW, commissioning date).

**External dependencies:** vendor API availability, quotas and terms of use; the site owners' consent for monitoring.

**Test procedure:**
1. Enable the Huawei connector for one REAP-owned station in staging (`ENERGY_CONNECTORS=on`, that connection only).
2. Poll for 14 days.
3. Compare the daily energy with the FusionSolar portal and the site meter.
4. Inject a communications gap (disable the connection for 1 day) and confirm the gap is marked missing, not filled.
5. Backfill 90 days of history by CSV and compare totals.

**Acceptance criteria:**
- daily energy within 1 % of the vendor portal;
- gaps visible as "—" with excluded-interval counts;
- no write operations to the vendor;
- alarms and work orders flow;
- the monthly report signs off.

**Effort:** Huawei live verification 5–8 ed; each further brand 5–10 ed; commissioning template 2 ed; live history backfill 3–5 ed. **Total for Huawei plus one more brand: 15–25 ed.**

## Package 3: Tropos Driver (mobile)

| Area | Exists | Simulated | Still to develop |
|---|---|---|---|
| iOS and Android development builds | Expo app; EAS configuration (`eas.json`); web builds tested in CI | n/a | First EAS development builds on REAP's Expo account; **AGENTS.md: review against the Expo v57 documentation before native changes** |
| QR code scanning | Charger QR flow (connector id) | On web: manual entry | Camera permission flow on devices |
| Location permissions | Map with "near me" (opt-in) | n/a | Device permission prompts and denial handling |
| Notifications | In-app notifications; push token registration; push delivery job | Push delivery: "not sent" (no Expo push credentials) | Expo push service with REAP's access token; notification opt-in UI on devices |
| Deep links | Web routes | n/a | Universal and app links (associated domains) for invitations and sessions |
| Secure storage | Session holder with injected storage (expo-secure-store designed in) | n/a | Verify on devices |
| Connectivity recovery | Offline cache; a refresh failure keeps the session (C.6.5); interruption messaging | n/a | Airplane-mode and network-switch tests on devices |

**Native-device acceptance matrix** (to run on real devices, not emulation):

| Test | iPhone (current iOS, iOS − 1) | Android (Pixel-class, mid-range Samsung) |
|---|---|---|
| Install from TestFlight or internal track, sign in with MFA | ☐ | ☐ |
| Scan charger QR, start and stop a session (simulated charger) | ☐ | ☐ |
| Deny then grant location; map behaves | ☐ | ☐ |
| Receive a push notification (session ended) | ☐ | ☐ |
| Open an invitation link; it opens in the app | ☐ | ☐ |
| Kill the app mid-session; reopen; state correct | ☐ | ☐ |
| Airplane mode during a session; recover | ☐ | ☐ |
| Session survives restart (secure storage); sign-out clears it | ☐ | ☐ |
| Accessibility: VoiceOver / TalkBack on the main flows | ☐ | ☐ |

**Credentials REAP supplies:**
- an Expo organisation and an EAS subscription (decision);
- an Apple Developer Program account;
- a Google Play Console account;
- push credentials (APNs key, FCM);
- the associated-domain hosting for deep links.

**Effort:** EAS builds and signing 3–5 ed; push activation 2–3 ed; deep links 3–4 ed; device test cycles 5–8 ed; fixes found on devices 5–10 ed (unknown until tested). **Total 18–30 ed.**

## Package 4: Tropos Transition (government and regional)

| Area | Exists | Simulated | Still to develop |
|---|---|---|---|
| Government and regulator onboarding | Jurisdiction onboarding (C.5.2); institutional invitations through an identity provider, renewal and e-mail outbox (C.7.2–C.7.3); onboarding checklist (`c4-jurisdiction-onboarding-checklist.md`) | Demonstration jurisdictions are synthetic | E-mail provider activation; first real jurisdiction configuration |
| Institutional roles | Viewer, contributor, reviewer, publisher; separation of duties in a real jurisdiction (API and database) | n/a | Whether institutional publishers must use MFA (**DEC-C7-02**) |
| Verified reporting methodology | Method register with versions and approval state; MRV verification matrix (C.4) | n/a | **Institutional approval** of each method (DEC-C4-04) |
| Official data sources | Submission templates with validation; public-data snapshots with licence enforcement | n/a | Each institution's agreed source list and data owners |
| Data-sharing agreements | None in Tropos (by design) | n/a | Legal agreements per institution (REAP and counsel) |
| Regional onboarding | Regional comparison of opted-in, published indicators | n/a | Opt-in decisions by each jurisdiction |
| Statistical disclosure approval | Disclosure control with revisions frozen by default, an adversarial matrix and metadata controls (C.7.1) | n/a | **Approval by a statistics office**, or the feature stays off (DEC-C5-01) |

**Credentials REAP supplies:** a production identity provider (DEC-C4-01), the institution's administrator contacts, and an e-mail provider.

**Test procedure:**
1. Onboard one real jurisdiction in staging with its agencies and boundaries.
2. Invite its contributor, reviewer and publisher through e-mail, using the real identity provider.
3. Run one submission through review, approval and publication with **non-confidential** test data supplied by the institution.
4. The institution's officer reviews the outputs and the methodology notes.

**Acceptance criteria:**
- every person accepts the invitation without help;
- separation of duties holds;
- the published figures equal the institution's own calculation;
- the institution signs a written acceptance;
- nothing commercial is shared (cross-product reporting stays off).

**Effort:** e-mail activation 2–3 ed (doc 77); first jurisdiction support 3–5 ed; changes from institutional review 5–10 ed. **Total 10–18 ed**, plus institutional time.

## Readiness summary (per product, separate dimensions)

Percentages are judgements against what a **controlled pilot** needs. They are not a measure of code size. "Real-world validation" is shown separately: software that passes every test here has still not met real equipment, customers or officials.

| Product | Software functionality | Integration readiness | Security assurance | Deployment readiness | Native app readiness | Commercial readiness | Developer handover | Real-world validation |
|---|---|---|---|---|---|---|---|---|
| Tropos Core | 90 % | 55 % (IdP mock-tested; e-mail off) | 75 % (internal tests; no external penetration test) | 70 % (templates, smokes, drills; no owner hosting) | n/a | 30 % | 90 % | 0 % |
| Tropos Operations | 85 % | 35 % (CSMS and payments simulated) | 75 % | 70 % | n/a | 20 % (no prices, provider or agreements) | 85 % | 0 % |
| Tropos Energy | 85 % | 45 % (connectors built, not live-verified) | 75 % | 70 % | n/a | 25 % | 85 % | 0 % |
| Tropos Driver | 80 % | 30 % (payments, telematics, push simulated) | 70 % | 60 % (web build only) | 35 % (no device builds or device tests) | 15 % | 75 % | 0 % |
| Tropos Transition | 85 % | 50 % (IdP journey mock-tested; e-mail off) | 80 % | 70 % | n/a | n/a (institutional) | 85 % | 0 % (no institution has used it) |

**Who should do what:**

| Work | Claude (in this repository) | REAP | Professional team |
|---|---|---|---|
| Remaining software items listed above (adapters behind existing interfaces, screens, tests) | ✓ | | ✓ |
| Accounts, credentials, domains, vendor and provider choices, agreements | | ✓ | |
| Live equipment tests (chargers, inverters), device tests | Prepare plans and fixes | Supply equipment and sites | ✓ Run on site and on devices |
| External penetration test | | Commission | ✓ Independent firm |
| Hosting operation, on-call, incident response | | ✓ Own | ✓ Operate (if contracted) |
| Methodology and disclosure approval | Prepare evidence | ✓ Obtain from institutions | Statistician review |
