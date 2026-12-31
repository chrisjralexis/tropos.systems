# 19 · Privacy pack — for review by REAP and counsel

**Status: draft for review.** Nothing here is legal advice or a statement of compliance. The privacy
notice (`tropos-privacy-2026-11-draft`) is labelled *draft — pending review by counsel* in the API and
the Driver app. Open legal questions: when the Grenada Data Protection Act 2023 commences, who is
REAP's data-protection owner, and controller/processor roles towards fleet and energy clients.

## 1 · Data inventory

| Data class | Table(s) | Subjects | Purpose | Proposed basis | Who can see it | Retention (configurable) |
|---|---|---|---|---|---|---|
| Account identity | `users` (email, name, phone, locale, IdP subject) | Drivers, staff | Sign-in, contact | Contract | Self; org admins of their org (not via the app role: identity tables are revoked from it) | Until erasure / deactivation |
| Sessions & sign-in | `auth_sessions`, `auth_refresh_history` (hashes only) | All users | Security | Legitimate interest (security) | Self (`/v1/auth/sessions`) | 90 days after expiry |
| Charging sessions | `charging_sessions`, `session_meter_values` | Drivers, fleet drivers | Service, billing, disputes | Contract | Driver; operator of the site; fleet manager for fleet vehicles | Linked to financial records (keep; period to confirm) |
| Payments, ledger, refunds, receipts | `payments`, `ledger_entries`, `refunds`, `receipt_sequences`, `payment_webhooks` | Payers | Billing, tax, audit | Legal obligation | Payer; operator finance | **Kept**; delete-protected by trigger; identity removed on erasure |
| Vehicles | `vehicles`, `vehicle_assignments` | Owners, fleet drivers | Compatibility, fleet ops | Contract / employer interest (verify) | Owner; fleet managers of the org | Until removed |
| Vehicle telemetry | `vehicle_telemetry` (SoC, range, charge state, odometer, availability, coarse location) | Vehicle users | Readiness, charging advice | **Consent** (scoped, revocable) | Owner; fleet manager | 395 days; erased on consent revocation |
| Consents | `consents` | Vehicle users | Proof of consent | Legal obligation | Subject; audit | Kept with the consent history |
| Support cases | `support_cases`, `case_events` | Reporters | Support, refunds | Contract | Reporter; operator support | Kept with financial disputes |
| Notifications, push tokens | `notifications`, `push_tokens` (hash + token) | Users | Service messages | Contract; preferences per category | Self only (RLS `own_rows`) | 180 days |
| Privacy notices that were read | `privacy_notice_acknowledgements` (notice, version, time) | Users | Proof of what was shown | Legal obligation | Self | Kept as evidence; removed with an erasure |
| Privacy preferences, data requests | `privacy_preferences`, `data_requests` | Users | Rights handling | Legal obligation | Self; platform admins | Kept as evidence |
| Energy telemetry | `energy_intervals`, `telemetry_raw` | Clients (businesses, households) | Monitoring, reports | Contract | Client org; REAP asset managers; technicians per site (no money) | Raw 395 days |
| Documents & images | `documents` + object storage | Clients, staff | Asset records | Contract | Org members with access to the asset | Until deleted (soft delete) |
| Audit log | `audit_events` (ids and coded facts only, no personal fields) | Actors | Security, accountability | Legitimate interest / legal | Auditors (`audit.read`) | Kept (proposal 7 years) |
| Work on site (Tropos Field) | `service_visits` (assignee), `service_visit_events`, `field_time_entries`, `field_observations` (author; a place can be stored, but Tropos Field asks for none and records none), `field_measurements` (observer), `field_sync_operations` | Technicians, supervisors | Assignment, evidence of the work, working time | Contract; employment (**verify**: REAP decides with counsel what is kept about working time, and tells its people) | The person; supervisors of the provider; the customer sees the work, not the working times | Not swept: they belong to the record of the work. **Period to be decided before employees test with their own names** |
| Logs and error reports | stdout JSON, `ERROR_REPORT_URL` | All | Operations | Legitimate interest | Operators | Host-configured; redacted (emails, tokens, numbers, keys) |
| Government aggregates | computed | — | Public reporting | Public task (verify) | Government analysts | Not stored; suppression below 5 |

## 2 · Retention configuration

Policies live in `retention_policies` and are applied daily by the `retention.sweep` job. Platform
admins view and change them (`GET/POST /v1/privacy/retention`), and every change is audited.
Financial and audit classes are `keep` and cannot be swept. Values are proposals for counsel.

## 3 · Data-subject rights (implemented)

