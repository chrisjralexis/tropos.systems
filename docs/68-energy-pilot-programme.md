# 68 · Tropos Energy pilot programme: four weeks, one to three REAP clients (Phase 6 WS4)

**Status:** a plan; not started. Acceptance checklist and pilot pathway: [docs/74](74-energy-pilot-acceptance.md). It begins only when the Stage A entry criteria are met (docs/65):
- hosting and IdP on REAP's accounts;
- `cli.mjs verify` passing;
- a privacy notice and client data agreements reviewed by counsel;
- a restore drill on the provider.

## 1 · Who and what

**Pilot clients.** One to three existing REAP solar clients with:
- a commissioned system;
- at least 3 months of history available as CSV, or a read-only vendor account;
- a named owner contact who will read monthly reports.

Prefer a mix: one commercial rooftop with a battery, one without.

**What is live:**
- Tropos Energy in the `energy_production` profile (charging, payments and wallets are off);
- CSV import;
- vendor connections only where the connector is verified (docs/54; Huawei only after docs/56 is complete);
- alarms and maintenance;
- monthly reports with acknowledgement and dispute.

**What is not:**
- any control of equipment (no control mode exists);
- savings shown as anything but estimates until tariffs are confirmed;
- avoided emissions presented as official (the factor is at `verify`).

## 2 · Week by week

| Week | REAP and engineering | Client | Evidence |
|---|---|---|---|
| 0 (preparation) | Create the organisation and invite the owner (`energy_owner`). Create the site with AC and DC capacity and surveyed location. Register equipment with real serials and warranty dates. Upload the single-line diagram and warranties | Sign the data agreement; provide the history and the latest utility bill | Onboarding checklist: every applicable step **Done** except data steps |
| 1 | Import history by CSV (dry run, then write); confirm tariffs; create the maintenance plan; enable a verified vendor connection or agree a weekly CSV routine; backfill if a connection exists | First sign-in (MFA if privileged); walk-through session (script A) | Checklist complete; data completeness reported; baseline measures (§4) recorded |
| 2 | Monitor freshness and alarms daily; raise and close at least one work order end to end (real or a scheduled preventive visit) | Uses the portfolio and site pages unaided (script B) | Alarm → work order → closure with findings; client confirms |
| 3 | Correct any data issue through a re-import (revision audited); run the support procedure on any question | Reviews the performance page and asks questions (script C) | Support log; time to answer; corrections audited |
| 4 | Generate the monthly report and send it | Opens it, then **acknowledges** or **disputes** it in Tropos (script D) | Acknowledgement or dispute recorded with the report digest; exit interview |

## 3 · Acceptance criteria (all must hold to call the pilot successful)

**Older. For the first pilot the criteria of [108 §11](108-first-pilot-review-package.md#11--acceptance) count** (C.10.9).

1. **Data honesty:**
   - no figure shown as measured that is not;
   - missing data shown as "—", never as zero;
   - every report figure traceable to intervals with a source.

   Check: spot-check 10 figures per client against the source data.
2. **Completeness:**
   - ≥ 95 % interval completeness for connected sites over weeks 2–4;
   - CSV-only sites receive every agreed delivery.
3. **Freshness:** a connected site is never stale (> 2.25 h) for more than one business day without an alert and an action.
4. **Accuracy:** monthly generation within ±2 % of the client's own source (inverter portal or revenue meter) where both exist. Any difference is explained in writing.
5. **Maintenance:** at least one work order taken from creation to client confirmation.
6. **Usability:** each owner completes scripts B and D without help. Any step needing help is logged and fixed or documented.
7. **Report acceptance:** each client acknowledges or disputes the month-4 report in Tropos. A dispute is resolved and the report reissued.
8. **Security and operations:**
   - no S1 incident;
   - restore drill passed;
   - `verify` green throughout;
   - privileged users on MFA.

## 4 · Baseline measurements (record in week 1, compare in week 4)

| Measure | How |
|---|---|
| Time the owner spends each month checking system performance today | Interview (minutes) |
| How the owner learns of a fault today, and the typical delay | Interview; last known fault |
| Generation last month according to the client's current source | Their portal or meter (kWh) |
| Interval completeness of the imported history | Tropos import report |
| Time from fault to work order to fix (history, if known) | Maintenance records |
| Owner confidence (1–5) that they know how their system performs | Interview, weeks 1 and 4 |

## 5 · User testing scripts (moderated, 20–30 minutes each, owner's own device)

- **A · First look (week 1).** "Sign in. Tell me what this page says about your system this month. What does 'reported' next to a number mean to you? Where would you look if you thought something was wrong?"
- **B · Daily use (week 2).** "Find yesterday's generation. Is the data up to date? How do you know? Is there anything you need to act on?"
- **C · Performance (week 3).** "Is your system performing as expected? What tells you? What does a '—' mean here?"
- **D · Monthly report (week 4).** "Open last month's report. Do the figures match what you expected? Acknowledge it, or dispute it and say why."

Record task success, time and every hesitation. Map each issue to a fix, a wording change or a training note.

## 6 · Technical support procedure

| Channel | Hours | First response target |
|---|---|---|
| Email or WhatsApp to the named REAP pilot contact | Business days, 08:00–17:00 Grenada | 4 business hours; S1 (docs/51 §5: data exposure, money or audit integrity) 1 hour; a wrong figure in a sent report is handled as S2 or higher |

**Triage, using the severities in docs/51:**
1. Reproduce.
2. Check `verify` and connection health.
3. For data questions, compare with the source and the import audit trail.
4. Correct through a re-import, never by editing figures.
5. Tell the client what changed.

Every case is logged with time to answer and time to resolve. A suspected personal-data incident follows docs/58 §5 and docs/19.

## 7 · Exit and decision

**Exit:**
- an interview per client;
- a summary of the acceptance criteria;
- a list of fixes made and fixes deferred.

**REAP decides:** extend to more clients, adjust, or stop. Pricing for clients (docs/49) is decided before any invoice.
