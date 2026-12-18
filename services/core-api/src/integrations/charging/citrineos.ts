// CitrineOS (LF Energy, Apache-2.0) outbound adapter: Tropos → CitrineOS message API → charger.
//
// Built to the CitrineOS source, not to assumptions: citrineos-core @ 4fd7599 (2026-10-21).
//   • Message routes: POST /ocpp/{1.6|2.0.1}/{eventGroup}/{lowerCamelAction}?identifier=<stationId>&tenantId=<n>&callbackUrl=<url>
//     (packages/base/src/interfaces/api/endpoints/abstract-message-endpoint-api.ts, message-querystring.ts)
//   • Event groups: evdriver (Remote/RequestStart|Stop, UnlockConnector), configuration (Reset, ChangeAvailability)
//   • Response: IMessageConfirmation[] = [{ success, payload? }] — dispatch only; the station's answer is POSTed to
//     callbackUrl later (callback-url-notifier.ts), authenticated only by an optional OIDC bearer token.
// Request bodies follow the OCPP 1.6 / 2.0.1 schemas (CitrineOS generated types).
//
// Verification status: implemented_to_source. NOT run against a CitrineOS instance or a physical charger.
// Disabled unless CHARGING_ADAPTER=citrineos and ALLOW_UNVERIFIED_CSMS=on (refused in production by config).
import type { CommandType } from '@tropos/shared';
import type { ChargerRef, ChargingAdapter, CommandResult } from './types';

export const CITRINEOS_SOURCE_REF = { repo: 'citrineos/citrineos-core', commit: '4fd7599b91c2fb6e6065e7c9b94be69880cced27', date: '2026-10-21', verification: 'implemented_to_source' } as const;

export interface CitrineOsOptions {
  baseUrl: string;                 // e.g. http://citrineos:8080 (private network)
  tenantId: number;                // CitrineOS tenant (DEFAULT_TENANT_ID is 1 in its source)
  callbackBase: string | null;     // Tropos public-internal base for callbacks, e.g. http://api:8787
  callbackToken: string | null;    // CSMS_INGEST_TOKEN_CITRINEOS (current)
  version: (ref: ChargerRef) => Promise<'1.6' | '2.0.1'>;
  csmsTransactionId: (sessionId: string) => Promise<string | null>;
  idTag: (sessionId: string) => Promise<string>;
  fetch?: typeof fetch;
  timeoutMs?: number;
}

/** 31-bit positive integer from a session id (OCPP 2.0.1 remoteStartId is an integer). */
export const remoteStartId = (sessionId: string) => { let h = 0; for (const ch of sessionId) h = (Math.imul(h, 31) + ch.charCodeAt(0)) | 0; return (h >>> 1) || 1; };

export function createCitrineOsAdapter(o: CitrineOsOptions): ChargingAdapter {
  const f = o.fetch ?? fetch;
  async function send(ver: '1.6' | '2.0.1', group: 'evdriver' | 'configuration', action: string, ref: ChargerRef, body: unknown, commandId?: string): Promise<CommandResult> {
    const q = new URLSearchParams({ identifier: ref.ocppId, tenantId: String(o.tenantId) });
    if (commandId && o.callbackBase && o.callbackToken) q.set('callbackUrl', `${o.callbackBase.replace(/\/$/, '')}/v1/csms/citrineos/callback/${o.callbackToken}?command=${commandId}`);
    const url = `${o.baseUrl.replace(/\/$/, '')}/ocpp/${ver}/${group}/${action}?${q}`;
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), o.timeoutMs ?? 10_000);
    try {
      const r = await f(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: ac.signal });
      if (!r.ok) return { state: 'rejected', detail: `CitrineOS HTTP ${r.status}` };
      const conf = (await r.json().catch(() => null)) as { success?: boolean; payload?: unknown }[] | null;
      const ok = Array.isArray(conf) && conf.length > 0 && conf.every((x) => x.success === true);
      return ok ? { state: 'accepted', detail: `dispatched via CitrineOS (${action}); awaiting station response`, awaitingStation: true }
        : { state: 'rejected', detail: `CitrineOS did not dispatch ${action}: ${JSON.stringify(conf?.[0]?.payload ?? null).slice(0, 200)}` };
    } catch (e) {
      return { state: 'timeout', detail: `CitrineOS unreachable: ${(e as Error).name === 'AbortError' ? 'timeout' : (e as Error).message}` };
    } finally { clearTimeout(timer); }
  }

  return {
    key: 'citrineos',
    simulated: false,
    async remoteStart(ref, sessionId) {
      const ver = await o.version(ref), idTag = await o.idTag(sessionId);
      return ver === '1.6'
        ? send(ver, 'evdriver', 'remoteStartTransaction', ref, { connectorId: ref.connectorNo, idTag })
        : send(ver, 'evdriver', 'requestStartTransaction', ref, { idToken: { idToken: idTag, type: 'Central' }, remoteStartId: remoteStartId(sessionId), evseId: ref.connectorNo });
    },
    async remoteStop(ref, sessionId) {
      const ver = await o.version(ref), tx = await o.csmsTransactionId(sessionId);
      if (!tx) return { state: 'rejected', detail: 'no CSMS transaction id known for this session yet' };
      if (ver === '1.6') {
        const n = Number(tx);
        if (!Number.isInteger(n)) return { state: 'rejected', detail: 'OCPP 1.6 transaction id is not an integer' };
        return send(ver, 'evdriver', 'remoteStopTransaction', ref, { transactionId: n });
      }
      return send(ver, 'evdriver', 'requestStopTransaction', ref, { transactionId: tx });
    },
    async command(ref, command: CommandType, opts) {
      const ver = await o.version(ref), id = opts?.commandId;
      switch (command) {
        case 'hard_reset': return send(ver, 'configuration', 'reset', ref, ver === '1.6' ? { type: 'Hard' } : { type: 'Immediate' }, id);
        case 'soft_reset': return send(ver, 'configuration', 'reset', ref, ver === '1.6' ? { type: 'Soft' } : { type: 'OnIdle' }, id);
        case 'unlock_connector': return send(ver, 'evdriver', 'unlockConnector', ref, ver === '1.6' ? { connectorId: ref.connectorNo } : { evseId: ref.connectorNo, connectorId: 1 }, id);
        default:
          // change_availability needs an explicit target state (Operative/Inoperative); Tropos's toggle semantics
          // are simulator-only. Not mapped until the operator UI asks for the target state.
          return { state: 'rejected', detail: `${command} is not mapped for CitrineOS; use the CSMS console` };
      }
    },
  };
}