| Right | How | Notes |
|---|---|---|
| Access / portability | `POST /v1/me/export` → one JSON file: *Download my data* in Driver (Privacy), Energy (top of the page) and Field (foot of the page) | Only the requester's data, at most five copies a day. Since C.11A no list is cut: a large copy comes in parts that the app joins, and the file says how many records are stored and what is not in it (next section) |
| Rectification | `POST /v1/me/profile` | Name, phone, locale |
| Erasure | `POST /v1/me/erasure` (confirm phrase) → platform admin decides (`/v1/privacy/requests/:id/decide`). **Off since C.10.8** (`PRIVACY_ERASURE=off`): an approval is refused until REAP has decided who approves and when (§3a) | Identity removed; telemetry, notifications and tokens deleted; payments/ledger/audit kept without identity; blocked while a session is active or the wallet holds a balance |
| Withdraw consent | `POST /v1/consents/:id/revoke` | Erases that vehicle's telemetry, also what was collected under an earlier consent of the same person |
| Notification choices | `POST /v1/me/privacy` | Per category; acknowledgement of notice version is audited |

## 3a · Requests, and who sees them (C.10.8)

Operations → Tropos admin → **Privacy requests** shows every request for a copy or for erasure: when it came, how long it waits, whether it is
done, who decided. The list holds ids only. A request opened on its own also shows the name, the person's reason, what stands in the way and its
history; opening it is written to the audit log (`privacy.request.viewed`). Only platform administrators can see this. **The screen decides
nothing**, and no request can be assigned to somebody.

For REAP to decide before real personal data is erased:

