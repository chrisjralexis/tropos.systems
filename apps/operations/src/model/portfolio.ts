// The sites of one organisation (C.10.6, B33), from what Core reports and nothing else. A connector whose last word is old is not
// "available", one that is not installed yet is not "offline", and a site without a completed session has used no energy: that is a
// zero, while a report that could not be loaded is unknown.
export interface PortfolioConnector { status: string; freshness?: string }
export interface PortfolioSite { id: string; name: string; parish: string; access: string; lifecycle: string; chargers: { lifecycle: string; connectors: PortfolioConnector[] }[] }
export interface PortfolioReport { sites: { siteId: string; sessions: number; /** null: sessions, and none with both meter readings. */ energyKwh: number | null; missing?: { energy: number }; utilisation: number | null }[] }

export const SITE_STATES = ['OFFLINE', 'DEGRADED', 'NO CURRENT DATA', 'ONLINE', 'PLANNED', 'NO CHARGERS'] as const;
export type SiteState = (typeof SITE_STATES)[number];
export interface PortfolioRow {
  id: string; site: string; parish: string; dept: string; chargers: string; status: SiteState | string; why: string; free: number; connectors: number;
  energy: string; energyKwh: number | null; uptime: string; utilisation: number | null; sessions: number | null;
}
const n = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
const isPlanned = (k: PortfolioConnector) => k.status === 'planned';

/** The connectors that should work today. */
function working(site: PortfolioSite): PortfolioConnector[] {
  return site.lifecycle === 'live' ? site.chargers.filter((c) => c.lifecycle === 'live').flatMap((c) => c.connectors).filter((k) => !isPlanned(k)) : [];
}

export function siteState(site: PortfolioSite): { state: SiteState; why: string } {
  if (!site.chargers.some((c) => c.connectors.length)) return { state: 'NO CHARGERS', why: 'No charger is registered here' };
  const live = working(site);
  if (!live.length) return { state: 'PLANNED', why: 'Not in service yet' };
  const faulted = live.filter((k) => k.status === 'faulted').length, offline = live.filter((k) => k.status === 'offline').length;
  const silent = live.filter((k) => k.status !== 'faulted' && k.status !== 'offline' && k.freshness !== undefined && k.freshness !== 'live').length;
  const of = ` of ${n(live.length, 'connector')}`;
  const why = [faulted ? `${faulted} faulted` : '', offline ? `${offline} offline` : '', silent ? `${silent} without a recent report` : ''].filter(Boolean).join(', ');
  if (faulted + offline === live.length) return { state: 'OFFLINE', why: `${why}${of}` };
  if (faulted + offline) return { state: 'DEGRADED', why: `${why}${of}` };
  if (silent === live.length) return { state: 'NO CURRENT DATA', why: 'No connector has reported recently' };
  if (silent) return { state: 'DEGRADED', why: `${why}${of}` };
  return { state: 'ONLINE', why: `${n(live.length, 'connector')} in order` };
}

export function portfolioRows(sites: PortfolioSite[], report: PortfolioReport | null, words: { energy: (kwh: number | null) => string; percent: (x: number) => string }): PortfolioRow[] {
  return sites.map((x) => {
    const { state, why } = siteState(x), r = report?.sites.find((y) => y.siteId === x.id), live = working(x);
    const free = live.filter((k) => k.status === 'available' && (k.freshness === undefined || k.freshness === 'live')).length;
    return { id: x.id, site: x.name.replace(/^GoG · /, ''), parish: x.parish, dept: x.access === 'restricted' ? 'Fleet only' : 'Public + fleet', chargers: String(x.chargers.length), status: state, why, free, connectors: live.length,
      energyKwh: report ? (r ? r.energyKwh : 0) : null, energy: !report ? '—' : r ? words.energy(r.energyKwh) : 'No sessions', sessions: report ? r?.sessions ?? 0 : null,
      utilisation: r?.utilisation ?? null, uptime: r?.utilisation == null ? '—' : words.percent(r.utilisation) };
  });
}

/** Key figures. The use of the whole portfolio is not the mean of its sites, and Core does not report it: it is not shown. */
export function portfolioKpis(sites: PortfolioSite[], rows: PortfolioRow[], report: PortfolioReport | null) {
  const connectors = rows.reduce((a, r) => a + r.connectors, 0), chargers = sites.reduce((a, x) => a + x.chargers.length, 0);
  const sum = (f: (r: PortfolioReport['sites'][number]) => number) => Math.round((report?.sites ?? []).reduce((a, r) => a + f(r), 0)).toLocaleString('en-GB');
  // A session without a meter reading is not a session with 0 kWh: the figure says how many it does not contain.
  const silent = (report?.sites ?? []).reduce((a, r) => a + (r.missing?.energy ?? 0), 0), all = (report?.sites ?? []).reduce((a, r) => a + r.sessions, 0);
  const missing = 'the report of this month could not be loaded';
  return [
    { label: 'CHARGERS', value: String(chargers), note: `at ${n(sites.length, 'site')} in ${n(new Set(sites.map((x) => x.parish)).size, 'parish', 'parishes')}`, color: '#14151A' },
    { label: 'AVAILABLE NOW', value: connectors ? String(rows.reduce((a, r) => a + r.free, 0)) : '—', note: connectors ? `of ${n(connectors, 'connector')} in service` : 'no connector is in service', color: '#14151A' },
    { label: 'SESSIONS MTD', value: report ? sum((r) => r.sessions) : '—', note: report ? 'completed and priced' : missing, color: '#14151A' },
    { label: 'ENERGY MTD', value: report && !(all > 0 && silent === all) ? sum((r) => r.energyKwh ?? 0) : '—', note: !report ? missing : silent ? `kWh · without ${n(silent, 'session')} that ha${silent === 1 ? 's' : 've'} no meter reading` : 'kWh · completed sessions', color: '#14151A' },
  ];
}

/** What a person has to look at, the worst first. A planned site and one without chargers wait for nobody. */
export function portfolioAlerts(rows: PortfolioRow[]): { title: string; body: string; dot: string; tag: string }[] {
  const of: Record<string, { tag: string; dot: string; says: string }> = {
    OFFLINE: { tag: 'OFFLINE', dot: '#C13B2E', says: 'no charger can be used' }, FAULTED: { tag: 'FAULT', dot: '#C13B2E', says: 'a charger is faulted' },
    DEGRADED: { tag: 'WATCH', dot: '#B4700A', says: 'part of the chargers can be used' }, 'NO CURRENT DATA': { tag: 'STALE', dot: '#B4700A', says: 'the state is not known' } };
  const rank = Object.keys(of);
  return rows.filter((r) => of[r.status]).sort((a, b) => rank.indexOf(a.status) - rank.indexOf(b.status) || a.site.localeCompare(b.site))
    .map((r) => ({ title: `${r.site}: ${of[r.status]!.says}`, body: [r.why, r.parish].filter(Boolean).join(' · '), dot: of[r.status]!.dot, tag: of[r.status]!.tag }));
}
