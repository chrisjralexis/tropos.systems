# Tropos Edge (services/edge-agent, packages/edge-protocol, `/v1/edge`)

**Purpose:** read data from equipment on site and deliver it to Tropos Core, without losing readings when the connection
fails and without ever writing to the equipment.

**Status:** laboratory alpha. It has read a **synthetic simulator only**. No inverter, meter or gateway has been connected, and
no hardware has been bought ([laboratory plan](../../100-c9h-edge-laboratory-plan.md), [specification](../../101-c9h-edge-procurement-specification.md)).
Decision record: [ADR-0010](../../adr/0010-tropos-edge.md). Contract: [docs/98 §4](../../98-field-edge-contracts-and-plan.md#4-edge-telemetry-protocol-1-draft-contract).

## Workflows

1. **Set up.** In Energy (`#/edge`) an energy manager creates a gateway for one installation and gets a code, shown once, valid 24 hours.
2. **Enrol.** On site, `edge-agent enrol` creates a key pair and sends the public key with the code. It prints a fingerprint.
3. **Approve.** The manager types the fingerprint the gateway shows. Nothing is accepted before that.
4. **Map.** The manager links registered equipment to an address and an *equipment profile*.
5. **Run.** The agent fetches its configuration, reads, stores, sends, and deletes only what Core has acknowledged.
6. **Watch.** Energy shows four separate facts: is the gateway in contact, does the equipment answer, how old is the last reading, was anything lost.
7. **Diagnose.** A technician can mark a window of readings during a visit ([Field](field.md)); a supervisor sees it before and after the work.

## Entry points and modules

| File | Role |
|---|---|
| `services/edge-agent/src/cli.ts` | Commands `enrol`, `run`, `simulate` |
| `services/edge-agent/src/agent.ts` | One cycle: configuration → read → queue → send → health |
| `services/edge-agent/src/queue.ts` | Bounded SQLite queue; what happens when it is full or damaged |
| `services/edge-agent/src/modbus.ts` | Modbus TCP, **read function codes only** |
| `services/edge-agent/src/identity.ts`, `client.ts` | Ed25519 key, signed requests |
| `services/edge-agent/src/simulator.ts` | Synthetic inverter; describes no real product |
| `packages/edge-protocol/src/index.ts` | The contract both sides use: schemas, limits, signing, checking an acknowledgement, decoding registers |
| `packages/edge-protocol/src/diagnostics.ts` | Before/after summaries |
| `tools/edge-ingress.mjs` | The only public route for gateways: four paths, nothing else ([docs/103](../../103-field-edge-staging-package.md)) |
| `apps/energy/src/EdgeConnectivity.tsx` | Edge & connectivity in Energy |
| `services/core-api/src/services/edge-evidence.ts` | When a gateway last delivered, and where usable readings are missing ([docs/120](../../120-intelligence-of-every-product.md)) |

## API and services

`services/core-api/src/modules/edge.ts` (its header states the rules), `services/edge-monitor.ts` (notices a silent gateway and
reports it once), job `edge.monitor`. Endpoints: [API reference](../reference/api.md) (`/v1/edge/…`). Tables:
[data dictionary, Tropos Edge](../reference/schema.md#tropos-edge) (migrations 0080 to 0083).

## Rules that must stay

- **Read-only by construction.** Write function codes are refused in code and by a test. Core has no way to send a command.
- **Scope comes from the gateway's record,** never from what the gateway says about itself.
- **Delete only after an acknowledgement** that names the batch and accounts for every reading (`verifyAck`). A status of 200 alone proves nothing.
- **Losses are counted and reported.** A full queue drops the oldest and says how many. A damaged queue says "an unknown number"; each damage is its own incident, listed outside the queue until Core has named it in a receipt.
- **Nothing is invented.** No zero for a missing value, no energy from power, no filled gaps. A counter that jumps back is a reset.
- **Units are not converted.** A profile states them.
- **Duplicates count once:** one value per equipment, parameter and moment.

## Permissions and boundaries

People: `energy.write` at the installation to create, approve, map or revoke; `energy.read` to see. Gateways: every request is
signed (gateway, time, single-use number, body); a revoked key stops at once. The private key never leaves the gateway. A
gateway has no user account, and no user can act as a gateway. Local addresses must be private.

## Tests and fixtures

| What | Where |
|---|---|
| Contract, signing, decoding, diagnostics | `packages/edge-protocol/test` |
| Agent: queue, power cut, damaged file (also twice), lost answers | `services/edge-agent/test` (`repeated-damage.test.ts`; `integration.test.ts` runs the real agent against Core) |
| API: enrolment, replay, scope, idempotency, loss | `services/core-api/test/c9e1-edge.test.ts`, `edge-monitor.test.ts`, `c9ef-diagnostics.test.ts` |
| Browser | `tests/e2e/edge.spec.ts`, `c9i-field-edge.spec.ts` |
| Containers | `scripts/staging-acceptance-field-edge.mjs` (CI) |

By hand: `npm run demo` starts a simulator, a gateway and an agent. `npm run demo:edge -- offline` cuts the connection, `online` restores it.

## Configuration

Agent: `--data` (directory for key and queue), `--api`, `--queue-cap`. Polling interval, equipment and profiles come from Core.
Ingress limits: `EDGE_*` ([docs/103 §3](../../103-field-edge-staging-package.md#3-limits)). Containers: `--profile edge`.

## Integration status

One profile exists: `synthetic.inverter@1`, verification `synthetic`. A real profile needs the manufacturer's document for the
installed firmware, then a bench test ([how to write one](../08-integrations.md#an-equipment-profile-edge)).

## Limitations

- No automatic updates: a decision for later, after the update path has been validated.
- **Health reports in Energy:** a refused report is shown with Core's reason. When a report does not arrive, or its signature is not accepted, Core cannot say why; the output of the agent (`healthReason`) can. The operator is alerted once when either begins and once when it is over (`health_refused`, `health_missing`, [monitoring](../../103-field-edge-staging-package.md#5-monitoring)). Queue and equipment are judged only from a recent accepted report. After an outage, a renewed key or a stop of Tropos Core the limits count from the return; nothing is late before it could have arrived.
- **Damaged queue files stay on the gateway** until a person has looked at them and removes them. They take space on its disk.
- If the list of damages and the queue are destroyed together, the earlier damages are reported as one more loss of unknown size, without their own times.
- Modbus TCP only. No RTU, SunSpec discovery, MQTT or vendor protocols.

## Extending it safely

| To add | Do |
|---|---|
| **An equipment profile** | A row in `edge_profiles` through a new migration: source document, firmware range, registers, scale, invalid values. Start at `documentation_reviewed`. **Never guess a register** |
| **A parameter** | The profile's parameter list; decide `instantaneous`, `cumulative` or `state` (it decides what may be calculated) |
| **A transport** (for example RTU) | A module beside `modbus.ts` that can only read, with the same test that refuses writing |
| **A field in the protocol** | Optional first, so that older agents keep working. A required change is protocol 2; Core must accept both for a time |
