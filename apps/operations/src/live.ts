// Tropos Operations ↔ Tropos Core.
//
// The ported design logic (OpsApp) still owns layout, interaction state and the
// screens that are not yet backed by the API. For connected screens, applyLive()
// rebuilds the design's lists from persisted Core records in exactly the shape the
// template renders, and wires actions to real API calls (audited server-side).
//
// Connected (sandbox data): operator overview, chargers + commands, sessions,
// disputes (refund/decline), support inbox (replies), tariffs (versioned publish),
// revenue; fleet overview, vehicles, readiness (assignments), cost analytics;
// portfolio, departments (budgets), users & access; national overview; site
// performance (host statement); organisations, system health, audit log; fleet
// driver's vehicle; energy flow. Others remain design samples and say so.
import type { ReactNode } from 'react';
import { ageLabel, isFinished, caseAmount, caseRef, caseSla, disputeCounts, disputedMinor, evidenceText, queueOrder, refundAmountMinor, refundDecision, slaStyle, supportCasesOf, supportChannel, supportState, supportStateStyle, type SupportCase } from './model/cases';
import { endOfList } from '@tropos/shared';
import { consolePeriods, lastDayOf } from './model/periods';
import { tenantForRole } from './model/roles';
import { amount, mainCurrency, symbolOf as sym } from './model/money';
import { energyFlow, energyTiles, lastDay, type HourBucket } from './model/energy-flow';
/** Outside production the link is on the screen. In production it is only sent, so the administrator has to know when that did not happen (C.11B). */
const invited = (email: string, r: { token?: string; delivery?: string }) => r.token ? `Invitation created for ${email}.` : r.delivery === 'queued' ? `Invitation created. The link goes to ${email} by e-mail, if this installation sends e-mail, and is not shown here.` : `Invitation created, but NO message was sent to ${email}. Revoke it and invite again, or ask the operator.`;
export { rolesFor } from './model/roles';
import { beginBffSignIn, completeBffSignIn, createBffSessionHolder, createTroposClient, TroposApiError, type KeyValueStore, type OidcSettings } from '@tropos/api-client';

export type Role = 'fleet' | 'operator' | 'orgrole' | 'ministry' | 'host' | 'admin' | 'driver' | 'energy';

/** Development sign-in: each design role maps to a synthetic sandbox account. */
export const ROLE_ACCOUNTS: Record<Role, string> = {
  fleet: 'fleet.manager@example.invalid', operator: 'operator@example.invalid', orgrole: 'org.admin@example.invalid', ministry: 'ministry@example.invalid',
  host: 'host@example.invalid', admin: 'admin@example.invalid', driver: 'fleet.driver@example.invalid', energy: 'host@example.invalid',
};
export const CONNECTED_VIEWS = new Set(['op-overview', 'chargers', 'sessions', 'disputes', 'support', 'tariffs', 'revenue', 'fleet-overview', 'vehicles', 'readiness', 'costs',
  'portfolio', 'departments', 'access', 'national', 'host-site', 'admin', 'health', 'audit', 'driver', 'energy',
  'schedule', 'depot', 'fleet-access', 'notice', 'emissions', 'grid', 'approvals', 'incidents', 'integrations', 'territories', 'reconciliation', 'subscriptions', 'csms-review', 'public-chargers', 'privacy']);

import { ago, dayHm, getDisplayZone, hm, kwhS, monthToDate, orgKind, pct, setDisplayZone, sumMoney, zonedDayTime } from './model/format';
import { fleetAttention, fleetSummary, statusBoard } from './model/fleet';
import { portfolioKpis, portfolioRows } from './model/portfolio';
import { hostView, type HostSite } from './model/host';
import { noticeRetention, noticeStates } from './model/notice';
import { costWords, energyWords, perKmWords, together } from './model/fleet-cost';
import { amountByDay, sessionRow, todayTotals, type DailySessions, type OperatorSession } from './model/sessions';
import { parseTariffMinor, revenueSummary, type SiteRevenue } from './model/finance';
import { blank, partialNotice, track, type Availability } from './model/datasets';
import { chargerStatus, commandPhaseAfterError, commandSteps, commandText, fleetCounts, maxPowerKw, statusFamily, type OperatorCharger } from './model/chargers';
const API = (import.meta.env?.VITE_TROPOS_API_URL as string | undefined) ?? '/api';
const tokens = new Map<string, string>();
try { const raw = sessionStorage.getItem('tropos.ops.tokens'); if (raw) for (const [k, v] of Object.entries(JSON.parse(raw))) tokens.set(k, v as string); } catch { /* storage unavailable */ }
const saveTokens = () => { try { sessionStorage.setItem('tropos.ops.tokens', JSON.stringify(Object.fromEntries(tokens))); } catch { /* ignore */ } };

/** Tropos Core data for one role and organisation. `availability` says, per optional dataset, whether it loaded
 *  (model/datasets.ts): a dataset that failed is null in `data`, never an empty list. */
export interface Live { role: Role; email: string; me: any; tenantId: string | null; tenants: { id: string; name: string }[]; data: Record<string, any>; loadedAt: string;
  availability: Availability; energySites?: { id: string; name: string }[]; energySiteId?: string | null }

// ── Authentication ──────────────────────────────────────────────────────────
// Demo profile: each design role signs in as a synthetic sandbox account (dev sign-in).
// Staging/production: one real person signs in with the managed identity provider
// (authorization code + PKCE); the roles shown are exactly that person's memberships.
const webStore: KeyValueStore = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* ignore */ } },
};
export interface AuthInfo { profile: 'demo' | 'staging' | 'production'; mode: 'dev' | 'oidc'; oidc: OidcSettings | null; notice: string }
export let AUTH: AuthInfo = { profile: 'demo', mode: 'dev', oidc: null, notice: '' };
/** Tropos Core has said which deployment this is. Until then nothing of AUTH may be shown as a fact. */
export let authKnown = false;
// Staging/production: refresh token in an HttpOnly cookie (server.mjs /bff), access token in memory only.
const holder = createBffSessionHolder('');

/** Read /v1/meta; finish an OIDC redirect if we are on /auth/callback. Returns whether a person must sign in. */
/** A message to show once after an invitation was accepted during sign-in (C.7.5). */
export let welcome = '';
export async function initAuth(): Promise<{ signInRequired: boolean; error?: string }> {
  const meta: any = await createTroposClient({ baseUrl: API }).meta();
  const oidc = meta.authMode === 'oidc' && meta.auth?.issuer && meta.auth?.clientId
    ? { issuer: meta.auth.issuer, clientId: meta.auth.clientId, audience: meta.auth.audience, redirectUri: `${location.origin}/auth/callback` } : null;
  AUTH = { profile: meta.profile ?? 'demo', mode: meta.authMode, oidc, notice: meta.notice ?? '' };
  authKnown = true;
  if (AUTH.mode !== 'oidc') return { signInRequired: false };
  if (!oidc) return { signInRequired: true, error: 'Sign-in is not configured (OIDC_CLIENT_ID missing on the API).' };
  if (location.pathname === '/auth/callback') {
    try {
      // C.7.2: the web server exchanges the code and starts the session (the page's CSP never reaches the IdP).
      const r = await completeBffSignIn(location.href, webStore);
      holder.adopt(r.accessToken);
      // C.7.5: an organisation invitation accepted during this sign-in.
      if (r.invitation) { try { sessionStorage.removeItem('tropos.ops.invite'); } catch { /* */ } welcome = `Invitation accepted: you are now ${r.invitation.role?.replace(/_/g, ' ')}.`; }
    } catch (e) { history.replaceState(null, '', '/'); return { signInRequired: true, error: e instanceof Error ? e.message : 'Sign-in failed' }; }
    history.replaceState(null, '', '/');
  }
  return { signInRequired: !(await holder.accessToken()) };
}
export async function signIn() { if (AUTH.oidc) location.assign(await beginBffSignIn(webStore, { redirectUri: AUTH.oidc.redirectUri })); }
export async function signOut() {
  if (AUTH.mode === 'oidc') await holder.clear(); // revokes at Core and clears the cookie
  tokens.clear(); saveTokens();
}

export async function fetchCapabilities(): Promise<Record<string, { mode: string; label: string }> | null> {
  try { const r = await fetch(`${API}/v1/capabilities`); return r.ok ? ((await r.json()) as { capabilities: Record<string, { mode: string; label: string }> }).capabilities : null; } catch { return null; }
}

export function clientFor(email: string, tenant: string | null) {
  if (AUTH.mode === 'oidc') return createTroposClient({ baseUrl: API, getToken: () => holder.accessToken(), onUnauthorized: () => holder.refresh(), getTenant: () => tenant, timeoutMs: 15_000 });
  return createTroposClient({ baseUrl: API, getToken: () => tokens.get(email) ?? null, getTenant: () => tenant, timeoutMs: 15_000 });
}

async function token(email: string) {
  if (AUTH.mode === 'oidc') return;
  if (tokens.has(email)) return;
  const r = await createTroposClient({ baseUrl: API }).devLogin(email);
  tokens.set(email, r.token);
  saveTokens();
}

/** The sessions table lists the latest ones; one more is read to know whether there are others. */
const SESSIONS_LISTED = 60;

/** Load a role's data for one organisation. Core datasets (without which the screens mean nothing) must load or the
 *  whole load fails; optional ones are tracked: a failure is recorded in `availability` and left null. */
export async function loadLive(role: Role, tenantId: string | null = null, opts: { energySiteId?: string | null } = {}): Promise<Live> {
  const email = AUTH.mode === 'oidc' ? 'session' : ROLE_ACCOUNTS[role];
  await token(email);
  let c = clientFor(email, tenantId);
  let me: any;
  try { me = await c.me(); } catch (e) {
    if (e instanceof TroposApiError && e.status === 401 && AUTH.mode === 'oidc') throw e;
    if (e instanceof TroposApiError && e.status === 401) { tokens.delete(email); saveTokens(); await token(email); c = clientFor(email, tenantId); me = await c.me(); } else throw e;
  }
  const allMe = tenantId ? await clientFor(email, null).me() : me;
  const tenants = [...new Map(allMe.memberships.map((m: any) => [m.tenantId, { id: m.tenantId, name: m.tenantName }])).values()] as { id: string; name: string }[];
  // The header names one organisation even on first load. Fetch its scoped data,
  // not all of a multi-organisation member's data under that first organisation's name.
  // Platform administration intentionally remains global.
  if (!tenantId && role !== 'admin' && tenants[0]) {
    tenantId = tenantForRole(role, allMe.memberships);
    c = clientFor(email, tenantId);
    me = await c.me();
  }
  const d: Record<string, any> = {};
  const av: Availability = {};
  const settle = <T>(name: string, p: Promise<T>) => track(av, name, p);
  let energySites: { id: string; name: string }[] | undefined; let energySiteId: string | null | undefined;
  // Phase 6.6 (P-2): the display zone is the selected organisation's time zone (from /v1/me); Grenada by default.
  setDisplayZone(((me.memberships ?? []) as { tenantId: string; timezone?: string }[]).find((m) => m.tenantId === (tenantId ?? me.memberships[0]?.tenantId))?.timezone);
  // Local periods in the display zone (Phase 6.4 §6): at 21:00 on 31 March in Grenada the month is still March.
  const P = consolePeriods();
  const { monthStart } = P;
  if (role === 'operator') {
    const [chargers, sessions, daily, cases, disputes, tariffs, sites, report] = await Promise.all([
      c.request('GET', '/v1/chargers'), c.request('GET', `/v1/sessions?scope=tenant&limit=${SESSIONS_LISTED + 1}`), settle('daily', c.request('GET', '/v1/reports/sessions-daily')), settle('cases', c.supportCases()), settle('disputes', c.supportCases('disputes')),
      settle('tariffs', c.tariffs()), c.sites(), settle('report', c.operatorReport({ from: monthStart })),
    ]);
    // null = could not be loaded (shown as "—" and listed in the notice), never [] (which would read as "none").
    Object.assign(d, { chargers: chargers.data, sessions: sessions.data, daily, cases: cases?.data ?? null, disputes: disputes?.data ?? null, tariffs: tariffs?.data ?? null, sites: sites.data, report, casesMore: cases?.truncated, disputesMore: disputes?.truncated });
  }
  if (role === 'fleet') {
    const [ready, costs, costsMtd, daily] = await Promise.all([c.fleetReadiness(), c.fleetCosts(), c.fleetCosts({ from: monthStart }), settle('daily', c.request('GET', '/v1/reports/sessions-daily?side=payer'))]);
    Object.assign(d, { ready: ready.data, costs, costsMtd, daily });
    d.drivers = (await settle('drivers', c.request('GET', '/v1/fleet/drivers')))?.data ?? null;
    const [schedule, depots, matrix, plans] = await Promise.all([settle('schedule', c.request('GET', '/v1/fleet/schedule')), settle('depots', c.request('GET', '/v1/fleet/depots')), settle('matrix', c.request('GET', '/v1/access/matrix')),
      settle('plans', c.request('GET', '/v1/fleet/plans'))]);
    Object.assign(d, { schedule, depots: depots?.data ?? null, matrix, plans: plans?.data ?? null, plansMore: plans?.truncated });
  }
  if (role === 'orgrole') {
    const [deps, users, sites, invites, report] = await Promise.all([c.departments(), c.users(), c.sites(), settle('invitations', c.request('GET', '/v1/invitations')), settle('report', c.operatorReport({ from: monthStart }))]);
    Object.assign(d, { departments: deps.data, users: users.data, sites: sites.data.filter((s: any) => s.operatorTenantId === me.memberships[0]?.tenantId), invitations: invites?.data ?? null, invitationsMore: invites?.truncated, report });
  }
  if (role === 'ministry') {
    const [nat, sites] = await Promise.all([c.nationalReport({ from: P.yearStart }), c.sites()]);
    Object.assign(d, { national: nat, sites: sites.data });
    const periods: Record<string, string> = { m: monthStart, q3: P.quarterStart, y: P.yearStart, b: P.previousYearStart };
    // Phase 6.5: one availability entry PER PERIOD. A shared key let one period's success hide another's failure,
    // and the failed period then kept the design's sample figures on screen.
    const em = await Promise.all(Object.entries(periods).map(async ([k, from]) => [k, await settle(`emissions.${k}`, c.request('GET', `/v1/reports/emissions?from=${from}`))] as const));
    d.emissions = Object.fromEntries(em);
    d.emissionFrom = periods;
    d.grid = await settle('grid', c.request('GET', '/v1/reports/grid'));
  }
  if (role === 'host') {
    Object.assign(d, { statement: await c.hostStatement({ from: monthStart }) });
  }
  if (role === 'admin') {
    const [tenantsL, health, plans] = await Promise.all([c.tenants(), c.health(), settle('plans', c.request('GET', '/v1/plans'))]);
    Object.assign(d, { tenants: tenantsL.data, health, plans: plans?.data ?? null });
  }
  if (role === 'driver') {
    const [veh, sessions, privacy] = await Promise.all([c.vehicles(), c.sessions(), settle('privacy', c.request('GET', '/v1/me/privacy'))]);
    Object.assign(d, { vehicles: veh.data, sessions: sessions.data, privacy });
  }
  if (role === 'energy') {
    // The organisation's own energy sites (RLS-scoped), never a fixed demonstration site. The person picks one; the
    // first is the default. No site → nothing to show (not a sample).
    const list = await c.energySites();
    const sitesList: { id: string; name: string }[] = list.data.map((x) => ({ id: x.id, name: x.name }));
    energySites = sitesList;
    energySiteId = sitesList.some((x) => x.id === opts.energySiteId) ? opts.energySiteId! : sitesList[0]?.id ?? null;
    const site = energySiteId ? await settle('site', c.energySite(energySiteId, { bucket: 'hour', from: new Date(Date.now() - 86_400_000).toISOString().slice(0, 10) })) : null;
    const rec = energySiteId ? await settle('rec', c.recommendations(energySiteId)) : null;
    Object.assign(d, { site, rec });
  }
  return { role, email, me, tenantId, tenants, data: d, loadedAt: new Date().toISOString(), availability: av, energySites, energySiteId };
}

