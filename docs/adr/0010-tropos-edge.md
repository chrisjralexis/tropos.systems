# ADR-0010 · Tropos Edge: read-only industrial connectivity into Tropos Core
Status: proposed (C.9V). First implementation C.9E.1 on `feature/edge-agent` (migration 0080, `/v1/edge`,
`packages/edge-protocol`, `services/edge-agent`, Edge & connectivity in Energy); report and deviations in
[docs/qa/c9e1-edge-foundation-report.md](../qa/c9e1-edge-foundation-report.md). Diagnostic sessions in Field visits and the
controlled diagnostic summary: C.9EF (migration 0081), [docs/qa/c9ef-field-edge-integration-report.md](../qa/c9ef-field-edge-integration-report.md). Contracts: [docs/98](../98-field-edge-contracts-and-plan.md).

## Context

Energy today receives data from manufacturer clouds (Huawei adapter, built and tested synthetically, off), CSV imports
and simulators. Interval normalisation, data quality and provenance (ADR-0008) and the integration activation register
already exist. There is no on-site acquisition from equipment, no machine identity and no local buffering across
connectivity loss.

## Decision

1. **Edge is machine-facing infrastructure, not a workforce application.** Employees use Field; diagnostic sessions
   from a portable gateway appear inside the Field visit.

2. **The agent is TypeScript on Node.js 22, in `services/edge-agent`.**

   | Option | Assessment |
   |---|---|
   | Node.js | Same language, test tooling and code review as the rest of the repository. It can reuse `packages/edge-protocol` types directly. Linux ARM64 and x86-64 builds are official. |
   | Go | Smaller static binaries and cross-compilation are real advantages. They do not outweigh a second language for a two-to-three-person team at the laboratory stage. |

   - Local storage is SQLite (`node:sqlite`, built into Node 22.5+ and experimental there; it is evaluated in the
     laboratory, with `better-sqlite3` as the fallback). It uses WAL mode with a bounded queue.
   - Transport is HTTPS outbound only.
   - MQTT is not introduced without measured need.
   - Resource limits apply: memory cap, polling rate cap, queue size cap.

   Go remains the documented alternative if bench tests show footprint or reliability problems on the reference
   hardware. That is a C.9E.3 decision, and the protocol is unaffected.

3. **The data path:**
   1. equipment;
   2. protocol adapter (read-only);
   3. collector;
   4. local queue;
   5. `POST /v1/edge/telemetry`;
   6. normalisation into the existing interval and reading tables, with `source = edge` and full provenance;
   7. Energy and Intelligence.

   Edge never writes `energy_intervals` energy from instantaneous power. Instantaneous kW and interval kWh are
   different parameters and are never aggregated together.

4. **Machine identity:**
   - An administrator creates a pending gateway for one organisation and installation.
   - A single-use enrolment code is issued with an expiry of 24 hours by default. The code is shown once and stored
     hashed.
   - At enrolment the gateway generates an Ed25519 key pair and sends the public key with the code.
   - After **explicit administrator approval** the gateway authenticates each request with a signed, short-lived token
     tied to its key and the server-side gateway id. A replay window applies, enforced with a nonce.
   - Tenant, installation and equipment scope are derived from the gateway record, never from the payload.
   - Revocation, rotation (new key and re-approval), replacement (a new gateway record that inherits mappings by
     approval) and decommissioning are audited.
   - Employee credentials are never gateway credentials.
   - Gateway secrets never appear in APIs, logs or screenshots.

5. **Read-only by construction:**
   - The Modbus adapter exposes only read function codes (1–4). Write codes (5, 6, 15, 16, 22, 23) are refused in code
     and by a test.
   - Equipment control, setpoints, battery dispatch, firmware flashing, remote shell, tunnels, arbitrary URLs and
     network scanning are not implemented.
   - The cloud has no command channel to gateways in C.9E.1; configuration is pulled and validated against a schema.

6. **Equipment profiles are versioned data, not code.** Each profile records:
   - manufacturer, model, family and firmware range;
   - register map, data types, scaling, word order and units;
   - invalid-value conventions;
   - polling limits;
   - source document;
   - verification status (`synthetic` → `documentation_reviewed` → `bench_tested` → `field_validated` →
     `approved_commercial`).

   "Supports Modbus" never implies compatibility. The Huawei SmartLogger3000A profile is **not written** until
   firmware-specific official documentation is obtained. No register map is invented.

7. **Compatibility is negotiated.** Every batch states:
   - agent version;
   - protocol version;
   - profile versions;
   - configuration revision.

   The server answers 409 with the supported range when it cannot interpret the batch. The gateway keeps the data
   buffered. Telemetry protocol 1 is defined in docs/98 §4.

8. **Delivery is at-least-once; ingestion is idempotent.** The idempotency key is gateway id + batch id + sequence.
   - The agent deletes a record only after a durable acknowledgement names its batch.
   - Duplicate and out-of-order batches are accepted without double counting.
   - Storage exhaustion produces an explicit, reported data-loss record (oldest-first eviction, counted). Observations
     are never silently discarded. The gateway keeps that record until Tropos Core's receipt names it (C.10.2; docs/98
     §4.3). A successful status alone acknowledges nothing.
   - Missing data is never replaced with zero, and outages never produce fabricated intervals.

9. **Source precedence is explicit per installation and parameter.** The order is:
   1. revenue meter;
   2. Edge;
   3. manufacturer cloud;
   4. CSV;
   5. manual.

   Overlapping sources for the same interval are kept as separate provenance rows. The highest-precedence source
   supplies the value; conflicts above a threshold become reviewable data-quality findings. Generation is never
   double-counted.

10. **Updates.**
    - Packages are signed. The agent refuses an unsigned or non-matching package.
    - Updates are operator-initiated only. **Automatic remote updates stay disabled** until the update architecture is
      independently validated (C.9E.4).

## Alternatives rejected

| Alternative | Reason rejected |
|---|---|
| Message broker (MQTT, Kafka) in C.9E.1 | No measured need; adds infrastructure and attack surface |
| Gateway-supplied tenant id | Trusts the least-trusted component |
| Generic "any Modbus device" support | Implies compatibility that has not been verified |
| Proprietary hardware | Not justified before demand; commercial industrial gateways first (docs/98 §6) |

## Consequences

- New migrations (allocated in docs/98 §1):
  - `edge_gateways`;
  - `edge_enrolments`;
  - `edge_gateway_keys`;
  - `edge_equipment_mappings`;
  - `edge_batches` (idempotency and acknowledgement);
  - `edge_profiles`;
  - `edge_data_loss`;
  - `edge_diagnostic_sessions`.

  Each comes with RLS, a `system_access` policy and a `schema_compat` row.
- The Energy "Edge & Connectivity" workspace shows gateway connectivity, equipment communication, telemetry freshness
  and observed generation as **separate** facts.
- Physical interoperability claims wait for C.9E.3 bench tests on approved hardware.
