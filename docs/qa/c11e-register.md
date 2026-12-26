# C.11E: execution register

26 December 2026. Start: `dd9444e` (all eight checks green, no open pull request, no open issue, tags rc.1 to rc.4). What was found, on which evidence, and what became of it.
**Severity:** P0 data loss, wrong important figures, access; P1 stops a main way of working or the staging; P2 in the way; P3 small or later.
**State:** done · open · NOT RUN · BLOCKED · REQUIRES OWNER · REQUIRES INFRASTRUCTURE · REQUIRES SPECIALIST.

| # | Product | Finding | Evidence | Sev. | Correction, and when it is accepted | State |
|---|---|---|---|---|---|---|
| E-01 | Energy | An answered report offered "Accept" and "Dispute" again after the document was opened | Seen in the demonstration and read in `Reports.tsx`: the buttons looked at the right and the state, not at the answer. Core refuses the second answer (`report_ack_one_per_person`), so no record was wrong | P2 | The page uses the answer (`report-decision.ts`); six states are tested, and the way of the first customer in the browser | done |
| E-02 | Energy | "telemetry live" above simulated and portal readings | `EnergyApp.tsx`: everything that is not a file was called telemetry | P2 | Named by the origin of the latest reading; tested | done |
| E-03 | Demonstration | "at a customer MEASURED", "what was measured" | `journeys.ts` | P2 | The four origins are named | done |
| E-04 | Demonstration | An unknown facility: "Your account does not have access" | Browser | P3 | "This part is not included in the demonstration"; tested, with back, forward and reload | done |
| E-05 | Documents | The demonstration was called "not online" while it was | Owner, 25 December | P2 | One table with evidence and date | done |
| E-06 | Website | Nobody could ask which revision is online | It was found by comparing files | P3 | `version.json`; the check prints it. Online with the next upload | done |
| E-07 | Website, demonstration | Look at both from outside | The network of this environment refuses `tropos.systems`, `demo.tropos.systems` and `doc.isa.int`, also through the reading service | — | The owner runs the two checks and sends the result | REQUIRES OWNER |
| E-08 | Core, Energy | A warranty claim accepted a finding of an inspection of **another** facility; nothing of that facility was shown | Test, before the correction: 201 | P2 | Refused as not found; every other reference to equipment, alarms, findings and documents was read and is checked already | done |
| E-09 | Core, Energy | R1 of the beta test: the same warranty claim five times at once is five drafts | Test, before: five times 201 | P3 | One draft; the others get it back (200) | done |
| E-10 | Core, Energy, Field | R2: a due date in the year 1900. A date field takes `0026` for 26, and the job is "overdue" for 2,000 years | Test, before: 201 | P3 | A year before 2000 or after 2099 is refused with words: due dates, plans, warranties, calibrations. **No rule about how far ahead one plans:** that would be REAP's | done |
| E-11 | Demonstration (local) | R3: the comparison of payments starts "not balanced" | Read again: two old payments are unknown to the invented provider, which forgets at a restart. The comparison is right | P3 | Left. It goes away with a real provider | done |
| E-12 | Driver | R4: the browser forgets the sign-in at a reload | On purpose (no key is kept in the browser); the running charge is found again | P3 | Left | done |
| E-13 | Field | Work that was sent back | The browser test "sent back" of C.11C, in every pull request | — | No new finding | done |
| E-14 | Energy, Operations, Transition, Field | Long names, 320 to 1440 px, text twice as large: something cut off or wider than the page? | 21 screens at six sizes, looked at and measured: **nothing found** | — | The measurement for Energy is a test now, and notices a cut word | done |
