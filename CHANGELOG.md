# Changelog

All notable changes to the Tropos ecosystem. The ecosystem version and every component version are recorded in
`release/compatibility.json`; the policy is [docs/97-versioning-and-release-policy.md](docs/97-versioning-and-release-policy.md).
Versions follow [Semantic Versioning 2.0.0](https://semver.org). Each release lists, where they apply: **Added**,
**Changed**, **Fixed**, **Security**, **Breaking**, **Migrations**, **Deprecated**, **Known limitations** and
**Operational validation required**.

A version here is **not** a published release until its annotated tag exists. Tags are immutable: a published tag is
never moved to another commit (a correction is a new version).

## [Unreleased]

Nothing.

## [1.0.0-rc.5] — release candidate for private staging

Channel: release candidate. It is released only when the annotated tag `v1.0.0-rc.5` exists on `main`, and that needs REAP's
separate approval of the exact commit. Not published and not deployed. It replaces 1.0.0-rc.4, which should not be deployed.
Notes: [release/notes/v1.0.0-rc.5.md](release/notes/v1.0.0-rc.5.md). For the approval: [release/approval-v1.0.0-rc.5.md](release/approval-v1.0.0-rc.5.md).

The number was set on 24 December 2026 and never tagged. Everything until 31 December 2026 (Stages 1 to 5.1 and 6A) belongs to it.

- **Added, changed, fixed and security:** the parts below.
- **Breaking:** no operation, parameter or described field was removed. Three changes need attention: **figures that are not known are `null`** where some were 0; **staging and production do not start without
  `OIDC_AUDIENCE`**; a report that was approved and not issued goes back for review. Fifteen API operations are new.
- **Migrations:** `0097` to `0101`, additive. 1.0.0-rc.4 runs on them. Before an update from rc.4: [114](docs/114-upgrade-from-rc4.md).
- **Known limitations:** see the notes. No image can be published while `CVE-2026-146838` in Debian's `libc6` has neither a
  correction nor an approved exception. Field and Edge are alpha; no real device, equipment or customer data has been used.
- **Operational validation required:** private staging acceptance; the engineering check of the calculations; real phones; screen readers; an independent human review.

The parts follow, newest first, as they were merged.

### The first day of a developer, walked again (Stage 6A)

- **Security (tools):** the password of the database is no longer in the command lines of `psql`, `pg_dump` and `pg_restore`, which everybody who is signed in to the server can read. `db:preflight` takes the address from `DATABASE_URL`.
- **Added (Energy, API):** *Waiting for you* names the access of a service company fourteen days before it ends, to the customer and to the company (`access_ending` in `/v1/energy/waiting`).
- **Added (tools):** the prerequisite check, `npm run demo`, `npm run dev` and `npm run e2e:prepare` name a temporary folder that cannot be written and a sandbox without local sockets, with the correction, before `tsx` fails. A browser test without its builds says at once `npm run e2e:prepare`, instead of a time limit after a minute.
- **Changed (documents):** one starting point for a developer, [the first day](docs/handbook/12-onboarding.md): which environment is which, the command for each product, and every procedure in one table. The older starting pages 29 and 62 lead there. New lines about PostgreSQL programs of another version, Docker and `tsx` in the tables of errors.
- **Fixed (demonstration):** the step about the recovery names the line that answers it, which stands below the visible part of the page. The packed demonstration no longer counts as a local change that stops the next publication build.
- **Changed (documents):** [one checklist for the owner](docs/qa/c9.3-website-publication-checklist.md) for each upload of the website and the demonstration: package, files, version, address, way back, checks afterwards. Nothing was uploaded.

### Three simulated months, and a report that can be read (Stage 6A)

- **Fixed (Energy):** a facility whose last seven days were low stood under "Nothing needs attention" and "No action needed" as long as its last thirty days were not. The first page, the page of the facility and Maintenance now name the week and its figure.
- **Changed (Energy):** report renderer 3.3: a summary of what was read, what is estimated and what needs review; whether the tariff was compared with a bill; days of work; times on the clock of the facility; which revision a corrected report replaces and why; document control at the end; no battery rows without a battery. Reports, commissioning and diagnostic summaries fit a telephone; before, a phone showed them as wide as a desk. Approved reports that are not issued go back for review; issued ones stay as they are.
- **Changed (Field):** once a visit has begun, its buttons and forms stand above the reason for it.
- **Added (API):** `recentLow` in the list of facilities and in the page of one.
- **Added (tools):** `scripts/pilot-simulation.mjs`: two synthetic customers from the onboarding to the review at the end, compared with figures that are worked out beside the product ([outcome](docs/pilot/simulation-outcome.md)). No migration.

### Private staging prepared further (Stage 6A)

- **Fixed (sign-in):** Microsoft Entra ID can be used as the identity provider. The web servers and the Driver send Core the ID token when the audience is the application itself; an address counts only when Entra has verified the owner of its domain (`xms_edov`), and only `mfa` counts as a second factor. [Guide](docs/94-identity-and-email-activation.md#6-microsoft-entra-id). Tested with invented tokens, not with a real directory. Other providers work as before.
- **Security (sign-in):** staging and production do not start without `OIDC_AUDIENCE`. Without it a token that was made for another application of the same provider was accepted. The compose file has always asked for it.
- **Added (monitoring):** alerts when the file storage or the malware scanner does not answer, and when background work is late; `scripts/server-watch.mjs` for the disk, the age of the backup, containers that ended by themselves, certificates and the public address. Alerts about a silent gateway or portal say that nothing is known about the production.
- **Added (staging):** `npm run preflight:staging` and `npm run rehearse:staging` (`-- --without-docker` needs only PostgreSQL 16). `cli.mjs verify` compares the connections that the database allows with those that are needed; the acceptance test S11 fails when the bucket is not as it must be.
- **Fixed (staging):** Docker kept the logs without a limit; now 100 MB for each container. `staging-rehearsal.mjs down` removed the network of a real Dokploy on the same computer, and any folder named in `TROPOS_REHEARSAL_DIR`; now only what a rehearsal made.
- **Changed (documents):** [59](docs/59-hosting-architecture.md) is the architecture for staging and the pilot; [58 §9](docs/58-operations-runbook.md#9--for-reaps-administrator-an-alert-arrived) says what the administrator does when an alert arrives.

### What is not known is not zero (Stage 5.1)

[Review](docs/qa/c9-calculation-verification.md#5-missing-information-review-of-31-december-2026): every calculation outside the fleet, what was wrong and what was right.

- **Fixed (charging):** an empty meter reading of a charger was read as 0 Wh. Without the reading at the start, the whole register would have been billed; without one at the end, a session was completed with 0 kWh. Now the energy is not known, nothing is charged, and a person decides.
- **Fixed (reports, Operations, Driver):** sessions without a meter reading or a price are counted and stated, and no longer add 0 kWh, 0.00 or 0 t. Figures are empty when nothing is known.
- **Fixed (Energy, fleet depots, accounting, usage):** charging beside a facility without readings, the load of a depot with a vehicle of unknown power, the cycles of batteries with a missing capacity, an amount whose VAT was never recorded, a day that nobody measured.
- **Added (Energy):** source and days of the tariffs, and who confirmed them when. A period outside of these days is not called confirmed. An emission factor has unit, years, validity and approval, and one that is not confirmed or has lapsed makes no verified reduction. No factor and no tariff was added.
- **Added (tools):** `db:energy-preflight` (only reads), `db:energy-mark-suspect` and `db:energy-validate` for energy readings from before migration 0099 ([53 §1a](docs/53-energy-data.md#1a--readings-from-before-the-rule-never-negative)).
- **Changed (API):** energy and amounts of the reports, of a charger and of the own spending can be null; new counts of what is missing. Report renderer 3.2: a report that was approved and not issued goes back for review.
- **Migrations:** `0101_energy_tariff_provenance.sql` (additive).

### A restored system stays closed until it was reconciled (Stage 5.1)

- **Security (Core):** a database that was restored from a backup is in recovery mode: only platform administrators are let in, no background work runs, and sessions of the backup never work again. Before, whoever had lost their access after the backup was let in at once.
- **Added (API, Operations):** `/v1/platform/recovery` with `/end-again` and `/accept`, and a panel in *Incidents & security*. A platform administrator answers for eight points; the answers stand in the audit log. What cannot be established without the old database is said so. New error code `recovery_mode` (503); `/readyz` has `recovery` while it lasts. No migration.
- **Added (tools):** backups and restorations check versions (PostgreSQL 16 only), programs, rights and room before they write anything, and show no address or password. `scripts/db-recovery-mode.sh` is for a copy that a provider made.
- **Changed (tools):** `scripts/db-since.sh` counts each point of the acceptance and ends with a reference. **Fixed:** deactivated accounts, ended gateways and account recoveries were not among what it puts first.
- **Changed (runbook):** the [restore procedure](docs/58-operations-runbook.md#3--restore-procedure): the worker starts and the hosts open after the acceptance.
- **Operational validation required:** the same by a person, on staging, with the identity provider and the storage of the provider.

### What a fleet's charging cost, and who can be given a vehicle (Stage 5.1)

- **Fixed (Core, Operations):** completed sessions without a price were added up as EC$ 0.00, in the costs of a vehicle, the spend of a department, the statement and the cost per kilometre. A sum is now complete, partly known, not known, in more than one currency, or a genuine zero, and says which; the known part is shown under its own name. The same for the energy of a session without a meter reading, and for the kilometres of a vehicle without an efficiency.
- **Changed (API):** in `/v1/fleet/costs`, `/v1/departments` and `/v1/billing/statements`, `cost`, `spend`, `energyKwh`, `estKm`, `costPerKm`, `usedPct` and `overBudget` are null when they are not known. New: `costState`, `knownCost`, `knownEnergyKwh`, `amounts` and the numbers of priced, free and unpriced sessions. Amounts that are complete are as before.
- **Fixed (Core):** a deactivated or erased driver cannot be given a vehicle, also when the account is deactivated at the same moment. An assignment the driver already has stays on record; the vehicle is marked ACTION REQUIRED until another driver has it.
- **Added (Operations):** "Change driver" under Vehicle readiness, with the drivers who can be chosen.

### One form, one visit (Stage 5.1)

- **Fixed (Field, Energy):** a double click, a retry or a lost answer made a second visit, and the technician had two on the list. A visit, a work order, a request for access, an inspection, a finding, a maintenance plan, a report schedule and an instrument now take an `idempotencyKey`: the same form sent again gets the first answer, also at the same moment and also when Tropos Core stopped in between. The key and what it created are kept in one transaction. An earlier answer is given only to somebody who still may do this now. All applications of Tropos send the key.
- **Unchanged:** a job may have any number of visits; a second, a follow-up or a replacement visit is a form of its own. The key is optional for older clients, which are not protected without it. No migration.

### Small corrections (Stage 5)

- **Fixed (demonstration):** somebody who follows a guided journey with the keyboard keeps their place. The page that a step opened took the focus from "Next", and the next key press went nowhere.
- **Removed (documents):** illustrative prices, a margin target and revenue scenarios from [88](docs/88-commercial-guide-and-cost-model.md). They are REAP's and do not belong in a public repository. Hosting costs, which are providers' public prices, stay.
- **Security (tools):** `ws` 7.5.16 and 8.23.4, `js-yaml` 4.3.3 and `ua-parser-js` 0.7.42 and 1.0.42, against advisories published on 30 December 2026 (two of high severity). They belong to the tools that build and test the Driver; none of them is in the image of the server.

### The screens as nine kinds of person (Stage 5)

[Record](docs/qa/stage5-end-user-review.md). No physical device was used.

- **Fixed (Energy):** on a phone the list of equipment shows the state and the buttons of each piece; possible connections, setup steps and large figures are written for the owner of a facility; the import stands before the simulator; the form shows the reference yield that is in force.
- **Fixed (Transition, Operations, Field):** a share is so many percentage points from its target; "in use", "charging operator" and refunds with their currency; no warning above an empty list.
- **Changed (design):** the mark of where a figure comes from has one colour for one word in every product.
- **Added (API):** `refYieldPerDay` in the page of a facility.
- **Changed (documents):** the [status page](docs/00-current-status.md) says where Tropos stands today and nothing else; what happened before is in its [history](docs/00-history.md), word for word.

### Two facilities, and the demonstration of a repair (Stage 5)

- **Added (documents):** [a kit for a review of two facilities](docs/pilot/two-facility-kit.md): what to agree, what to bring, how a file is read, how the figures are checked and when to stop. With synthetic files whose sums were worked out by hand, and a test that the two facilities stay apart. It connects nothing and approves nothing.
- **Changed (public demonstration):** the second journey goes from low output through the finding and its limits, the visit and its review, to the recovery, on answers that Tropos calculated. There is no build when they no longer tell that story. The online demonstration shows the earlier one until it is uploaded again.

### The first day of a developer, and the settings of staging (Stage 5)

- **Security (demonstration):** `npm run demo`, `npm run dev` and `npm run dev:*` can be opened from your own computer only. They listened to the whole network, where anybody could sign in as any demonstration account. `HOST=0.0.0.0` opens them on purpose, for a phone. Containers and Replit are as before.
- **Fixed (staging):** the documented check of the settings refused a correctly filled-in template because of `ENGINE`. A test now fills in the template and passes it through both checks, the second one with Docker Compose.
- **Added (staging):** the check names lines that nothing reads, a certificate that cannot be read or has ended, switched-off HSTS and an open `CORS_ORIGINS`; with `--backup <file>` also the settings of the nightly backup, for which there is a template (`deploy/backup.env.example`).
- **Added (documents):** [the decisions that only the owner can make](docs/122-owner-decisions.md), with a recommendation, a cheaper way and what waiting costs.
- **Changed (tools):** Node.js 22.13 or later (the packages ask for it; 22.0 was called good). A port that is taken is an error with the name of the application; before, the next one was used, which belonged to another application.
- **Changed (Core):** `db:migrate` and `db:seed` say when they run in memory and keep nothing. A list in a log says how much of it was cut.
- **Changed (documents):** one table for "it does not start", first tasks that need no special computer, and one leading page for staging ([110](docs/110-private-staging-one-page.md)).

### Backup and recovery that notice more (Stages 4 and 5)

- **Added (tools):** `scripts/review-rehearsal.mjs` walks a synthetic solar review of fourteen days through a running system, with a loss and a recovery in the middle ([121](docs/121-pilot-review-rehearsal.md)).
- **Fixed (Core):** the document of an issued report that is lost or altered in the storage is an error with an alert. It was written anew without a word when somebody opened it.
- **Fixed (Core):** staging and production do not start, and `cli verify` fails, when the roles with which requests or background work run may pass row-level security. Only the login was asked.
- **Fixed (tools):** a restored copy is compared by content: row-level security and its policies, triggers and whether they are on, constraints, columns, defaults, indexes, views, functions, the rights of every role and of everybody, counters. A backup without its checksum or manifest, or with a manifest that was cut off, is refused; for one made before, say so with `TROPOS_OLD_BACKUP=yes`.
- **Fixed (tools):** the backup of the files is compared with the files that the database knows, on the same night; an installation without any file can be backed up and restored; the copy of the database goes to the other provider also on a night when the storage of the files is away.
- **Changed (tools):** `scripts/db-since.sh` begins with what was taken back since the backup, has the records of technicians, and says when its list is cut.
- **Changed (runbook):** the [restore procedure](docs/58-operations-runbook.md#3--restore-procedure) has another order: old worker off, API alone, take back once more what had been withdrawn, then the new worker.
- **Operational validation required:** the recovery on a new server, by a person, with the storage of the provider.

### One read-only question for each other product (Stage 3)

- **Added:** Core, Operations, Driver, Transition and Edge each have one question that Tropos answers from its own records, with what is not known ([120](docs/120-intelligence-of-every-product.md)). It only reads; no outside model is active.
- **Operational validation required:** people who do this work read the answers (OA-S3-01), and the owner confirms the limits for one person (OA-S3-02).

### Rights and records, checked again from outside (Stage 5)

[Record](docs/qa/stage5-regression.md) of 21 defects, each with a test that failed before.

- **Security (Core):** nobody becomes platform staff and a member of a customer at once, on any route. A role that is limited to some sites is limited in sessions, payments, refunds, prices, reports, support cases and the approval of service companies. Only Tropos lifts a suspension by Tropos. An invitation ends with its sender's right to invite.
- **Fixed (Driver):** taking back a consent erases the vehicle's data of every earlier consent too; several refund requests at the same moment open one case; the number of unread messages is that of all.
- **Fixed (Field):** the work of somebody who lost the role before the telephone had a connection, and the note of a photo that came too late, reach the supervisor. Nobody sends back or closes the own visit.
- **Fixed (Operations):** the days of the accounting journal are those of the organisation, not of UTC. The load of a depot is what charges there. Long lists show what is open first and say when they are cut.
- **Fixed (Edge):** the energy of a period is made of every reading, also when there are more than a list can hold.
- **Fixed (Transition):** a year that has not ended is not compared and does not open the page; each indicator is judged by the files it rests on.
- **Changed (API):** `truncated` in the lists of field exceptions, service delegations, charger transactions, payments, own support cases, jobs, messages, support access and incidents. A depot has `chargingElsewhere` and `loadNote`; `chargingNow`, `loadKw` and `headroomKw` are null without a recorded site. `/v1/audit-events`, `/v1/departments`, `/v1/billing/statements` and the journal answer 403 to a role that is limited to some sites.
- **Migrations:** `0100_suspended_by_platform.sql` (additive).

### Figures of Energy, checked again from outside (Stage 5)

- **Fixed (Energy):** a facility in a territory without an emission factor had avoided emissions with the factor of Grenada, in the indicators, for the assistant and in the report. Now "—" with the reason. The Driver app does the same for a charging session.
- **Fixed (Energy, connectors; off by default):** a manufacturer's portal was believed whatever it sent. A negative value, or one above twice what the array can give in a quarter hour, is kept as doubtful without a number; another unit than Wh or kWh is an error. A window over a change of the clocks is stored at the right hours.
- **Fixed (Energy):** no channel can be negative, from any door. One report had 46 and 47 kWh for the same days.
- **Fixed (Energy):** generation in a file that says kWh/m² is refused.
- **Fixed (Energy):** of a day of which only the night was read, yield and avoided emissions are not known; they were 0.
- **Fixed (Energy):** readings of the last hour of a running day no longer produce "the other meters show more, of which the generation was not read".
- **Fixed (Energy):** losses, deviation, yield and the sums of the grid say when they cover a part of the period only.
- **Added (Energy):** the two tariffs can be entered and confirmed on the page of a facility. Until then every amount says that they are placeholders, also after a change. No screen and no address of the API could do that.
- **Changed (Energy):** report renderer 3.1: the emission factor with its value, method, source and years. Reports that were approved and not yet issued go back for review; issued ones stay as they are.
- **Changed (API):** `figureNotes` has `generation`, `gridImport` and `gridExport`; a facility has `tariffs` for those who may see money; `tariffsConfirmed` can be sent with an update of the facility.
- **Migrations:** `0099_energy_not_negative.sql` (additive; rows that are there already are not looked at: its head has the question to ask before).
- **Operational validation required:** an engineer reads the definitions in [53 §4b](docs/53-energy-data.md).

### One finding from Energy to the site and back (Stage 2)

- **Added (Energy):** the output check on the page of a facility: was the output of the last seven whole days low, what does that rest on, what could explain it, what is not known. A check on site can be ordered from it; the work and the output since then are two different lines.
- **Added (Field):** why a visit was ordered and what to look at, for the person who goes there, also in the copy for a place without a connection. No amounts and no names.
- **Added (Core):** one evidence boundary for Tropos Intelligence ([ADR-0013](docs/adr/0013-one-evidence-boundary.md), [119](docs/119-shared-intelligence.md)). Rights and evidence are looked at again at every request and after every answer of a model. Without a model Tropos answers itself.
- **Added (Core):** a customer can show such a finding to one named service company, and take it back; the decision and the first opening are in its audit log. The finding is part of the organisation's copy of its records.
- **Fixed (Core):** exactly 90 % of the expected output, and a performance ratio of exactly 0.75, are no longer called low because of the last digit.
- **Security:** new permission rule for ordering with a finding (`workorders.write` and `energy.read`) and for sharing it (`delegations.approve` and `energy.read`).
- **Migrations:** `0098_work_order_evidence.sql` (additive; an earlier build runs on it).
- **Operational validation required:** a qualified engineer confirms the seven days and the sentences; the owner and counsel decide about showing findings to service companies ([register](docs/qa/owner-action-register.md), OA-S2-01 and OA-S2-02). External AI stays off, and no real model has been evaluated.

### Figures that can be defended (Stage 1, findings F01 to F04)

- **Fixed (Energy):** the unit that a file names is read everywhere: in the heading, in a column, in a line below the headings, as a multiplier. Anything but kWh is refused; nothing is converted or concluded from the size of a value. A file with a column *unit: MWh* was imported as kWh, and an approved report said 0 kWh instead of 240.
- **Fixed (Core):** amounts of tariffs in the audit log are hidden from people who may not see money.
- **Fixed (Energy):** a forecast, a budget or a plan is refused however the file marks it, also with yes, true, 1 or ✓ in a column *Forecast* and in the heading of the values. 96 kWh of a forecast were reported as generation.
- **Fixed (Energy):** what a battery took from the grid and exported is no longer counted as exported solar energy. Self-consumption, the solar share of the consumption and the savings are shown when the readings prove them, otherwise "—" with the reason. A day with 100 % self-consumption and EC$ 48.00 was reported as 66.7 % and EC$ 38.40.
- **Fixed (Energy):** coverage counts energy, not rows. One missing export reading at the only quarter hour with generation gave savings of EC$ 0.00 beside "100 % complete"; now the amount is not known and the report says of how much solar energy the export was read.
- **Added (Energy):** for a facility with a battery, the estimated change of the bill of the whole installation (`system_savings`), beside the savings from solar energy and never added to it. It is hidden from roles that may not see money like the other one.
- **Added (Energy):** partial figures are marked (`partial`) and name what they cover, and are in no sum; days whose readings contradict each other are left out and named; the report has a table of what its figures rest on.
- **Added (Energy):** the solar energy by the small meters is compared with the one by the large meters, with the nights as reference. Where they contradict each other there is no figure; where they cannot confirm it, that stands beside the figure, and so it does where consumption is not read. A battery counts from the day of its installation to the day it was taken out.
- **Added (Energy):** a report is not submitted, approved or issued when its figures, its tariffs or its method have changed since it was prepared; drafts of a schedule too. Contradicting readings need a note of the approver. Issued documents do not change.
- **Changed (Energy):** methodology `tropos.energy.v2`, report renderer 3.0. "Data completeness" is called "Readings received", because a received row can lack a meter. A small amount of energy is no longer printed as 0 kWh, and "0 alarms" no longer stands where nothing reports them.
- **Changed (API):** `EnergySiteSummary` has `systemSavings`, `figureNotes` and `solarEvidence`; `partialFigures`; the portfolio `billChange` with the number of facilities in it, and of those that no other meter confirms; an indicator `reason` or `partial`; a revision `openQuestions`. `selfSufficiency` is the share of the consumption supplied by the generation of the period.
- **Operational validation required:** the limits of the policy (95, 90 and 50 %; 5, 3, 2 and 1 %) and the rule for batteries need the confirmation of a qualified engineer ([53 §2a](docs/53-energy-data.md)). Files imported before this version can be checked again as described there.

### Independent audit of 28 December 2026 (C.11I)

- **Fixed (Energy):** what a file says about its readings is kept. Readings marked simulated, forecast or planned are refused; estimated and calculated ones stay so in every figure; doubtful values are not taken over. Outside an export of Tropos these columns were ignored, and simulated readings were stored as reported.
- **Fixed (Energy):** several alarms for one stop of an inverter count once. Two alarms for the same two hours gave 66.67 % instead of 83.33 %, six gave 0 %.
- **Fixed (Energy):** inverter availability and the number of faults are "—" where nothing reports faults to Tropos, which is every facility outside the demonstration. They were 100 % and 0. Report renderer 2.9: a report approved with the earlier figures and not yet issued goes back for review; issued reports do not change.
- **Fixed (Core):** days and hours no longer depend on the time zone of the computer or of the database server. On a computer in Grenada the charts of a facility began at 04:00 instead of 00:00 and a trial of 30 days showed 31. Totals were right, and a server in UTC was not affected.
- **Fixed (Operations):** the cards of a depot fit a screen of 320 pixels.
- **Changed (CI):** the API suite runs as on a computer in Grenada; dates also as in Tokyo.
- **Changed (API):** new warning code `marked_readings`; an unknown word in a column for quality is answered with 422.

### Independent handoff of 28 December 2026 (C.11H)

- **Changed (Website):** the first service is called proposed; what the software does with a customer's records is said exactly; the privacy page distinguishes REAP's pages from the script that the host adds, which the policy of the site keeps from running.
- **Security (build tools):** `node-forge` 1.5.0, after seven advisories. Only Expo's build tool uses it.
- **Fixed (Driver, web):** icons are hidden from screen readers in a browser as they are on a phone.
- **Fixed (Energy):** an hour divided into quarters keeps its total, in file imports and in both Huawei paths; the intervals of a register add up to its last reading minus its first. Stored readings are unchanged until a file is imported again.
- **Fixed (Energy):** quarters from Huawei's hourly values are stored as calculated. The connector dropped that mark and they were stored as reported (synthetic use only: the connector cannot be enabled).
- **Fixed (Energy):** in the formats of the manufacturers a blank value is missing, not zero; power read once in a quarter is not counted as a whole one; a register read after a gap no longer puts the energy of the gap into one interval.
- **Fixed (Energy):** self-consumption and self-sufficiency are not known when more was exported than generated, or more imported than used (a battery charged from the grid, a meter to check). They were shown as a negative percentage, with savings on energy that the panels did not give.
- **Added (Energy):** the check of a file says which timestamps are absent, when it holds no value at all, and which earlier readings it would remove.
- **Changed (API):** a file without rows, or register readings without a consecutive pair, is answered with 422. New warning codes: `interval_gaps`, `no_values`, `empties_readings`.
- **Fixed (Energy):** equipment that is marked as taken out has a last day; before, availability went on counting it. What was exchanged cannot be put back in the place of its successor, and equipment that comes back is counted against the plan.
- **Fixed (Energy):** a preventive plan does not give work to somebody who has left, goes on with the new equipment after an exchange and ends with equipment that was taken out. One plan that fails no longer stops the plans of every customer.
- **Fixed (Energy):** a report schedule prepares every month it missed during an interruption or a pause, and a period that fails raises an alert.
- **Added (Energy):** open work of somebody who lost access is named in Maintenance and counts as unassigned.
- **Changed (Energy):** an edit of a facility or of equipment keeps the values before and after in the audit log, and the form sends only what was changed. It says that capacity and reference yield apply to past periods too.
- **Fixed (Core):** a background job whose lease ran out behind a slow one is not started twice. Days on which no worker ran are reconciled after the next start (up to seven).
- **Fixed (Energy app):** file and settings cannot be changed while a file is checked or imported; the card starts afresh for another facility.

### Energy and mobility intelligence: the website for customers, partners and investors (C.11G)

- **Changed (Website):** the home page speaks for the whole platform: the brand line, what has to be managed after installation, three situations across the products, then the products and the first service. The example in six stages moved to the Energy page.
- **Added (Website):** a page for partners and investors: need, order of steps, proposed commercial model, role of REAP, what is proved and what is not, and how to ask for more. No figure, offer of securities or fundraising. Two enquiry routes, both to `partnerships@`.
- **Added (Website):** pointing at a product in the picture of the platform, or reaching it with the keyboard, shows what it works with. Each sector on the Solutions page leads to something to open.
- **Changed (Website, phone):** products are compact rows, the menu begins with the pages and Contact, the footer has two columns; the button for enlarging a picture no longer covers a figure in it.
- **Fixed (Website):** statements that went further than the software: weather in the comparison of fourteen days, files of real portals, Edge readings in performance figures, readiness of vehicles, damaged storage, parts in Field, who has reviewed the calculations.
- **Changed (Experience Centre):** two situations beside the three journeys, one for charging and one for reporting, open the right step of a preview.
- **Added (documents):** a recommendation for confidential documents, with decisions, checklist and a design prototype ([118](docs/118-partner-information-room.md)). Nothing is switched on.

### The Experience Centre and the guided journeys (C.11F, part 2)

- **Changed (demonstration):** the journey "From an alarm to a repair" stays with one facility, from the loss of output to the report. Before, it began at one and ended at another.
- **Added (demonstration):** progress, a mark around the part that a step speaks of, exit and restart, and at the end a way to REAP. Nothing of the demonstration goes into an email.
- **Changed (Experience Centre):** the cards, pictures and enquiries of the website; previews with their steps, neighbours and the state of the product; new words.
- **Added (documents):** a design for an interactive demonstration of Transition ([115 §8](docs/115-public-demonstration.md#8--another-product-to-try)). Not built.

### The website, rewritten and opened to enquiries (C.11F, part 1)

- **Changed (Website):** every page rewritten in plain professional English; the home page shows about half of the words it had. How we write is a guide now ([17](docs/handbook/17-editorial-guide.md)).
- **Added (Website):** four addresses for enquiries, each with its subject, from one file. No form, no script, nothing stored. The privacy page describes correspondence by email and the demonstration.
- **Added (Website):** product cards that open as a whole and rise under the pointer; pictures that enlarge; an example in six stages; products that can be opened from the picture on the home page. New pictures of Energy from the public demonstration.
- **Fixed (Website):** pressing outside the open menu also opened what lay under the pointer.
- **Fixed (Website):** for about 300 ms after each change of page every press was lost, because one page faded into the next. The fade is gone.
- **Fixed (Website):** product cards slid by 22 px as they came into view, so that a press near the edge could miss. A card holds still until the pointer is on it.
- **Removed (Website):** "Enquiries are not open yet" and the empty sign-in section.

### The live website, corrected after an independent audit (C.11D, part 1)

- **Fixed (Website):** an address under `/assets` that does not exist told the browser to remember for a year that it is missing. The rules for the host name each existing file now. Reaches visitors with the next upload.
- **Fixed (check from outside):** cache rules are compared by what they say, not by their spaces; a script that the host adds is named, and still counted as a deviation.
- **Fixed (documents):** the record of the publication said that every check had passed; it was 33 of 36.
- **Added:** an address for enquiries is one line, and the pages follow it; what has to be true first is in [106 §11](docs/106-website-publication-runbook.md). No address is shown.

### MRV of programmes: a decision, no product (C.11E, part 4)

- **Added (documents):** where it would belong ([ADR-0012](docs/adr/0012-programme-mrv-in-transition.md), proposed), what exists and what is missing ([116](docs/116-programme-mrv.md)), and what REAP owns, uses and should settle ([117](docs/117-intellectual-property-inventory.md), DRAFT — NOT APPROVED).
- **Added (tests only):** a reference calculation of cropping intensity with 27 tests. No route, table, screen or dependency.

### The way to staging, walked again as a stranger (C.11E, part 3)

- **Fixed (Edge ingress):** a batch above the limit is refused with 413 also while the reverse proxy is still sending it. About 1 of 100 such answers had become 502, which a gateway takes for "try the same again later".
- **Fixed (documents):** the first command of the staging guide named a tag that does not exist; two pages disagreed about it. The nineteen acceptance tests have a table: rehearsed, hosted, missing, who, hours.
- **Repeated:** the synthetic pilot, recalculated with another program; a whole staging on one machine from a fresh copy, with recovery and twelve failures. **Hosted: nothing.**

### Small faults of the beta test (C.11E, part 2)

- **Fixed (Core, Energy):** a warranty claim could name a finding of another facility; it is refused. The same claim sent twice is one draft.
- **Fixed (Core):** a planned date with a year such as 0026 or 1900 is refused in words that name the date.
- **Added (test):** long names of facilities and customers on narrow screens and with enlarged text.

### Reports ask once, and labels say where readings come from (C.11E, part 1)

- **Fixed (Energy):** a customer who had accepted or disputed a report was offered both buttons again as soon as the document was opened. Core refused the second answer; now the page says what was answered, and asks again only for a new revision. An answer of a colleague is shown, and leaves one's own.
- **Fixed (Energy):** "telemetry live" stood above every facility that is not fed by a file, also above simulated readings and those of a manufacturer's portal. "Adjusted for measured sunlight" and "at a customer MEASURED" in the demonstration were wrong in the same way.
- **Fixed (demonstration):** an address outside of it blamed "your account".
- **Added (Core):** `mine` in the answers to a report. **Added (Website):** `version.json` names the revision that is online.
- **Changed (documents):** one table of what is online, where, in which revision and by which evidence ([status](docs/00-current-status.md)). The demonstration is online since 25 December 2026.

### A demonstration for the public, prepared (C.11D, part 2)

- **Added:** a public Experience Centre and Tropos Energy to try in the browser: the real application with invented facilities, three guided journeys, no account and no server. The answers are calculated by the real Tropos Core when it is built. Changes are refused, and the application says so. **Not published:** [115](docs/115-public-demonstration.md).
- **Fixed (Core, Energy):** one planned facility in a portfolio hid the estimated savings of all others, with the words "Not shared with your role, or no tariff recorded".

### The website can point to the demonstration (C.11D, part 3)

- **Added (Website):** links to the public demonstration on the start page, the product pages, the solutions, the pilot and contact pages and the REAP service. They are off until the build is given the address ([106 §12](docs/106-website-publication-runbook.md)). Two real pictures of Field work without a connection.
- [Report of C.11D](docs/qa/phase-c11d-report.md).

### The website is online

- **Changed (Website):** the privacy page names the host and says that a lawyer has not reviewed the statement: two sentences would have become untrue on the day of publication. The owner decided to publish on `tropos.systems` without that review and without contact details. It is online since 24 December 2026, by the owner; [106](docs/106-website-publication-runbook.md) says how it is changed and taken back.

### The repository is called `tropos.systems`

- **Changed:** the GitHub repository was called `troposEVapp`. The old address is forwarded; links in older reports stay as they were. Image names, deployment and the application identifiers do not contain the name and are unchanged.

### Beta test of the whole platform, part 2: use and appearance (C.11C)

- **Fixed (Driver), accessibility:** 50 places to touch did not say that they are buttons, so a screen reader passed over what they do. They have a role, a name and a state now, and a test reads the source for new ones. Not heard with a real screen reader.
- **Fixed (Website):** on a phone the names in the picture of the products were too small to read. Not published.
- **Fixed (Energy):** the pages of an owner no longer ask for a list that owners may not read. *Grid import / export* keeps number and unit together.
- **Fixed (Energy, Operations, Transition):** the icon of the page was missing.
- **Fixed (Transition):** the page of public data names the country, not its code.
- **Fixed (Field):** the link *Privacy* is aligned with its neighbour and large enough to touch.

### Beta test of the whole platform, part 1: integrity (C.11C)

- **Fixed (Core), data integrity:** a copy of one's own data that is read in several parts could join two different states and still call itself complete. Every part now shows the state of the first one; if something changed meanwhile, Core says so (409, `changed_meanwhile`), and the applications start again once.
- **Fixed (Core):** the limit of five copies in 24 hours holds when several are asked for at the same moment.
- **Security (Core):** one person has one valid invitation link for each organisation and role: a newer one replaces it, and changing or ending somebody's access also ends what was still open. A closed account accepts nothing.
- **Fixed (Core):** required texts (names, titles, reasons) that consist only of blanks are refused; closing an account with an unreadable request gives a clear answer instead of an error of the server.
- **Fixed (Field):** work that a supervisor sent back shows the reason also when the phone holds an offline copy, and can be taken up again at once. Before, the phone showed its old copy, and the next step was refused as a conflict.
- **Fixed (Field):** a double tap on Start, Pause, Resume or Submit is one step. Before, the second one was sent too, refused, and shown as something that "needs attention".
- **Fixed (Intelligence, test model):** a question that the figures do not answer is answered with that sentence, not with a list of unrelated figures.

### Before the next candidate: the update from rc.4, and the takeover (C.11B)

- **Added:** the check before an update names readings whose origin rc.4 may have changed. It changes nothing, because the right origin cannot be known.
- **Added (docs):** [from rc.4 to the next candidate, and back](docs/114-upgrade-from-rc4.md), tried with records that rc.4 had made; what belongs to the first offering, and which test protects which step ([111 part 2a](docs/111-developer-takeover-package.md#2a-the-first-offering-from-the-inside)); a first week with five tasks.
- **Changed (API document):** every request body of Energy, Field and what belongs to them is described as Core reads it: 49 were missing, 11 said less. A test fails when they differ. No request is accepted or refused differently.
- **Fixed (web servers), reliability:** when a browser went away in the middle of sending something, the web server of the application could stop, and Docker had to start it again; everybody who used it at that moment was interrupted. A request that breaks off ends only itself now. Older than rc.1. Core and the entrance for gateways were not affected.
- **Fixed (Core):** the copy of an organisation's records kept a listener for each piece of a large table until the table was written.
- **Fixed (rehearsal):** on a busy computer the short pause of the web servers during an update was counted as a failure of the API copies.
- **Fixed (website):** Energy and Field show a draft of a privacy notice; the website said that it was still to be written. Not published.

### The first customer, from the contract to the farewell (C.11B)

- **Added (Energy):** *Waiting for you*, above the portfolio: approvals, finished jobs, reports, reviews and dates that this person can decide.
- **Fixed (Operations):** the form for invitations offered only the roles of a fleet; the owner of a solar system could not be invited. All roles are there, with what each may do, and an invitation is a link that can be copied.
- **Fixed (Field), privacy:** a photograph taken with a telephone carried the position of the place where it was taken. It is taken out on the telephone, before the photograph is kept. Photographs that are stored already are not changed.
- **Changed (Energy):** an empty portfolio says what to do; after registering a facility the next step opens; for a facility that has been running for long, the question since when stands at the top; identifiers are suggested from the name.
- **Changed (Field):** a measurement is named in ordinary words, with suggestions.
- **Changed (Experience Centre):** journey A goes the whole way, from the customer's facility to the accepted report.
- **Added (docs):** [the seventeen steps](docs/113-first-customer-journey.md), who does each and where.

### What a customer needs before and after the first pilot (C.11B)

- **Added (Core, Energy), switched off:** one file with everything an organisation has in Energy and Field: tables, documents, issued reports and a manifest with the checksum of each file. It is read as of one moment, whatever others write meanwhile, has no limit, and cannot be opened when the download broke off. What could not be given, and what is not in it on purpose, is named. `ORGANISATION_EXPORT` is off by default and refused in production until REAP has decided what a customer receives ([112](docs/112-organisation-copy-and-leaving.md)). `scripts/check-organisation-copy.mjs` checks a file without Tropos.
- **Added (Core):** what is still open at a customer who leaves, and what stays, as numbers for a platform administrator. Nothing is deleted, and there is no function that does.
- **Added (Energy, Field):** a page *Privacy* with a draft notice for people who work with Tropos. It says that it is a draft and names what is not decided. Each version of each notice is acknowledged for itself; a draft cannot be acknowledged in production.
- **Migration:** `0097_privacy_notice_acknowledgements.sql` (additive, one table). rc.4 runs on it.

### Findings of an independent audit: register and readiness (C.11A)

- **Added (docs):** a [register](docs/qa/c11a-audit-register.md) of the nine findings with what became of each, and the [report](docs/qa/phase-c11a-report.md) of the phase. The [status](docs/00-current-status.md) answers seven questions about readiness one by one; statements that were too strong are marked where they stand.
- **Changed (docs):** the [takeover package](docs/111-developer-takeover-package.md) names what the audit found and plans with a reserve: 320 to 635 engineer-hours. Rules that keep a figure honest are in the [data standard](docs/standards/DATA-STANDARDS.md).

### Findings of an independent audit: the website (C.11A)

- **Fixed (website):** words were hard to read while a page moved in. Text shifts into its place now and does not fade.
- **Changed (website):** statements that were stronger than the software were corrected, and the labels say more exactly how far something is: implemented, laboratory-tested, synthetic demonstration, awaiting real-world validation, planned.
- **Added (website):** the start page names the first service, the REAP Solar Asset Performance Service, powered by Tropos Energy and Tropos Field, as "in preparation". The website is still not published.
- **Fixed (web applications):** in a form with several fields in a row, a field without a note under it stood lower than its neighbours.

### Findings of an independent audit: private staging, and security evidence (C.11A)

- **Fixed (deployment):** the set-up of a managed database went on after an error and ended as if it had worked, and it needed a superuser, which a provider does not give. It ends at the first error now, can be run again, works for an administrator who may create roles and databases, takes the passwords from the environment, and nothing has to be granted by hand after the first migration. CI runs it as such an administrator (`scripts/managed-db-check.sh`); the rehearsal of the staging did it as a superuser and could not notice.
- **Fixed (deployment):** the resolved configuration, with every secret in clear text, was written to a file for the check. It goes through a pipe now.
- **Added:** `scripts/backup-nightly.sh` makes the copy of database and files, sends it to a second provider with a key of its own, reads it back and compares it. `scripts/restore-check.sh` restores the newest copy into a throwaway database and compares every table and file.
- **Added (docs):** [110](docs/110-private-staging-one-page.md) says how the image is fetched and recognised, what a rehearsal shows and what only the provider can show, and which people REAP has to name.
- **Added (tests):** every operation of the API is asked with the name and with real identifiers of another organisation; none opens.
- **Added (security):** [what REAP has to decide](docs/security/c11a-release-security-decision.md) about the known weaknesses in the images, with fresh evidence. Nothing was accepted. The image check makes sure that no system locale is in the image, on which that assessment rests.

### Findings of an independent audit: approvals of a customer, and the copy of one's own data (C.11A)

- **Fixed (Field):** a request for a customer's approval that was made after 20:00 in Grenada started tomorrow. The customer approved it, and the dispatcher was told that the job was finished or not permitted. The days of an approval are days in Grenada now, on every computer, and the form says so.
- **Added (Field):** an approval that starts on a later day is named in planning with its first day. It is no longer mistaken for a refusal; nothing can be planned before that day.
- **Fixed (Energy):** the page for planning a visit asked the API for its lists again and again, without end, when it was opened for a job that is finished or not permitted.
- **Fixed (Energy):** the tabs of Field work jumped by their own height while the facilities were loading, and a click could be lost.
- **Fixed (all web applications):** Back returned some lines too high when a part of the page above arrived late.
- **Fixed (privacy):** the copy of one's own data left out old notifications, vehicle readings, sign-ins and actions above fixed numbers, and did not say so. Every record is in it now, a large copy comes in parts, and the file states how many records are stored and what is not in it, and why. It also holds what was missing entirely: assignments of vehicles, favourites, wallet balance, support messages, registered phones, requests, steps and measurements in Field, use of the assistant.

### Findings of an independent audit: energy figures (C.11A)

- **Fixed (Energy): an import could change the origin of a value that it did not contain.** Hourly consumption, worked out by Tropos, became "reported" when a file with generation was imported later. Every channel keeps its own source and quality now, in any order of files, also battery and irradiation. A corrected file reaches its channel beside readings of a portal; until now it was ignored there.
- **Fixed (Energy): the chart and the headline used different readings.** Doubtful readings were in the bars, in the days and months of a report and in the comparison with charging, but not in the total. One rule decides for all of them now.
- **Fixed (Energy):** a day of 23 or 25 hours can be complete; a period in a report is that of the facility's own clock, not of Grenada's; a planned facility has no production in its chart, and what was read before or after the time of operation is named beside it and marked in the export; a month without data in the annual review is "not known" and not 0; the solar share of charging is shown only where generation and demand are both known; hours of a manufacturer's connection that Tropos divides are "calculated".
- **Changed (reports):** each indicator names the origin of its own channel. Renderer 2.8: a report that was approved and not yet issued goes back for review.
- **Changed (national reports):** generation counts only facilities in service.
- **Added:** [reference cases](docs/samples/energy/reference/README.md) with answers worked out by hand; the same figure is checked in five places.

### For the developer who takes over (C.10.9)

- **Added (docs):** a [takeover package](docs/111-developer-takeover-package.md) for a professional developer: overview, map, limits, the way to private staging in the order of the work, hours, contract results that can be checked (draft), first 30 days, who is responsible for what. [First steps](docs/pilot/first-steps.md) for a customer and a technician (draft).
- **Added (Energy, Field):** *Download my data*: everything Tropos holds about the person who is signed in, as a file. Before, only Tropos Driver offered it.
- **Added (API):** the answers of 218 of 369 operations are described and checked (137 before): sign-in and sessions, people and roles, organisations, support access by two persons, incidents, health and jobs, licensed quantities, territories, consent to report, the plan of reports, and the rest of Energy. 129 refusals that the document did not name are in it now.
- **Fixed (Energy): readings from a file were called "measured".** A report for a customer whose data comes from a file or from a manufacturer's portal had the heading "RECEIVED TELEMETRY" and said that the site integration had delivered it; Energy Copilot showed "Measured". Both say now that a file or a portal supplied the readings, and the API calls the basis `reported`. A real inverter without a connection is "NOT CONNECTED" instead of "SIMULATED", and the explanation of "measured" no longer says "synthetic here". Reports have a new renderer version (2.7): one that was approved and not yet issued goes back for review.
- **Added (handbook):** a [codebase map](docs/handbook/reference/codebase-map.md): every source file with what it is for, made from the first comment of the file and checked by `npm run check`.
- **Fixed (privacy):** the copy of a person's own data had nothing of Tropos Field in it. It has their visits, working times, notes (when and where) and uploads now, without the words about a customer's installation. The [inventory of personal data](docs/19-privacy.md) names them.
- **Fixed (Core):** the error of a failed job, message or connection is shown to an administrator without addresses and keys on every page, not on one of them only. The roles of an organisation that does not exist are "not found" instead of "nobody".

### Small findings closed, and screens that hid a failure (C.10.9)

- **Changed (Energy):** a facility whose source writes nothing at night shows about 50 % complete readings, as before, and says now why: "every reading by day, none at night". The same in the list of facilities, in the controlled report and in Energy Copilot, which no longer suspects an interrupted connection. The figure and its method are unchanged; a new field, `daylightCompleteness`, gives the share between 06:00 and 18:00. The recommendation "Restore data completeness" is replaced by one of low priority that names what is missing: energy used at night (report renderer 2.6; the sentences wait for REAP, OA-C106-01).
- **Added (Transition):** the people who review, approve and publish a dataset can read its rows, with the note on each observation. Before, the page named only their number.
- **Fixed (Energy):** the calibration certificate of an instrument can be chosen again after a refusal, also under the same name.
- **Fixed (Energy, Operations):** one part of a page that could not be loaded looked like "there is none", or loaded for ever: equipment, warranty claims, received payloads, the public solar resource, names of evidence, licence plans, departments, integrations. Each says so and can be asked for again.
- **Fixed (Energy, Operations):** after a refused save, the forms for an inspection, a finding, a warranty claim and a maintenance plan closed as if they had been saved, and the text of an incident was lost. They stay, with their text. The next finding starts empty instead of with the text of the last one.
- **Changed (Energy):** the commissioning form has two thirds of the page instead of a third; the list of facilities fits its page, with the column "Attention"; the setup list says "Later" where a step is not needed yet, and gives times on the facility's clock.
- **Changed (Operations):** the cards of one page are equally wide, "Security events" and "Accounts" no longer touch, and the line under a vehicle in the charging schedule is not cut on a phone.

### Continuous integration

- **Fixed (rehearsal):** the rehearsal of a recovery could begin while the new database was only setting itself up, and stop with "the database system is shutting down". Every wait for a database asks over TCP now, where the set-up does not answer (C.10.9).
- **Fixed (CI):** a slow Ubuntu package server used up the time limit of the browser jobs, and a required check was cut off although no test had failed. The download has a limit of its own now and goes on at the runner's next mirror; if that is slow too, the job ends early and says that no test has run. No test, limit of a test or check has changed (`scripts/ci-browsers.sh`).

## [1.0.0-rc.4] — release candidate for private staging

Channel: release candidate. It is released only when the annotated tag `v1.0.0-rc.4` exists on `main`, and that needs REAP's
separate approval of the exact commit. Not published and not deployed. It replaces 1.0.0-rc.3, whose image should not be published.
Notes: [release/notes/v1.0.0-rc.4.md](release/notes/v1.0.0-rc.4.md).

- **Added, changed, fixed and security:** the parts below.
- **Breaking:** none. One API operation is new, none was removed, no described field or parameter is gone, and nothing became
  required. Some files and requests are refused that were accepted before: see the notes.
- **Migrations:** `0096`, additive (a guard). 1.0.0-rc.3 runs on it. 1.0.0-rc.2 is refused as soon as a facility has been closed.
- **Known limitations:** see the notes. No image can be published while `CVE-2026-146838` in Debian's `libc6` has neither a
  correction nor an approved exception. Field and Edge are alpha; no real device, equipment or customer data has been used.
- **Operational validation required:** private staging acceptance; the engineering check of the calculations; real phones; screen readers; an independent human review.

The parts follow, newest first, as they were merged.

### Findings of an independent assessment, and what lay beside them (C.10.8A)

An independent engineering assessment of `c15881a` (Codex) reported eight findings in imports, fleet and the pilot comparison. All eight were reproduced, integrated and extended. Every defect below has a test that failed before.

- **Fixed (Energy, integrity):** a plant could look healthy or ill because of its file. A portal that writes no rows at night halved the expected generation, so a plant that gave 60 % of it stood at +20 %. Rows imported empty counted as days with data. Generation with gaps was divided by the sunlight of the whole period: 48 % performance ratio on the page, 80 % in the report. The page and the report agree now, and days with data are counted in daylight ([definition](docs/standards/DATA-STANDARDS.md), for the engineering lead to confirm: OA-C108A-01). **Figures of a period with partly recorded days change; those of complete days do not. Issued reports stay as they are. The report renderer is `tropos.energy.report/2.5`: a report that was approved and not yet issued goes back for review.**
- **Fixed (Energy, integrity):** `1,5` was stored as 1, `1"2"` as 12, readings marked missing or doubtful in Tropos came back as good ones, and an hour that comes twice was guessed. All are refused with their line. An export that is imported again keeps the provenance of each channel: simulated is refused, doubtful stays a gap, estimated and calculated stay what they are.
- **Fixed (Transition, integrity):** one quotation mark in a note that nobody closed swallowed every row after it, and the check said "ok". The note of an observation was never stored.
- **Changed (all imports):** one strict reader for Energy, fleet and Transition ([rules](docs/53-energy-data.md)). Files as spreadsheets save them are still read: a row may end before its empty cells. A file that was cut off is refused, and so are names with letters that were lost because the file is not UTF-8.
- **Fixed (Energy, Operations, Transition):** after a refused file, the corrected one could not be chosen again without reloading the page.
- **Fixed (Core):** 29 operations answered "internal error" to a mistake that a person can correct: an empty choice, a year that does not exist, a capacity that rounds to nothing. They answer 400 and say so. Half of an emoji no longer stops a record.
- **Fixed (pilot comparison):** `scripts/pilot-reconcile.mjs` accepts no malformed number, unknown quality, repeated interval or unusual setting as evidence, and calls anything but the agreed fourteen days exploratory.
- **Fixed (Energy, Operations):** "the last 30 days" of the export follow the calendar of the facility; the form of a new vehicle says why its button stays off.
- **Added (staging):** the whole way to a private staging on [one page](docs/110-private-staging-one-page.md), followed once with real containers. The runbook named wrong addresses for the sign-in of Energy and Transition. The first administrator gets a link.
- **Security:** `staging.env`, which the guides tell a developer to write with every secret in it, was not ignored by git in this public repository. No such file was ever committed.

### Requests about personal data, and the API of the first offering (C.10.8)

- **Added (Operations):** Tropos admin → **Privacy requests**: what waits, since when, who can see it, and one request with its reason, what stands in the way and its history. It reads only.
- **Changed (privacy):** erasing a person's data for good is off (`PRIVACY_ERASURE=off`). Until now one administrator could approve it, although REAP has not decided who may. People can still ask, and a request can be declined.
- **Added (API):** the answers of 137 of 369 operations are described and checked (87 before): import, reports, commissioning, equipment, connections, service partners, documents and privacy requests. 89 refusals that the document did not name are in it now.
- **Fixed (Energy):** the header said "synthetic data" in every deployment, also above a customer's own readings; the data page offered a simulated payload where simulation is off. Both ask the deployment now. The same in `/v1/meta` and on the health page of Operations.
- **Fixed (Energy):** a facility whose readings come by file was told for ever to "check the data connection", and overdue work or low output never showed. It says up to when there are readings, and asks for the next file.
- **Changed (Energy):** the list of reports shows the status next to the reference, and marks a report whose readings changed after it was prepared. Times in the table of revisions stay on one line.
- **Changed (design system):** buttons to choose a file look like the others; lists of facts put the value below its name on a phone.

### Preparing the first customer and the independent checks (C.10.8)

- **Added (documents):** the package that owner, counsel and the engineering lead need before a first pilot ([108](docs/108-first-pilot-review-package.md), draft, **not approved**) and seven assessments by others ([109](docs/109-independent-assessment-packages.md), none has taken place).
- **Added (website):** `npm run rehearse -w @tropos/website` tries publication and preview on one computer with the real server configuration, and two mistakes. One page for the owner ([106 §0](docs/106-website-publication-runbook.md#0--for-the-owner-one-page)). Nothing was published.

### The first pilot, rehearsed with synthetic customers (C.10.8)

- **Fixed (import):** `"1,5"` was stored as 15 kWh, 31 February as 3 March, and a reading of the year 2036 made a facility look current. What cannot be true is refused now with its line and the reason: also more than the panels can produce (Wh as kWh). Hours after a change of the clocks were one hour wrong.
- **Changed (import):** the check says before the import what is lost or does not count: gaps between register readings, days before the date of service, a planned facility. The same file twice changes nothing and says so.
- **Fixed (Energy):** a planned facility showed generation and avoided CO₂ on the portfolio after an import. Readings from before the date of service count in no figure.
- **Added (reports):** the people who prepare reports see when readings of its period have changed since. The issued document stays what it was.
- **Fixed (export):** the interval export can be imported again, as documented; simulated readings are refused.
- **Added:** `scripts/pilot-reconcile.mjs`, fourteen days against an independent reference; a pilot with two synthetic customers in CI ([results](docs/qa/c10.8-synthetic-pilot.md)).

### Failures and recovery (C.10.8)

- **Fixed (sessions):** a moment without the database, or the request limit of a shared office address, signed people out of the web apps. Only a refusal ends a session now. Two tabs that renewed at the same moment ended every session of that person; the same browser shares the renewal now for five seconds, and a copied cookie is still refused.
- **Fixed (restore):** `scripts/db-restore.sh` stopped half-way on a **new** database server, because two roles did not exist there. The check of a copy compared eight totals, none of them of Energy or Field; now every table by its content.
- **Added:** `cli.mjs documents-verify` (every stored file against the hash of its upload), `scripts/db-since.sh` (what was recorded after a backup), a restore into S3 storage, an alert when a backup fails.
- **Fixed (alerts):** when the worker or the database stopped, nobody was told, because the worker raises the alerts. Each API copy watches both now.
- **Fixed (waiting):** a request to a database that no longer answers ended only when the operating system gave up. It ends after 35 s, with 503 and what is away; the same for the file storage.
- **Fixed (updates):** the web servers ignored the stop signal and were killed after 20 s in the middle of their requests. The interruption when they are updated is about 5 s instead of 8. A page asked for at that moment says "temporarily unavailable" and not "not found".
- **Migration:** `0096_closed_facility_rollback_guard.sql` (additive). Once a facility has been closed, a version that would show it as operating (1.0.0-rc.2) is refused by the database until the owner decides otherwise ([docs/42](docs/42-deployment.md#from-100-rc3-back-to-100-rc2-only-after-a-decision)).

### Private staging, rehearsed with its real settings (C.10.8)

- **Added:** `scripts/staging-rehearsal.mjs` runs the unchanged staging files on one machine, with TLS to the database, the storage and the identity provider, and the reverse proxy. CI does it for every pull request.
- **Added:** `scripts/staging-acceptance.mjs` runs the acceptance tests, now S1 to S19, and writes the evidence. A rehearsal can never count as an acceptance of the hosted system ([80 §10](docs/80-dokploy-staging-package.md#10-staging-acceptance-tests)).
- **Fixed (alerts):** an alert that could not be delivered was lost without a word, and `verify --send-test-alert` said "sent" before the message had left. A delivery is tried three times, a loss is an error in the log, and the test passes only when the destination has accepted it.
- **Fixed (storage):** a provider that refuses the request for encryption, such as Cloudflare R2, made every upload fail. `S3_SERVER_SIDE_ENCRYPTION` makes this a decision, and `verify` looks at encryption, privacy, earlier versions and deletion of the bucket.
- **Fixed (checks):** `verify --url` took the page of a web host for the readiness of the API. The preflight now refuses missing settings, placeholders, contradictions, and a variable of the shell that would replace the reviewed one.

### Images and their programs (C.10.8)

- **Security (image):** the base image had Node.js 22.23.5; it is 22.24.0 now, which corrects 15 flaws, four of them high. No scanner had reported it, and **1.0.0-rc.3 has the older one**. HAProxy 3.2.28 → 3.2.29.
- **Security (release):** a release is refused when the Node.js in the image is behind a security release, or when that cannot be found out. CI compares every pinned image with upstream (`scripts/base-image-digests.mjs`).
- **Fixed (release):** the image could not be built when its base was already up to date.
- **Added (option, published nowhere):** HAProxy and ClamAV with Alpine's correction for BusyBox, built and rehearsed in CI ([review](docs/security/c10.8-container-review.md), OA-42).

## [1.0.0-rc.3] — release candidate for private staging

Channel: release candidate. It is released only when the annotated tag `v1.0.0-rc.3` exists on `main`, and that needs REAP's
separate approval of the exact commit. Not published and not deployed. It replaces 1.0.0-rc.2, which should not be deployed.
Notes: [release/notes/v1.0.0-rc.3.md](release/notes/v1.0.0-rc.3.md).

- **Added, changed and fixed:** the parts below.
- **Breaking:** none. Eight API operations are new; none of the 360 earlier ones was removed, no described field or parameter is
  gone, and nothing became required. Some requests are refused that were accepted before: see the notes.
- **Migrations:** `0090` to `0095`, all additive. 1.0.0-rc.2 starts on the new schema, but **it is not a safe operational
  rollback:** it shows a closed facility as operating ([docs/42](docs/42-deployment.md#from-100-rc3-back-to-100-rc2-only-after-a-decision)). Going back to 1.0.0-rc.1 needs a restore.
- **Known limitations:** see the notes. No image can be published while `CVE-2026-146838` in Debian's `libc6` has neither a
  correction nor an approved exception. Field and Edge are alpha; no real device, equipment or customer data has been used.
- **Operational validation required:** private staging acceptance; real phones; screen readers; an independent review.

The parts follow, newest first, as they were merged. A limitation named in an older part may have been removed by a newer one.

### Figures and records that keep their meaning (C.10.7)

Functions of C.10.5 and C.10.6 were tried again with the intention to break them. Each defect was reproduced by a test before it was corrected.

- **Fixed (Energy, integrity):** closing a facility removed it from the totals of the periods in which it operated. In the demonstration, October fell from 32,100 to 14,193 kWh when one facility was closed in November. It stays in those totals, and is in none after its last day.
- **Fixed (Energy, integrity):** the report of the month in which a facility began or ended called the other days missing data ("52 % complete", "restore data completeness"). Figures are judged over the days in service, and the report says which part of the period that is and when the facility was closed. The report renderer is `tropos.energy.report/2.4`: a report approved and not yet issued goes back for review.
- **Fixed (Energy, integrity):** after an inverter was replaced, the availability of the months before rose, because the faults of the old one were no longer counted.
- **Fixed (Energy, integrity):** the capacity, tariffs and commissioning of a closed facility could be changed, a new commissioning could begin there, and a reading after the last day was accepted in the place of one marked missing. The database refuses all of them.
- **Fixed (Energy):** a report could be prepared for a period in which the facility was already closed. It is refused with the reason.
- **Fixed (Field, integrity):** a reading sent later was described by the calibration certificate of the day it arrived. It is described by the one on record when it was taken, by the day in Grenada. Certificates that were replaced are kept. A reading made before an instrument was taken out of use is accepted when it arrives after that.
- **Fixed (Field):** hours in the future were accepted. The review of an older visit could show no hours, because only the newest 500 of the team were loaded. **Added:** a supervisor sees when hours of one person overlap, and a list that is not complete says so.
- **Fixed (Edge monitor):** in the first minutes after an outage or a renewed key, and after a stop of Tropos Core, gateways were reported as silent, without readings or behind, although nothing could have arrived yet. A loss reported while the monitor was stopped was never announced. "Data loss is over" is no longer said. The limits themselves are unchanged and still wait for REAP.
- **Migrations:** `0094_closed_facility_history.sql` (additive: guards), `0095_field_instrument_certificates.sql` (additive: one table). **API:** `inServiceDays` and `lifecycle` in the performance of a facility, `closedInPeriod` in the portfolio, `overlaps` and `truncated` in the lists of Field; `dataCompleteness` can be `null`.

### Access, clear failures and the website (C.10.7)

- **Fixed (accessibility, Operations, Energy, Transition, Field):** with the keyboard, going back through a page put the focused control under the bar that stays at the top, on 40 screens at three screen shapes about 95 times. What has the focus now stands below the bar (WCAG 2.2, 2.4.11). A date keeps its ring while the day, month or year inside it is chosen.
- **Fixed (Energy):** when the connection was lost, preparing or deciding a report, saving or submitting a commissioning and opening a preview failed without a word. The person is told, and when the answer to a change is lost they are told that it may have been recorded, not that nothing happened.
- **Fixed (Core, Energy):** the alarm of a facility offered "Raise work order" every time, so two people raised two jobs, and an alarm that had been acknowledged looked like a new one. An alarm has one open job at a time (409 for the second), and shows that it was seen and what its job is.
- **Changed (Energy):** alarms, work orders and maintenance plans of a facility use the design system, in one place instead of two lists. The technician of a job is shown where one is chosen. The overview shows the first eight and says how many others there are.
- **Security (Driver):** the name, address and hours that an operator types for a station were put into the map as HTML. An address with `</script>` left every driver without a map, and a script in it ran inside the map's frame (in the web application that frame has no access to the app, its storage or its sign-in). They are text now, and the phone application checks the messages of its map as the web application does.
- **Fixed (Driver):** stations in one place, such as two operators in one car park, were one count that did nothing when tapped, and the first one chosen in the list showed no card. A tap puts their pins below each other, and the chosen one stands on top.
- **Fixed (website, not published):** behind Caddy, the page for an unknown address had none of the security headers, and a missing file under `/assets` was kept as missing for a year. The check from outside looks for both. Descriptions for search results are no longer cut.

### Speed, the word of the customer, and what the API answers (C.10.7)

- **Fixed (Core, Energy, integrity):** everybody who could read a finished job could record that the customer accepted it, also the technician who did it or a reviewer, and Energy offered it to some of them. Only a role of the customer can (`reports.acknowledge`, as for a report); the owner of a site is one, was offered it, and was told "not found". Of two answers at the same moment one is kept, and the other person is told.
- **Fixed (Core, Energy, Field, integrity):** when two people decided at the same moment, both were thanked and the later decision replaced the earlier one: a finished job became cancelled, one finding got two jobs, one warranty claim registered two new devices, an inspection was closed over a finding that was just added, and of two decisions about work from the field one was lost. The first decision is kept, and the other person is told what it is now (409, `changed_meanwhile`).
- **Fixed (Core, Energy, integrity):** the risk of a finding could be accepted after the finding was resolved, which replaced the evidence of its repair. It is refused.
- **Changed (Core):** four answers are faster for a large organisation, with the same figures ([measurements](docs/50-performance.md#5--one-large-organisation-through-the-api-c107)): the chargers of Operations, the Energy portfolio, the performance of a facility and the preview of its report.
- **Fixed (Core, Operations):** when a price was planned for later and the price of today was changed before that, both were called current once the planned one had begun. Drivers paid the right one. One tariff of a site is current, and each ends where the next begins.
- **Fixed (Core, Energy):** the list of equipment called every device with an adapter "simulated". It says the state of the connection, or that there is none, as the page of the facility does.
- **Added (API document):** the answers of 30 more operations are described (87 of 368): work orders, maintenance, inspections, findings, warranty claims, and the reading side of Tropos Energy. Every answer in every test of Core is held against its description; that showed 45 fields and one payment state that older descriptions of sessions, support cases and reconciliation did not name. They do now.
- **Added (Core, tests):** every operation of the API is asked once without a sign-in and once by a driver. What is public, and what a driver may read, are lists that a new operation cannot join unnoticed. Three report operations checked the request before the sign-in; they answer 401 first.
- **Fixed (Core):** a zero byte in a request, or an unknown time zone in a driver's spending, was answered as a fault of Tropos Core (500) and raised an alert. Both are 400. About 43,000 broken requests, by every role to every operation, found nothing else.
- **Added (development):** `scripts/perf-api.mjs` measures what the screens ask and what a gateway and a phone send, for one large synthetic organisation.

### Operations, Driver and records of money (C.10.7)

- **Fixed (Core, integrity):** the daily record of what an organisation used, which is kept as evidence for its invoice, measured each day in the first minute of that day, so sessions and energy were recorded as almost nothing. Each day is now measured when it is over, by the organisation's local day as in its reports, and a pause of the worker of up to 35 days is filled from the sessions themselves. Nothing has been invoiced from these records.
- **Fixed (Core and all web applications):** a list ended at its newest 200 (or 50) entries without saying so, and an open job, alarm, support case, dispute, approval, request about personal data, invitation, fleet plan, reconciliation case or data set older than those was never seen again. What is open now comes first, `truncated` says that a list is not complete, and the screens repeat it in words. A person who may see one site only no longer loses their jobs to the newer ones of other sites.
- **Fixed (Operations):** "Failed payments" beside the figures of this month counted the failures among the latest 200 payments of any month. Tropos Core counts those of the period (`failedPayments` in `GET /v1/reports/operator`). When invitations or reconciliation cases could not be loaded, the console said or implied that there were none.
- **Fixed (Driver):** after a declined card, a top-up of the same amount was answered with the same refusal until the application was restarted. After a refusal the next attempt is a new payment; after a lost answer it stays the same one and is never taken twice. A slow, older answer no longer puts an earlier balance back. "Show earlier sessions" pressed twice added the same sessions twice. The receipt of a session without a price says "Not priced", not 0.00.
- **Fixed (all applications):** the same button pressed twice sends one change. Two saved fleet plans, for example, came from one double click.
- **Fixed (Energy, Transition):** between 20:00 and midnight in Grenada, tomorrow was accepted as the day of an acceptance, a warranty had already expired, and forms proposed the next month or year.

### Functional audit of every product (C.10.6)

Every screen, role and control was used, also with Tropos Core failing: [capabilities, journeys and defects](docs/qa/c10.6-capability-and-defects.md).

- **Fixed (Energy, data honesty):** while the portfolio loaded, and after it could not be loaded, the page said "0.0 kWp, 0 operating sites, nothing needs attention". It now shows the layout and no figure.
- **Fixed (Transition, Energy, Field):** a moment without an answer from Tropos Core was shown as "no access", as a person without permissions, or as a request to sign in again. Each application now says what happened and offers to try again; only a refusal is called one.
- **Fixed (Operations, integrity):** after another settlement day, organisation or case was chosen, the figures of the earlier choice stayed on screen, for good if the request failed. A console panel shows only what belongs to the present choice, and every panel can be loaded again.
- **Fixed (Operations):** a charger that is only planned no longer counts as offline, in the overview and in System health (`chargers.planned` in `GET /v1/system/health`). The access list, the decarbonisation report and the support reply have small corrections.
- **Fixed (Energy):** "Try again" in Maintenance asks again. A persona link of the demonstration no longer shows the previous account first. The owner of an installation is offered to cancel a provider's visit, and no longer to choose its people (`can.cancel` beside `can.dispatch` in the answers about visits).
- **Fixed (Driver):** the map failed when it opened before it had a size, and did not show the chosen charger.
- **Changed (demonstration):** the limit of requests is raised for the local demo, where all applications share one address. A simulated vehicle is full after 60 kWh. Deployments and their limits are unchanged.

### Moving through the applications (C.10.6)

One set of rules for every application, described in [the design language](docs/handbook/14-design-language.md).

- **Changed (all web applications):** each screen names the browser tab, starts at its top with the keyboard at its heading, and has its own address. Back returns to the place left behind. Navigation entries are links. The frame of a page stays while its content loads, and new content appears in 180 ms, or at once for people who asked for less motion.
- **Changed (Transition):** the thirteen sections stand in five groups beside the content; on a phone they are one row. The chosen country and year are part of the address.
- **Changed (Energy):** Assets, Maintenance, Field work and Edge & connectivity can be reached from every page. A facility opens at once with its name. While another period loads, no figure of the earlier one is shown.
- **Changed (Operations):** the organisation is chosen from a list, the menu stays in view, and each screen can be opened by its address.
- **Changed (Driver):** Back in a browser goes to the screen before and no longer leaves the application.
- **Changed:** questions that need a reason stand in the page and say what is missing. The browser's own grey boxes are gone.
- **Fixed (Transition, integrity):** the decision history opened for one country stayed open under the next one.
- **Fixed (Driver):** two pins on the map could cover each other. Pins that would are shown as one group.
- **Fixed (Operations, Energy, Transition):** for people who asked for less motion, every element had a transition of a hundredth of a millisecond instead of none. For one frame a chart could have its new dates under its old bars.

### Operations, Intelligence and the API document (C.10.6, B33, B29)

- **Changed (Operations, B33):** the portfolio of an organisation begins with the sites that need a person, then the state of all sites, this month, and a table that can be sorted and exported. A site whose chargers have been silent is "no current data" and one not in service yet is "planned"; both used to be "online".
- **Fixed (Operations):** the audit log filtered only the newest 200 entries, so a kind of entry could look empty. Tropos Core now filters and pages over all entries (`category`, `before`, `limit`; the answer has `nextBefore`). Export writes the entries on screen.
- **Changed (Energy Copilot):** an answer stands under the question it answers and goes away when another is asked. Each statement shows the figures it rests on with their basis, possible causes are called unconfirmed, and what Tropos does not know is named. A failure can be asked again. No external provider is connected. The suggested questions wrap on a narrow screen.
- **Added (Core, B29):** `STORAGE_RECONCILE_SCHEDULE=dry-run` looks once a day for stored files without a record and alerts. It creates no review and cannot delete. It is off by default.
- **Added (API document):** the answers of all 22 Tropos Field operations, of the life of a facility and of the audit log are described and checked against real ones; a field that is not described fails the tests. 57 of 368 operations are described now.

### Corporate website (C.10.6, not published)

- **Added:** pages for Tropos Field and Tropos Edge, a page with all products, and Tropos Core explained as what they share. Every page was written again from what the products can do today; each capability has a status that is explained on the page.
- **Changed:** new pictures of the present products with synthetic data, menus and movement without any script, an address for each page (`/energy/`), and none of the movement for people who asked for less.
- **Added:** everything a host needs for `tropos.systems`: publication and preview builds that cannot be confused, headers in one source, a configuration for Caddy, a check from outside, and [the steps](docs/106-website-publication-runbook.md) with DNS that leaves mail alone. Nothing was published, registered or changed in DNS.

### Edge health alerting (C.10.6, B59)

- **Added:** two signals of the Edge monitor. `health_refused`: Tropos Core refuses the signed health reports of a gateway. `health_missing`: the gateway is in contact, but no report arrives. Each alerts the operator once when it begins and once when it is over. A request without the gateway's signature opens and closes nothing.
- **Fixed (integrity):** when health reports stopped, the monitor declared "equipment unreachable" and "queue backlog" over, although nothing was known any more. They now stay as they were until a report is accepted.
- **Added (Energy):** the page of a gateway lists the latest 20 problems with their beginning and end. A gateway that never made contact is named as such in the alert.
- **Migration:** `0092_edge_health_signals.sql` (additive: two more allowed values).

### The whole life of a facility, and a technician's whole visit (C.10.6, B25, B39)

- **Added (Energy, B25):** a facility can be closed. One person asks, with a reason and the last day of operation; another decides. A closed facility keeps its readings, work, documents and reports, takes no new ones, and leaves every total of the portfolio. It is listed apart and can be reopened the same way. What is still open there (work, visits, plans, gateways) is named and has to be finished first; nothing is ended silently.
- **Added (Energy, B39):** equipment that replaced other equipment gets a checklist and an acceptance of its own, by the rules of the facility's commissioning: evidence for each item, two people, a date. The facility's own acceptance stays as it was. Tropos sets no technical limits.
- **Added (Energy):** a preventive maintenance plan can be stopped, with a reason. Supervisors register measuring instruments, add a calibration certificate, and take an instrument out of use.
- **Added (Field):** technicians record their hours on a visit, also without a connection. Hours typed but not recorded are pointed out before the visit is submitted.
- **Fixed (Energy, integrity):** the day of a replacement was taken in UTC. In the evening in Grenada it was already tomorrow, and the new equipment could not be accepted that day. It is now the day at the facility.
- **Fixed (Energy):** when the hours of a visit could not be loaded, the review showed none and said nothing.
- **Added (API):** six operations for the life of a facility and one for instruments (`/v1/energy/sites/{id}/lifecycle`, `…/closures`, `/v1/energy/devices/{id}/recommissioning`, `/v1/field/instruments/{id}/retire`). New work at a closed facility is refused with 409. **Migration:** `0093_energy_site_closing_and_recommissioning.sql` (additive: two tables, one nullable column, guards).

### Reliability and staging preparation (C.10.5)

- **Fixed (Edge agent, data integrity, B50):** a gateway whose queue file was damaged again before Tropos Core had acknowledged the first damage reported only the second. Each damage is now its own incident, kept outside the queue, and survives restarts, power cuts and the next damage. Two damages in the same second no longer replace each other's file. When it happens during an outage, the gateway keeps its last configuration and goes on polling.
- **Fixed (Energy, integrity):** a gateway that reported a damaged queue was shown with "0, none reported". Energy says that an unknown number of readings was lost, and the monitor opens its data-loss signal.
- **Added (Energy, B49):** when Tropos Core refuses a gateway's health report, Energy shows when and why, in Core's own words. A report that did not arrive, a gateway without contact and one that never reported are named as such. What the last accepted report said about queue and equipment is no longer shown as present.
- **Fixed (Transition, regional comparison):** the highest value of a measure always filled its bar, so a share of 38 % looked complete. A share now fills its part of 0 to 100 %; every other bar names its scale. A value of zero has no bar, and a missing one stays "—". Example data that passed the input checks is labelled "example: verified inputs", not "verified". After a new country or period, the earlier figures disappear at once, not a moment later.
- **Added (API document):** the answers of all 14 Tropos Edge operations are described and tested against real ones. No behaviour changed.
- **Added (API):** `healthReport` and `queueDamage` in the answers about gateways. **Migration:** `0091_edge_health_refusals.sql` (additive: two nullable columns, one index). Versions unchanged; protocol 1 unchanged.
- **Fixed (web servers):** a file above the size limit is refused with the reason. The server closed the connection while the browser was still sending, and the answer could be lost: "could not be reached" instead of "larger than 8 MB".
- **Fixed (developer tools):** the command that runs the workspaces' tests did nothing and reported success on Windows, in a folder with a space in its name or behind a symbolic link; so did other checks behind a symbolic link. The document checks and `npm run e2e:prepare` work on Windows. CI on Linux was not affected.
- **Added (tests):** a workflow, started by hand, that runs the developer tasks of the handbook on Windows and macOS; `scripts/dev-start-check.mjs` starts each application alone. CI names the findings in the HAProxy, ClamAV and Traefik images, not only their number.
- **Security (dependencies):** corrected the advisories published on 22 December 2026 for `domutils` (high), `css-what` (moderate) and `hono` (low). The first two come with `react-native-svg`, whose CSS part the Driver does not use; it now gets `css-select` 7.0.0 through `overrides`. Hono is 4.13.27; the affected AWS Lambda adapter is not used.

### Developer handover (C.10.4)

- **Changed (documentation):** the developer handbook describes the present system: nine product guides, first-day path, local setup with what was tried on which operating system, workflow from branch to `main`, the eight checks, database identities. Every document is classified as current, generated, plan or historical.
- **Fixed (API, speed):** the newest sessions of an organisation are found through an index. **Migration:** `0090_session_order_and_table_comments.sql` (additive: one index and a description for every table). Versions unchanged.
- **Fixed (Transition):** the submission template uses the same spreadsheet-safe encoder as every other download.
- **Added (documentation):** how to build and test each kind of integration, a prioritised way through the open work, and a checklist for accounts and access. **Added (tests):** contract tests that every payment, charging and equipment adapter has to pass.
- **Fixed (support cases, B57):** a case answers with the currency of the disputed payment (`currency` in `GET /v1/support/cases` and `/mine`; `null` without a payment). Operations and the Driver show it, instead of assuming the organisation's other currency.
- **Fixed (Core start-up):** `.env.example`, used as it was written, stopped Tropos Core at start, because an empty `SESSION_SECRET=` counted as a value. A name without a value now counts as not set; an empty `TROPOS_ENV` is still refused. The file names every setting, and a test keeps it so.
- **Changed (tests):** the browser tests no longer change pictures in `docs/screenshots`.
- **Changed (internal):** one HTML escaper, one distance formula, no circular import between maintenance and reports, no unused names. No visible difference.

### Operations charts and totals cover the whole period (B47)

- **Fixed (Operations):** revenue and cost per day, today's energy and revenue, and active sessions were added up from the latest 500 sessions, so a busy network's older days were too low. Tropos Core now adds up every completed session of the period. When the totals cannot be loaded, the page says so instead of showing 0.
- **Fixed (Operations):** the organisation's session list contained the signed-in person's own private sessions at other networks.
- **Added (API):** `GET /v1/reports/sessions-daily`. No migration or version change.

### Operations shows only what Tropos Core supplied (C.10.3C)

- **Fixed (Operations, integrity):** live screens no longer start from the design prototype's sample values. An organisation without vehicles saw an invented one; every charger showed an invented firmware version and meter reading; a vehicle without a reading showed "-1%".
- **Fixed (Operations, money):** live amounts are shown in the currency they were recorded in. The EC$/USD button converted figures at a fixed rate under labels that did not change. A total in more than one currency is "—", not 0.
- **Fixed (Operations):** a depot shows its own vehicles' energy and cost; the energy flow covers the last 24 hours; a command without an answer is "outcome unknown"; disputes are not measured against a response time nobody set.
- **Fixed (support):** an operator's reply reaches the driver as a notification. It used to be stored on the case only.
- **Changed (all applications):** a function that is switched off says so, instead of "temporarily unavailable".
- **Changed (Operations, phone):** shorter header, the chosen screen stays in view in the menu.
- **Migrations, API operations, versions:** unchanged.

### Driver shows the driver's own records (C.10.3C)

- **Fixed (Driver, money):** a top-up that went through was shown as failed when the balance could not be reloaded, and the next tap paid again. Reports, vehicles, consents and preferences had the same fault.
- **Fixed (Driver, integrity):** "Report a problem", My EV, Vehicle permissions, stations and Refer & earn showed values of the design demo to signed-in drivers. A button in a home-charging preview started a real session.
- **Added (Driver):** "Your reports", with the operator's decision and messages; a report about one station; wallet activity; history filters that filter.
- **Changed (Driver, phone):** text of 11 px or more and controls of 44 px or more on every screen; the map can always be left for the list; money is written one way ("EC$ 1.85/kWh").
- **Migrations, API operations, versions:** unchanged.

### Small corrections across the ecosystem (C.10.3C)

- **Fixed (Energy, Experience Centre):** the text about an Edge outage promised that every reading arrives. A gateway's storage is limited: in a long outage the oldest readings are lost, and a storage failure can lose more.
- **Fixed (Transition):** monthly analytics ignored a start or end it did not understand and answered for another range. Only published periods can be chosen, and the API refuses others (400). `availableYears` is new in the answer.
- **Changed (Experience Centre):** an entry for what came after 1.0.0-rc.2, which is shown as tagged.

### Four countries in Transition, side by side (C.10.3C)

- **Added (Transition, synthetic data):** Barbados, Saint Lucia and Jamaica beside Grenada, each with its own agencies, people, dashboard and declared targets. All figures are invented; no institution of these countries has adopted or endorsed Tropos, or supplied data.
- **Added (Transition):** compare two to four countries: choose countries, period, indicators and the country to measure differences from; charts or a table; which indicators can be compared and why not; what each country published. The address keeps the choice.
- **Changed (Transition):** the country dashboard shows installed capacity, efficiency, CO₂ per unit of electricity, progress towards declared targets and projects; methods and approvals are one step away. The sections are one row on a phone.
- **Added (API):** `GET /v1/transition/regional` accepts `jurisdictions`, and `period` may be left out. Existing fields are unchanged.
- **Fixed (API):** a malformed period, country or identifier in the address of Transition, reporting and reconciliation requests (37 places) gave an internal error (500). It is refused as a bad request (400).
- **Migrations, versions:** unchanged.

### A newer test browser (C.10.3B)

- **Changed (tests only):** Playwright 1.66.1 (was 1.63.0). With the old version about 1 in 80 first pages in Firefox never opened; with the new one none did in 3,599 (B42). After an update, run `npx playwright install` once on your own computer.

### Energy says the same in every place (C.10.3B)

- **Fixed (Energy):** a facility's page went blank when it had consumption and no generation, or the reverse, for a whole hour, day, month or year of the chart. The missing value is now "—".
- **Fixed (Energy, charts):** days without data were left out. Every hour, day, month or year of the period keeps its place and is marked "No data".
- **Changed (Energy):** the portfolio and Maintenance show one list of facilities that need attention: overdue and soon due work, alarms, serious findings, low output and data gaps. A list that could not read something says so.
- **Changed (Energy, phone):** the ten sections of a facility are one menu instead of five rows.
- **Added (Edge agent):** when a health report is not accepted, the agent says why (`healthReason`).
- **Added (API):** `severeFindings` for each facility in `GET /v1/energy/maintenance/portfolio`. **Fixed (API document):** 18 descriptions were cut off at a comma.
- **Migrations, versions:** unchanged.

## [1.0.0-rc.2] — release candidate for private staging

Channel: release candidate. It is released only when the annotated tag `v1.0.0-rc.2` exists on `main`, and that needs REAP's
separate approval of the exact commit. Not published and not deployed. Notes: [release/notes/v1.0.0-rc.2.md](release/notes/v1.0.0-rc.2.md).

- **Added:** Tropos Field and Tropos Edge, both `0.1.0-alpha.1`. **Changed and fixed:** the parts below.
- **Breaking:** none. 43 API operations are new; none of the 317 earlier ones was removed.
- **Migrations:** `0069`, `0071`, `0080`, `0081`, `0082`, `0083`, all additive. To return to 1.0.0-rc.1, restore a backup: that
  build does not run on the new schema.
- **Fixed (release manifest):** `/v1/meta` said that a build knowing schema `0067` can run on this database. Since the Field and
  Edge migrations it must know `0080`. The start-up check was always right: it reads the database. `scripts/check-versions.mjs`
  now works the value out from the migrations.
- **Known limitations:** see the notes. Field and Edge are alpha; no real device, equipment or customer data has been used.
- **Operational validation required:** private staging acceptance; real phones; screen readers; a decision on three
  third-party images.

The parts follow, newest first, as they were merged. A limitation named in an older part may have been removed by a newer one.

### Reports: an alarm's own dates, and words instead of codes (C.10.3B)

- **Fixed (Energy reports, integrity):** an alarm showed the day it was raised beside the word "cleared", taken from UTC. It now shows the day it was raised and the day it was cleared, at the facility.
- **Changed (Energy reports):** codes, dates and the notes about methods are written in words approved by REAP. "Minor currency units" no longer stands beside an amount in dollars, and a missing performance ratio no longer says that a site has no sensor when the sensor has gaps. The calculations, the CSV files and issued reports are unchanged; a report approved in the earlier wording must be reviewed again before it is issued (report renderer 2.3).

### What Energy, Field and Edge say is true (C.10.3A)

- **Fixed (Energy reports, integrity):** days without any data were left out of the count and the chart, so a month with data on 14 of 30 days could read "All days in the period were complete". Every day and month of the period is now counted and drawn; the CSV lists them with empty cells. The completeness figure and the calculations were right and are unchanged. Issued documents stay as they are; a report approved in the old wording must be reviewed again before it is issued (report renderer 2.2).
- **Fixed (Energy reports, printing):** page 1 was mostly empty, REAP's header faded and the chart lost its key.
- **Fixed (Energy, site page):** "30 days" added up 31, so a site showed another generation and other savings than in the portfolio. Both now use the same days and name them. "48 h" is yesterday and today; it could reach back three days.
- **Fixed (Energy, site overview):** "What should I do?" said "No action needed" above open repairs and above finished work that only the customer can confirm.
- **Fixed (Edge and connectivity):** with a gateway out of contact, the open panel still said "Online" and its equipment "Answered last poll", and an old reading was called instantaneous. The panel now follows the list, facts are shown as last known with their age, and equipment read from the simulator says so.
- **Fixed (Field):** submitting a visit left behind, without a word, what was typed and not recorded. It is now named first, and so is an incomplete form, which was refused only later. A complete visit is submitted with one tap as before. The app no longer says "Nothing to send." each time it opens.
- **Migrations, API, versions of the applications:** unchanged.

### Starting Tropos on Windows (C.10.2)

- **Fixed (demo, Windows):** `npm run demo`, `demo:smoke`, `demo:edge` and `dev` could not start on Windows: they started npm and tsx in a way only macOS and Linux allow, the Driver's web server exited at once, and stopping left programs running.
- **Fixed (Driver start-up):** Expo started in the repository root stopped with `Unable to resolve "../../App" from "node_modules/expo/AppEntry.js"`. The Driver moved to `apps/driver` in November. Expo now says so and names the right command.
- **Fixed (guides and prerequisite check):** they sent people to `release/1.0`, which stopped at 1.0.0-rc.1. They now name `main`. The check looks at every port the demo needs (Field and Edge were missing) and finds npm on Windows.
- **Added:** `node scripts/driver-web-check.mjs`, a Windows rehearsal in CI (not a required check), PowerShell instructions and a table of what to do when Tropos does not start (handbook §4.2). Line endings are the same on every computer (`.gitattributes`).

### A gateway forgets a loss only when Tropos Core has named it (C.10.2)

- **Fixed (Edge, integrity):** the agent treated any answer containing `received: true` as an acknowledgement of its health report, and cleared its records of lost readings and of a damaged queue. An incomplete answer, or one for another gateway, could erase them before Tropos Core had them. Now every report has its own id, and Tropos Core's receipt names the gateway, the report and each incident. Anything else clears nothing: the records stay, also over a restart, and are sent again with the same ids.
- **Fixed (Edge):** the receipted records are cleared together or not at all.
- **Fixed (API):** a data-loss id used again for a different incident was silently taken as known. It is refused (409), and so is an id used twice in one report (400).
- **Added (API):** `POST /v1/edge/health` returns `receipt` when the report has a `reportId`. Older agents get the answer they always had.
- **Compatibility:** update Tropos Core before gateways (docs/103 §6). Protocol 1, versions and migrations are unchanged.

### Live screens show only what Tropos holds (C.10.1)

- **Fixed (Operations, integrity):** some live pages still showed values from the original design. They looked real and were not:
  - national overview: energy per month, a target bar one-fifth full, two "parishes below ratio", and year-to-date figures headed "MTD";
  - site owner: another site's name, address and events, and a notice period that no agreement in Tropos contains;
  - driver's privacy notice: battery readings kept "90 days" (Tropos Core keeps them 395 days), and "outside working hours: not collected", which nothing enforces;
  - support: response times that nobody has set, and a statement that Tropos pages someone;
  - vehicle readiness: notes about a 09:00 window and a deferral plan.
  Each now shows the value Tropos Core applies, or says that there is none.
- **Fixed (Operations):** a site with too few sessions to report showed "0 kWh" and "null" to its owner instead of "withheld", and a site billed in two currencies showed EC$ 0. With no disputes, the refund rate and median time showed 0 instead of "—".
- **Fixed (Operations, revenue):** "Refunds" and "Gross after refunds" of the month subtracted the refunds of the latest 200 payments, of any month. They now use the refunds decided in the month. When the source could not be loaded, the refund line showed −0 beside "not zero"; it now shows "—". The cost list by vehicle was headed "this month" and covers the last 30 days; it now says so.
- **Added (API):** `GET /v1/reports/operator` returns the refunds decided in its period and processed, per currency (`null` for somebody who does not decide refunds).
- **Changed (Operations, fleet overview):** the vehicles that need a person come first, then the state of the fleet, then cost. A vehicle that is charging but will still miss its departure is counted as needing action; the board used to say 0. A status with no vehicle is not coloured. The cost chart has dates, an axis and a table.
- **Changed (Operations, operator overview):** "Needs attention" gives the full number of items; it was cut to four and called "4 items". Charts of the last 14 days say when the oldest days are incomplete, and their text keeps its size on a phone.
- **Fixed (Energy, portfolio):** "Vs expected" compares generation with the expected yield for every site. For a site with a sunlight sensor it showed the performance ratio instead.
- **Changed (Energy):** dates are written one way (2 Aug 2023), as the day at the facility. An alarm raised at 21:00 in Grenada used to carry the next day's date.
- **Migrations, versions:** unchanged.

### Field work by name (C.10.1)

- **Changed (Energy):** a visit is planned by choosing a job, an activity and a person by name. Before, the work order reference and the person's user id had to be typed. "Plan a visit" on a work order opens planning with that job chosen. A visit can be given to somebody else, and each one says what happens next.
- **Added (Energy, review):** the supervisor sees who did the work, what was asked, the equipment, the photos and files, and the time spent, and can confirm the time. Before, a photo was only mentioned ("evidence attached").
- **Changed (Energy):** offline work that could not be saved is explained in words with what was sent, instead of a code listing.
- **Added (Energy):** a provider can ask a customer for approval, and the customer sees which installation it is approving, by name. Visits are listed at the facility, for the office and the customer.
- **Added (Field):** the technician sees the dispatcher's instructions; they were stored and never shown.
- **Fixed (Energy):** opened directly or reloaded, Field work was blank until a tab was pressed.
- **Added (API):** `GET /v1/field/dispatch/work-orders` and `/v1/field/dispatch/people`. A provider sees only a customer's open jobs at installations, and of kinds, covered by a delegation in force. Names of people are given to their own colleagues only; the customer learns the provider, not the employee.
- **Migrations, versions:** unchanged.

### Readable text and steady layouts (C.10.1)

- **Changed (Operations):** the smallest text is 11 px, as in the design system; about 175 labels were 8.5 to 10.5 px. The headline figures of nine screens use the shared metric cards: each figure shows its source beside it, and figures in a row stand level. The charge operator's overview shows that its live figures are simulated; before, it did not say so.
- **Changed (all web apps):** thousands are written with a comma everywhere (12,346 kWh). On a phone, headline figures stand two abreast. The current section is visibly marked in the Energy portfolio's navigation.
- **Fixed (Energy):** on a phone, the dates under the daily chart stood under the wrong bars. Each date now belongs to its bar and moves with it.
- **Fixed (Operations):** on a phone, two cards of the national overview and the last column of the cost list ran past the edge of the screen and were cut off.
- **Fixed (Experience Centre, Field):** the first page showed a substitute font on computers without Archivo. The licensed files already used by the applications are now served with it. Field also has the medium weight of JetBrains Mono.
- **Added (tests):** the every-screen sweep now covers Field and four more Energy sections, and reports text under 11 px and content cut off at the screen edge.
- **Migrations, versions, API:** unchanged.

### Tropos Intelligence: the AI chooses, Tropos writes

- **Changed (API, Energy):** an AI model no longer writes text that a user reads. Tropos writes every statement about a site's calculated indicators, and the model returns the ids of those that answer the question. Any other reply is refused. The answer keeps its shape; a finding can now also be a `check`. See [ADR-0011](docs/adr/0011-ai-chooses-tropos-writes.md).
- **Added:** the Copilot names missing, partial, simulated and unconfirmed figures and recorded major alarms itself, with or without AI, and shows each indicator's own basis and the time of the latest reading. A question the indicators cannot answer is referred to a qualified person.
- **Added (tests):** an acceptance evaluation on synthetic data: 143 written answers and 11 malformed choices, 15 scenarios, zero critical failures allowed. No real AI model has been evaluated. See [docs/105](docs/105-intelligence-evaluation.md).
- **Fixed:** the period shown by the Copilot ended one day late. An estimate at a metered site was labelled as measured. Dates were removed from what is sent to the model together with telephone numbers, and planted text could end the evidence block of a prompt.
- **Migrations, versions:** unchanged. External AI stays off.

### Experience Centre: products first

- **Changed:** the Experience Centre opens with the applications, then six guided journeys (one open at a time), a guide to the data labels, shorter journeys by product, and the release history last and closed. On a phone the first application is within two screens instead of three; every earlier link is kept.
- **Added:** guided journey F for Tropos Intelligence, with the in-process test model: an answer with its evidence, missing data, budgets, usage, and switching AI off.
- **Added:** a plain explanation of LIVE, STALE, NO DATA and UNKNOWN, and of where a figure comes from. The status badges say when they were checked; when a check fails the state is shown as unknown, with the time of the last answer.
- **Fixed:** on a desktop screen, role links no longer extend beyond the Field and Platform cards.

### Driver permissions

- **Fixed (Driver):** the compiled Android application asks for 10 permissions instead of 29. Fingerprint, install tracking and icon-badge permissions added by libraries and never used are blocked. The iOS application no longer claims to use Face ID. The native build checks both. See [docs/104](docs/104-mobile-readiness.md).

### Demonstration builds

- **Fixed (demo):** `npm run demo` built the web applications in development mode, so Field Mobile could not be opened again without a connection. It now makes the same production builds as CI and the images, and `npm run demo:smoke` checks Field's offline start. Deployed builds were not affected.
- **Changed (tests):** the Experience Centre visual reference shows the wording corrected in #35 (inspected; no layout change).

### Field on a phone

- **Fixed (Field, data):** a decimal reading typed in a visit form lost its decimal point (`12.5` was stored as `125`). Numbers are now kept as typed and read once, on saving. A decimal comma is accepted; text that is not one plain number, or could be a thousands separator (`1,234`), is refused with an explanation. Forms filled in before this version should be checked where a decimal was expected.
- **Fixed (Field):** a record saved just as another was being sent could stay on the device while the app said "Online"; it is now sent. Waiting work is tried again when the app is opened and every minute while it is open. A request on a weak signal ends after a time limit instead of blocking later ones.
- **Fixed (Field):** an existing photo or a PDF can be attached from a phone (before, only the camera opened). The camera turns off when scanning ends or the visit is left.
- **Added (Field):** what is typed and not yet saved survives the phone closing the app. A sign button, because an iPhone's decimal keypad has no minus key. PNG icons for installing on Android and iPhone; layout clear of the notch; no zoom when a field is touched.
- **Added (CI):** the `Native build` workflow compiles the Driver for Android and iOS (unsigned, not uploaded, no store account) when something that affects it changes. The first required job now builds every workspace, including Field, the website and Core.
- **Docs:** [mobile readiness](docs/104-mobile-readiness.md) for Driver and Field. **Versions, migrations:** unchanged.

### Field and Edge recovery

- **Fixed (Edge):** a damaged local queue no longer stops a gateway. The file is set aside, the readings that can be read are saved and delivered, and the damage is reported once. The number lost is stated as unknown.
- **Fixed (Field):** work saved on a device by a newer version of the app is left untouched and not sent until the app is updated.
- **Changed (Edge):** when enrolment is refused because of too many attempts from one address, the agent says to wait a minute and that the code has not been used. The staging acceptance test does the same instead of failing by chance.
- **Fixed (Operations):** on a narrow screen, the "Roles & data access" table can be scrolled with the keyboard. The every-screen sweep now applies the accessibility rules at phone width as well.
- **Changed (tests):** every page load of the every-screen sweep fails after 60 seconds and names the requests still pending, instead of using the test's ten minutes (Firefox, B42).
- **Versions, migrations:** unchanged.

### Field and Edge staging package (ST-01 to ST-06; not deployed)

- **Added:** opt-in staging services `field` (Tropos Field Mobile) and `edge-ingress`, the only public route for gateways: four machine paths passed on unchanged, everything else 404, with body, rate, time and concurrency limits. Neither runs unless its compose profile is chosen ([docs/103](docs/103-field-edge-staging-package.md)).
- **Added:** Edge monitoring. The worker opens and resolves signals (out of contact, no accepted reading, equipment not answering, rejected readings, backlog, data loss), alerts once when each opens and ends, and Energy shows them with the gateway.
- **Added:** sizing model with measured row sizes (`scripts/edge-sizing.mjs`) and a staging acceptance test through the public surfaces, run in CI's container job.
- **Changed:** a telemetry batch is stored with one database statement instead of one per reading.
- **Migration:** `0083_edge_gateway_signals.sql` (additive). **Versions:** unchanged.

### C.9I — Ecosystem integration, Experience Centre and local assurance (pull request #35)

- **Added:** `npm run demo` now starts **Field Mobile** (:5177) and an **Edge laboratory**: the synthetic Modbus simulator, a demonstration gateway enrolled with its own key and approved by fingerprint, its read-only agent, and a local uplink relay switched with `npm run demo:edge -- offline|online` (`scripts/demo-edge.mjs`). `npm run demo:edge -- enrol <code>` enrols an additional synthetic gateway. The launcher checks the Edge ports, prints every component version and the git revision, prepares journey fixtures through the API (`scripts/demo-journeys.mjs`), and stops only what it started.
- **Added:** Experience Centre cards for Field, Edge and Intelligence; five guided journeys (A–E; [docs/102](docs/102-c9i-demonstration-journeys.md)); status pills for Field Mobile and the Edge laboratory; `npm run demo:smoke` now checks Field personas and Edge laboratory telemetry.
- **Added:** combined Field–Edge browser journey `tests/e2e/c9i-field-edge.spec.ts` with the real agent and simulator (closes C.9EF limitation 5).
- **Changed:** Field Mobile disables "Submit for review" while an Edge diagnostic session is open and says why (the server rule is unchanged); Field Mobile accepts Experience Centre persona links in development sign-in; Energy's development deep links also accept the synthetic service manager and field supervisor (the sign-in list is unchanged); the demo's Core API process allows more development sign-ins per minute (300) so personas, journeys and the Edge laboratory can sign in.
- **Added:** [local QA procedure](docs/qa/c9i-local-qa-procedure.md) mapped to the eight required CI jobs; [staging preparation](docs/qa/c9i-staging-preparation.md) (Field Mobile and Edge ingestion are not in the staging package yet); roadmap section for the first operational use; owner actions OA-C9I-01 to 03; `.replit` exposes Field Mobile (5177 → 8000).
- **Migrations:** none in the first part. **Versions:** unchanged.

### C.9I closure: Field and Edge integrity, dependency advisory (pull request #35)

- **Fixed (Field):** work recorded during a sync, or in a second tab, can no longer be overwritten; an expired sign-in or a refused upload no longer removes evidence from the device; rejected records stay until the person removes them; only a complete server answer settles work; requests are split by size.
- **Added (Field):** a downloaded visit opens after a restart without a connection, for the last person who signed in on the device, for at most 72 hours. Signing out ends it.
- **Fixed (Edge):** batches respect the byte limit as well as the count; data is deleted only after an acknowledgement that accounts for every observation; server errors, refusals and a full disk no longer stop the agent.
- **Fixed (Core):** Edge telemetry and health accept the documented 256 KB; repeated loss reports are recorded once; a reused batch id with other content is refused; a different reading for a recorded instant is refused instead of counted as a duplicate; an offline visit action and its record are one transaction.
- **Fixed (Transition):** the signed-in application has a top-level heading.
- **Security:** `plist` 5.0.1 through a scoped npm override (GHSA-rwwr-mcmf-whxp). It is used only by Expo's iOS project generation, which the native configuration check now covers.
- **Migration:** `0082_edge_delivery_integrity.sql` (additive). **Versions:** unchanged.
- **Governance:** [owner's standing development mandate](docs/qa/owner-standing-development-mandate.md); [assurance reconciliation](docs/qa/c9i-assurance-reconciliation.md).

### CI: malware scanner readiness (#34)

- **Fixed:** the scanner rehearsal waits until clamd reports recent *loaded* signatures and requests a bounded reload when they are stale (`scripts/clamd-wait.mjs`). The under-7-day gate is unchanged.

### CI: headroom for the PostgreSQL job

- **Changed:** `api-postgres` ("API tests on PostgreSQL 16") job limit raised from 15 to 25 minutes. Measured times on 19 Dec 2026 were 10.7, 12.4 and 13.7 minutes; the earlier PGlite timeout after #29 showed the same trend. No tests, test timeouts or check names change.

### C.9H planning packages (documentation only)

- **Added:** draft [Field employee trial plan](docs/99-c9h-field-employee-trial.md), [Edge laboratory plan](docs/100-c9h-edge-laboratory-plan.md) and [Edge gateway procurement specification](docs/101-c9h-edge-procurement-specification.md), with the owner decisions each needs (OA-C9H-01 to 03). Nothing is approved, scheduled, purchased or contacted; no supplier is recommended; no prices, retention periods or employment terms are set.

### Field and Edge integration C.9EF (`feature/field-edge-integration`; docs/98 §7 step 3)

- **Added:** Edge diagnostic sessions inside Field visits (migration `0081_edge_diagnostic_sessions.sql`). The visit's assignee starts a session on an active gateway at the installation, may mark one intervention time, and ends it; the visit cannot be submitted while a session is open, and cancelling ends it. Telemetry the gateway already sends is shown for the session window only, per device and parameter, with quality counts, reported data loss and a descriptive before/after comparison (`packages/edge-protocol` `summariseWindow`, `comparePrePost`). Five endpoints under `/v1/field/visits/{id}/…`.
- **Added:** controlled report kind `diagnostic` ("Edge diagnostic summary", reference `TRP-DIAG-…`): prepared by the owner organisation's report staff from a visit a supervisor has verified, then submitted, approved by a different person and issued through the existing lifecycle. One per visit. No financial figures.
- **Added:** Field Mobile "Edge diagnostics" card (online only); diagnostics in the Energy Field review queue; diagnostic summaries in Energy reports.
- **Migrations:** `0081` (additive): new table with guards; `energy_reports.service_visit_id`; report kind constraints widened to include `diagnostic`.
- **Known limitations:** the comparison is descriptive only (no limits, diagnosis or normalisation for irradiance or load); a gateway is enrolled per installation (moving a portable gateway between installations is not supported); the controlled summary is prepared by the owner organisation, not by the provider.

### CI: Core API PGlite tests in their own job

- **Changed:** the Core API suite on PGlite moved from `checks` to a new required job, `core-api-pglite` ("Core API tests (PGlite)", 30-minute limit). `checks` keeps its name and runs every other workspace's tests through `scripts/test-workspaces.mjs`, which reads the workspace list, so new workspaces are still tested. Reason: on main `da433de` the combined job exceeded its 20-minute limit after every Core API test had passed.
- **Operational validation required:** add "Core API tests (PGlite)" to the required checks of the `main` ruleset in GitHub (owner checklist S10).

### Tropos Edge C.9E.1 (`feature/edge-agent`; ADR-0010; docs/98 §4)

Additive. Edge agent `0.1.0-alpha.1` and `@tropos/edge-protocol` `0.1.0-alpha.1` (laboratory only; nothing deployed to
a site, no real equipment, no network scanning).

#### Added
- **Gateway identity** (`/v1/edge/gateways`, `…/enrolment-code`, `…/approve`, `…/revoke`, `/v1/edge/enrol`): a gateway
  belongs to one organisation and installation; a single-use enrolment code (shown once, stored hashed, 24 h); an
  Ed25519 key generated on the gateway; approval only by typing the fingerprint the gateway displays; rotation through a
  new code and re-approval; revocation is immediate and final.
- **Signed gateway requests**: gateway id, timestamp (±5 min), single-use nonce and an Ed25519 signature over method,
  path, time, nonce and body hash. Scope comes from the gateway record, never from the payload.
- **Telemetry protocol 1** (`/v1/edge/telemetry`, `/v1/edge/health`, `/v1/edge/config`): idempotent batches,
  acknowledgement after commit, observations unique per equipment, parameter and instant (no double counting), units
  never converted, future readings refused, stale readings flagged, version negotiation by 409 (data stays buffered),
  counted data loss.
- **Read-only by construction**: profiles may name only Modbus read function codes 3 and 4 (enforced in the schema, the
  database and the agent); no command channel; equipment addresses limited to private local networks.
- **Observations and counter energy** (`/v1/edge/observations`): Edge readings with source `edge`; energy derived only
  between real cumulative counter readings, with resets and gaps reported and never counted or filled.
- **`packages/edge-protocol`** and **`services/edge-agent`**: protocol types and signing; read-only Modbus TCP client;
  bounded SQLite queue (oldest-first eviction recorded as data loss); store-and-forward with deletion only after
  acknowledgement; a synthetic Modbus simulator that describes no real product.
- **Edge & connectivity in Tropos Energy** (`#/edge`): gateway connectivity, equipment communication, telemetry
  freshness and observed energy shown as separate facts.

#### Migrations
- `0080_edge_gateways.sql` (additive; minimum 0071): gateways, enrolment codes (hash not readable by the request role),
  keys, request nonces, equipment mappings, immutable profiles (one synthetic profile), batches, observations and data
  loss.

#### Known limitations
- Edge observations are not yet merged into installation energy intervals (source precedence decides that later).
- No real equipment profile: the Huawei SmartLogger3000A profile waits for official firmware-specific documentation.
- The agent runs with `tsx` in the laboratory; no signed package or installer yet, and automatic updates stay disabled.
- `node:sqlite` is experimental in Node 22; `better-sqlite3` is the documented fallback after laboratory evaluation.

### Tropos Field C.9F.1 (`feature/field-foundation`; ADR-0009; docs/98 §3 and §5)

Additive. Tropos Field `0.1.0-alpha.1` (internal testing only; not published, not deployed).

#### Added
- **Service visits** under work orders (`/v1/field/visits`, `…/{id}`, `…/{id}/transition`): planned → assigned → accepted →
  in progress ⇄ paused → submitted → (changes requested →) verified → closed, or cancelled. A provider's people act only
  under the customer's delegation in force, and only on visits assigned to them. Ending a visit never changes the work
  order. "Verified" is supervisor verification of recorded activity, never commissioning acceptance or report approval;
  no one verifies their own visit.
- **Work packages** (`/v1/field/work-packages/{visitId}`): the minimum for offline work (visit, installation, equipment
  with label references, form, instruments), expiring after 72 hours at most and never beyond the delegation. No prices.
- **Field sync protocol 1** (`/v1/field/sync`): ordered operations with stable ids; per-operation results applied,
  duplicate, conflict, rejected or quarantined. Conflicts and quarantine are recorded for a supervisor
  (`/v1/field/sync/exceptions`, `…/{opId}/resolve`) and never applied automatically.
- **Observations, measurements (provenance-tagged, append-only, corrected by superseding), form responses (versioned)**,
  **instruments** (calibrated only with a stored calibration document and an in-date due date) and **time entries**
  (no rates or pay; decided by someone else in the same organisation). Four draft form templates, marked as not
  approved by REAP engineering; no acceptance limits encoded.
- **Field evidence** through the existing upload endpoint (`ownerType=service_visit`): only the assignee of an
  in-progress visit; the document belongs to the customer.
- **Tropos Field Mobile** (`apps/field`): installable web application with offline capture (IndexedDB, per-person keys,
  expiring copies, sign-out keeps only unsent work), label lookup (camera where supported, typed otherwise), and a
  service worker that caches the application shell only.
- **Field work in Tropos Energy** (`#/field`): dispatch, review queue, sync exceptions and service delegations.
- Synthetic seed accounts `field.technician@`, `field.supervisor@`, `service.manager@example.invalid` (REAP only; no
  delegation is seeded).

#### Migrations
- `0071_field_visits.sql` (additive; minimum 0069): visits, visit events, observations, measurements, form responses,
  instruments, time entries and sync operations. Customer-owned rows are visible to the customer's organisation or,
  through `app.delegated_sites` computed per request, to a provider's people while a delegation is in force.

#### Known limitations
- Not deployed: the Field server is not in the container image or staging compose yet. No native (Expo) build.
- Browser storage is protected by the device lock and browser profile only; it is not validated secure storage, and
  remote wipe of a disconnected device is not possible.
- Dispatch in Energy takes the work order reference and the assignee's user id as typed values.
- Materials (listed in ADR-0009) are not implemented; migrations 0072–0079 stay reserved.

### Shared Field / Edge foundation

Shared Tropos Field / Tropos Edge foundation (`feature/field-edge-shared`; docs/98 §1, ADR-0009, ADR-0010). Additive:
no existing endpoint, role or permission changes meaning.

#### Added
- **Service delegations** (`/v1/service-delegations`, `…/{id}/decision`, `…/{id}/revoke`): a provider organisation
  proposes a time-limited delegation for named installations and activities of a customer organisation; only the
  customer approves or declines (never a person who is also a member of the provider); either party revokes with a
  reason. Expiry and scheduling are derived, never stored.
  A delegation grants no membership: it lets the provider's field roles resolve equipment labels at the delegated
  installations only, and later Field and Edge features will check it server-side per request.
- **Equipment label references** (`TA-` + 16 hex characters) on every energy device; `GET /v1/assets/resolve` returns a
  minimal passport only to a caller who can already see the device (otherwise the same 404 as an unknown label);
  `POST /v1/energy/devices/{id}/asset-ref/reissue` invalidates a label. `assetRef` is added to `GET /v1/energy/devices`.
- **Acquisition source precedence** (`/v1/energy/source-precedence`): an organisation or installation order of sources
  (revenue meter, Edge, manufacturer cloud, CSV, manual) per parameter, with the documented default otherwise.
- **Roles and permissions**: `field_technician`, `field_engineer`, `field_supervisor`, `dispatcher`, `service_manager`;
  `field.work`, `field.dispatch`, `field.review`, `delegations.manage`, `delegations.approve` (granted to
  `org_admin`, `energy_owner` and `energy_manager` for decisions on their own organisation; `om_technician` gains
  `field.work`).

#### Migrations
- `0069_field_edge_shared.sql` (additive; `schema_compat` minimum 0068): `energy_devices.asset_ref` (backfilled,
  unique, format-checked), `service_delegations` (RLS visible to both parties only, no deletion, guarded transitions,
  immutable scope and decisions), `energy_source_precedence` (RLS per organisation).

#### Known limitations
- No Field or Edge application yet (C.9F.1 / C.9E.1). No user interface for delegations or precedence; API only.
- Source precedence is recorded and returned; ingestion does not apply it yet.

## [1.0.0-rc.1] — release candidate, tagged v1.0.0-rc.1 (internal)

Channel: release candidate. Squash-merged to `main` from PR #26 and tagged `v1.0.0-rc.1` (internal release candidate,
with the owner's approvals). Not published and not deployed: each of those needs REAP's separate approval (docs/qa/c9v-owner-approval-package.md). Passing CI does not
make this a stable release.

The first consolidated release of the ecosystem (Core API, Energy, Operations, Driver web, Transition, Intelligence
gateway, corporate website, Experience Centre). The full per-product scope is in
[docs/92-release-notes-1.0.0-rc.1.md](docs/92-release-notes-1.0.0-rc.1.md); the phase reports in `docs/qa/` are the
historical record of how it was built.

### Added (C.9V)
- Formal version management: `release/compatibility.json` (ecosystem and component versions, schema range, API contract
  fingerprint, protocol and renderer versions) and `scripts/check-versions.mjs`, run by `npm run check`.
- One required-check inventory, `release/required-checks.json`, used by the release gate and checked against CI by
  `scripts/check-release-governance.mjs`.
- `/v1/meta` reports the ecosystem version, channel, API contract version and expected schema.
- Development-stage governance:
  - owner-only `.github/CODEOWNERS`;
  - importable GitHub rulesets (`release/github/`), checked against the required-check inventory;
  - full-history exposure assessment (docs/qa/c9v-exposure-assessment.md);
  - release notes `release/notes/v1.0.0-rc.1.md`.

### Security (C.9V)
- VG-01: the release publication gate now requires all seven CI jobs, including the malware scanner rehearsal; it reads
  the inventory from the tagged commit and from protected `main` and enforces their union, so a branch cannot weaken it.
- VG-04: the API and worker run as a separate runtime database login that owns nothing (migration 0068,
  `tropos_system`). Staging and production refuse to start as the schema owner. The runtime login cannot alter the
  schema, disable row-level security or triggers, rewrite audit or migration history, or dispose of evidence.

### Migrations
- `0068_runtime_identity.sql` — additive (`min_app_schema` 0067). Creates `tropos_system`, grants and `system_access`
  policies. A 0067 build connected as the owner is unaffected.

### Operational validation required
- Deployments must provide two database URLs: `DATABASE_URL` (runtime login, `deploy/managed-db-setup.sql` block E)
  and `MIGRATION_DATABASE_URL` (schema owner, migrate job only). `cli.mjs verify` reports the separation.

### Known limitations
- No stable release exists. Owner acceptance, private staging acceptance, physical Driver device testing, independent
  penetration testing and manual accessibility review remain outstanding (docs/00-current-status.md).
- Live manufacturer integrations, real payments, external AI and equipment control remain disabled.
