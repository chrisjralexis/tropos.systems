# 48 · CSMS integration layer (CSMS-independent) and hardware-in-the-loop protocol

**Status:**
- **Implemented and tested** against synthetic OCPP frames and a fake CitrineOS HTTP server: 11 tests, passing on PGlite and PostgreSQL 16.
- **Not run** against a real CitrineOS instance.
- **No physical charger** has been connected.
- **Remote start/stop** through a CSMS is disabled unless `CHARGING_ADAPTER=citrineos` and `ALLOW_UNVERIFIED_CSMS=on`. Both are refused in production.

## 1 · Design

```
charger ──OCPP-J (WebSocket, TLS, security profile ≥ 2)──► CSMS (CitrineOS or other)
                                                            │  mirrors every frame (subscription webhook)
                                                            ▼
          POST /v1/csms/{source}/frames/{token} ──► ocpp.ts normalise ──► csms.ts ingest
                                                            │   message audit · dedupe · ordering
                                                            ▼
        chargers / connectors / alarms · csms_transactions · charging_sessions (state, meter, pricing)

Tropos ──ChargingAdapter (citrineos.ts)──► CSMS message API ──► charger    (commands; disabled by default)
       ◄── POST /v1/csms/{source}/callback/{token}?command=… ◄── station response
```

**CSMS-independent by construction:**
- The inbound side consumes **raw OCPP-J frames**: OCPP 1.6J and 2.0.1 message names and fields, as standardised by the OCA.
- Any CSMS that can mirror frames, or a small relay in front of a managed CPMS, can feed Tropos.
- Only the outbound adapter is CSMS-specific. CitrineOS is the first adapter; another CSMS means one more adapter file.

## 2 · What CitrineOS provides (verified in source, not assumed)

Source: `citrineos/citrineos-core` @ `4fd7599` (2026-10-21, Apache-2.0).

| Need | CitrineOS mechanism | Source file |
|---|---|---|
| Commands | `POST /ocpp/{1.6\|2.0.1}/{evdriver\|configuration}/{action}?identifier=&tenantId=&callbackUrl=` with the OCPP request body | `packages/base/.../abstract-message-endpoint-api.ts`, `message-querystring.ts` |
| Command result | The immediate response `[{success}]` means **dispatched**. The station's answer is POSTed to `callbackUrl` later. | `packages/ocpp/.../callback-url-notifier.ts` |
| Event feed | `POST /ocpprouter/subscription?tenantId=` `{ocppConnectionName, onConnect, onClose, onMessage, sentMessage, url}`. CitrineOS then POSTs `{ocppConnectionName, event, origin: cs\|csms, message: <raw frame>}` | `packages/ocpp/.../webhook-dispatcher.ts`, `apis/router/create-subscription-endpoint.ts` |
| Authentication of webhooks | **None** on subscriptions. Callbacks carry an optional OIDC bearer token. | same |

**Consequence:** Tropos protects the inbound endpoints with:
- **a secret URL token:** `CSMS_INGEST_TOKEN_<SOURCE>`, as "current,previous" during rotation, compared in constant time. A bad token returns 404 and records a security event;
- **private networking:** CitrineOS ↔ Tropos API on an internal network only, never exposed publicly.

**To confirm at deployment:**
- Whether the CitrineOS message API requires authentication in REAP's configuration. If it does, the adapter needs a bearer-token option (about 2 h).
- Whether CitrineOS 1.6 support covers the chargers REAP selects.

## 3 · Guarantees implemented

