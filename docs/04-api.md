> **Historical (Phase 1).** Kept as a record of decisions and evidence at the time; some statements are out of date. Current reference: [the generated API reference](handbook/reference/api.md) in the [developer handbook](handbook/README.md).

# 7 · API documentation

- Machine-readable spec: [api/openapi.yaml](api/openapi.yaml) (OpenAPI 3.1). `services/core-api/test/contract.test.ts` fails if the spec and the implemented routes differ.
- Typed client: `@tropos/api-client` (`createTroposClient({ baseUrl, getToken })`).
- Request schemas: `packages/shared/src/schemas.ts` (zod). Response DTOs: `packages/shared/src/api-types.ts`.

## Conventions

| Concern | Rule |
|---|---|
| Versioning | Path prefix `/v1`. Breaking changes need `/v2` or additive fields |
| Auth | `Authorization: Bearer <JWT>`. Dev: HS256 tokens from `/v1/auth/dev-login` (synthetic accounts only). Staging/prod: OIDC JWT verified against the IdP JWKS; `sub` maps to `users.auth_subject` |
| Errors | `{ error: { code, message, correlationId, details? } }`; codes `bad_request 400 · unauthenticated 401 · forbidden 403 · not_found 404 · conflict 409 · unprocessable 422 · rate_limited 429 · upstream_unavailable 503 · internal 500`. Resources in another tenant return **404** (their existence is not disclosed) |
| Tracing | `x-correlation-id` accepted or generated, echoed in the response, and stored on audit events |
| Idempotency | `idempotencyKey` is required on session start, charger commands, top-ups and refunds. The same key + same body replays the stored response; the same key + a different body → 409 |
| Limits | Body ≤ 64 KB; 300 req/min/IP general, 20/min/IP sign-in (in-memory: single instance only) |
| Money / time | Integer minor units + currency; ISO-8601 UTC |
| Readings | `DataPoint` with source/quality/freshness; `value: null` = unknown |

## Charging session lifecycle

```mermaid
stateDiagram-v2
  [*] --> requested
  requested --> authorising: RemoteStart accepted
  requested --> failed: rejected / timeout / declined
  authorising --> handshake: EV connected (Preparing)
  handshake --> charging: StartTransaction
  authorising --> failed
  handshake --> failed
  charging --> suspended
  suspended --> charging
  charging --> finishing: stop requested
  suspended --> finishing
  finishing --> completed: StopTransaction + priced + paid
  charging --> interrupted: comms lost / fault
  interrupted --> completed: reconciled
```

Commands: `submitted → accepted | rejected | timeout`, then `accepted → completed | failed | timeout`. **Success is never inferred**: the simulator confirms immediately, and a real adapter confirms only on a status notification.

## Sandbox accounts

All synthetic, all `@example.invalid`, dev auth only:

| Email | Role(s) | Tenant |
|---|---|---|
| driver.demo@ | driver | public (wallet EC$ 186.40, Kona with consented simulated telemetry, Leaf manual) |
| fleet.driver@ | driver + fleet_driver | public + GoG (assigned `veh_gog_001`, zero wallet) |
| fleet.manager@ | fleet_manager | GoG |
| operator@ | charge_operator | REAP |
| operator.green@ | charge_operator | Green Power |
| host@ | site_owner + energy_owner | Coral Cove (hosts REAP Grand Anse; PV + BESS) |
| ministry@ | gov_analyst | Ministry (aggregates only) |
| energy.manager@ | energy_manager | REAP, Coral Cove, Harbour Foods |
| facilities@ | energy_owner | Harbour Foods |
| technician@ | om_technician | Harbour Foods, narrowed to one site |
| admin@ | platform_admin | Tropos platform |

## Examples

```sh
TOKEN=$(curl -s -XPOST localhost:4000/v1/auth/dev-login -H 'content-type: application/json' \
  -d '{"email":"driver.demo@example.invalid"}' | jq -r .token)
curl -s -XPOST localhost:4000/v1/sessions -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d '{"siteId":"reap-grand-anse","connectorNo":1,"vehicleId":"veh_kona","idempotencyKey":"demo-0001"}'
```

`services/core-api/scripts/smoke.sh` runs the whole driver flow end to end.
