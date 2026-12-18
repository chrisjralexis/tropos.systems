# 60 · Pilot and beta programme: separate phases (Phase 5)

Each phase has its own entry criteria, data, participants and exit evidence. **No phase has started.**
The automated scenario tests listed per phase have been run in CI. **The manual steps have not.**

| # | Phase | Profile | Real data? | Who | Entry criteria | Exit evidence |
|---|---|---|---|---|---|---|
| 0 | Internal synthetic testing | `sandbox` / `demo` | No (fictional `@example.invalid`) | Developers, REAP staff | — (available now) | Automated suite green. 15 minimum workflows pass (report §14). REAP walkthrough notes |
| 1 | Energy-only pilot | `energy_production` | Yes: REAP and consenting client energy data only (no drivers, no payments) | REAP O&M, 1–3 energy clients | Hosting provisioned by REAP (docs/59). Managed IdP with staff MFA. Privacy notice approved. Backup drill on the real provider. Data agreement with each client | 4 weeks of reports accepted or disputed by clients (acknowledgement records). Zero cross-organisation incidents. Restore drill passed |
| 1a | Huawei parallel validation | staging | Yes: one plant, staging only | REAP O&M, developer | docs/56 §3 pre-requisites | docs/56 §4 acceptance sheet signed |
| 2 | EV charging field test | `beta_staging` (charging live on one charger) | Charger telemetry; staff test vehicles only | REAP field technician, developer | Staging CitrineOS. One authorised charger. HIL test plan approved (docs/48). Commands acknowledged before being shown as executed | HIL protocol completed: start/stop, timeout handling (no auto-retry), unmatched transactions resolved, meter values reconciled |
| 3 | Payment sandbox testing | `beta_staging` (payments simulated → provider sandbox) | No real money | Developer, REAP finance | Provider sandbox merchant account. Provider documentation read (docs/21). Webhook signing verified | Callbacks reconciled, disputes recorded, refunds tested in the sandbox; reconciliation report balanced |
| 4 | Closed beta | `beta_staging` | Yes: invited users' accounts; sandbox payments | 10–20 drivers, 2 fleets, 1–2 hosts (docs/27) | Phases 1–3 exited. Release gate C (docs/17), including an **independent** penetration test. Store internal tracks (not public release) | docs/27 exit criteria; issue log triaged |
| 5 | Commercial production | `operations_production` / `full_production` | Yes | Public | Register entries *Approved for production*. Tax and invoice rules approved by REAP's accountant. Live payments authorised. Store submission approved by REAP | Launch checklist (docs/28) signed by named owners |

## Rules that apply across phases

- **No mixing.** Simulated data is never shown in a phase that uses real data. Production never falls back to simulation (docs/52).
- **Approval needed.** Equipment control, live payments, public deployment and store submission each need separate REAP approval.
- **Evidence is only what was actually done.** A checklist with instructions is not evidence. Record who ran each step, on which build (commit SHA), on which environment, and the date.
