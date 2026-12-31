# Field and Edge: shared contracts and implementation plan (C.9V preparation)

**Status:** built and merged as alpha (C.9FE, C.9F.1, C.9E.1, C.9EF; in 1.0.0-rc.2, not in rc.1). The contracts in §1 and §3 to §5
are **in force**; the plan in the later sections is kept for the record. For developers: [Field guide](handbook/products/field.md),
[Edge guide](handbook/products/edge.md). Architecture: [ADR-0009 Field](adr/0009-tropos-field.md),
[ADR-0010 Edge](adr/0010-tropos-edge.md). Work starts on short-lived branches from `main` after the approved
consolidation (docs/96 §3–4).

## 1. Migration allocation register

This register prevents duplicate numbers on parallel branches. A branch claims a block here in its first commit to
`main`. Unused numbers in a block are released by editing this table. Applied migrations are never renumbered.

| Block | Owner branch | Purpose | Status |
|---|---|---|---|
| 0001–0068 | release/1.0 | Released candidate (0068 = runtime identity, C.9V) | applied in CI; never edit |
| 0069–0070 | feature/field-edge-shared | Shared foundations: `service_delegations`, equipment identity (QR reference, asset passport view), source precedence | 0069 used (`0069_field_edge_shared.sql`); 0070 still reserved |
| 0071–0079 | feature/field-foundation | Visits, visit events, observations, measurements, instruments, time, materials, client operations | 0071 used (`0071_field_visits.sql`); 0072–0079 still reserved |
| 0080–0089 | feature/edge-agent, feature/edge-gateway-management | Gateways, enrolments, keys, mappings, batches, profiles, data loss, diagnostic sessions | 0080 used (`0080_edge_gateways.sql`); 0081 used (`0081_edge_diagnostic_sessions.sql`, C.9EF); 0082 used (`0082_edge_delivery_integrity.sql`, C.9I); 0083 used (`0083_edge_gateway_signals.sql`, ST-05); 0084–0089 still reserved |
| 0090–0099 | shared maintenance (any branch; claim the number here first) | Indexes, comments, small shared corrections | 0090 used (`0090_session_order_and_table_comments.sql`, C.10.4); 0091 used (`0091_edge_health_refusals.sql`, C.10.5); 0092 used (`0092_edge_health_signals.sql`, C.10.6); 0093 used (`0093_energy_site_closing_and_recommissioning.sql`, C.10.6); 0094 used (`0094_closed_facility_history.sql`, C.10.7); 0095 used (`0095_field_instrument_certificates.sql`, C.10.7); 0096 used (`0096_closed_facility_rollback_guard.sql`, C.10.8); 0097 used (`0097_privacy_notice_acknowledgements.sql`, C.11B); 0098 used (`0098_work_order_evidence.sql`, Stage 2); 0099 used (`0099_energy_not_negative.sql`, Stage 5): the block is full |
| 0100–0119 | shared maintenance (any branch; claim the number here first) | As before | 0100 used (`0100_suspended_by_platform.sql`, Stage 5); 0101 used (`0101_energy_tariff_provenance.sql`, Stage 5.1) |
| 0120– | unallocated | — | — |

The shared block merges first, so Field and Edge both build on one equipment identity and one delegation model.

## 2. Shared foundations (merge first, small)

**Equipment identity.**
- The existing `energy_devices` row is the single equipment record. There is no second asset registry.
- A non-secret `asset_ref` is added for QR labels: random, unguessable, and revocable by reissue.
- Scanning a QR code resolves the reference; access is then checked as usual.
- Field observations and Edge mappings both reference the `energy_devices.id`.

**Service delegation.**
- Delegations are scoped by provider organisation, customer organisation, installation(s), activities, effective
  dates, expiry, revocation, and approval by the customer.
- The server computes `app.delegated_sites` per request. RLS policies on the new tables use `tropos_visible(tenant_id)`
  OR delegated-site access, limited to rows tied to the delegated installation and activity.