1. who approves: one administrator (today's rule in the software), two people, or one person after counsel;
2. when a request may be declined or must wait (open contract, evidence, a legal hold), and what the person is told;
3. within which time an answer is due (counsel);
4. what remains: payments, issued reports, evidence and the audit log stay without the name.

Then `PRIVACY_ERASURE=on` allows approvals through the API. Two people, a time limit and buttons on the screen are further work.

## 3b · What a copy holds, and what it is not (C.11A)

Two different things are called "export". They must not be mixed up in a contract or in an answer to a customer.

| | Copy of one's own data | Everything of a customer organisation |
|---|---|---|
| For whom | One person who has an account | The organisation, at the end of a contract or on request |
| Holds | The account, roles, consents, requests, vehicles and their readings, charging, payments, wallet, support messages, notifications, sign-ins; in Field: visits, steps, times, and when and where notes and measurements were made; the list of uploads; use of the assistant; the person's actions in the audit log | Facilities, readings, reports, work orders, evidence, documents, people, audit log |
| Exists | Yes, `POST /v1/me/export` | **No.** Single facilities and reports can be saved one by one. One copy of everything is built and switched off until REAP has decided what it holds ([112](112-organisation-copy-and-leaving.md)) |

**Complete means:** every list is given from the oldest record to the newest. `completeness.stored` in the file is the number of records of each
list when the copy was asked for, `completeness.received` what is in the file, `completeness.complete` whether exactly these are in it. Until C.11A
five lists were cut (1,000 notifications, 5,000 vehicle readings, 200 sign-ins, 2,000 actions; the newest were given) and the file did not say so.

**One state (C.11C):** all parts of a copy show the person's data as of one moment. Every part is compared with a checksum of the first; when something was added, changed or
removed meanwhile, the rest is refused and the app begins once more. Before, a record that went and another that came left the number right, and a copy that had never been true
called itself complete. Not part of the state: what is recorded after the copy began (the log of actions ends there), the request for the copy itself, and when a session was last used.

**Large copies:** one answer holds at most 20,000 records. The rest is asked for with `POST /v1/me/export/{id}/parts`, by the same person, within
24 hours. When a part cannot be read, the app saves nothing and says so. A tool that uses the API itself must follow `completeness.next` until it is null.

**Not in the file, and said in it (`completeness.notIncluded`):** the content of uploaded files, the words and values recorded about a customer's
installation, the records of the organisation, and the security log. **DRAFT:** what a person is entitled to receive, in which time, and who
answers for it (REAP or its customer) is not decided here. It needs REAP and counsel.

A test compares the tables that hold a person with the lists of the copy; a new table fails it until somebody decides
(`services/core-api/test/c11a-own-export.test.ts`).

## 4 · DPIA framework

Use the table in `docs/17-release-gates.md §3` as the starting register, and complete for each
activity: necessity and proportionality; risks to individuals (likelihood × severity); measures;
residual risk; sign-off by REAP's data-protection owner. Activities needing particular attention:

1. **Vehicle telemetry and location** — consent quality, coarse location only, separate scope.
2. **Fleet monitoring of employees** — employer basis and works-council/union consultation if applicable.
3. **Energy data of households** — occupancy inference from load profiles.
4. **Aggregate reporting** — re-identification (see §5).
5. **Processors and transfers** — IdP, hosting, object storage, error reporting, push provider (Expo),
   payment provider: contracts and locations to be listed once chosen.

## 5 · Aggregate re-identification controls

* National/government reports: groups under 5 sessions are suppressed (`MIN_AGGREGATE_GROUP`), and
  tests scan outputs for identifiers.
* Site-level views for hosts (`host-statement`, `ev-balance`) show totals for the host's own site.
  With very few sessions a host could infer an individual's usage pattern. **Open item:** decide
  whether site-level counts below 5 should also be suppressed for hosts (backlog SEC-12).
* Exports for organisations include only their own tenant's data.

## 6 · Incident response

Procedure: `docs/17-release-gates.md §4`, updated in Phase 3:

* Detection is now wired: health checks (`/v1/system/health`), dead-letter jobs, outbox failures,
  unbalanced payment reconciliation, stale or failing vendor connections and reversed payments raise
  alerts (`ALERT_WEBHOOK_URL`, 15-minute de-duplication). Client crashes are reported, redacted.
* Containment tools: deactivate user (revokes all sessions immediately), revoke a session, account
  recovery (unlinks the IdP subject), disable a vendor connection, `SIMULATION`/`ENERGY_CONNECTORS` flags.
* **Owner not yet named.** A closed beta must not start until REAP names an incident owner and a
  deputy, with a contact route for beta users.

## 3c · The notices, and who has read which (C.11B)

| Notice | Shown in | Version | State |
|---|---|---|---|
| `driver` | Tropos Driver, Privacy; Operations | `tropos-privacy-2026-11-draft` | Draft |
| `work`, for people who work with Tropos | Tropos Energy and Tropos Field, *Privacy* | `tropos-work-privacy-2026-12-draft` | Draft |

- **A version is acknowledged for itself.** Reading the notice of Driver does not count for the other, and an earlier version does not count for a new one. The page names the earlier version and the date.
- **A draft says that it is one,** above the text and on the button, and names in each part what is not decided. In production it can be read and not acknowledged (409).
- **Not decided** (D7, OA-15): the text; whether a person has to read it before the first use; whether employees and customers need different texts.

**To put an approved text in force:** change the text and the version (without `-draft`) and set `approved` in `packages/shared/src/privacy-notice.ts`, in a pull request that names REAP's approval. Everybody is then shown the new version as unread. If it has to be read before the first use, that is a small change in both applications; it was not built, because nobody has decided it.

## 3d · Photographs from Tropos Field (C.11B)

A telephone writes the place where it was into every photograph. Until C.11B, Tropos kept it, and the customer could read from a file where a technician had been,
although Tropos Field says that it does not follow where people are.

- Tropos Field takes the position out **on the telephone, before the photograph is kept there**: the GPS part of Exif, XMP and text blocks, and whatever is hung on behind the picture (some telephones add a short film). JPEG, PNG and WebP.
- What stays: the picture, byte for byte, its orientation, and in a JPEG or WebP when and with what device it was taken. That belongs to the evidence.
- A photograph that cannot be read is refused, and the technician takes it again.

**What this does not do:** it changes no photograph that was stored before; it does not look into a PDF; it does not apply to a file that somebody uploads in Tropos Energy, or that another program sends to the API. And it does not blur a face: a photograph can show people, and the draft notice says so.
**For REAP and counsel:** whether the time and the device may stay, and whether photographs that exist when real use begins have to be checked. Today only invented ones exist.

## 3e · What a service company is shown of a customer's readings (Stage 2)

When a customer orders a job because of low output, it can name **one** service company that may see the finding: what was generated and expected in seven
days, possible explanations, what to look at. No amounts, no names, no readings. This is a disclosure to another organisation, decided by the
customer, job by job.

| | |
|---|---|
| Who decides | whoever may approve the access of service companies (`delegations.approve`) and read the output |
| Who sees it | people of that company with an open visit for that job, while the access lasts |
| What is recorded | the decision, its withdrawal and the first opening, in the customer's audit log |
| When it ends | with the consent, the access, the assignment, the visit or the order; at the next request |
| What cannot be taken back | a copy on a telephone until it is next online with that visit: 72 hours at most, and never beyond the access. The page says so before the decision |

Counsel has to say whether the agreement with a service company must mention it ([OA-S2-02](qa/owner-action-register.md)).
