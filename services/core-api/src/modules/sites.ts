// Public charging-site directory (/v1/sites). Visibility is decided by row-level security: public sites are
// readable by everyone (including signed-out map users); restricted (fleet/depot) sites only by members of the
// owning organisation. Connector availability is derived with freshness: a connector whose charger has not
// reported within STALE_AFTER_S is shown as unknown, never as available (ADR-0008).
// `simulatorHeartbeat` keeps simulated chargers "alive" in demo/test; it never touches a real adapter.
import type { Hono } from 'hono';
import { freshness, money, STALE_AFTER_S, type ConnectorDto, type CurrencyCode, type SiteDto } from '@tropos/shared';
import type { Deps, Env } from './common';
import { iso, num, principal } from './common';
import type { Queryable } from '../db/db';
import { ctxFor } from '../auth/principal';
import { notFound } from '../http/errors';

type Row = Record<string, unknown>;

export async function loadSites(q: Queryable, now: Date, siteId?: string): Promise<SiteDto[]> {
  // RLS decides visibility: public sites for everyone, restricted ones for members.
  const sites = (await q.query<Row>(`SELECT s.*, te.timezone AS territory_timezone FROM sites s LEFT JOIN territories te ON te.code=s.territory ${siteId ? 'WHERE s.id=$1' : ''} ORDER BY s.id`, siteId ? [siteId] : [])).rows;
  if (!sites.length) return [];
  const ids = sites.map((s) => s.id as string);
  const chargers = (await q.query<Row>('SELECT * FROM chargers WHERE site_id = ANY($1) ORDER BY id', [ids])).rows;
  const conns = (await q.query<Row>('SELECT * FROM connectors WHERE charger_id = ANY($1) ORDER BY charger_id, connector_no', [chargers.map((c) => c.id)])).rows;
  const tariffs = (await q.query<Row>(
    `SELECT DISTINCT ON (site_id) * FROM tariff_versions WHERE site_id = ANY($1) AND effective_from <= $2 AND (effective_to IS NULL OR effective_to > $2)
     ORDER BY site_id, effective_from DESC`, [ids, now.toISOString()])).rows;
  return sites.map((s) => {
    const t = tariffs.find((x) => x.site_id === s.id);
    const priced = t && num(t.energy_price_minor_per_kwh) > 0;
    return {
      id: s.id as string, network: s.network as string, operatorTenantId: s.tenant_id as string,
      name: s.name as string, address: s.address as string, parish: s.parish as string,
      lat: num(s.lat), lng: num(s.lng), access: s.access as 'public', lifecycle: s.lifecycle as 'live',
      hours: s.hours as string, amenities: (s.amenities as string[]) ?? [], why: (s.why as string) ?? null, accessNote: (s.access_note as string) ?? null,
      priceDisplay: priced ? money(num(t!.energy_price_minor_per_kwh), t!.currency as CurrencyCode) : null,
      idleFeeDisplay: priced ? money(num(t!.idle_fee_minor_per_min), t!.currency as CurrencyCode) : null,
      tariff: t ? { id: t.id as string, currency: t.currency as CurrencyCode, energyPriceMinorPerKwh: num(t.energy_price_minor_per_kwh), idleFeeMinorPerMin: num(t.idle_fee_minor_per_min),
        idleGraceMin: num(t.idle_grace_min), sessionFeeMinor: num(t.session_fee_minor), taxRate: num(t.tax_rate) } : null,
      territory: (s.territory as string) ?? null, timeZone: (s.territory_timezone as string) ?? null,
      dataSource: s.data_source as 'reported',
      chargers: chargers.filter((c) => c.site_id === s.id).map((c) => ({
        id: c.id as string, ocppId: c.ocpp_id as string, protocol: c.protocol as string, lastSeenAt: iso(c.last_seen_at), lifecycle: (c.lifecycle as string) === 'live' ? 'live' : 'planned',
        connectors: conns.filter((k) => k.charger_id === c.id).map((k): ConnectorDto => {
          const observed = iso(k.status_observed_at);
          const fr = s.lifecycle === 'planned' ? 'unavailable' : freshness(iso(c.last_seen_at), STALE_AFTER_S.chargerStatus, now);
          return {
            connectorNo: num(k.connector_no), standard: k.standard as string, powerKw: num(k.power_kw), mode: k.mode as 'AC',
            // A stale heartbeat means we do not know the status — never report "available".
            status: fr === 'stale' && k.status === 'available' ? 'offline' : (k.status as ConnectorDto['status']),
            statusObservedAt: observed, freshness: fr, note: (k.note as string) ?? null,
          };
        }),
      })),
    };
  });
}

export function registerSites(app: Hono<Env>, deps: Deps) {
  app.get('/v1/sites', async (c) => {
    const data = await deps.db.tx(ctxFor(principal(c)), (q) => loadSites(q, deps.now()));
    return c.json({ data, simulated: deps.charging.simulated });
  });
  app.get('/v1/sites/:id', async (c) => {
    const [site] = await deps.db.tx(ctxFor(principal(c)), (q) => loadSites(q, deps.now(), c.req.param('id')));
    if (!site) throw notFound('site');
    return c.json(site);
  });
}

/** Simulator heartbeat: online simulated chargers report in. No-op for real adapters. */
export async function simulatorHeartbeat(deps: Deps) {
  if (!deps.charging.simulated) return;
  const now = deps.now().toISOString();
  await deps.db.sys(async (q) => {
    await q.query(`UPDATE chargers c SET last_seen_at=$1 WHERE adapter='sim.ocpp16' AND EXISTS
      (SELECT 1 FROM connectors k WHERE k.charger_id=c.id AND k.status NOT IN ('offline','planned'))`, [now]);
    await q.query(`UPDATE connectors SET status_observed_at=$1 WHERE status NOT IN ('offline','planned')`, [now]);
  });
}