- Required tests:
  - an expired delegation is denied;
  - a revoked delegation is denied;
  - a subcontractor (a different provider) is denied;
  - the customer's other installations are denied;
  - a provider employee without an assignment is denied;
  - cross-tenant reads return 404.

**Source precedence.** A table defines precedence per installation and parameter, with this default order:
1. revenue meter;
2. Edge;
3. manufacturer cloud;
4. CSV;
5. manual.

Normalised values keep a `source` and `source_ref`. A conflict above a threshold becomes a data-quality finding.

## 3. Permission matrix (Field)

Key: **✓** allowed · **own** only records they created · **assigned** only visits assigned to them · **delegated** only
installations covered by an active delegation · **—** never.

| Capability | Technician | Engineer | Supervisor | Dispatcher | Service manager | Reviewer (existing) | Org admin | Customer rep |
|---|---|---|---|---|---|---|---|---|
| See assigned visits and job details | assigned | assigned | team | ✓ | ✓ | — | — | own sites |
| Start, pause or submit a visit | assigned | assigned | — | — | — | — | — | — |
| Record observations, measurements, evidence | assigned | assigned | — | — | — | — | — | — |
| Create, schedule, reassign or cancel visits | — | — | team | ✓ | ✓ | — | — | — |
| Review: verify or request changes | — | — | team | — | ✓ | — | — | — |
| Commissioning acceptance | — | — | — | — | — | existing Energy control | — | — |
| Report approve or issue | — | — | — | — | — | existing two-person control | — | — |
| Time records | own | own | team (approve) | — | ✓ (approve) | — | — | — |
| Labour rates, costs, customer pricing, margins | — | — | — | — | ✓ (financial role) | — | — | — |
| Acknowledge attendance or completion | — | — | — | — | — | — | — | own sites |
| Manage delegations | — | — | — | — | provider side | — | ✓ (customer approval) | — |

