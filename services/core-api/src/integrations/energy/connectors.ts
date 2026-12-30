// Read-only vendor connectors (live data paths). Each connector only READS: there is no write or
// command method in this interface by design. Normalisation reuses the vendor adapters in vendors.ts,
// so simulated and live payloads go through exactly the same code.
//
// First connector: SolarEdge Monitoring API (site energy, 15-min). Implemented to SolarEdge's public
// API documentation; NOT yet verified against a live account — status stays "awaiting credentials"
// until REAP confirms the manufacturer and authorises a key (see docs/22-vendor-integrations.md).
import { adapter, type NormalisedInterval } from './vendors';
import { createHuaweiClient, HuaweiError, localDayStart, normaliseHourly, qualityCheckQuarter } from './huawei';

export type ConnectorErrorKind = 'auth' | 'rate_limited' | 'unavailable' | 'bad_payload' | 'not_found';
export class ConnectorError extends Error {
  constructor(public kind: ConnectorErrorKind, message: string) { super(message); }
}

export interface ReadOnlyConnector {
  key: string;
  vendor: string;
  /** Vendor quota per credential per day (we stay below it). */
  dailyQuota: number;
  /** Longest window one request may cover at 15-min resolution. */
  maxWindowDays: number;
  /** pending_official_spec: built to unconfirmed vendor material — cannot be enabled live until confirmed. */
  verification: 'implemented_to_public_docs' | 'pending_official_spec' | 'verified_live';
  fetchWindow(input: { sourceRef: string; from: Date; to: Date; credential: string; tzOffsetH: number; baseUrl: string }, fetchImpl: typeof fetch): Promise<unknown>;
  /** What the vendor says is not believed without a look: a value that is impossible for ctx.capacityKwp (the site's DC capacity) or below zero is `suspect` and
   *  has no value; the raw answer is kept. ctx.timeZone turns local times into instants, also over a change of the clocks. */
  normalise(payload: unknown, tzOffsetH: number, ctx?: { capacityKwp: number | null; timeZone?: string }): NormalisedInterval[];
}

const localDate = (d: Date, tz: number) => new Date(d.getTime() + tz * 3_600_000).toISOString().slice(0, 10);

/** Map an HTTP failure to a kind, never echoing the URL (it carries the API key for SolarEdge). */
function failure(status: number, vendor: string): ConnectorError {
  if (status === 401 || status === 403) return new ConnectorError('auth', `${vendor}: credential rejected (${status})`);
  if (status === 429) return new ConnectorError('rate_limited', `${vendor}: rate limited (429)`);
  if (status === 404) return new ConnectorError('not_found', `${vendor}: source not found (404)`);
  return new ConnectorError('unavailable', `${vendor}: HTTP ${status}`);
}

export const solarEdge: ReadOnlyConnector = {
  key: 'solaredge.monitoring',
  vendor: 'SolarEdge',
  dailyQuota: 250, // documented limit is 300/day per account and per site; keep headroom
  maxWindowDays: 28, // quarter-hour energy is limited to about one month per request
  verification: 'implemented_to_public_docs',
  async fetchWindow({ sourceRef, from, to, credential, tzOffsetH, baseUrl }, fetchImpl) {
    if (!/^\d{1,12}$/.test(sourceRef)) throw new ConnectorError('bad_payload', 'SolarEdge: site id must be numeric');
    const u = new URL(`/site/${sourceRef}/energy`, baseUrl);
    u.searchParams.set('timeUnit', 'QUARTER_OF_AN_HOUR');
    u.searchParams.set('startDate', localDate(from, tzOffsetH));
    u.searchParams.set('endDate', localDate(to, tzOffsetH));
    u.searchParams.set('api_key', credential);
    let r: Response;
    try { r = await fetchImpl(u, { method: 'GET', headers: { accept: 'application/json' }, signal: AbortSignal.timeout(15_000) }); }
    catch { throw new ConnectorError('unavailable', 'SolarEdge: network error or timeout'); }
    if (!r.ok) throw failure(r.status, 'SolarEdge');
    try { return await r.json(); } catch { throw new ConnectorError('bad_payload', 'SolarEdge: response is not JSON'); }
  },
  normalise(payload, tzOffsetH, ctx) {
    try {
      return adapter('solaredge.monitoring')!.normalise(payload, { tzOffsetH, timeZone: ctx?.timeZone })
        .map((r) => { const quality = qualityCheckQuarter(r.generationKwh, ctx?.capacityKwp ?? null); return { ...r, quality, generationKwh: quality === 'good' ? r.generationKwh : null }; });
    }
    catch (e) { throw new ConnectorError('bad_payload', (e as Error).message); }
  },
};

/**
 * Huawei FusionSolar northbound (read-only). Credential secret holds "userName:systemCode".
 * One plant-day of hourly KPIs per poll (the interface allows one call per minute per interface).
 */
export const huaweiFusionSolar: ReadOnlyConnector = {
  key: 'huawei.fusionsolar',
  vendor: 'Huawei FusionSolar',
  dailyQuota: 24, // cited daily budget: Roundup(plants/100) + 24 per northbound user
  maxWindowDays: 1,
  verification: 'pending_official_spec',
  async fetchWindow({ sourceRef, from, credential, tzOffsetH, baseUrl }, fetchImpl) {
    const i = credential.indexOf(':');
    if (i < 1) throw new ConnectorError('auth', 'Huawei: credential must be "userName:systemCode"');
    const client = createHuaweiClient({ baseUrl, userName: credential.slice(0, i), systemCode: credential.slice(i + 1), fetch: fetchImpl });
    try {
      return await client.plantHourly([sourceRef], localDayStart(from.getTime(), tzOffsetH));
    } catch (e) {
      if (e instanceof HuaweiError) throw new ConnectorError(e.kind === 'auth' ? 'auth' : e.kind === 'rate_limited' ? 'rate_limited' : e.kind === 'bad_payload' ? 'bad_payload' : 'unavailable', e.message);
      throw e;
    } finally { await client.logout(); }
  },
  normalise(payload, _tz, ctx) {
    try { return normaliseHourly(payload, ctx?.capacityKwp ?? null); } // with its derivation: an hour divided by Tropos is stored as calculated, never as reported
    catch (e) { throw new ConnectorError('bad_payload', (e as Error).message); }
  },
};

export const CONNECTORS: readonly ReadOnlyConnector[] = [solarEdge, huaweiFusionSolar];
export const connector = (key: string) => CONNECTORS.find((c) => c.key === key);
