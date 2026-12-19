# C.9H-2 · Tropos Edge laboratory plan (draft for REAP decision)

**Status:** draft package. **No hardware is purchased, no laboratory exists, and no equipment is connected.** This plan
describes what a laboratory phase (C.9E.3 in [ADR-0010](adr/0010-tropos-edge.md)) would test, how, and what evidence it
would produce, so REAP can decide whether to fund it. Items marked **OWNER** are REAP's decisions; items marked
**ELECTRICAL** need qualified electrical personnel. Software under test: `services/edge-agent`, `packages/edge-protocol`
and `/v1/edge` as merged in C.9E.1 and C.9EF ([C.9E.1 report](qa/c9e1-edge-foundation-report.md),
[C.9EF report](qa/c9ef-field-edge-integration-report.md)). Hardware categories: [docs/98 §6](98-field-edge-contracts-and-plan.md#6-edge-reference-hardware-categories-for-c9h-no-supplier-approved);
procurement requirements: [docs/101](101-c9h-edge-procurement-specification.md).

## 1. Questions the laboratory answers

1. Does the agent run reliably on candidate gateway hardware (ARM64 and/or x86-64 Linux) within its resource limits,
   with `node:sqlite` (experimental in Node 22) or the documented fallback?
2. Does read-only Modbus TCP — and, through a serial gateway or adapter, Modbus RTU over **isolated** RS-485 — work
   with real reference equipment, using only function codes 3 and 4?
3. Can an equipment profile be moved from `documentation_reviewed` to `bench_tested` for at least one real device, with
   evidence, using only the manufacturer's official documentation?
4. How does store-and-forward behave across power loss, network loss and full storage on real hardware?
5. Is hardware-backed key storage available and usable on the candidate gateway (the C.9E.1 key is a 0600 file)?
6. Is Node.js the right runtime on this hardware, or do measurements justify the documented Go alternative (ADR-0010 §2)?

The laboratory does **not** produce field claims: "bench tested" is not "field validated" or "approved commercial".

## 2. Rules for the laboratory (non-negotiable)

- **Isolated network.** The laboratory network is not connected to any customer or production network. No scanning
  of any network; the agent connects only to configured addresses.
- **Read-only.** Profiles use function codes 3 and 4 only; the agent refuses write codes (tested in C.9E.1). No
  setpoints, no control, no firmware changes on any device. Any write attempt seen on the bench (by a protocol
  analyser or the device log) stops the test.
- **No invented register maps.** A real device's profile is written only from official, model- and firmware-specific
  documentation, with the document reference recorded in the profile. The Huawei SmartLogger3000A profile waits for
  that documentation (ADR-0010 §6).
- **ELECTRICAL:** mains wiring, enclosures, surge protection and any connection to a live inverter or meter are done
  by qualified electrical personnel under REAP's procedures. Software staff do not wire live equipment.
- **Owner-initiated updates only.** No automatic remote updates (ADR-0010 §10).
- **Synthetic or REAP-owned data only.** No customer data.

## 3. Laboratory set-up (minimum)

| Item | Purpose | Notes |
|---|---|---|
| One or two candidate gateways (docs/101 categories A and B) | Run the agent | **OWNER** approves purchase after quotes |
| The synthetic simulator (`edge-agent simulate`) on a laptop | Baseline, protocol and failure tests | Already exists |
| One reference device with official Modbus documentation | `bench_tested` evidence | **OWNER** chooses (REAP-owned inverter, meter or a manufacturer test unit); **ELECTRICAL** for any live connection |
| Isolated RS-485 interface or Modbus TCP/RTU gateway | RTU path | Isolation required (docs/101) |
| Managed switch / router with a separate VLAN, and a switchable uplink | Isolated network; outage tests | No connection to other networks |
| Laboratory Tropos Core | Receiving end | Private staging, or a dedicated test instance; never production |
| Protocol analyser (software capture on a mirror port, or a serial sniffer) | Proves only reads are sent | Captures kept as evidence |
| Power switching for the gateway (controllable outlet) | Power-loss tests | **ELECTRICAL** if mains |

## 4. Test programme

Each test has an id, a procedure written before the run, and evidence (logs, captures, screenshots) stored with the
laboratory report. Pass/fail criteria below are software criteria; they are not engineering acceptance of any equipment.

| Id | Test | Pass criterion |
|---|---|---|
| L1 | Install the agent on each candidate gateway from a documented, reproducible procedure | Agent runs; version reported; procedure repeatable by a second person |
| L2 | Enrol and approve by fingerprint against the laboratory Core | Same behaviour as the C.9E.1 integration test |
| L3 | Poll the simulator for 72 hours | No crash; memory within the configured cap; no unexplained gaps |
| L4 | Read-only proof: protocol capture during L3 and L6 | Only function codes 3/4 in the capture; zero writes |
| L5 | Network loss of 1 h, 12 h and until the queue fills | All readings delivered after reconnection, none doubled; when full, eviction recorded and reported as data loss |
| L6 | Reference device over Modbus TCP and/or RTU (isolated RS-485), profile written from official documentation | Values match the device's own display or the manufacturer's tool within the documented resolution; invalid values reported as invalid |
| L7 | Power loss during polling and during upload (20 cycles) | Queue intact (WAL); no corruption; no duplicate delivery |
| L8 | Storage nearly full | Agent reports and keeps running; no silent loss |
| L9 | Clock skew beyond ±5 min | Requests refused with a clear reason; data kept |
| L10 | Key rotation and revocation | Rotation needs re-approval; revoked gateway refused; data kept |
| L11 | Hardware-backed key storage (if the gateway offers a TPM or secure element) | Prototype stores the key there; decision recorded either way |
| L12 | Resource profile on each gateway (CPU, memory, storage writes per day) | Recorded; compared with the gateway's flash endurance figure from its datasheet |
| L13 | Runtime decision: Node.js vs the Go alternative | Decision recorded with the L3/L7/L12 measurements |
| L14 | Diagnostic session in a Field visit using the laboratory gateway (C.9EF) | Summary matches the bench readings; nothing sent to the device |

## 5. Evidence and outputs

- Laboratory report: set-up (with photographs, no personal data), procedures, results per test, captures, deviations.
- Profile for the reference device at status `bench_tested`, with the official document reference, firmware version and
  the evidence that each parameter matched.
- Recommendation for docs/101: which category or model to standardise on, with reasons, and what remains unverified.
- Updated ADR-0010 decisions: runtime (Node.js or Go), key storage, `node:sqlite` vs `better-sqlite3`.

## 6. Roles

| Role | Who |
|---|---|
| Laboratory owner and safety | **OWNER** names (REAP) |
| Electrical work | Qualified electrical personnel (**ELECTRICAL**) |
| Software and test execution | Development team |
| Independent check of the read-only evidence (L4) | **OWNER** names someone other than the test executor |

## 7. Stop rules

Stop and report on: any write or unknown function code seen on the bus; any connection to a network other than the
isolated laboratory network; any electrical hazard; any customer data appearing in the laboratory.

## 8. Owner decisions (none taken)

| Id | Decision |
|---|---|
| C9H-L1 | Fund the laboratory phase; budget (no figure is proposed here; quotes come from docs/101) |
| C9H-L2 | Location and laboratory owner; electrical personnel |
| C9H-L3 | Reference device(s), and obtaining the official Modbus documentation for them |
| C9H-L4 | Candidate gateways to buy for evaluation (after quotes against docs/101) |
| C9H-L5 | Independent checker for the read-only evidence |
| C9H-L6 | Whether a manufacturer is approached for documentation or a test unit (no contact is made by this package) |