// ── helpers ────────────────────────────────────────────────────────────────
const ST = {
  ready: ['#E6F4F0', '#0E8F6E', '#0A6E55'], charging: ['#EEF1FE', '#2B54D8', '#2B54D8'], waiting: ['#F1F0EC', '#9A9DA8', '#5F6270'],
  attention: ['#FDF6E7', '#B4700A', '#7A4E06'], offline: ['#FDF1EF', '#C13B2E', '#8E2B20'],
} as const;

/** Values the template binds to in addition to the design's own. */
export interface LiveExtras {
  /** The design prototype (?mode=demo), not live data. */ isPrototype: boolean; isDemo: boolean; roleVisible: (r: string) => boolean; roleCount: number; signOut: () => void;
  bannerTitle: string; bannerText: string; dataNotice: string; dataNoticeBg: string; sampleNotice: string;
  /** Organisations this account may look at, the chosen one, and how to choose. */ tenants?: { id: string; name: string }[]; tenantId?: string; pickOrg?: (id: string) => void;
  /** Shown instead of the content while a role or an organisation is read, or when that failed. */ pending?: ReactNode; /** Role and view: what makes it another screen. */ screenKey?: string;
  tariffLive: boolean; tariffDraft: string; setTariffDraft: (e: any) => void; publishTariff: () => void;
}

export interface Helpers {
  s: any; cur: string;
  money: (xcd: number, dp?: number) => string;
  setState: (patch: any) => void;
  toast: (msg: string, tone?: string) => void;
  reload: (opts?: { energySiteId?: string }) => void;
  client: ReturnType<typeof clientFor>;
  apiError: (e: unknown) => string;
}

/** What the readiness view always receives, whatever the monitoring settings of the fleet are. */
const ALWAYS_COLLECTED = [
  { label: 'Battery, charging and readiness', note: 'The operational data this view exists for. Read from the telematics provider or the carmaker.', dot: '#0E8F6E' },
  { label: 'Odometer and energy use', note: 'Used for cost per kilometre. Aggregated per vehicle, not per trip.', dot: '#0E8F6E' },
];
/** Tiles of the prototype that Tropos Core has no figure for, and that no one needs to be told about (C.10.3C). What a
 *  ministry or a site owner would expect to find stays visible as "—" with the reason. */
const NOT_HELD = ['UTILISATION', 'SPEND MTD', 'UPTIME 30D', 'CO₂ AVOIDED', 'REFUND RATE', 'MEDIAN RESOLUTION'];
const held = (tiles: any[]) => tiles.filter((k) => !(k.value === '—' && NOT_HELD.includes(k.label)));
/** A total is not shown when the records are in different currencies (never "0"). */
/** Replace design fixtures with Core data for connected views. Returns the patched values. */
/** Core counts cases open longer than a day. That is not a breach of a service level: none is set (C.10.1). */
const OVER_24H = { label: 'OPEN OVER 24 H', note: 'no response time is set' };
/** The spend of a department and what is missing from it (Stage 5.1). Without a note every session has a price in the department's currency. */
function departmentWords(x: any): { spend: string; known: boolean; note: string | null } {
  const gaps = [x.unpricedSessions ? `${x.unpricedSessions} without a price` : '', x.otherCurrencySessions ? `${x.otherCurrencySessions} in another currency` : ''].filter(Boolean).join(', ');
  if (!gaps) return { spend: amount(x.spend), known: false, note: null };
  return { spend: amount(x.spend ?? x.knownSpend), known: !!(x.spend ?? x.knownSpend), note: `Incomplete: of ${x.sessions ?? '—'} sessions, ${gaps}.${x.overBudget ? ' Already over the budget.' : ' Whether it is within the budget is not known.'}` };
}

/** What each readiness figure counts here; the prototype's notes described a 09:00 window and a deferral plan. */
const READY_NOTE: Record<string, string> = { 'IN THIS WINDOW': 'vehicles with a departure set', 'READY TO GO': 'at or above the charge needed', CHARGING: 'session in progress', 'WAITING BY PLAN': 'not plugged in, can still reach the charge needed', 'ACTION REQUIRED': 'will miss a departure, or needs another driver', 'STALE TELEMETRY': 'last reading is old' };

