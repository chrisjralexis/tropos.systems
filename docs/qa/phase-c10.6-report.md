# C.10.6 · Functional completeness, navigation, targeted development and website: report

23 December 2026. For REAP and for developers. A record of its date: the present state is in [00 · Current status](../00-current-status.md).

**In one paragraph.** Every screen, role and control was used, also with Tropos Core failing. 28 defects were found and corrected, eight of them serious: figures that were not there, "no access" where Core was only busy, one country's record under another's name. All applications now move in the same way. Seven gaps that stopped a real task are closed, among them the end of a facility's life and a technician's hours. The website describes all seven products and is ready for `tropos.systems`. **Nothing was deployed, published, tagged or connected, and no domain was touched.** An image still cannot be published: one finding in a Debian package has no correction ([§8](#8-security)).

## 1. Assessment

Looked at from eight sides. Evidence: [capabilities, journeys and defects](c10.6-capability-and-defects.md).

| Side | Finding |
|---|---|
| **Functions** | Most journeys work from start to end. Those that did not were decisions without a screen, not missing foundations |
| **Data honesty** | The weakest side at the start: several screens showed 0 or an old figure while they knew nothing. Corrected, with tests that hold answers back and look |
| **Architecture** | Sound. Nothing was replaced and no dependency was added. Operations' single large class is still the hardest part to change ([debt](../handbook/11-technical-debt.md)) |
| **Security** | Isolation held in every test. No finding in our own code; one in the base image |
| **Design** | One brand, but four ways to move about. Now one |
| **Accessibility** | Automated checks are clean at the widths of §6. A person with a screen reader has not tried it |
| **Operations** | Alerts now cover a gateway whose reports are refused. No real server, load or on-call person exists yet |
| **Business** | Ready to show, and for a private staging system. Not a commercial service: the owner's and specialists' decisions of §10 come first |

## 2. What each product can do

The full matrix has about 60 journeys with their evidence. In short:

| Product | Built and tested | With simulated counterparts | Waits for somebody else |
|---|---|---|---|
| Core | Organisations, roles, two-person decisions, audit, privacy | E-mail, sign-in provider | Provider contracts, retention periods |
| Energy | Portfolio to one facility, maintenance, commissioning, reports, **closing, replaced equipment** | Manufacturer connections | Pilot data; REAP's technical criteria |
| Field | Dispatch, offline work, review, **hours, instruments** | — | A trial with real people |
| Edge | Enrolment, readings, losses, **alerts on health reports** | Modbus simulator | A bench test with real equipment |
| Operations | Chargers, disputes, reconciliation, fleet, **portfolio, audit log** | Chargers, payments | Payment provider, charging back-end |
| Driver | Find, charge, pay, receipts, history | Charging, payment | App stores, real phones |
| Transition | Submissions, review, publication, two to four countries | All data are invented | Institutions |
| Intelligence | Statements with evidence, limits, refusals | Model | A provider, and an engineer's review |

Bold: new in this phase.

## 3. Defects

28, each with cause and state: [register](c10.6-capability-and-defects.md#3--defects). Eight were serious:

| What a person saw | Now |
|---|---|
| Energy: "0.0 kWp, 0 operating sites, nothing needs attention" on every load | No figure until there is one |
| Transition: "No access" when Core was busy for a moment | Says what happened; try again |
| Energy: "No field work permissions" after one lost answer | The same |
| Field: asked to sign in again when Core was busy | The same; nothing on the phone is touched |
| Operations, payment reconciliation: another day still showed the figures of the day before | Removed with the choice |
| Energy, demonstration links: the previous account's portfolio for a moment | Dropped first |
| Transition: the decision history of one country stayed open under the next | Belongs to one country |
| Energy: replaced equipment could not be accepted in the evening, because the day was taken in UTC | The day at the facility |

CI found a mistake in this phase's own new code before it reached `main`: in Firefox, Back could return to the wrong place. Two tests that fail on the code before now hold it.

## 4. What was developed

| Subject | What it does | Limits |
|---|---|---|
| **Edge alerts** (B59) | An alert when a gateway's signed reports are refused, or when a gateway in contact sends none | The time limits are a proposal (OA-C106-02) |
| **End of a facility** (B25) | Closed and reopened by two people, with a reason and the last day. No new work, out of every total, history kept | REAP confirms the rule (OA-C106-01) |
| **Replaced equipment** (B39) | A checklist with evidence and an acceptance of its own | Which tests are needed is an engineer's decision |
| **Field** | Hours, also without a connection; instruments with certificates; a maintenance plan can be stopped | — |
| **Operations** (B33) | Portfolio of an organisation; audit log filtered and paged by Core | — |
| **Intelligence** | An answer belongs to its question, shows its figures, and names what is not known | No provider is connected |
| **Transition** | All eleven choices of two to four countries are tested | Invented data |
| **API document** | Answers of 57 operations described (28 before), all of Field among them | 311 to go |
| **Stored files** (B29) | A daily look that only reports; off by default | Switching on: OA-C106-03 |

Two migrations, both additive: `0092`, `0093`.

## 5. Navigation and design

Every screen names the browser tab, has an address, starts at its top with the keyboard at its heading, and Back returns to the place left behind. Nothing of the earlier organisation, facility, country, period or person is ever shown under the new one. New content appears in 180 ms, or at once for people who asked for less motion. Rules: [design language](../handbook/14-design-language.md).

![Transition: thirteen links in one row, then in five groups](../screenshots/c106/transition-before-after.png)
![Energy, a facility: maintenance, field work and gateways are one press away from every page](../screenshots/c106/energy-facility-before-after.png)
![On a phone](../screenshots/c106/phone-before-after.png)

Design system: 72 % → 74 % of the priority screens, 31 % → 35 % of all files (counted by `scripts/ds-adoption.mjs`). Size of the scripts, compressed: Energy 132 → 141 kB (three new screens), Operations 186 → 191, Transition 105 → 107, Field 77 → 79; the website has none.

## 6. Widths and accessibility

- Looked at by eye: 320, 390, 768, 1280 and 1440 px.
- Every screen of all applications by the automatic sweep, at 320, 390, 430, 640, 768, 1024, 1280 and 1440 px: errors, failed requests, width, cut-off content, small text, accessibility rules. 640 and 320 px are what a 1280 px screen shows at 200 % and 400 % zoom. One page was too wide at 320 px (N34); it is corrected. Each run of CI looks at 390 and 1440 px.
- Automatic rules of WCAG 2.0 to 2.2, A and AA: no serious or critical finding in Chromium, Firefox, WebKit and phone emulation.
- Keyboard: focus moves to the new heading, returns after a dialog, and Escape means no.
- **This is not a statement of conformity.** Not done: a screen reader used by a person, a real phone, enlarged text in the native application.

## 7. Website and `tropos.systems`

- Ten kinds of page, seven products with a status for each capability, Core explained as what they share. No customer, price, certificate or saving is claimed. New pictures of the present products with invented data ([origin](../../apps/website/assets/PROVENANCE.md)).
- The Driver picture shows its home screen: the list and map of the demonstration name another charging brand and real places, which need permission before any public use.
- No script, cookie, form or request to another site.
- Two builds that cannot be confused: a preview that search engines must not list, and a publication build.
- [Steps](../106-website-publication-runbook.md): build, host, DNS that leaves mail alone, check from outside, going back. Tried on the development machine only.
- **Not done, on purpose:** publication, a domain, contact details, a form, analytics. Whether REAP holds the domain has not been checked.

![The start page before and after, on a computer and on a phone](../screenshots/c106/website-before-after.png)

## 8. Security

Scan of 23 December 2026 in CI (Trivy 0.76.2, high and critical).

| Where | Finding | State |
|---|---|---|
| **Tropos image** | `CVE-2026-146838`, `libc6` 2.41-12+deb13u6, high | **No correction from Debian.** It blocks publication, as intended. Wait, or approve an exception with an end date (OA-C105-01). Nothing was suppressed or accepted |
| HAProxy, ClamAV, Traefik | `CVE-2026-124747`, BusyBox 1.38.0-r9, high, three entries each | Corrected by Alpine in r12, in no published image yet. Not part of our image. Decision before staging: OA-42 |
| Dependencies | Three moderate advisories in Expo's build tools | Known (C9-SEC-01); not in anything that runs |
| New endpoints | Closing, recommissioning, instruments, audit pages | Each has a test that another organisation gets nothing |

No equipment control, payment, AI provider or manufacturer was connected. No image was published.

## 9. Checks

| Pull request | Checked commit, run | On `main`, run |
|---|---|---|
| #66 Audit and first corrections | `4fcc3a1`, [51207477576](https://github.com/chrisjralexis/troposEVapp/actions/runs/51207477576) | `bb9b4fd`, [51211292689](https://github.com/chrisjralexis/troposEVapp/actions/runs/51211292689) |
| #67 Navigation | `381217f`, [51225986316](https://github.com/chrisjralexis/troposEVapp/actions/runs/51225986316) | `6181e0c`, [51229598288](https://github.com/chrisjralexis/troposEVapp/actions/runs/51229598288) |
| #68 Facility, technician, gateway alerts | `1ae7013`, [51232895245](https://github.com/chrisjralexis/troposEVapp/actions/runs/51232895245) | `9078b0a`, [51236493092](https://github.com/chrisjralexis/troposEVapp/actions/runs/51236493092) |
| #69 Operations, Intelligence, API document | `b506c34`, [51238069463](https://github.com/chrisjralexis/troposEVapp/actions/runs/51238069463) | `944f9cb`, [51241414178](https://github.com/chrisjralexis/troposEVapp/actions/runs/51241414178): awaited before the last pull request is merged |
| Website, status and this report | In the pull request | The prospective commit: see [00](../00-current-status.md) and the closing message |

On each of these commits all eight required checks and both native builds passed.

| Suite, on `b506c34` | Passed | Failed |
|---|---|---|
| Core API, embedded database | 1,278 (37 do not apply there) | 0 |
| Core API, PostgreSQL 16 with separate roles | 1,308 (7 do not apply there) | 0 |
| Browser, Chromium | 355, and 4 for sign-in with an identity provider | 0 |
| Browser, Firefox, WebKit, two emulated phones | 86 | 0 |
| Website | 17 on the built pages, 8 in the browser; both builds from outside with `check-site.mjs` | 0 |
| Developer tasks on Windows and macOS | All, [51229985325](https://github.com/chrisjralexis/troposEVapp/actions/runs/51229985325), on a copy of all branches of this phase | 0 |
| Upgrade from rc.2 and back | 144 tables, 16,238 rows, unchanged; [readiness §13](c10.2-release-readiness.md#13-nomination-package-for-100-rc3) | — |

**No test passed only on a repeat.** Four runs failed on the way, and none was simply started again:

| Run | Cause | What was done |
|---|---|---|
| #67, first | Firefox: Back returned a few pixels off, or to the top of a slow page. And charts were measured in the one frame of a transition that should not exist | Two corrections in the product, new tests (N30, N31) |
| #67, second | A sign-in test expected the address of the first screen without its name; Firefox was still 3 px off when a line above settled late | The test names the exact address; the place is held until the page has settled |
| #68, first | The new test of closing a facility left it open in the database that all browser tests share | The test ends with the facility closed |
| The whole phase in one copy, started early to find such things | The same test | The same |

No test was removed or weakened, no time limit was raised, and no screenshot baseline was changed.

**Not tested:** real phones, real equipment, a real host or certificate, many users at once, a person with a screen reader.

## 10. What remains

[Remaining work](remaining-developer-work.md) with effort. The largest: real connections (sign-in, payment, charging back-end, manufacturers), each after a contract; older screens on the design system (15–25 days, step by step); functions without a screen before a charging pilot (N10, N13: about 4.5 days).

**Decisions of the owner,** in this order ([register](owner-action-register.md)):

| # | Decision | Stops |
|---|---|---|
| 1 | OA-C105-02 nominate `1.0.0-rc.3` ([§11](#11-next-release-candidate)) | Staging with present code |
| 2 | OA-C105-01 the finding in `libc6`: wait, or an exception with an end date | Any published image |
| 3 | OA-C9V-02 a second administrator for the repository | Continuity |
| 4 | OA-C106-01 the rules for closing a facility and accepting replaced equipment | The first pilot facility |
| 5 | OA-09, OA-15, OA-26 domain, legal texts, publication of the website | Public presence |
| 6 | OA-C963-02 retention periods | Real personal data |

## 11. Next release candidate

**Recommended: nominate `1.0.0-rc.3` for private staging. rc.2 should not be deployed.** The reasons are the corrections since then, not the milestone. Package, compatibility, rollback and the exact order: [readiness §13](c10.2-release-readiness.md#13-nomination-package-for-100-rc3). No version was changed and no tag was made.

## 12. State of everything, in one list

| State | What |
|---|---|
| **Built and tested** | §4 and §5; the matrix, class A |
| **Works with simulated counterparts** | Chargers, payments, gateway equipment, manufacturer data, AI model, e-mail; the matrix, class B |
| **Partly built** | Vehicles, depots and new chargers have an API and no screen (N13); privacy requests likewise (N10) |
| **Not built** | Weather-adjusted yield (B24), approval by kind of report (B36), the rest of the register |
| **Waits for a check outside** | Real phones, bench test, restore drill, screen reader, penetration test |
| **Waits for the owner** | §10 |
