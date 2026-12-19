# C.9H-1 · Tropos Field employee trial plan (draft for REAP decision)

**Status:** draft package. **Nothing here is approved, scheduled or started.** It prepares a decision by REAP. It does
not set employment terms, approve a policy, or commit anyone to take part. Every item marked **OWNER** is REAP's call;
items marked **HR/LEGAL** need review by REAP's human-resources and legal advisers before anyone is asked to join.
Software: Field Mobile (`apps/field`) and Field work in Energy, as merged in C.9F.1 and C.9EF ([ADR-0009](adr/0009-tropos-field.md),
[docs/98](98-field-edge-contracts-and-plan.md), [C.9F.1 report](qa/c9f1-field-foundation-report.md),
[C.9EF report](qa/c9ef-field-edge-integration-report.md)).

## 1. Purpose and question

Decide, with evidence from a few of REAP's own people, whether Field Mobile as a web application is good enough for
real visits, and what must change before any customer-facing or provider use. Specifically:

1. Can a technician complete a planned visit — accept, start, record observations and measurements, attach evidence,
   fill the form, submit — on their own phone, including with poor or no connection?
2. Does offline sync behave as designed (nothing lost, nothing applied twice, conflicts and quarantine shown, never
   applied silently) under real conditions?
3. Does supervisor review work in Energy (verify or request changes, sync exceptions, time entries)?
4. Is a native build needed (the C.9F.2 decision in ADR-0009 §5), and for which reason: background sync, secure key
   storage, or large-evidence reliability?

The trial does **not** evaluate the people taking part. It evaluates the software.

## 2. Scope

| In | Out |
|---|---|
| REAP's own installations, or the fictional facility `esite_sample_fictional`, with the owner's written consent for any real site | Customer installations; provider (delegated) work for another organisation |
| Synthetic or REAP-owned equipment data | Customer personal data; real energy data of customers |
| Planned, non-urgent visits chosen by the trial lead | Safety-critical, emergency or commissioning-acceptance work |
| Field Mobile as a web app on staging (OA-10 to OA-13) | App Store or Play publication; native builds |
| Edge diagnostic sessions only against the synthetic simulator or laboratory gateway (docs/100) | Any connection to customer equipment or networks |

**Precondition:** a private staging environment exists (owner actions OA-08 to OA-13, OA-C9V-06). The trial does not
run on a developer laptop or on production.

## 3. What is never collected (by design, ADR-0009 §10)

- No background or continuous location; location is only an optional, explicit, per-observation field with its source.
- No productivity scoring, ranking or individual performance metrics.
- No covert monitoring; no screen or keystroke capture.
- Time entries are recorded by the person and approved by a supervisor; they carry no rates, costs or pay, and the trial
  does **not** use them for payroll, reimbursement or discipline.

Trial findings are reported about the software (issues, task completion, sync outcomes), not about named individuals.

## 4. Participants and roles

| Role | Number | Notes |
|---|---|---|
| Trial lead (REAP) | 1 | **OWNER** names the person; runs sessions, keeps the issue log |
| Field technicians | **OWNER** decides (suggest 2–4) | Voluntary; may withdraw at any time without consequence (**HR/LEGAL** to confirm wording) |
| Field supervisor | 1 | Reviews submitted visits in Energy |
| Developer on call | 1 | Fixes and explains; never edits trial data directly |

Participation conditions (**HR/LEGAL**): written information sheet; voluntary participation; whether trial time is
working time; use of personal phones (or REAP devices) and any reimbursement; who sees what; how to withdraw. This
package provides a draft information sheet outline (§9) but does not decide these terms.

## 5. Devices and accounts

- **OWNER** decides: REAP-provided devices or personal phones. If personal phones are used, the device's own lock is the
  protection for offline data (ADR-0009 §5); sign-out clears synced data; unsynchronised drafts are kept and warned about.
- Accounts are created on staging through the identity provider (OA-13) with MFA; no shared accounts.
- Roles: `field_technician`, `field_supervisor` in REAP's organisation only.

## 6. Scenarios (each run at least once per technician)

| # | Scenario | Evidence of success |
|---|---|---|
| S1 | Accept and start an assigned visit online; record two observations, one measurement with an instrument, one photo; fill the form; submit | Supervisor sees all records; form complete |
| S2 | Download the work package, switch to airplane mode, record the same, reconnect | Every queued operation shows applied; nothing doubled |
| S3 | While offline, the supervisor changes the visit (for example reassigns it); reconnect | The technician's operation is quarantined or a conflict, visible to both; nothing applied silently |
| S4 | Supervisor requests changes; technician corrects and resubmits | History shows both decisions |
| S5 | Large photo on a slow connection | Upload completes or fails visibly; evidence shows "not yet accepted" until scanned |
| S6 | Scan an equipment label (or enter the reference) | Equipment resolved only at the visit's installation |
| S7 | (Laboratory only) Run an Edge diagnostic session against the simulator: start, mark intervention, end, submit | Summary visible in review; nothing sent to equipment |
| S8 | Record time; supervisor approves or rejects | Decision recorded; no pay or rate shown anywhere |

## 7. Measures

| Measure | How |
|---|---|
| Task completion per scenario | Trial lead's checklist (completed / completed with help / not completed) |
| Sync outcomes | Counts from `field_sync_operations` (applied, duplicate, conflict, rejected, quarantined) for the trial accounts |
| Lost or duplicated records | Reconciliation of what the technician recorded against what the server holds (expected: zero) |
| Defects | Issue log with severity, steps and screenshots (no personal data in screenshots) |
| Usability | Short questionnaire after each session (free text + 5-point ease rating per scenario), anonymised in the report |
| Native-build need | Which of background sync, secure key storage, large-evidence reliability caused real problems |

No targets are set in advance for ease ratings; zero lost or duplicated records is the only pass condition, because it
is a design guarantee.

## 8. Duration, stop rules and exit

- **OWNER** sets dates and duration (suggest two weeks of planned visits after one guided session).
- **Stop immediately** on: any lost or duplicated record; any record visible to the wrong organisation; any safety
  concern raised by a participant; any participant's request to stop their own participation.
- **Exit:** a short report to REAP (software findings only), the issue list prioritised, and a recommendation on C.9F.2
  (native build: yes / not yet / no, with the reason).
- After the trial: trial accounts disabled; trial data kept or removed according to REAP's decision (**OWNER**; no
  retention period is set by this package).

## 9. Draft participant information sheet (outline for HR/LEGAL)

1. What the trial is for (testing software, not people).
2. What you will do (scenarios §6), when, and roughly how long.
3. What is recorded (your visit records, sync results, your feedback) and what is never recorded (§3).
4. Who sees it (trial lead, supervisor, developer on call) and how findings are reported (no names).
5. Devices: REAP device or your phone; what stays on the phone and how sign-out clears it.
6. Voluntary participation and how to withdraw; that withdrawing has no consequence.
7. Contact for questions or concerns.
8. **HR/LEGAL to complete:** working time, reimbursement, data-protection basis and notice, retention.

## 10. Owner decisions (none taken)

| Id | Decision |
|---|---|
| C9H-T1 | Run the trial at all, and when (after staging exists) |
| C9H-T2 | Trial lead and number of participants |
| C9H-T3 | REAP devices or personal phones; any reimbursement (HR/LEGAL) |
| C9H-T4 | Information sheet and participation terms (HR/LEGAL) |
| C9H-T5 | Which installation(s): REAP's own (written consent) or the fictional facility |
| C9H-T6 | What happens to trial data afterwards (no retention period is proposed here) |