**What a provider's dispatcher sees of a customer (C.10.1).** Open work orders at installations covered by a delegation
in force, if one of its activities suits the kind of work: title, kind, due date, installation. Not findings, costs, other
jobs or the customer's people. **One exception since Stage 2:** what the readings showed when a job was ordered for low output, when the customer has
named this company, for its people with an open visit for that job ([119 §6](119-shared-intelligence.md#6--who-sees-what)). In the other direction the customer sees the provider organisation, not the employee's name.

**Implementation.** New roles in `packages/shared/src/rbac.ts`: `field_technician`, `field_engineer`,
`field_supervisor`, `dispatcher`, `service_manager`. The existing `om_technician` maps to `field_technician`, with
compatibility kept.

## 4. Edge telemetry protocol 1 (draft contract)

### 4.1 Request

The request is `POST /v1/edge/telemetry`, gateway-authenticated (ADR-0010 §4). The body is at most 256 KB and 2,000
observations. Example:

```json
{
  "protocol": 1,
  "agent": { "version": "0.1.0-alpha.1", "hardware": "lab-arm64-a", "os": "linux 6.x" },
  "configRevision": 7,
  "batch": { "id": "01J…ULID", "sequence": 1842, "createdAt": "2026-…Z" },
  "observations": [
    { "equipment": "dev_…", "parameter": "ac_active_power", "value": 41.2, "unit": "kW",
      "observedAt": "…Z", "collectedAt": "…Z", "profile": "synthetic.inverter@1",
      "quality": "good", "raw": { "register": 32080, "type": "int32", "scale": 0.001 } }
  ]
}
```

### 4.2 Server rules

**Identity and scope**
- Scope is derived from the gateway. An `equipment` value that is not mapped to this gateway is rejected per
  observation.
- `parameter` must be in the profile's declared set.

**Validation**
- `unit` must be the profile's canonical unit. Values are never converted silently.
- `observedAt` must fall within the clock-skew window (±10 min, which the protocol may lower).
- Future timestamps are rejected.
- Stale timestamps are accepted and flagged.

**Acknowledgement**
- The response is a durable acknowledgement: `{ batchId, sequence, accepted, rejected: [{ index, reason }] }`.
- The server sends it only after commit.
- A replayed `batch.id` returns the original acknowledgement. The same id with different observations is refused (422).
- The gateway deletes a batch only if the acknowledgement names it (`batchId`, `sequence`) and accounts for every
  observation: `accepted + duplicates + rejected = sent`.
- The first reading recorded for an equipment, parameter and instant is kept. The same reading again is a duplicate; a
  different one is rejected with a reason.
- Unsupported `protocol` or `agent.version` gets a 409 with `{ supported: { protocol: [1,1], agent: ">=0.1.0" } }`.

**Physical meaning and data quality**
- Instantaneous kW and interval or cumulative kWh are distinct parameters.
- Energy intervals derive from cumulative counters (`ac_energy_total_kwh`). A reset or rollover creates a counter
  discontinuity; the reset is never counted as generation.

### 4.3 Health

`POST /v1/edge/health` reports:
- queue depth;
- oldest unacknowledged observation;
- disk free;
- the data-loss counter: each loss record has a stable `id`, so a repeated report is recorded once;
- `queueDamage` (optional): the local queue file was damaged and replaced; how many readings were saved. How many were
  lost is unknown and is never estimated. A report names one damage, the oldest first; several are sent one report after
  another (C.10.5). `at` identifies the damage: Core records each once;
- `refusedObservations` (optional): readings Tropos Core refused as a request, kept on the gateway;
- last poll result per equipment;
- `reportId` (optional, C.10.2): new for every report.

**Receipt (C.10.2).** The gateway forgets a loss record, or a damaged queue, only when the answer accounts for it.
- A report with a `reportId` is answered with `receipt: { gatewayId, reportId, dataLoss: [{ id, state }], queueDamage }`.
  `state` is `recorded` or `already_recorded`. The server sends it only after commit.
- The gateway accepts the answer only if it names this gateway and this report, lists every incident sent exactly once
  and no other, names the damaged queue it sent, and `dataLossRecorded` equals the number `recorded`.
- With any other answer (a bare `{ received: true }`, a web page, a cut-off body, the receipt of an earlier report)
  everything stays and is sent again with the same ids. Incidents recorded while a report is under way wait for the next.
- The receipted losses are cleared together, in one local transaction, and then the damage. If the gateway stops in
  between, the damage is sent once more under the same `at` and answered with `already_recorded`.
- **Damages are listed outside the queue** (`queue.db.damage.json`, replaced in one step), because a record inside the
  queue is lost with the next damage. The entry is written before the damaged file is set aside, so a power cut cannot
  hide it. The damaged file is kept beside the queue and never deleted or overwritten by the agent.
- An id used twice in a report is refused (400). An id used again for a different incident is refused (409). Neither
  stores anything.
- **A refused report is visible in Energy (C.10.5).** Core keeps the time and one of its own reasons
  (`unsupported_protocol`, `invalid_report`, `conflicting_loss`), only when the signature was valid. A request with an
  invalid signature leaves nothing, because anybody could have sent it; a report that never arrived leaves nothing
  either. Core does not guess a reason for them.
- Compatibility: see [docs/103](103-field-edge-staging-package.md) §6. Protocol 1 is unchanged.

## 5. Field sync protocol 1 (draft contract)

- **Download:** `GET /v1/field/work-packages/{visitId}` returns the minimum package: visit, installation, equipment
  refs, forms (with versions), instructions, selected documents, and `expiresAt`. It never contains financial data.
- **Upload:** `POST /v1/field/sync` sends ordered operations:
  `[{ opId, kind, entity, entityId, baseVersion, payload, createdAt }]`.

A request holds at most 200 operations and 60 KB of operations. The device removes work from its queue only when the
answer has exactly one known result for every operation sent. A request that does not finish in time decides nothing: the
work stays queued and is sent again under the same id.

Per-operation results:

| Result | Meaning |
|---|---|
| `applied` | Accepted, with the new version |
| `duplicate` | Same `opId`: the original result is returned |
| `conflict` | The server version differs from `baseVersion` and the record is material; a conflict record is created |
| `rejected` | Validation failure, with a reason |
| `quarantined` | Authority lost (revoked user, delegation, assignment or scope) |

- **Evidence:** files upload through the existing endpoint with an `Idempotency-Key` equal to the file's opId. The
  observation references the document id. While scanning is pending, evidence is shown as not accepted.
- **Local schema version:** an increase migrates local stores in place. If migration fails, the data is kept read-only
  and offered for export.

## 6. Edge reference hardware categories (for C.9H; no supplier approved)

| Category | Candidates | Status |
|---|---|---|
| Laboratory gateway | Commodity ARM64 computer (Raspberry Pi-class), or industrial development gateway | Evaluate; no purchase |
| Industrial ARM64 or x86-64 DIN-rail gateway | Moxa, Revolution Pi, Seeed Studio reTerminal/reComputer class, others | Specifications to be verified from manufacturer sources |
| Interfaces | Ethernet; **isolated** RS-485; optional LTE | Required |
| Environment | Caribbean conditions: heat, humidity, salt air, surge. Enclosure and power protection by qualified electrical personnel | Requirement list in the C.9H package ([101 §3–§5](101-c9h-edge-procurement-specification.md)) |

## 7. Implementation sequence after consolidation

| Step | Branch | Content | Exit criteria |
|---|---|---|---|
| 1 | `feature/field-edge-shared` | Migrations 0069–0070, delegation service, asset references, source precedence, RBAC roles | Cross-tenant and delegation tests pass on PostgreSQL 16; merged to `main` |
| 2a | `feature/field-foundation` | Visits, lifecycle, forms (4 initial), measurements, instruments, evidence, Field Mobile PWA, Field Manager in Energy | Acceptance journey (brief §25) in a real browser; PR. **Implemented (C.9F.1)**: see docs/qa/c9f1-field-foundation-report.md |
| 2b | `feature/edge-agent` | `packages/edge-protocol`, `services/edge-agent`, simulator, synthetic Modbus TCP adapter (read-only), enrolment, ingestion, Edge workspace | Acceptance journey (brief §37) with real processes; PR. **Implemented (C.9E.1)**: see docs/qa/c9e1-edge-foundation-report.md |
| 3 | `feature/field-edge-integration` | Diagnostic sessions in visits, telemetry in review, pre/post comparison, controlled report | Combined integration test on the merged candidate. **Implemented (C.9EF)**: see docs/qa/c9ef-field-edge-integration-report.md |
| 4 | — | C.9H packages: employee trial, laboratory plan, procurement specification | Owner decisions listed. **Prepared (C.9H, drafts):** [99 employee trial](99-c9h-field-employee-trial.md), [100 laboratory plan](100-c9h-edge-laboratory-plan.md), [101 procurement specification](101-c9h-edge-procurement-specification.md); none approved |

Each step is a focused PR to `main` with all required checks (eight since the Core API PGlite tests moved to their own job after C.9E.1). A Field sync job and an Edge integration job are
added only if they cannot run inside the existing jobs within budget.

## 8. What stays out of C.9F.1 and C.9E.1

- Flight control, photogrammetry and automated thermal diagnosis.
- Large-dataset upload.
- Automatic invoicing, payroll and reimbursement.
- Continuous location.
- Equipment writes or commands, and automatic remote updates.
- The SmartLogger register map: it waits for official firmware-specific documentation.
- Any connection to real equipment or customer networks.
