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