| Concern | How |
|---|---|
| Registration | `BootNotification` updates vendor, model and firmware. Unknown stations are recorded (`unknown_station`) and never applied. |
| Heartbeat / connectivity | `Heartbeat` and `connected` events update `last_seen_at`. Existing staleness rules then show a connector offline. |
| Status | `StatusNotification` maps to connector status (1.6 and 2.0.1 sets). Notifications **older than the last observed status are not applied** (`stale`). |
| Faults | `Faulted` raises a charger alarm with the OCPP error code and vendor code. `Available` clears it. |
| Start | 1.6 `StartTransaction`: the transaction id comes from the CSMS CallResult, correlated by message id. 2.0.1 `TransactionEvent Started`. |
| Linking to Tropos sessions | Each session has a deterministic id token: `ocpp_id_tag`, 20 characters (fits the 1.6 idTag), set by a trigger. The adapter sends it with remote start. |
| Meter values | The energy register is read in Wh or kWh with multipliers; power and SoC are read too. Unknown units are not guessed. The register is monotonic: a lower reading is not applied. |
| Dedupe | Redelivery of the same frame (station, origin, message id, kind) is recorded as `duplicate` and applied once. This holds under concurrency through a unique index. |
| Ordering / replay | 2.0.1 `seqNo` at or below the last one is `stale`. Older status is ignored. |
| Offline transactions | A late or offline `StopTransaction` / `TransactionEvent Ended` for an **interrupted** session completes it at the CSMS meter values (`recovered`, audited). Pricing uses the tariff version fixed at session start. |
| Unmatched transactions | A local RFID start, a CSMS-side start, or a start Tropos never saw is held as `unmatched`. It is **never billed** automatically. An operator resolves it with a note (`payments.refund`, audited). |
| Energy reconciliation | When a session completes, the energy Tropos billed is compared with the CSMS transaction. A difference above max(10 Wh, 0.5 %) is flagged `energy_mismatch`. |
| Timeouts | Commands time out after 10 s (adapter). An open transaction silent for 6 h is flagged `stale` by the hourly job `csms.stale`, with an alert. |
| Message audit | Every frame is kept in `csms_messages` with the raw frame, normalised events and outcome. Updates are blocked by a trigger; retention is 395 days (proposed). Visible per charger at `GET /v1/chargers/{id}/messages`. |
| Commands | Tropos command ids travel in `callbackUrl`. The station's `Accepted`/`Rejected` settles the command once. `change_availability` is deliberately not mapped, because the target state must be explicit. |

## 4 · Local simulator environment

**Unit and API tests:**
```bash
npx vitest run services/core-api/test/csms.test.ts
```

**Manual run against a local API:**
```bash
export CSMS_INGEST_TOKEN_CITRINEOS=$(openssl rand -hex 24)
TROPOS_ENV=development PORT=8787 npm run dev -w @tropos/core-api &
node scripts/ocpp-sim.mjs --token $CSMS_INGEST_TOKEN_CITRINEOS --version 1.6 --scenario normal --id-tag <session ocpp_id_tag>
node scripts/ocpp-sim.mjs --token $CSMS_INGEST_TOKEN_CITRINEOS --version 2.0.1 --scenario offline
node scripts/ocpp-sim.mjs --token $CSMS_INGEST_TOKEN_CITRINEOS --scenario fault
node scripts/ocpp-sim.mjs --token $CSMS_INGEST_TOKEN_CITRINEOS --scenario unmatched
```

**With CitrineOS (staging, not yet done):**
1. Run CitrineOS from its own `docker-compose.yml` on a private network with Tropos.
2. Create one subscription per station (`onConnect`, `onClose`, `onMessage`, `sentMessage` all true) pointing at `http://api:8787/v1/csms/citrineos/frames/<token>`.
3. Connect an OCPP charger simulator to CitrineOS. Open-source examples are the CitrineOS operator UI test tools and EVerest's simulator; check their licences.
4. Set `CHARGING_ADAPTER=citrineos ALLOW_UNVERIFIED_CSMS=on CITRINEOS_BASE_URL=http://citrineos:8080 CSMS_CALLBACK_BASE_URL=http://api:8787`.

Estimated effort: 8–16 h, including fixes found on first contact.

## 5 · Hardware-in-the-loop (HIL) protocol: one physical charger, staging only

**Preconditions (all in writing):**
- REAP authorises the specific charger, location and test window. The charger is on a **test circuit**, not a public bay.
- The CSMS uses TLS with OCPP security profile 2 or higher. The charger has a unique basic-auth password, or a client certificate for profile 3.
- An electrician is on site. The emergency stop is accessible. The test vehicle or EV simulator load is under REAP control.

| Phase | Steps | Pass criteria |
|---|---|---|
| **0 · Read-only** (no commands) | Boot, heartbeat for 24 h, plug/unplug, status changes, a locally authorised RFID session | Every frame in `csms_messages` with outcome `applied`. Status and alarms match the charger display. The RFID session is `unmatched` and not billed. |
| **1 · Meter accuracy** | Three sessions of different lengths | Tropos energy equals the charger display within the reconciliation tolerance. No `energy_mismatch`. |
| **2 · Remote start/stop** | Only after written approval of phase 0–1 results: app start → plug-in → app stop | Session completes and prices once. Command callbacks settle. Audit trail complete. |
| **3 · Faults and connectivity** | Pull the network for 10 min mid-session, then reconnect. Trip a test fault if the charger supports it. | Session `interrupted` then `recovered` at charger meter values. Alarm raised and cleared. Nothing double-billed. |
| **4 · Commands** | Soft reset, unlock connector | Station responses recorded. Connector returns to available. |

**Abort criteria:**
- any unexpected energisation;
- a command not reflected on the charger;
- any billing difference;
- loss of audit records.

**Evidence:** export `csms_messages` and the session audit for the window and attach them to the test record (`docs/evidence/`).

**Estimated effort:** 2–3 days on site plus 1 day of fixes.
