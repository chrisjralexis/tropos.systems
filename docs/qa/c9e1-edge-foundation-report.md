# C.9E.1 Tropos Edge foundation — implementation report

Branch: `feature/edge-agent` (from `main` after PR #28). Architecture: [ADR-0010](../adr/0010-tropos-edge.md);
contracts: [docs/98](../98-field-edge-contracts-and-plan.md) §4. Status: laboratory alpha (`services/edge-agent` and
`packages/edge-protocol` `0.1.0-alpha.1`). Nothing is deployed to a site, connected to real equipment or customer
networks, or published. All equipment and readings are synthetic.

## 1. What was built

| Area | Content |
|---|---|
| Protocol | `packages/edge-protocol`: telemetry protocol 1 and health messages, request signing (canonical string, Ed25519), key fingerprint, profile schema (read function codes only), register decoding, counter-interval derivation |
| Data model | `0080_edge_gateways.sql`: `edge_gateways`, `edge_enrolments`, `edge_gateway_keys`, `edge_request_nonces`, `edge_equipment_mappings`, `edge_profiles` (immutable; one synthetic profile), `edge_batches`, `edge_observations`, `edge_data_loss` |
| Core API | `services/core-api/src/modules/edge.ts`: 13 endpoints under `/v1/edge` (people: gateways, codes, approval, revocation, mappings, profiles, observations; machines: enrol, config, telemetry, health) |
| Agent | `services/edge-agent`: CLI (`enrol`, `run`, `simulate`), Ed25519 identity (key file 0600), read-only Modbus TCP client, bounded SQLite queue, signed client, configuration pull, polling, store-and-forward, health |
| Simulator | Synthetic Modbus TCP inverter matching `synthetic.inverter@1`; refuses and counts any non-read function code |
| Energy | `apps/energy/src/EdgeConnectivity.tsx` at `#/edge`: gateways, code shown once, fingerprint approval, mappings, separate facts |

## 2. Rules enforced, and where

| Rule (ADR-0010) | Enforced by |
|---|---|
| Scope from the gateway, never the payload (§4) | Telemetry accepts only equipment mapped to that gateway; tenant and installation are written from the gateway row (tested with another organisation's device) |
| Explicit approval of a key (§4) | Gateway stays `awaiting_approval`; approval needs `energy.write` and the typed fingerprint; signed requests verify only against an `approved` key of an `active` gateway |
| Replay protection (§4) | ±5 min timestamp window and single-use nonce per gateway (`edge_request_nonces`, system path only); tampered body, other key, reused nonce and old timestamp all rejected (tested) |
| Enrolment codes secret (§4) | Shown once; stored as SHA-256; the request role has no SELECT on the hash column; unknown, used, withdrawn and expired codes give the same 404; enrolment is in the sign-in rate-limit group |
| Read-only by construction (§5) | Profile schema allows function codes 3 and 4 only; database CHECK refuses any other code in a profile; agent `assertReadOnly` refuses 5, 6, 15, 16, 22, 23 and every non-read code before sending (tested); the simulator counts write attempts (0 in tests); no route sends anything to a gateway |
| No arbitrary addresses or scanning (§5) | Mappings accept private IPv4 or loopback only; the agent connects only to mapped addresses |
| Profiles are versioned data (§6) | `edge_profiles` immutable (new version instead); verification status carried; only `synthetic.inverter@1` (status `synthetic`); a SmartLogger profile is refused because none exists |
| Compatibility negotiated (§7) | Unsupported protocol or agent version → 409 with the supported range; the agent keeps the data queued (tested) |
| At-least-once, idempotent (§8) | Batch id is the idempotency key; replay returns the original acknowledgement; observations unique per equipment, parameter and instant, so a retried batch under a new id counts zero (tested); the agent deletes a batch only after the acknowledgement names it |
| Data loss never silent (§8) | Queue cap with oldest-first eviction of unsent rows; each eviction recorded with period and count and reported in health; shown in Energy |
| No fabricated values (§8) | Missing or invalid registers are reported as quality `invalid` with no value; a failed poll is a poll result, not a zero; energy exists only between two real counter readings; resets and gaps are flagged and never counted (tested) |
| kW and kWh distinct (§3) | Instantaneous power and the cumulative energy counter are different parameters; energy is never derived from power |
| Updates (§10) | No update mechanism exists; nothing can be pushed to a gateway |

## 3. Deviations from ADR-0010 / docs/98, with reasons

1. **Per-request signatures instead of a short-lived token.** ADR §4 speaks of "a signed, short-lived token tied to its
   key … with a nonce". Each request is signed with the gateway key over method, path, time, nonce and body hash. This
   gives the same properties (key-bound, short-lived, replay-proof) without a token-issuing endpoint, and also binds the
   body.
2. **Edge readings are not written into `energy_intervals` yet.** ADR §3 places normalisation into the existing interval
   tables on the data path. That table holds one row per installation and interval; writing Edge values there needs the
   source-precedence merge (ADR §9), which is not built. C.9E.1 stores provenance-tagged observations and derives counter
   energy at read time; the Energy Edge view labels it "not yet merged into installation energy intervals".
3. **The agent runs under `tsx`** in the laboratory; a bundled, signed package is part of the update architecture
   (C.9E.4). `node:sqlite` is experimental in Node 22, as the ADR anticipated; it is used with WAL and FULL sync.
4. **Diagnostic sessions (`edge_diagnostic_sessions`)** are not in 0080; they belong to C.9EF (Field visits).
5. **Two guard functions are `SECURITY DEFINER`** (`edge_gateways_guard`, `edge_mappings_guard`), as in 0065 and 0071:
   they check consistency across tables the request role may not read and return nothing.

## 4. Verification

| Check | Result |
|---|---|
| `packages/edge-protocol` unit tests (counter intervals, decoding, read-only profiles, signing, bounds, versions) | 6 passed |
| `c9e1-edge.test.ts` (13 cases: enrolment, approval, signatures, mappings, telemetry, versions, counter energy, health and data loss, rotation, revocation, isolation, database guards) | passed on PGlite and on PostgreSQL 16 as the runtime login |
| `services/edge-agent` unit tests (write codes refused, simulator reads, exceptions and unreachable equipment, queue batching, acknowledgement, eviction and loss records, restart) | 6 passed |
| `services/edge-agent` integration test with **real processes** (Core API, simulator, agent CLI, switchable network): enrol, refused before approval, approve, poll and deliver; outage with local buffering and complete delivery once reconnected (4 readings, none lost or doubled); refused after revocation with data kept | 3 passed |
| Browser journey `tests/e2e/edge.spec.ts` (Energy): create gateway, code shown once, enrol, approve by fingerprint, signed telemetry, separate facts, axe (WCAG 2 A/AA, serious/critical) | passed locally (Chromium) |
| `npm run check`, full PostgreSQL suite, CI | recorded in the pull request |

## 5. Known limitations and open items

- **No real equipment.** Physical interoperability waits for C.9E.3 bench tests on approved hardware (docs/98 §6). The
  SmartLogger3000A profile is not written until official firmware-specific documentation is obtained.
- **Not merged into energy intervals** (deviation 2). Source precedence (0069) is recorded but not applied yet.
- **No installer, signed package or update channel.** Automatic remote updates stay disabled (ADR §10, C.9E.4).
- **Key storage on the gateway is a file** (mode 0600) in the agent's data directory; hardware-backed key storage is a
  C.9H hardware question.
- **The Energy view's write controls** are shown to energy managers; the server enforces `energy.write` regardless.
