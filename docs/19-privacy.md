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
| Access / portability | `POST /v1/me/export` → JSON bundle: *Download my data* in Driver (Privacy), and since C.10.9 in Energy (top of the page) and Field (foot of the page) | Only the requester's data. Since C.10.9 also visits, working times, notes (when and where, not the words about a customer's installation) and uploads of Tropos Field; no more than five times a day |
| Rectification | `POST /v1/me/profile` | Name, phone, locale |
| Erasure | `POST /v1/me/erasure` (confirm phrase) → platform admin decides (`/v1/privacy/requests/:id/decide`). **Off since C.10.8** (`PRIVACY_ERASURE=off`): an approval is refused until REAP has decided who approves and when (§3a) | Identity removed; telemetry, notifications and tokens deleted; payments/ledger/audit kept without identity; blocked while a session is active or the wallet holds a balance |
| Withdraw consent | `POST /v1/consents/:id/revoke` | Erases that vehicle's telemetry |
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