export function applyLive(out: any, live: Live, h: Helpers): any {
  const d = live.data;
  const { s, money } = h;
  const o: any = { ...out };
  // The currency most of the role's records carry (model/money.ts); a record in another currency keeps its own label.
  const code = mainCurrency([...(d.report?.sites ?? []).map((r: any) => r.gross), ...(d.sessions ?? []).map((x: any) => x.gross), ...((d.daily?.days ?? []) as DailySessions['days']).flatMap((x) => x.amounts.map((a) => a.gross)), ...(d.tariffs ?? []).map((t: any) => t.currency), d.costsMtd?.totals?.cost,
    ...(d.departments ?? []).map((x: any) => x.budget), ...(d.statement?.sites ?? []).map((x: any) => x.currency)]);
  const cur = sym(code);
  o.currency = cur;
  // Phase 6.6: the account button and menu show the person actually signed in, never the design sample.
  const u = live.me?.user as { displayName?: string; email?: string } | undefined;
  const nm = (u?.displayName || u?.email || 'Signed-in user').trim();
  o.userName = nm; o.userEmail = u?.email ?? '';
  o.userInitials = nm.split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
  const fail = (e: unknown) => h.toast(h.apiError(e), 'warn');
  // Unavailable is not empty (model/datasets.ts): say which, and never leave design samples in place.
  const unavailable = (k: string) => live.availability?.[k] != null && live.availability[k]!.state !== 'current';
  const why = (k: string, label: string) => (unavailable(k) ? `${label} could not be loaded — not zero` : `no ${label} for this organisation`);
  const cannot = (label: string) => () => h.toast(`${label} is not available from Tropos Core right now; nothing was changed.`, 'warn');
  o.org = live.tenants.find((t) => t.id === (live.tenantId ?? live.tenants[0]?.id))?.name ?? out.org;
  o.dataNotice = AUTH.profile === 'demo' ? `Sandbox · Tropos Core · synthetic data · signed in as ${live.me.user.displayName}`
    : `${AUTH.profile === 'staging' ? 'Staging (closed beta) · chargers, payments and vendor data are simulated' : 'Tropos Core'} · signed in as ${live.me.user.displayName}`;
  if (getDisplayZone() !== 'America/Grenada') o.dataNotice += ` · times in ${getDisplayZone()}`;
  // Datasets that could not be loaded are named, so a "—" is never read as zero (model/datasets.ts).
  const partial = partialNotice(live.availability ?? {});
  if (partial) o.dataNotice += ` · ${partial}`;

  // ── Operator ──
  if (live.role === 'operator') {
    // Typed view models (model/sessions.ts, model/chargers.ts; Phase 6.1 §10).
    const chargers = d.chargers as OperatorCharger[];
    const sessions = d.sessions as OperatorSession[];
    o.supportCommitments = null; // none is recorded or enforced; the prototype's response times were shown to operators (C.10.1)
    const daily = d.daily as DailySessions | null; // null: could not be loaded, which is not zero
    const fc = fleetCounts(chargers), td = daily && todayTotals(daily), today = daily?.days.at(-1), many = (n: number) => `${n} session${n === 1 ? '' : 's'}`;
    const mtd = sumMoney((d.report?.sites ?? []).map((r: any) => r.gross));
    o.opKpis = [
      { label: 'CHARGERS ONLINE', value: String(fc.online), note: `of ${fc.live} in service${fc.planned ? ` · ${fc.planned} planned, not counted` : ''}`, color: '#14151A' },
      { label: 'CHARGERS OFFLINE', value: String(fc.offline), note: `${fc.faulted} with a faulted connector`, color: fc.offline ? '#C13B2E' : '#14151A' },
      { label: 'ACTIVE SESSIONS', value: daily ? String(daily.now.active) : '—', note: daily ? `across ${daily.now.activeSites} site${daily.now.activeSites === 1 ? '' : 's'}` : why('daily', 'session totals'), color: '#2B54D8' },
      { label: 'ENERGY TODAY', value: td ? kwhS(td.energyKwh) : '—', note: td ? `${td.count} completed session${td.count === 1 ? '' : 's'}${today?.missingEnergy ? `, ${today.missingEnergy} without a meter reading` : ''}` : why('daily', 'session totals'), color: '#14151A' },
      { label: 'REVENUE TODAY', value: !td ? '—' : td.revenue.total == null ? (td.count ? '—' : cur + ' ' + money(0)) : sym(td.revenue.currency ?? cur) + ' ' + money(td.revenue.total),
        note: !td ? why('daily', 'session totals') : td.revenue.mixed ? 'sessions in different currencies: not added together' : today?.unpriced ? `gross, VAT-inclusive · ${many(today.unpriced)} without a price not in it` : 'gross, VAT-inclusive', color: '#14151A' },
      { label: 'REVENUE MTD', value: mtd.total == null ? '—' : sym(mtd.currency ?? cur) + ' ' + money(mtd.total), note: mtd.mixed ? 'sites report different currencies: not added together' : mtd.missing ? `gross, VAT-inclusive · excludes ${mtd.missing} site(s) without one amount: several currencies, or no session with a price` : 'gross, VAT-inclusive', color: '#14151A' },
      { label: 'UTILISATION', value: pct(fc.utilisation), note: '30-day average', color: '#14151A' },
    ].slice(0, out.opKpis.length);
    const faulted = chargers.filter((c) => c.connectors.some((k) => k.status === 'faulted'));
    const offline = chargers.filter((c) => c.lifecycle === 'live' && c.freshness !== 'live' && chargerStatus(c) !== 'planned');
    o.opAlerts = [
      ...faulted.map((c) => ({ title: `${c.ocppId} has a faulted connector`, body: `${c.siteName} · ${c.connectors.filter((k: any) => k.status === 'faulted').map((k: any) => k.note ?? `connector ${k.connectorNo}`).join('; ')}`, dot: '#C13B2E', tag: 'FAULT' })),
      ...offline.map((c) => ({ title: c.lastSeenAt ? `${c.ocppId} no heartbeat for ${ago(c.lastSeenAt)}` : `${c.ocppId} has never reported`, body: `${c.siteName} · last message ${dayHm(c.lastSeenAt)}`, dot: '#C13B2E', tag: 'OFFLINE' })),
      ...(d.disputes == null ? [{ title: 'Billing disputes could not be loaded', body: 'Open disputes are unknown, not zero. Retry before relying on this list.', dot: '#B4700A', tag: 'UNKNOWN' }] : []),
      ...((d.disputes ?? []) as any[]).filter((x) => x.state !== 'resolved').sort((a, b) => b.ageHours - a.ageHours).map((x) => ({ title: `Billing dispute open ${Math.round(x.ageHours)} h${x.siteName ? ' · ' + x.siteName : ''}`, body: x.description, dot: '#B4700A', tag: 'DISPUTE' })),
    ]; // the full list: the view shortens it and says so (C.10.1; it used to be cut to four and called "4 items")
    // One currency per chart; sessions billed in another currency are not converted or added (counted separately).
    // C.9.6.1: the overview chart uses the real day keys and values (labelled axis), never invented dates.
    o.revSeries = daily && { ...amountByDay(daily, code), currency: cur };

    o.chargers = chargers.map((c) => {
      const conn = c.connectors;
      const status = chargerStatus(c);
      const k = ST[statusFamily(status) === 'ready' ? 'ready' : statusFamily(status)];
      const hb = ({ live: ['#E6F4F0', '#0A6E55'], stale: ['#FDF6E7', '#7A4E06'], unavailable: ['#F3F1EC', '#5F6270'] } as Record<string, string[]>)[c.freshness] ?? ['#F3F1EC', '#5F6270'];
      const maxKw = maxPowerKw(c);
      return {
        id: c.ocppId, chargerId: c.id, site: c.siteName, hw: [c.vendor, c.model].filter(Boolean).join(' ') || '—', power: maxKw == null ? '—' : `${maxKw} kW`,
        connectors: conn.map((x) => `${x.standard} ${x.status === 'inuse' ? 'in use' : x.status}`).join(' · '), util: pct(c.utilisation30d),
        status: status.toUpperCase(), stBg: k[0], stDot: k[1], stFg: k[2],
        hbState: String(c.freshness).toUpperCase(), hbBg: hb[0], hbFg: hb[1], lastSeen: c.lastSeenAt ? `${dayHm(c.lastSeenAt)} · ${ago(c.lastSeenAt)} ago` : 'never reported',
        open: () => h.setState({ modal: { protocol: c.protocol, id: c.ocppId, chargerId: c.id, site: c.siteName, status: status.toUpperCase(), heartbeat: ago(c.lastSeenAt), util: pct(c.utilisation30d), fresh: c.freshness, last: dayHm(c.lastSeenAt) }, confirm: null, sent: false, cmd: null }),
      };
    });
    // What the dialog says about a command comes from its phase and Core's own detail, never from an assumed reason.
    o.modalAbout = s.modal?.protocol ? ` · ${s.modal.protocol === 'sim' ? 'simulated charger' : s.modal.protocol}` : '';
    o.cmdSteps = s.cmd ? commandSteps(s.cmd.phase) : [];
    o.cmdText = s.cmd ? commandText(s.cmd.phase, s.modal?.id ?? 'The charger', s.cmd.detail) : '';
    // Remote start and stop belong to a charging session; this dialog never sent them and called that "rejected by the charger".
    o.askStart = null; o.askStop = null;
    // Command modal → real command lifecycle from the API (never inferred).
    o.confirmSend = async () => {
      const m = s.modal;
      if (!m || s.cmd) return;
      const act = s.confirm as string;
      if (act !== 'HARD RESET') return;
      h.setState({ cmd: { action: act, phase: 'submitted', at: hm(new Date().toISOString()) } });
      try {
        const r = await h.client.chargerCommand(m.chargerId, { command: 'hard_reset', reason: 'Operator console' });
        h.setState({ cmd: { action: act, phase: r.state, at: hm(r.updatedAt), detail: r.detail ?? '' } });
        h.toast(`${m.id}: ${r.state}${r.detail ? ' — ' + r.detail : ''}`, r.state === 'completed' ? 'ok' : 'warn');
        h.reload();
      } catch (e) {
        // A definite refusal is "rejected"; a timeout or server error is UNKNOWN and is never resent (model/chargers.ts).
        const r = commandPhaseAfterError(e);
        h.setState({ cmd: { action: act, phase: r.phase, at: hm(new Date().toISOString()), detail: r.phase === 'rejected' ? h.apiError(e) : '' } });
        h.toast(`${m.id}: ${r.note} ${h.apiError(e)}`, 'warn');
      }
    };

    const SHOWN = SESSIONS_LISTED;
    o.sessionsNote = sessions.length > SHOWN ? `The ${SHOWN} latest sessions are listed. The file you export contains the same rows.` : sessions.length ? `${sessions.length} session${sessions.length === 1 ? '' : 's'}.` : 'No charging session is recorded for your sites yet.';
    o.opSessions = sessions.slice(0, SHOWN).map((x) => {
      const r = sessionRow(x, money);
      const k = r.tone === 'ok' ? ST.ready : r.tone === 'bad' ? ST.offline : ST.waiting;
      // A cost in another currency than the console's says so (never shown as if it were the console currency).
      return { id: r.id, driver: r.driver, charger: r.charger, start: r.start, dur: r.dur, kwh: r.kwh, cost: r.currency && r.currency !== code ? `${sym(r.currency)} ${r.cost}` : r.cost,
        rawCost: x.gross && x.gross.currency === code ? x.gross.amountMinor / 100 : 0, payment: r.payment, pBg: k[0], pDot: k[1], pFg: k[2] };
    });

    // Disputes: real cases; refund/decline via the decision API (outbox-backed refunds).
    const cases = d.disputes == null ? null : queueOrder(d.disputes as SupportCase[]);
    o.caseQueueTitle = 'UNDECIDED FIRST · OLDEST ON TOP';
    if (cases && cases.length) {
      const selIx = Math.max(0, cases.findIndex((x) => x.id === s.casePickLive)); // by id: the order changes when a case is decided
      o.cases = cases.map((x, i) => { const sla = caseSla(x); const [sb, sf] = slaStyle(sla); const active = i === selIx; return {
        id: caseRef(x.id, 'CS'), driver: x.reporter, site: x.siteName ?? '—', tx: x.receiptNumber ?? '—', reason: x.description, amountLabel: caseAmount(x, disputedMinor(x)),
        age: ageLabel(x.ageHours), sla, slaBg: sb, slaFg: sf,
        pick: () => h.setState({ casePickLive: x.id, refundKind: null, declineReason: '' }), pressed: active ? 'true' : 'false', bg: active ? '#F1F3FE' : '#fff', border: active ? '1px solid #2B54D8' : '1px solid #E4E2DD' }; });
      const sel = cases[selIx]!;
      const selSla = caseSla(sel);
      const evidence = evidenceText(sel);
      o.sel = { ...out.sel, id: o.cases[selIx].id, driver: sel.reporter, site: sel.siteName ?? '—', tx: sel.receiptNumber ?? '—', reason: sel.description, claim: sel.description, kwh: sel.evidence?.energyKwh?.toFixed(1) ?? '—',
        amountLabel: caseAmount(sel, sel.paidMinor), partialLabel: caseAmount(sel, disputedMinor(sel)), disputedLabel: caseAmount(sel, disputedMinor(sel)), evidence, sla: selSla };
      o.refundAmount = caseAmount(sel, refundAmountMinor(s.refundKind, sel));
      o.refundWarning = s.refundKind === 'decline'
        ? 'The driver sees your reason in Tropos Driver. The decision and your user id are written to the audit log.'
        : 'Sandbox: the refund goes through the payment outbox to the simulated provider (wallet refunds credit the driver\u2019s wallet). Your user id is written to the audit log.';
      o.caseClosed = !!sel.decision;
      o.refundDone = !!sel.decision || sel.state === 'waiting';
      o.refundDoneText = sel.decision === 'refund' ? 'Refund recorded · processed through the payment outbox · written to the audit log' : sel.decision === 'decline' ? 'Decline recorded · the driver sees your reason' : 'Driver asked for more detail · waiting on them';
      o.commitRefund = async () => {
        const kind = s.refundKind;
        h.setState({ busy: 'refund' });
        try {
          await h.client.decideCase(sel.id, refundDecision(kind, sel, s.declineReason || ''));
          h.toast(kind === 'decline' ? `${o.cases[selIx].id} declined; the driver sees your reason.` : `Refund recorded on ${o.cases[selIx].id}.`);
          h.setState({ busy: '', refundKind: null, declineReason: '' }); h.reload();
        } catch (e) { h.setState({ busy: '' }); fail(e); }
      };
      o.askDriver = async () => {
        if (sel.decision) { h.toast(`${o.cases[selIx].id} is already decided.`, 'info'); return; }
        try { await h.client.replyCase(sel.id, { body: 'Could you share a photo of the vehicle display or the time you unplugged?', state: 'waiting' }); h.toast('Driver asked for more detail.'); h.reload(); } catch (e) { fail(e); }
      };
      const n = disputeCounts(cases);
      o.casesMore = endOfList({ truncated: d.disputesMore }, cases.length, n.open);
      const monthRefunds = d.report?.refunds as { amount: { amountMinor: number; currency: string } }[] | null | undefined;
      const refundedMtd = monthRefunds == null ? { refunds: null, refundsCurrency: null, refundsMixed: false } : revenueSummary([], monthRefunds.map((r) => ({ refunded: r.amount })));
      o.disputeKpis = held(out.disputeKpis.map((k: any) => k.label === 'OPEN CASES' ? { ...k, value: `${n.open}${d.disputesMore && n.open === cases.length ? '+' : ''}`, note: `${n.waiting} awaiting the driver` }
        : k.label === 'REFUNDED MTD' ? { ...k, value: refundedMtd.refunds == null ? '—' : sym(refundedMtd.refundsCurrency ?? cur) + ' ' + money(refundedMtd.refunds, 2), note: refundedMtd.refundsMixed ? 'refunds in different currencies: not added together' : 'decided this month and processed' }
        : k.label === 'BREACHING SLA' ? { ...k, ...OVER_24H, value: String(n.breaching) }
        : { ...k, value: '—', note: 'not yet calculated from records' }));
    } else {
      // No disputes, or disputes unavailable: an empty list and a neutral panel, never the design's sample cases.
      const note = why('disputes', 'billing disputes');
      o.cases = [];
      o.sel = { ...out.sel, id: '—', driver: '—', site: '—', tx: '—', reason: cases ? 'No billing disputes.' : 'Billing disputes could not be loaded. Open disputes are unknown, not zero.', claim: '—', kwh: '—', amountLabel: '—', partialLabel: '—', evidence: '—', sla: '—' };
      o.caseClosed = true; o.refundDone = false;
      o.commitRefund = cannot('Billing disputes'); o.askDriver = cannot('Billing disputes');
      // Without cases the counts are 0; a rate or a median of nothing is unknown, not 0 (C.10.1).
      o.disputeKpis = held(out.disputeKpis.map((k: any) => ({ ...k, value: cases && (k.label === 'OPEN CASES' || k.label === 'BREACHING SLA') ? '0' : '—', note, ...(k.label === 'BREACHING SLA' ? OVER_24H : {}) })));
    }

    // Support inbox (non-billing cases) + replies.
    // The prototype's one-click replies stored only the button's label. A reply is written in the case panel (C.10.3C).
    o.replies = [];
    const sup = supportCasesOf(d.cases as SupportCase[] | null);
    if (sup && sup.length) {
      const pick = sup.find((x) => x.id === s.supportPickLive) ?? sup[0]!;
      o.supportRows = sup.map((x) => { const [bg, fg] = supportStateStyle(x.state); const on = x.id === pick.id; return {
        id: caseRef(x.id, 'SP'), channel: supportChannel(x.channel), who: x.reporter, subject: x.description,
        session: x.receiptNumber ?? '—', owner: x.assigneeName ?? (x.assigneeUserId ? 'Assigned' : 'Unassigned'), age: ageLabel(x.ageHours), state: supportState(x.state), bg, fg,
        pick: () => h.setState({ supportPickLive: x.id }), pressed: on ? 'true' : 'false', rowBg: on ? '#F7F9FF' : 'transparent' }; });
      const waiting = sup.filter((x) => !isFinished(x)).length;
      o.supportHeading = `${waiting}${d.casesMore && waiting === sup.length ? ' or more' : ''} open · from Tropos Core`;
      o.supportMore = endOfList({ truncated: d.casesMore }, sup.length, waiting);
      // C.6.1: assignment, history and resolution for the picked case (self-loading panel; Core enforces every rule).
      o.casePanel = { client: h.client, toast: h.toast, reload: h.reload, caseId: pick.id, caseRef: caseRef(pick.id, 'SP'), state: pick.state, assigneeUserId: pick.assigneeUserId ?? null, reporter: pick.reporter, channel: supportChannel(pick.channel), receipt: pick.receiptNumber };
    } else {
      o.supportRows = [];
      o.supportHeading = sup ? 'No support cases · from Tropos Core' : 'Support cases could not be loaded — outstanding cases are unknown, not zero';
    }

    // Tariffs: sites of the organisation in scope (never a fixed operator or site id), current version + history.
    const scopeTenant = live.tenantId ?? live.tenants[0]?.id;
    const tSites = (d.sites as any[]).filter((x) => x.operatorTenantId === scopeTenant);
    const tSiteId: string | undefined = tSites.some((x) => x.id === s.tariffSite) ? s.tariffSite : tSites[0]?.id;
    const cur0 = d.tariffs == null || !tSiteId ? undefined : (d.tariffs as any[]).find((t) => t.siteId === tSiteId && t.current);
    if (cur0) {
      o.tariffLive = true;
      const tc = sym(cur0.currency ?? code);
      o.tariffCurrency = tc;
      o.tariffRows = [
        { label: 'Energy', note: 'Per kWh delivered · VAT-inclusive', value: `${tc} ${money(cur0.energyPriceMinorPerKwh / 100, 2)}` },
        { label: 'Connection fee', note: 'Once per session', value: cur0.sessionFeeMinor ? `${tc} ${money(cur0.sessionFeeMinor / 100, 2)}` : '—' },
        { label: 'Idle fee', note: `Per minute after ${cur0.idleGraceMin} min grace`, value: cur0.idleFeeMinorPerMin ? `${tc} ${money(cur0.idleFeeMinorPerMin / 100, 2)}` : '—' },
        { label: 'VAT', note: 'From the configuration of the site’s territory — confirm with an accountant', value: `${Math.round(cur0.taxRate * 100)}%` },
        { label: 'Version', note: `Effective ${dayHm(cur0.effectiveFrom)}`, value: cur0.id.replace(/^trf_/, '') },
      ];
      o.tariffAssign = tSites.slice(0, 12).map((site) => { const t = (d.tariffs as any[]).find((x) => x.siteId === site.id && x.current); return { scope: site.name, detail: `${(d.tariffs as any[]).filter((x) => x.siteId === site.id).length} version(s) · ${site.lifecycle}`, rate: t ? `${sym(t.currency ?? code)} ${money(t.energyPriceMinorPerKwh / 100, 2)}/kWh` : 'no tariff', pick: () => h.setState({ tariffSite: site.id }) }; });
      o.tariffExample = `Version history is kept: sessions are priced by the version in force when they started. Publishing never edits an existing version.`;
      o.tariffSiteName = tSites.find((x) => x.id === tSiteId)?.name ?? tSiteId;
      o.tariffDraft = s.tariffDraft ?? String((cur0.energyPriceMinorPerKwh / 100).toFixed(2));
      o.setTariffDraft = (e: any) => h.setState({ tariffDraft: e.target.value });
      o.publishTariff = async () => {
        const v = parseTariffMinor(String(o.tariffDraft));
        if (v == null) { h.toast(`Enter a price between 0.00 and 10.00 ${o.tariffCurrency ?? 'EC$'}/kWh, using at most two decimal places.`, 'warn'); return; }
        if (v === cur0.energyPriceMinorPerKwh) { h.toast('That is the price already in force. Change it before publishing a new version.', 'info'); return; }
        try { await h.client.publishTariff(tSiteId!, { energyPriceMinorPerKwh: v, idleFeeMinorPerMin: cur0.idleFeeMinorPerMin, idleGraceMin: cur0.idleGraceMin, sessionFeeMinor: cur0.sessionFeeMinor, reason: 'Published from Tropos Operations' });
          h.toast(`New tariff version published for ${o.tariffSiteName}. Drivers see it immediately.`); h.setState({ tariffDraft: undefined }); h.reload(); } catch (e) { fail(e); }
      };
    } else {
      // Tariffs unavailable, no site in scope, or no tariff published yet: say which; never the design's sample prices.
      o.tariffLive = true; o.tariffCurrency = cur;
      o.tariffSiteName = tSiteId ? tSites.find((x) => x.id === tSiteId)?.name ?? tSiteId : 'No charging site in this organisation';
      o.tariffRows = [{ label: 'Tariff', note: d.tariffs == null ? 'Tariffs could not be loaded from Tropos Core' : tSiteId ? 'No tariff published for this site yet' : 'Nothing to price', value: '—' }];
      o.tariffAssign = d.tariffs == null ? [] : tSites.slice(0, 12).map((site) => ({ scope: site.name, detail: `${(d.tariffs as any[]).filter((x) => x.siteId === site.id).length} version(s) · ${site.lifecycle}`, rate: 'no tariff', pick: () => h.setState({ tariffSite: site.id }) }));
      // C.9.0 (C9-OPS-01): the first tariff of a site can be published here too (previously a dead end pointing at the API).
      // Only the energy price is set; idle and connection fees start at none (Core's defaults) and stay visible in the history.
      if (d.tariffs != null && tSiteId) {
        o.tariffExample = 'No tariff yet. Enter the energy price per kWh and publish the first version. Idle and connection fees start at none; each later change is a new version.';
        o.tariffDraft = s.tariffDraft ?? '';
        o.setTariffDraft = (e: any) => h.setState({ tariffDraft: e.target.value });
        o.publishTariff = async () => {
          const v = parseTariffMinor(String(o.tariffDraft));
          if (v == null) { h.toast(`Enter a price between 0.00 and 10.00 ${o.tariffCurrency ?? 'EC$'}/kWh, using at most two decimal places.`, 'warn'); return; }
          try { await h.client.publishTariff(tSiteId, { energyPriceMinorPerKwh: v, reason: 'First tariff published from Tropos Operations' });
            h.toast(`First tariff version published for ${o.tariffSiteName}. Drivers see it immediately.`); h.setState({ tariffDraft: undefined }); h.reload(); } catch (e) { fail(e); }
        };
      } else {
        o.tariffExample = 'Tariffs are unknown until Tropos Core answers; nothing can be published.';
        o.tariffDraft = ''; o.setTariffDraft = () => {};
        o.publishTariff = cannot('Tariff publishing');
      }
    }

    // Revenue: from priced sessions (no invented costs).
    // Typed finance view model (model/finance.ts, Phase 6.2): never across currencies; VAT-inclusive refunds are not
    // subtracted from the ex-VAT net (the previous "net after refunds" mixed the two).
    // An unavailable revenue report or payments list is not zero revenue: every line shows "—" (model/datasets.ts).
    // C.10.1: refunds come from the same report and the same period as the revenue they are set against.
    const refunded = d.report?.refunds as { amount: { amountMinor: number; currency: string } }[] | null | undefined;
    const revenueKnown = d.report != null && refunded != null;
    const R = revenueSummary((d.report?.sites ?? []) as SiteRevenue[], (refunded ?? []).map((r) => ({ refunded: r.amount })));
    const complete = R.complete && revenueKnown;
    const gross = R.gross ?? 0, net = R.net ?? 0, tax = R.tax ?? 0;
    const m = (v: number) => (complete ? money(v) : '—');
    const kwh = R.energyKwh;
    const L = (label: string, note: string, value: string, strong = false, color = '#C9C6BE') => ({ label, note, value, color, font: strong ? '600 14px Archivo,sans-serif' : '500 13.5px Archivo,sans-serif', valueFont: (strong ? '600 15px' : '500 14px') + " 'JetBrains Mono',monospace", valueColor: strong ? '#14151A' : '#5F6270' });
    // Reporting period of the data on screen (month to date), never a fixed month.
    o.periodLabel = d.report?.period?.from ? monthToDate(String(d.report.period.from).slice(0, 10)) : 'Month to date';
    o.waterfall = [
      L('Gross charging revenue', complete ? `${kwhS(kwh)} delivered · month to date${R.sessionsWithoutPrice ? ` · without ${R.sessionsWithoutPrice} session${R.sessionsWithoutPrice === 1 ? '' : 's'} that ha${R.sessionsWithoutPrice === 1 ? 's' : 've'} no price` : ''}` : 'Not totalled: sites report different currencies or a site has no single-currency amount', m(gross), true, '#174C4F'),
      L('VAT collected', 'Payable to the tax authority', complete ? '−' + m(tax) : '—'),
      L('Net charging revenue (ex-VAT)', 'Calculated from priced sessions, before refunds', m(net), true, '#E3E52C'),
      L('Refunds processed (VAT-inclusive)', !revenueKnown ? why('report', 'revenue report') : R.refundsMixed ? 'Refunds in different currencies: not added together' : 'Decided this month, also for earlier sessions; their VAT share is not recorded per refund', !revenueKnown || R.refunds == null ? '—' : (R.refunds ? '−' : '') + money(R.refunds)),
      L('Gross after refunds (VAT-inclusive)', 'Gross charging revenue less refunds, like for like', !revenueKnown || R.grossAfterRefunds == null ? '—' : money(R.grossAfterRefunds), true, '#174C4F'),
      L('Energy cost, card fees, host share', 'Not yet recorded in Tropos Core — add supplier and settlement data', '—'),
    ];
    o.refunds = !revenueKnown || R.refunds == null ? '—' : `${sym(R.refundsCurrency ?? cur)} ${money(R.refunds, 2)}`;
    // Sales are not a provider settlement-due balance. Core does not supply that
    // aggregate; never retain the design prototype's 8,240 under a live account.
    o.settlementsDue = '—';
  }

  // ── Fleet manager ──
  if (live.role === 'fleet') {
    const ready = d.ready as any[];
    const status = (r: any) => r.charging ? 'charging' : r.readiness === 'READY' ? 'ready' : r.readiness === 'ACTION REQUIRED' ? 'offline' : r.readiness === 'DATA STALE' ? 'attention' : 'waiting';
    const depots = [...new Set(ready.map((r) => r.depot).filter(Boolean))] as string[];
    const vAll = ready.map((r) => {
      const st = status(r); const k = ST[st];
      const soc = r.soc.value as number | null;
      return { name: `${r.make} ${r.model}`, reg: r.plate, driver: r.assignment?.driver ?? 'Unassigned', soc: soc ?? -1, socPct: soc == null ? '—' : soc + '%',
        socColor: soc == null ? '#5F6270' : soc < 30 ? '#C13B2E' : soc < 60 ? '#B4700A' : '#0E8F6E', status: st === 'offline' ? 'ACTION' : st.toUpperCase(), stBg: k[0], stDot: k[1], stFg: k[2],
        range: soc == null ? '—' : Math.round((soc / 100) * r.batteryKwh * 6), depot: r.depot ?? '—', departs: r.assignment?.departureAt ? hm(r.assignment.departureAt) : '—',
        priority: r.readiness === 'ACTION REQUIRED' ? 'HIGH' : r.readiness === 'DATA STALE' || r.readiness === 'NO DATA' ? 'MED' : 'LOW', prColor: r.readiness === 'ACTION REQUIRED' ? '#C13B2E' : '#5F6270' };
    });
    const depotSel = s.depotLive ?? 'all';
    const shown = vAll.filter((v) => (depotSel === 'all' || v.depot === depotSel) && (s.vFilter !== 'needs' || (v.soc >= 0 && v.soc < 60) || v.status === 'ACTION') && (s.vFilter !== 'priority' || v.priority === 'HIGH'));
    const chip = (on: boolean) => ({ bg: on ? '#101116' : '#fff', fg: on ? '#fff' : '#54576A', border: on ? '#101116' : '#D8D5CF', pressed: on ? 'true' : 'false' });
    o.vehicles = shown;
    o.vehChips = [
      { label: depotSel === 'all' ? 'All depots' : depotSel, pick: () => h.setState({ depotLive: ['all', ...depots][(['all', ...depots].indexOf(depotSel) + 1) % (depots.length + 1)] }), ...chip(depotSel !== 'all') },
      { label: 'Needs charge', pick: () => h.setState({ vFilter: s.vFilter === 'needs' ? 'all' : 'needs' }), ...chip(s.vFilter === 'needs') },
      { label: 'Priority', pick: () => h.setState({ vFilter: s.vFilter === 'priority' ? 'all' : 'priority' }), ...chip(s.vFilter === 'priority') },
    ];
    o.vehCountLabel = `${shown.length === vAll.length ? 'SHOWING ' + vAll.length : shown.length + ' OF ' + vAll.length + ' SHOWN'} · ${vAll.length} IN FLEET`;
    o.vehNone = shown.length === 0;
    o.vehClear = () => h.setState({ vFilter: 'all', depotLive: 'all' });

    const counts = (st: string) => ready.filter((r) => status(r) === st).length;
    const mtd = costWords(d.costsMtd.totals), used = energyWords(d.costsMtd.totals), perKm = perKmWords(d.costsMtd.totals), KNOWN = 'KNOWN ';
    const fleetKpiLive: Record<string, { label?: string; value: string; note: string }> = {
      VEHICLES: { value: String(ready.length), note: `${depots.length} depots` },
      'CHARGING NOW': { value: String(counts('charging')), note: 'sessions in progress' },
      'READY TO DEPART': { value: String(counts('ready')), note: 'at or above required SoC' },
      'ACTION REQUIRED': { value: String(ready.filter((r) => r.readiness === 'ACTION REQUIRED').length), note: 'will miss a departure, or needs another driver' },
      // Core reports month-to-date fleet costs; the tiles are relabelled rather than showing a monthly figure as "today".
      'ENERGY TODAY': { label: `${used.known ? KNOWN : ''}ENERGY · MONTH`, value: used.value == null ? '—' : kwhS(used.value), note: used.note ?? 'month to date' },
      'COST TODAY': { label: `${mtd.known ? KNOWN : ''}COST · MONTH`, value: mtd.value, note: `month to date · ${mtd.note}` },
    };
    fleetKpiLive['COST / KM'] = { ...perKm, note: `month to date · ${perKm.note}` };
    o.fleetKpis = held(out.fleetKpis.map((k: any) => (fleetKpiLive[k.label] ? { ...k, ...fleetKpiLive[k.label] } : { ...k, value: '—', note: 'not yet calculated from records' })));
    // Status board and attention list: one rule for both (model/fleet.ts, C.10.1), so they cannot contradict each other.
    o.fleetBoard = statusBoard(ready);
    o.alerts = fleetAttention(ready);

    // Readiness: assignment edits go to the API (departure / required SoC).
    const fvIx = Math.min(s.fvIx ?? 0, ready.length - 1);
    const rawStatus = (r: any) => r.readiness === 'UNASSIGNED' ? 'WAITING' : r.readiness === 'NO DATA' ? 'OFFLINE' : r.readiness;
    const sty: any = { READY: ['#E6F4F0', '#0A6E55', '#0E8F6E'], CHARGING: ['#F1F3FE', '#2B54D8', '#2B54D8'], WAITING: ['#F2F0EB', '#54576A', '#9A9DA8'], 'DATA STALE': ['#FDF6E7', '#7A4E06', '#B4700A'], 'ACTION REQUIRED': ['#FDF1EF', '#8E2B20', '#C13B2E'], OFFLINE: ['#F2F0EB', '#54576A', '#9A9DA8'] };
    o.fleetVehicles = ready.map((r, i) => { const st = rawStatus(r); const k = sty[st]; const stale = r.freshness === 'stale'; return {
      id: r.plate, model: r.model, soc: r.soc.value == null ? '—' : r.soc.value + '%', range: r.soc.value == null ? '—' : Math.round((r.soc.value / 100) * r.batteryKwh * 6) + ' km', status: st,
      source: r.telematics === 'none' ? 'NO INTEGRATION' : 'SIM · OEM', age: r.soc.observedAt ? (stale ? `${ago(r.soc.observedAt)} ago` : `live · ${ago(r.soc.observedAt)}`) : 'no data',
      departs: r.assignment?.departureAt ? hm(r.assignment.departureAt) : '—', needs: r.assignment?.requiredSocPct != null ? r.assignment.requiredSocPct + '%' : '—',
      charger: r.charging ? `${r.charging.charger} · ${r.charging.powerKw ?? '—'} kW` : 'Not plugged in', readyBy: r.readiness,
      pick: () => h.setState({ fvIx: i, fvEdit: null }), pressed: i === fvIx ? 'true' : 'false', rowBg: i === fvIx ? '#F7F9FF' : 'transparent',
      socColor: r.soc.value == null ? '#5F6270' : r.soc.value < 25 ? '#C13B2E' : stale ? '#5F6270' : '#14151A', ageColor: stale || !r.soc.observedAt ? '#85631C' : '#5F6270',
      readyColor: r.readiness === 'ACTION REQUIRED' ? '#C13B2E' : r.readiness === 'READY' ? '#0A6E55' : '#54576A', stBg: k[0], stFg: k[1], stDot: k[2] }; });
    const fv = ready[fvIx];
    if (fv) {
      o.fv = { id: fv.plate, model: fv.model, depot: fv.depot, soc: fv.soc.value == null ? '—' : fv.soc.value + '%', needs: fv.assignment?.requiredSocPct != null ? fv.assignment.requiredSocPct + '%' : '—',
        power: fv.charging?.powerKw != null ? fv.charging.powerKw + ' kW' : '—', readyBy: fv.readiness, why: fv.reason, readyLight: fv.readiness === 'ACTION REQUIRED' ? '#E58A7D' : '#E3E52C' };
      const save = async (patch: { departureAt?: string; requiredSocPct?: number }) => {
        if (!fv.assignment) { h.toast(`${fv.plate} has no assigned driver. Choose one with "Change driver" first.`, 'warn'); return; }
        if (fv.assignment.driverActive === false) { h.toast(`${fv.assignment.driver} can no longer be given a vehicle. Choose another driver for ${fv.plate} with "Change driver" first.`, 'warn'); return; }
        try {
          await h.client.assign({ vehicleId: fv.id, userId: fv.assignment.userId, departureAt: patch.departureAt ?? fv.assignment.departureAt ?? undefined, requiredSocPct: patch.requiredSocPct ?? fv.assignment.requiredSocPct ?? undefined, note: fv.assignment.note ?? undefined });
          h.toast(`${fv.plate} updated. The driver sees the new requirement in Tropos Driver.`); h.setState({ fvEdit: null }); h.reload();
        } catch (e) { fail(e); }
      };
      // The people Core would accept: fleet drivers of the organisation whose account is active. A new driver takes over the departure and the charge.
      const people = d.drivers == null ? null : (d.drivers as any[]).filter((x) => !fv.tenantId || x.tenantId === fv.tenantId);
      const give = async (who: { id: string; displayName: string }) => {
        if (who.id === fv.assignment?.userId) { h.toast(`${fv.plate} is already assigned to ${who.displayName}.`, 'info'); return; }
        const departs = fv.assignment?.departureAt, ahead = departs && Date.parse(departs) > Date.now() ? departs : undefined;
        try {
          await h.client.assign({ vehicleId: fv.id, userId: who.id, departureAt: ahead, requiredSocPct: fv.assignment?.requiredSocPct ?? undefined, note: fv.assignment?.note ?? undefined });
          h.toast(`${fv.plate} assigned to ${who.displayName}. They see it in Tropos Driver.`); h.setState({ fvEdit: null }); h.reload();
        } catch (e) { fail(e); }
      };
      o.fvDriver = fv.assignment ? `${fv.assignment.driver}${fv.assignment.driverActive === false ? ' · can no longer drive' : ''}` : 'Nobody assigned';
      o.fvEditDriver = () => h.setState({ fvEdit: s.fvEdit === 'driver' ? null : 'driver' });
      o.fvDriverOpen = s.fvEdit === 'driver' ? 'true' : 'false';
      const nextAt = (t: string) => { let x = zonedDayTime(0, t); for (let i = 1; x <= Date.now(); i++) x = zonedDayTime(i, t); return new Date(x).toISOString(); }; // the depot's own clock
      const choice = (on: boolean) => ({ bg: on ? '#E3E52C' : 'transparent', fg: on ? '#174C4F' : '#F1F5F3', border: on ? '#E3E52C' : '#2A6467', pressed: on ? 'true' : 'false' });
      o.fvChoices = s.fvEdit === 'departs' ? ['05:30', '06:00', '06:30', '07:00', '07:30', '08:00', '09:00'].map((t) => ({ label: t, pick: () => save({ departureAt: nextAt(t) }), ...choice(hm(fv.assignment?.departureAt ?? null) === t) }))
        : s.fvEdit === 'needs' ? [50, 60, 70, 80, 90, 100].map((n) => ({ label: n + '%', pick: () => save({ requiredSocPct: n }), ...choice(fv.assignment?.requiredSocPct === n) }))
        : s.fvEdit === 'driver' ? (people ?? []).map((x) => ({ label: x.displayName, pick: () => give(x), ...choice(x.id === fv.assignment?.userId) })) : [];
      o.fvChoicesNote = s.fvEdit !== 'driver' ? null : people == null ? 'The list of drivers could not be loaded. Try again in a moment.' : !people.length ? 'No active fleet driver. An administrator of your organisation invites drivers and reactivates accounts under Users & access.' : null;
      o.fvEditTitle = s.fvEdit === 'driver' ? 'NEW DRIVER FOR ' + fv.plate : s.fvEdit === 'departs' ? 'NEW DEPARTURE TIME FOR ' + fv.plate : 'REQUIRED CHARGE AT DEPARTURE FOR ' + fv.plate;
      // C.9.0 (C9-OPS-02): this used to claim the plan was "recorded locally"; nothing was recorded anywhere.
      o.fvAccept = () => h.toast('Nothing was changed: automatic charging plans need the depot scheduler, which is not connected. The departure time and required charge you set are saved to Tropos Core.', 'info');
      o.fvPrioritise = () => h.toast('Priority changes need the depot scheduler (not connected yet). Departure and required charge are saved to Tropos Core.', 'info');
      o.fvPause = () => h.toast('Pausing a fleet session needs an operator command on the charger; it is not exposed to fleet managers yet.', 'info');
    }
    o.readyKpis = out.readyKpis.map((k: any) => ({ ...k, note: READY_NOTE[k.label] ?? k.note, value: String({ 'IN THIS WINDOW': ready.filter((r) => r.assignment?.departureAt).length, 'READY TO GO': ready.filter((r) => r.readiness === 'READY').length, CHARGING: ready.filter((r) => r.charging).length, 'WAITING BY PLAN': ready.filter((r) => r.readiness === 'WAITING').length, 'ACTION REQUIRED': ready.filter((r) => r.readiness === 'ACTION REQUIRED').length, 'STALE TELEMETRY': ready.filter((r) => r.freshness === 'stale').length }[k.label as 'CHARGING'] ?? k.value) }));
    const stale = ready.filter((r) => r.freshness === 'stale');
    o.staleBanner = stale.length ? `${stale.length} vehicle${stale.length === 1 ? ' has' : 's have'} not reported recently (${stale.map((r) => r.plate).join(', ')}). Their battery levels are the last known values, not current ones. Do not dispatch on these figures.` : null;
    o.readyTitle = 'All vehicles';
    o.readyScope = `${ready.length} vehicles · ${ready.filter((r) => r.soc.value == null).length} have no telematics integration and show no battery figure.`;

    // Costs
    // What is not known is said in words beside the figure (model/fleet-cost.ts). A vehicle whose cost is not known at all comes first: it cannot
    // be "the lowest" of the list.
    const knownOf = (r: any): number | null => (r.cost ?? r.knownCost)?.amountMinor ?? null;
    const rows = (d.costs.data as any[]).filter((r) => r.sessions > 0).sort((a, b) => (knownOf(b) ?? Infinity) === (knownOf(a) ?? Infinity) ? 0 : (knownOf(b) ?? Infinity) - (knownOf(a) ?? Infinity));
    const maxC = Math.max(1, ...rows.map((r) => knownOf(r) ?? 0));
    // Core's default period: the last 30 days. The heading said "this month" (C.10.1).
    o.costRowsTitle = `Cost by vehicle · last 30 days${rows.length > 10 ? ` · 10 of ${rows.length}, the highest first` : ''}`;
    const costRow = (r: any) => { const w = costWords(r), k = perKmWords(r); return { name: `${r.plate} · ${r.model}`, w: Math.round(((knownOf(r) ?? 0) / maxC) * 100) + '%', value: w.value, known: w.known, plain: w.note === 'every session has a price', note: w.note, perKm: k.value, sessions: String(r.sessions), unpriced: String(r.unpricedSessions ?? '—') }; };
    o.costRows = rows.slice(0, 10).map(costRow); o.costRowsAll = rows.map(costRow);
    const t = d.costsMtd.totals;
    o.costKpis = out.costKpis.map((k: any) => ({ ...k, ...({ 'ENERGY MTD': { label: `${used.known ? KNOWN : ''}ENERGY MTD`, value: used.value == null ? '—' : Math.round(used.value).toLocaleString('en-GB'), note: used.note ? `kWh · ${used.note}` : 'kWh' }, 'COST MTD': { label: `${mtd.known ? KNOWN : ''}COST MTD`, value: mtd.value, note: mtd.note }, 'COST / VEHICLE': { value: t.cost && ready.length ? amount({ ...t.cost, amountMinor: t.cost.amountMinor / ready.length }) : '—', note: t.cost ? `average over ${ready.length} vehicles` : `not calculated: ${mtd.note}` }, 'COST / KM': perKm } as any)[k.label] }));
  }

  // ── Organisation ──
  if (live.role === 'orgrole') {
    const deps = d.departments as any[];
    const maxS = Math.max(1, ...deps.map((x) => Math.max((x.spend ?? x.knownSpend)?.amountMinor ?? 0, x.budget.amountMinor)));
    o.departments = deps.map((x) => ({ name: x.name, ...departmentWords(x), budget: amount(x.budget), w: Math.round((((x.spend ?? x.knownSpend)?.amountMinor ?? 0) / maxS) * 100) + '%', budgetMark: Math.round((x.budget.amountMinor / maxS) * 100) + '%', c: x.overBudget ? '#C13B2E' : '#174C4F', kwh: (x.energyKwh ?? x.knownEnergyKwh) == null ? '—' : Math.round(x.energyKwh ?? x.knownEnergyKwh).toLocaleString('en-GB') + (x.energyKwh == null ? ' (known part)' : ''), vehicles: String(x.vehicles), perKm: '—' }));
    const users = d.users as any[];
    o.usersLastLabel = 'TWO-STEP SIGN-IN'; // the prototype's column said when a person was last active; Core does not say that (C.10.6)
    o.orgUsers = users.map((u) => ({ name: u.display_name, email: '', role: String(u.role).replace(/_/g, ' '), scope: u.site_ids ? `${u.site_ids.length} sites` : 'Whole organisation', spend: u.role === 'org_admin' ? 'TO BUDGET' : u.role === 'fleet_driver' ? 'FLEET ACCOUNT' : '—', last: u.mfa_enrolled ? 'Set up' : 'Not set up', pBg: u.role === 'org_admin' ? '#E7F0EE' : '#EEF1FE', pFg: u.role === 'org_admin' ? '#0E3336' : '#2B54D8' }));
    const sites = d.sites as any[];
    const rows = portfolioRows(sites, d.report ?? null, { energy: kwhS, percent: pct });
    o.portfolio = rows;
    o.portKpis = portfolioKpis(sites, rows, d.report ?? null);
  }

  // ── Ministry ──
  if (live.role === 'ministry') {
    const n = d.national;
    const sites = (d.sites as any[]);
    const byParish = new Map<string, any>((n.byParish as any[]).map((p) => [p.parish, p]));
    const parishes = [...new Set(sites.map((x) => x.parish))];
    o.parishes = parishes.map((name) => { const ss = sites.filter((x) => x.parish === name && x.lifecycle === 'live'); const conns = ss.reduce((a, x) => a + x.chargers.reduce((b: number, c: any) => b + c.connectors.length, 0), 0); const p = byParish.get(name);
      return { name, sites: ss.length, connectors: conns, evs: '—', perEv: '—', w: '0%', c: '#5F6270', label: 'NO EV DATA', sessionsLabel: !p ? '0' : p.suppressed ? 'withheld (privacy)' : String(p.sessions), energyLabel: !p ? '—' : p.suppressed ? 'withheld (privacy)' : kwhS(p.energyKwh), supFg: p?.suppressed ? '#5F6270' : '#14151A' }; });
    o.natNetworks = (n.byNetwork as any[]).map((x) => ({ name: x.network === 'reap' ? 'REAP Charge' : x.network === 'green' ? 'Green Power' : x.network === 'gog' ? 'Government of Grenada' : x.network, sessionsLabel: x.suppressed ? 'withheld (privacy)' : String(x.sessions), energyLabel: x.suppressed ? 'withheld (privacy)' : kwhS(x.energyKwh), supFg: x.suppressed ? '#5F6270' : '#14151A' }));
    o.ratioNote = 'EVs per parish are not available to Tropos (no vehicle-registry feed). The ratio test is shown as NO EV DATA rather than estimated.';
    o.natKpis = out.natKpis.map((k: any) => ({ ...k, ...(({ 'EVS REGISTERED': { value: String(n.adoption.tropoRegisteredEvs), note: 'on Tropos — not the national registry' }, 'PUBLIC SITES': { value: String(n.infrastructure.liveSites), note: `${n.infrastructure.connectors} connectors` }, 'ENERGY YTD': { value: n.utilisation.energyKwh == null ? '—' : kwhS(n.utilisation.energyKwh), note: n.utilisation.suppressed ? 'withheld: fewer than five sessions' : n.utilisation.energyNote ? n.utilisation.energyNote : `metered at Tropos charge points${n.utilisation.simulated ? ' (simulated chargers)' : ''}` }, 'CO₂ AVOIDED YTD': { value: n.emissions.avoidedKgCo2 == null ? '—' : (n.emissions.avoidedKgCo2 / 1000).toFixed(1) + ' t', note: n.emissions.emissionFactorId ? `estimated · factor ${n.emissions.emissionFactorId}${n.emissions.factorNote ? ', not confirmed: no verified reduction' : ''}` : 'no emission factor for this territory' },
      // C.10.1: a label not listed above has no figure. It used to keep the design's sample ("2 · St. George, St. Mark").
      'NETWORK UPTIME': { value: '—', note: 'not reported to Tropos by every network' }, 'PARISHES BELOW RATIO': { value: '—', note: 'needs vehicle numbers by parish (no registry feed)' } } as any)[k.label] ?? { value: '—', note: 'not yet calculated from records' }) }));
    o.natCoverageNote = `${parishes.length} parish${parishes.length === 1 ? '' : 'es or dependencies'} with sites known to Tropos · year to date`;
    o.natPeriodShort = 'YTD';
    // Neither has a data source: no vehicle registry feed, and the national report has no monthly figures.
    o.natTarget = null; o.natMonths = null;
  }

  // ── Site owner ──
  if (live.role === 'host') {
    const st = d.statement;
    const sites = st.sites as HostSite[];
    o.periodLabel = monthToDate(String(d.statement.period.from).slice(0, 10));
    // C.10.1: the statement's own sites and agreements (model/host.ts). The design's hotel, address, agreement status and
    // events (with a notice period that no agreement in Tropos contains) used to be shown to every site owner.
    const host = hostView(sites, { money, symbol: sym, fallbackSymbol: cur });
    Object.assign(o, { hostSiteName: sites[0]?.name ?? null, hostHeading: host.heading, hostSub: host.sub, hostBadge: null, hostEvents: null, hostSites: host.rows, hostKpis: host.kpis, hostShare: host.share });
    o.openStatement = async () => {
      try {
        const csv = await h.client.request<string>('GET', `/v1/reports/host-statement?format=csv&from=${String(st.period.from).slice(0, 10)}`);
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const a = document.createElement('a'); a.href = url; a.download = `host-statement-${String(st.period.from).slice(0, 7)}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
        h.setState({ statementAt: hm(new Date().toISOString()) }); h.toast('Statement exported from Tropos Core (audited).');
      } catch (e) { fail(e); }
    };
  }

  // ── Admin ──
  if (live.role === 'admin') {
    o.orgs = (d.tenants as any[]).map((t) => ({ name: t.name, type: orgKind(t.kind), market: t.territory === 'GD' ? 'Grenada' : t.territory, sites: String(t.chargingSites ?? 0), chargers: String(t.chargers ?? 0), energy: String(t.energySites ?? 0), members: String(t.members ?? 0), access: t.kind === 'platform' ? 'ADMIN' : 'READ-ONLY', dot: '#174C4F', aBg: t.kind === 'platform' ? '#E7F0EE' : '#F2F0EB', aFg: t.kind === 'platform' ? '#0E3336' : '#54576A' }));
    const hl = d.health;
    const row = (name: string, ok: boolean, note: string) => ({ name, state: ok ? 'OPERATIONAL' : 'DEGRADED', note, bg: ok ? '#E6F4F0' : '#FDF6E7', fg: ok ? '#0A6E55' : '#7A4E06' });
    o.services = [
      row('Tropos API', true, 'Responding (this page loaded from it)'),
      row('Database', true, `${hl.database === 'pg' ? 'PostgreSQL' : 'Embedded PGlite (development)'}`),
      row('CPMS / OCPP', hl.chargers.online === hl.chargers.total, `${hl.chargers.online} of ${hl.chargers.total} chargers reporting${hl.chargers.planned ? ` · ${hl.chargers.planned} planned` : ''} · ${hl.simulation ? 'SIMULATED adapter' : 'live'}`),
      row('Energy telemetry', !!hl.energyLatestInterval, `Latest interval ${dayHm(hl.energyLatestInterval)}${AUTH.profile === 'production' ? '' : ' · synthetic'}`),
      ...(hl.integrations as any[]).map((i) => row(`Adapter · ${i.adapter}`, true, `${i.count} connection(s) · ${i.status}`)),
    ];
  }
  // The audit log reads its own pages from Core (views/AuditLog.tsx); the prototype's entries never stay.
  o.auditRows = []; o.auditCount = null; o.auditChips = [];

  // ── Energy flow (the organisation's selected energy site, last day, hourly) ──
  if (live.role === 'energy') {
    const site = d.site;
    o.energySites = live.energySites ?? [];
    o.energySiteId = live.energySiteId ?? null;
    o.energySiteName = live.energySites?.find((x) => x.id === live.energySiteId)?.name ?? 'No energy site in this organisation';
    o.pickEnergySite = (id: string) => { h.setState({ liveEnergySite: id }); h.reload({ energySiteId: id }); };
    const day = lastDay((site?.series ?? []) as HourBucket[]);
    if (day) {
      const tiles = energyTiles(day, site.dcKwp);
      o.energyTiles = out.energyTiles.map((k: any) => ({ ...k, color: '#F1F5F3', ...(tiles[k.label] ?? { value: '—', note: 'not recorded' }) }));
      o.energyFlow = energyFlow(day);
      o.energyFlowTitle = `ENERGY, 24 HOURS TO ${day.until} (SITE TIME)${day.hours < 24 ? ` · ${day.hours} OF 24 HOURS RECEIVED` : ''}`;
      o.energyLive = `LAST HOUR ${day.hourLabel} · ${AUTH.profile === 'production' ? 'SITE TIME' : 'SYNTHETIC'}`;
    } else blank(o, ['energyTiles', 'energyFlow'], why('site', 'energy data for the last day'), cannot('Energy flow'));
  }


  // ── Fleet: advisory charging schedule, depot, roles & data access ──
  if (live.role === 'fleet' && d.schedule) {
    const t0 = new Date(); t0.setUTCMinutes(0, 0, 0);
    const span = 12 * 3_600_000;
    const pctOf = (iso: string | null) => (iso ? Math.max(0, Math.min(100, ((Date.parse(iso) - t0.getTime()) / span) * 100)) : 0);
    o.hours = Array.from({ length: 12 }, (_, i) => hm(new Date(t0.getTime() + i * 3_600_000).toISOString()).slice(0, 2)); // the organisation's clock, as in the table
    const col: Record<string, [string, string]> = { 'OFF-PEAK': ['#174C4F', '#E3E52C'], 'PEAK REQUIRED': ['#85631C', '#fff'], 'WILL MISS': ['#C13B2E', '#fff'], 'PLAN ON STALE DATA': ['#666A77', '#fff'], READY: ['#0A6E55', '#fff'], 'NO DATA': ['#E4E2DD', '#54576A'] };
    o.schedule = (d.schedule.data as any[]).map((r) => {
      const [bg, fg] = col[r.status] ?? ['#2B54D8', '#fff'];
      const left = pctOf(r.start), right = pctOf(r.end);
      const hm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: getDisplayZone() }) : '—');
      return { vehicle: `${r.plate} · ${r.model}`, charger: `${r.depot ?? 'Depot'} · ${r.chargerKw} kW${r.kwSource.startsWith('assumed') ? ' (assumed)' : ''}`,
        // C.9.6.1: the table alternative states the window and departure in words, not only as bar positions.
        window: r.start ? `${hm(r.start)}–${hm(r.end)}` : '—', departure: hm(r.departureAt), status: r.status,
        left: left.toFixed(1) + '%', width: r.start ? Math.max(3, right - left).toFixed(1) + '%' : '0%', deadline: pctOf(r.departureAt).toFixed(1) + '%', color: bg,
        // Phase 6.6: with no charging window there is no bar behind the label, so the label takes the status colour (readable on the page) instead of white.
        textColor: r.start || bg === '#E4E2DD' ? fg : bg,
        label: r.status === 'NO DATA' ? 'NO DATA — no battery reading' : r.status === 'READY' ? 'Ready' : `${r.socPct} → ${r.requiredSocPct}% · ${r.status}${r.accepted ? ' · accepted' : ''}` };
    });
    // C.9.4.5 (B21): save the schedule as a versioned advisory plan that a person accepts or rejects.
    o.optLabel = 'Save as advisory plan';
    o.optBg = '#101116'; o.optFg = '#fff'; o.optBorder = '#101116';
    o.toggleOptimise = async () => {
      if (!(d.schedule.data as any[]).length) { h.toast('No vehicle has a departure set. Set departures on Vehicle readiness first.', 'info'); return; }
      try { const pl = await h.client.request<any>('POST', '/v1/fleet/plans', {}); h.toast(`Saved "${pl.title}" (version ${pl.version}) for ${pl.items.length} vehicle(s). It is a proposal until someone accepts it; Tropos does not control chargers.`); h.reload(); } catch (e) { fail(e); }
    };
    if (d.plans) {
      const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: getDisplayZone() }) : '—');
      const pill: Record<string, [string, string]> = { proposed: ['#FDF6E7', '#7A4E06'], accepted: ['#E6F4F0', '#0A6E55'], rejected: ['#FBEAE8', '#9B2C22'] };
      o.fleetPlans = (d.plans as any[]).map((pl) => ({
        id: pl.id, title: pl.title, version: `v${pl.version}`, status: String(pl.status).toUpperCase(), statusBg: (pill[pl.status] ?? ['#F2F0EB', '#54576A'])[0], statusFg: (pill[pl.status] ?? ['#F2F0EB', '#54576A'])[1],
        meta: `${pl.vehicles} vehicle(s) · saved ${when(pl.createdAt)} by ${pl.createdBy?.name ?? 'unknown'}${pl.decidedBy ? ` · ${pl.status} ${when(pl.decidedAt)} by ${pl.decidedBy.name ?? 'unknown'}` : ''}${pl.decisionNote ? ` · “${pl.decisionNote}”` : ''}`,
        canDecide: pl.status === 'proposed', canRevise: pl.status === 'proposed' || pl.status === 'accepted',
        accept: async () => { try { await h.client.request('POST', `/v1/fleet/plans/${pl.id}/decision`, { decision: 'accepted' }); h.toast('Plan accepted. Advisory only: drivers or depot staff start charging.'); h.reload(); } catch (e) { fail(e); } },
        reject: async () => { try { await h.client.request('POST', `/v1/fleet/plans/${pl.id}/decision`, { decision: 'rejected' }); h.toast('Plan rejected. It stays in the history.'); h.reload(); } catch (e) { fail(e); } },
        revise: async () => { try { const n = await h.client.request<any>('POST', `/v1/fleet/plans/${pl.id}/revise`, {}); h.toast(`Saved version ${n.version} from the current schedule; version ${pl.version} is kept in the history.`); h.reload(); } catch (e) { fail(e); } },
      }));
      o.planRequest = <T,>(path: string) => h.client.request<T>('GET', path);
      const plansEnd = endOfList({ truncated: d.plansMore }, d.plans.length, (d.plans as any[]).filter((x) => x.status === 'proposed').length);
      o.fleetPlansNote = 'Saved plans are advisory records: who proposed, who decided and when. Accepting a plan does not start, schedule or limit any charger.' + (plansEnd ? ` ${plansEnd}` : '');
    }
    o.manLabel = 'Charging is started manually';
    o.manBg = '#fff'; o.manFg = '#14151A'; o.manBorder = '#D8D5CF';
    o.toggleManual = () => h.toast('Automatic charger control is disabled in this build. Use the plan as guidance at the depot.', 'info');
    const rows = d.schedule.data as any[];
    o.schedTitle = `Advisory plan · next 12 hours · ${new Set(rows.map((r) => r.depot)).size} depot(s)`;
    o.schedSub = rows.length ? `${rows.filter((r) => r.status === 'OFF-PEAK' || r.status === 'READY').length} of ${rows.length} assigned vehicles meet departure off-peak · ${rows.filter((r) => r.status === 'NO DATA').length} without battery data · evening peak ${d.schedule.peakWindowLocal}` : 'No vehicle has a departure set. Set departures on Vehicle readiness.';
  } else if (live.role === 'fleet') blank(o, ['hours', 'schedule', 'manLabel', 'optLabel', 'toggleManual', 'toggleOptimise'], why('schedule', 'charging schedule'), cannot('Charging schedule'));
  if (live.role === 'fleet' && (d.depots as any[])?.length) {
    const dep = (d.depots as any[]).find((x) => x.id === s.depotPickLive) ?? (d.depots as any[]).find((x) => x.vehicles.length) ?? d.depots[0];
    o.depotChoices = (d.depots as any[]).length > 1 ? (d.depots as any[]).map((x) => ({ id: x.id, name: `${x.name} (${x.vehicles.length})`, on: x.id === dep.id, pick: () => h.setState({ depotPickLive: x.id }) })) : [];
    const sty = (v: any) => v.charging ? ['#2B54D8', '#EEF1FE', '#C8CFE9', '#22409F'] : v.readiness === 'READY' ? ['#0E8F6E', '#E6F4F0', '#B9DFD2', '#0A6E55'] : v.freshness !== 'live' ? ['#9A9DA8', '#F2F0EB', '#E4E2DD', '#54576A'] : ['#B4700A', '#FDF6E7', '#E8D9B0', '#7A4E06'];
    o.bays = (dep.vehicles as any[]).map((v) => { const [dot, bg, border, fg] = sty(v); return { id: v.plate, vehicle: v.model, detail: v.charging ? `${v.charging.powerKw ?? '—'} kW · ${v.socPct ?? '—'}%` : v.socPct == null ? 'No battery data' : `${v.socPct}% · ${String(v.readiness).toLowerCase()}`, dot, bg, border, fg }; });
    // This depot's vehicles, not the whole fleet: the fleet's total used to stand on every depot's page (C.10.3C).
    const plates = new Set((dep.vehicles as any[]).map((v) => v.plate)); const mine = ((d.costsMtd?.data ?? []) as any[]).filter((r) => plates.has(r.plate));
    const all = together(mine), spent = costWords(all), drawn = energyWords(all);
    o.depotCost = spent.value; o.depotCostNote = spent.known || spent.value === '—' ? spent.note : null;
    o.depotTitle = `${dep.name} · vehicles at this depot`;
    const dv = dep.vehicles as any[];
    o.depotEnergyLabel = `THESE VEHICLES, ${drawn.known ? 'KNOWN ' : ''}ENERGY MTD`; o.depotEnergy = drawn.value == null ? '—' : kwhS(drawn.value);
    o.depotCostLabel = `THESE VEHICLES, ${spent.known ? 'KNOWN ' : ''}COST MTD`;
    // What charges at this depot. A vehicle that charges somewhere else is said separately; without a recorded site the load is not known.
    o.depotAvailLabel = 'CHARGING HERE NOW'; o.depotAvail = `${dep.chargingNow ?? '—'} / ${dv.length}`;
    o.depotFaultsLabel = 'NO BATTERY DATA'; o.depotFaults = String(dv.filter((v) => v.socPct == null).length);
    o.depotLoad = dep.loadKw == null ? '—' : String(dep.loadKw);
    o.depotCap = dep.capacityKw == null ? 'kW · capacity not recorded' : `kW of ${dep.capacityKw} kW`;
    o.depotLoadW = dep.capacityKw && dep.loadKw != null ? Math.min(100, Math.round((dep.loadKw / dep.capacityKw) * 100)) + '%' : '0%';
    const away = dep.chargingElsewhere ? ` ${dep.chargingElsewhere} of these vehicles ${dep.chargingElsewhere === 1 ? 'is' : 'are'} charging at another site.` : '';
    o.depotHeadroom = dep.loadKw == null ? dep.loadNote : dep.capacityKw == null ? `Record the connection capacity to see headroom. No load cap is enforced; charging is manual.${away}` : `Headroom ${dep.headroomKw} kW · advisory only, not enforced.${away}`;
    o.dataNotice += ` · ${dep.name}: ${dep.capacityKw == null ? 'connection capacity not recorded' : dep.loadKw == null ? 'its charging site is not recorded' : `${dep.loadKw} of ${dep.capacityKw} kW in use`}`;
  } else if (live.role === 'fleet') { blank(o, ['bays', 'depotAvail', 'depotAvailLabel', 'depotCap', 'depotCost', 'depotCostLabel', 'depotEnergy', 'depotEnergyLabel', 'depotFaults', 'depotFaultsLabel', 'depotHeadroom', 'depotLoad', 'depotTitle'], why('depots', 'depots'), cannot('Depot')); o.depotLoadW = '0%'; }
  if (live.role === 'fleet' && d.matrix) {
    const glyph: Record<string, string> = { full: '●', own_or_aggregate: '◐', none: '○' };
    o.fleetRoleCols = (d.matrix.roles as any[]).map((r) => String(r.role).replace(/_/g, ' ').toUpperCase());
    o.fleetAccessRows = (d.matrix.rows as any[]).map((r) => ({ label: r.label, note: r.note, cells: (r.cells as string[]).map((x) => glyph[x] ?? '○') }));
    // What the readiness view shows, from the same settings as "Roles & data access", never a fixed "off for this fleet".
    const mon = Object.fromEntries((d.matrix.monitoring as any[]).map((m) => [m.key, m]));
    o.scopeNotes = [...ALWAYS_COLLECTED, ...(['location', 'behaviour'] as const).filter((k) => mon[k]).map((k) => ({ label: mon[k].label, note: mon[k].note, dot: mon[k].state === 'ON' ? '#0E8F6E' : '#C9C6BE' }))];
    o.monitorRows = (d.matrix.monitoring as any[]).map((m) => ({ label: m.label, note: m.note, state: m.state, bg: m.state === 'ON' ? '#E6F4F0' : '#F2F0EB', fg: m.state === 'ON' ? '#0A6E55' : '#54576A' }));
  } else if (live.role === 'fleet') blank(o, ['fleetAccessRows', 'fleetRoleCols', 'monitorRows'], why('matrix', 'data-access matrix'), cannot('Data-access matrix'));

  // ── Fleet driver: privacy notice acknowledgement (draft notice text pending counsel) ──
  if (live.role === 'driver') {
    // C.10.1: the periods and settings Core applies, never the prototype's (model/notice.ts).
    const mine = (d.vehicles as any[]).find((x) => x.assignment) ?? d.vehicles[0];
    o.noticeTag = 'DRAFT · WAITING FOR LEGAL REVIEW'; o.offDuty = false;
    o.noticeVehicle = mine ? `${mine.make} ${mine.model} ${mine.plate}` : 'The vehicle assigned to you';
    o.noticeRetention = noticeRetention(d.privacy ?? {});
    o.noticeStates = d.privacy ? noticeStates(d.privacy, mine?.id) : [];
    o.noticeNever = 'Driving behaviour. Vehicle location is received only if you give consent for it in Tropos Driver, and you can withdraw it there. Battery and charging readings are received whenever the vehicle is connected, also outside working hours.';
  }
  if (live.role === 'driver' && d.privacy) {
    const ack = d.privacy.preferences?.noticeVersion === d.privacy.currentNoticeVersion;
    o.ackLabel = ack ? `Acknowledged · ${dayHm(d.privacy.preferences.noticeAcknowledgedAt)}` : 'I understand';
    o.ackBg = ack ? '#E6F4F0' : '#174C4F'; o.ackFg = ack ? '#0A6E55' : '#F1F5F3';
    o.ackNotice = async () => {
      if (ack) { h.toast('Already acknowledged.', 'info'); return; }
      try { await h.client.request('POST', '/v1/me/privacy', { acknowledgeNotice: d.privacy.currentNoticeVersion }); h.toast('Acknowledgement recorded (audited).'); h.reload(); } catch (e) { fail(e); }
    };
    o.dataNotice += ` · privacy notice ${d.privacy.currentNoticeVersion} (${d.privacy.noticeStatus})`;
  } else if (live.role === 'driver') blank(o, ['ackLabel', 'ackNotice'], why('privacy', 'privacy settings'), cannot('Privacy settings'));

  // ── Ministry: decarbonisation report and grid impact ──
  if (live.role === 'ministry') {
    const per = s.period || 'q3';
    const r = d.emissions?.[per] ?? null;
    const titles: Record<string, string> = { m: 'Month to date', q3: 'Quarter to date', y: 'Year to date', b: 'Since start of last year' };
    const loadedAt = live.availability?.[`emissions.${per}`]?.syncedAt;
    if (r) {
      o.periodTitle = `${titles[per]} · ${r.period.from} to ${lastDayOf(r.period.to)}${loadedAt ? ` · from Tropos Core, loaded ${hm(loadedAt)}` : ''}`;
      o.emissionRows = (r.rows as any[]).map((x) => ({ label: x.label, basis: `${x.source.toUpperCase()} · ${x.basis}`, value: x.value == null ? '—' : Number(x.value).toLocaleString('en-GB', { maximumFractionDigits: 3 }), unit: x.unit.toUpperCase() }));
      const csvUrl = `/v1/reports/emissions?from=${r.period.from}&to=${r.period.to}&format=csv`;
      const dl = async () => {
        const csv = await h.client.request<string>('GET', csvUrl);
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
        const a = document.createElement('a'); a.href = url; a.download = `tropos-decarbonisation-${r.period.from}-${r.period.to}.csv`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 4000);
      };
      o.downloadWorkings = async () => { try { await dl(); h.toast('Workings exported from Tropos Core (audited).'); } catch (e) { fail(e); } };
      o.generateReport = async () => {
        try { await dl(); h.setState({ genReportsLive: [{ name: `${titles[per]} · decarbonisation workings`, meta: `Generated ${dayHm(new Date().toISOString())} · draft methodology · not submitted (needs ministry sign-off)`, state: 'DRAFT', bg: '#FDF6E7', fg: '#7A4E06' }, ...(s.genReportsLive ?? [])] }); h.toast('Draft report generated. Submission requires ministry sign-off of the methodology.'); } catch (e) { fail(e); }
      };
      o.emissionMethod = `Avoided emissions use grid factor ${r.methodology.emissionFactorId ?? 'none configured'} (status: ${r.methodology.factorStatus ?? '—'}) and a displaced petrol baseline of ${r.methodology.iceLitresPer100km} l/100 km. Energy is metered at the charge point. Kilometres use ${r.methodology.evKmPerKwh} km/kWh. Groups under ${r.methodology.minimumGroup} sessions are suppressed. ${r.methodology.status}${r.dataBasis ? (r.dataBasis.official ? '' : ` Not an official statistic: ${(r.dataBasis.reasons as string[]).join(' ')}`) : ''}`;
      o.reportsTitle = 'Drafts made in this session'; // nothing is submitted from Tropos; the prototype's list said so
      o.reports = s.genReportsLive ?? [{ name: 'No draft yet', meta: 'A draft you generate is downloaded, and listed here until you leave. Nothing is submitted from Tropos.', state: 'NONE', bg: '#F2F0EB', fg: '#54576A' }];
    } else {
      // The selected period could not be loaded: no figures, no sample submissions, no export of sample workings.
      // Other periods that did load stay selectable. "Retry" reloads from Tropos Core.
      o.periodTitle = `${titles[per] ?? per} · could not be loaded from Tropos Core — not zero`;
      o.emissionRows = [];
      o.emissionMethod = 'The decarbonisation report for this period is unavailable. No figures are shown and nothing can be exported until Tropos Core answers. Choose another period, or generate the report to retry.';
      o.reports = [{ name: 'Report unavailable for this period', meta: 'Tropos Core did not answer; nothing is shown in its place', state: 'UNAVAILABLE', bg: '#FDF6E7', fg: '#7A4E06' }];
      o.downloadWorkings = cannot('The decarbonisation workings');
      o.generateReport = () => { h.toast('The report for this period could not be loaded. Retrying…', 'warn'); h.reload(); };
    }
  }
  if (live.role === 'ministry' && d.grid) {
    const g = d.grid;
    // Withheld hours (fewer than five sessions, or withheld so a small hour cannot be derived) have avgKw null: no bar.
    const prof = (g.chargingProfileKw ?? []) as { hour: number; avgKw: number | null; suppressed?: boolean }[];
    const maxKw = Math.max(1, ...prof.map((x) => x.avgKw ?? 0));
    // No system-load data: the grey bar mirrors the charging bar so nothing implies a known system curve.
    o.loadHours = prof.filter((x) => x.hour % 2 === 0).map((x) => { const ev = Math.round(((x.avgKw ?? 0) / maxKw) * 170) + 'px'; return { label: String(x.hour).padStart(2, '0'), sys: ev, ev, labelColor: x.hour >= 17 && x.hour < 21 ? '#14151A' : '#5F6270' }; });
    o.gridSub = `${g.period.from} to ${lastDayOf(g.period.to)} · average public charging load by hour (measured)${prof.some((x) => x.avgKw == null) ? '; an hour without a bar can be withheld, which is not zero' : ''}. National system load: not available.`;
    o.gridNarrative = g.chargingPeak ? `Charging peaks at ${String(g.chargingPeak.hour).padStart(2, '0')}:00 at ${g.chargingPeak.avgKw} kW on average; ${g.shareInEveningPeak == null ? '—' : Math.round(g.shareInEveningPeak * 100) + '%'} of charging energy falls in the 17:00–21:00 evening peak. The utility's system load and feeder data are not shared with Tropos, so contribution to the national peak cannot be calculated. ${g.recommendation.text}` : 'Fewer than five sessions in the period — the profile is suppressed.';
    o.gridKpis = [
      { label: 'SYSTEM PEAK', value: '—', note: 'No utility data feed', color: '#5F6270' },
      { label: 'CHARGING AT PEAK', value: g.chargingPeak ? `${g.chargingPeak.avgKw} kW` : '—', note: g.chargingPeak ? `busiest hour ${String(g.chargingPeak.hour).padStart(2, '0')}:00 (average)` : 'suppressed below 5 sessions', color: '#14151A' },
      { label: 'PEAK COINCIDENCE', value: g.shareInEveningPeak == null ? '—' : `${Math.round(g.shareInEveningPeak * 100)}%`, note: 'of charging energy falls 17:00–21:00', color: '#85631C' },
      { label: 'AT 2030 TARGET', value: '—', note: 'Needs the national EV forecast and utility data', color: '#5F6270' },
    ];
    o.feeders = [{ name: 'Feeder headroom is not available — the utility does not share feeder data with Tropos', value: '—', c: '#C9C6BE', w: '0%' }];
  } else if (live.role === 'ministry') blank(o, ['feeders', 'gridKpis', 'gridNarrative', 'gridSub', 'loadHours', 'chartFrom', 'chartTo'], why('grid', 'grid report'), cannot('Grid report'));


  // ── Values that were fixed sample text in the design ──
  const dShort = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: getDisplayZone() });
  o.chartFrom = dShort(new Date(Date.now() - 13 * 86_400_000).toISOString());
  o.chartTo = dShort(new Date().toISOString());
  o.auditPolicy = 'Entries are append-only, cannot be deleted by any role, and are kept under the audit retention policy (proposed 7 years, pending counsel). Customer administrators see their own organisation’s entries.';
  o.disputePolicy = 'Refund decisions are recorded with your reason and processed through the payment outbox. Billable items follow the tariff version in force when the session started. A second-approver rule is not enforced yet.';
  if (live.role === 'fleet') {
    o.fleetSub = fleetSummary(d.ready as any[], hm);
    // One currency per chart, with real day keys, as on the operator's overview (C.10.1).
    o.fleetCost = d.daily && { ...amountByDay(d.daily as DailySessions, code), currency: cur };
  }
  if (live.role === 'orgrole') o.portCount = `${(d.sites as any[]).length} ${(d.sites as any[]).length === 1 ? 'site' : 'sites'} of this organisation`;
  // Of the period on screen, counted by Core. The console used to count them among the latest 200 payments of any month (C.10.7).
  if (live.role === 'operator') o.failedPayments = d.report?.failedPayments == null ? '—' : String(d.report.failedPayments);
  if (live.role === 'admin') o.healthChecked = `CHECKED ${hm(new Date().toISOString())} · ${String(d.health?.status ?? '').toUpperCase()}`;
  if (live.role === 'ministry' && d.national) o.natPeriodNote = 'Year to date · groups under 5 sessions are suppressed';
  if (live.role === 'driver') {
    const v = (d.vehicles as any[]).find((x) => x.assignment) ?? d.vehicles[0];
    o.drvClock = hm(new Date().toISOString());
    if (v) {
      const soc = v.soc?.value;
      o.drvName = `${v.make} ${v.model}`; o.drvMeta = `${v.plate}${v.ownership === 'fleet' ? ' · fleet vehicle' : ''}`;
      o.drvSoc = soc == null ? '—' : String(Math.round(soc)); o.drvRange = v.range?.value == null ? '—' : `${Math.round(v.range.value)} km`;
      const req = v.assignment?.requiredSocPct;
      o.drvState = soc == null ? 'NO BATTERY DATA' : req != null && soc >= req ? 'READY TO DEPART' : req != null ? `NEEDS ${req}%` : 'NO REQUIREMENT SET';
      o.drvDeparts = v.assignment?.departureAt ? hm(v.assignment.departureAt) : '—';
      o.drvBay = '—'; o.drvNextLabel = 'Required charge'; o.drvNext = req != null ? `${req}%` : '—';
    } else { o.drvName = 'No vehicle assigned'; o.drvMeta = 'Ask your fleet manager'; o.drvSoc = '—'; o.drvRange = '—'; o.drvState = 'NO VEHICLE'; o.drvDeparts = '—'; o.drvBay = '—'; o.drvNext = '—'; }
  }


  // ── Administration ──
  if (live.role === 'orgrole') {
    const tid = live.tenantId ?? live.me.memberships.find((m: any) => m.role === 'org_admin')?.tenantId;
    if (tid) o.accessAdmin = {
      tenantId: tid,
      invitations: d.invitations == null ? null : (d.invitations as any[]).filter((i) => i.tenantId === tid),
      invitationsMore: endOfList({ truncated: d.invitationsMore }, d.invitations?.length ?? 0, ((d.invitations ?? []) as any[]).filter((i) => i.state === 'pending').length),
      users: (d.users as any[]).filter((u) => u.tenant_id === tid && u.id !== live.me.user.id).map((u) => ({ id: u.id, name: u.display_name, role: u.role, canDeactivate: u.role !== 'platform_admin' })),
      invite: async (email: string, role: string) => { try { const r: any = await h.client.request('POST', '/v1/invitations', { tenantId: tid, email, role }); h.toast(invited(email, r)); h.reload(); return r.token ?? null; } catch (e) { fail(e); return null; } },
      revoke: async (id: string) => { try { await h.client.request('POST', `/v1/invitations/${id}/revoke`, {}); h.toast('Invitation revoked.'); h.reload(); } catch (e) { fail(e); } },
      deactivate: async (userId: string) => { try { await h.client.request('POST', `/v1/users/${userId}/deactivate`, { reason: 'Deactivated from Users & access' }); h.toast('Access removed. Their sessions were revoked.'); h.reload(); } catch (e) { fail(e); } },
    };
  }
  // Fleet registration panel (C.2.2D) only for people who may register vehicles; Core checks again on every request.
  o.canWriteVehicles = (live.me.permissions ?? []).includes('vehicles.write');
  o.canWriteWorkOrders = (live.me.permissions ?? []).includes('workorders.write');
  o.isPlatformAdmin = live.role === 'admin';
  // C.6.3: reporting consent belongs to the organisation's administrator (Core checks again on every request).
  o.isOrgAdmin = (live.me.memberships ?? []).some((m: any) => m.role === 'org_admin' && m.tenantId === live.tenantId);
  // Self-loading screens (platform console, reconciliation): they fetch through the same session-bound client.
  o.console = { client: h.client, toast: h.toast, userId: live.me.user.id, tenantId: live.tenantId,
    tenants: live.role === 'admin' ? (d.tenants as any[]).map((t) => ({ id: t.id, name: t.name })) : live.tenants };
  if (live.role === 'admin') o.onboard = {
    // Phase 6.5: plans may be unavailable (null). An empty list with a flag, never a crash of the whole console.
    plans: ((d.plans ?? []) as any[]).map((p) => ({ id: p.id, name: p.name })),
    plansUnavailable: d.plans == null,
    organisations: ((d.tenants ?? []) as any[]).filter((t) => t.id !== 'ten_platform').map((t) => ({ id: t.id, name: t.name })),
    invite: async (email: string, role: string, tenantId?: string) => { try { const r: any = await h.client.request('POST', '/v1/invitations', { tenantId, email, role }); h.toast(invited(email, r)); return r.token ?? null; } catch (e) { fail(e); return null; } },
    onboard: async (f: any) => { try { const r: any = await h.client.request('POST', '/v1/tenants', f); h.toast(`${f.name} onboarded. ${invited(f.adminEmail, r.adminInvitation ?? {})}`); h.reload(); return r.adminInvitation?.token ?? null; } catch (e) { fail(e); return null; } },
  };


  // ── Header alerts: derived from this role's live exceptions (never design samples) ──
  {
    const goView = (view: string) => () => h.setState({ view, panel: null });
    const src: { title: string; meta: string; dot: string; go: () => void }[] = [];
    if (live.role === 'operator') (o.opAlerts ?? []).forEach((a: any) => src.push({ title: a.title, meta: `Charge operator · ${a.tag}`, dot: a.dot, go: goView(a.tag === 'DISPUTE' ? 'disputes' : 'chargers') }));
    if (live.role === 'fleet') (o.alerts ?? []).forEach((a: any) => src.push({ title: a.title, meta: 'Fleet manager · Vehicle readiness', dot: a.dot, go: goView('readiness') }));
    o.headerAlerts = src.slice(0, 5);
    const unread = s.unreadLive ?? src.length;
    o.unread = String(unread);
    o.bellDot = unread > 0 ? '#E58A7D' : '#A9C6C5';
    o.bellLabel = `${unread} ${unread === 1 ? 'alert' : 'alerts'} unread`;
    o.markRead = () => { h.setState({ unreadLive: 0, panel: null }); h.toast('Alerts marked as read for this session.'); };
  }

  // Screens still showing design samples say so.
  o.sampleNotice = CONNECTED_VIEWS.has(s.view) ? '' : 'Design sample — this screen is not yet connected to Tropos Core. Figures are illustrative.';
  return o;
}
