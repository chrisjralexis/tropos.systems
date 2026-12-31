// Tropos Energy — application logic.
// Ported from the original Tropos design prototype (design/claude-design-2026-11-30/Tropos Energy.dc.html).
// The design computed its figures from an in-page synthetic series; here every figure comes
// from Tropos Core (`/v1/energy/...`), keeping the design's labels, provenance badges and layout.
// Phase 2 additions (asset register edits, work orders, client report, simulated ingestion)
// use the same card, pill and type styles as the design. See docs/14-energy.md.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLoad } from './load';
import { Button, ErrorState, PrivacyPage, saveFile, Skeleton, useAsk, useScreen } from '@tropos/ui-web';
import { OrganisationCopy } from './OrganisationCopy';
import { WaitingForYou } from './Waiting';
import { beginBffSignIn, completeBffSignIn, createBffSessionHolder, createTroposClient, oncePerForm, ownDataCopy, TroposApiError, type EnergySiteDetail, type KeyValueStore, type OidcSettings, type Recommendations } from '@tropos/api-client';
import { ReportsWorkspace } from './Reports';
import { MaintenanceWorkspace } from './Maintenance';
import { FieldWorkspace } from './FieldWork';
import { SiteVisits } from './FieldDispatch';
import { EdgeWorkspace } from './EdgeConnectivity';
import { DocumentsCard, EnergyDataCard, HistoryCard, MaintenanceCard, PeriodChips, MainAndSide, ScheduleReport, SiteForm, siteChanges, inUnits, Stack } from './EnergyExtras';
import { InspectionsCard, WarrantyCard } from './Inspections';
import { OnboardingCard } from './Onboarding';
import { deviceState, outsideNote, readingsFrom, SiteStatus, workToDo } from './SiteStatus';
import { PortfolioLoading, PortfolioWorkspace } from './PortfolioWorkspace';
import { nightsOnly, type SiteWork } from './attention';
import { silent, wholePeriod } from './series';
import { CommissioningCard } from './Commissioning';
import { LifecycleCards } from './Lifecycle';
import { SetupSummary } from './SetupSummary';
import { ACCESS_PATH_WORDS, type AccessPath, WORK_NOTICE, endOfList, localDate, type EnergySiteSummaryDto, experienceCentreUrl } from '@tropos/shared';
import { SolarResourceCard } from './SolarResource';
import { CopilotCard } from './Copilot';
import { OutputCheckCard } from './OutputCheck';
import { answeredBy } from './unanswered';
import { SiteAlarms, SiteJobs, type AlarmRow, type JobRow } from './SiteWork';
import { ReportingConsentCard } from './Reporting';
import { Template } from './Template';
import { sentence, gridNote } from './savings';
import { onDay, chartPeriod, periodStart, periodWords } from './dates';

const API = (import.meta.env.VITE_TROPOS_API_URL as string | undefined) ?? '/api';
/** The public demonstration (apps/energy/demo, docs/115) is this application with recorded answers and without an account. What belongs to an account
 *  (the synthetic accounts, sign out, personal data) is left out when it is built. In every other build this is false and nothing changes. */
const PUBLIC_DEMO = import.meta.env.VITE_PUBLIC_DEMO === 'yes';
const kv: KeyValueStore = {
  get: (k) => { try { return sessionStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { if (v == null) sessionStorage.removeItem(k); else sessionStorage.setItem(k, v); } catch { /* ignore */ } },
};
// Staging/production: refresh token in an HttpOnly cookie (server.mjs /bff), access token in memory only.
const holder = createBffSessionHolder('');
const store = {
  get: () => { if (PUBLIC_DEMO) return 'demonstration'; try { return sessionStorage.getItem('tropos.energy.token'); } catch { return null; } },
  set: (v: string | null) => { try { if (v) sessionStorage.setItem('tropos.energy.token', v); else sessionStorage.removeItem('tropos.energy.token'); } catch { /* storage unavailable */ } },
};

// Synthetic development accounts only (example.invalid). Real sign-in uses the managed identity provider.
const ROLE_LABEL: Record<string, string> = { energy_manager: 'Asset manager', energy_owner: 'Energy client', om_technician: 'O&M technician', site_owner: 'Site owner', platform_admin: 'Platform admin',
  field_technician: 'Field technician', field_engineer: 'Field engineer', field_supervisor: 'Field supervisor', dispatcher: 'Dispatcher', service_manager: 'Service manager' };
export const ACCOUNTS = PUBLIC_DEMO ? [] : [
  { email: 'energy.manager@example.invalid', label: 'REAP asset manager', note: 'All REAP-managed client portfolios', scope: 'all sites' },
  { email: 'engineering.reviewer@example.invalid', label: 'REAP engineering reviewer', note: 'Reviews and approves reports another person prepared', scope: 'all sites' },
  { email: 'host@example.invalid', label: 'Coral Cove Resort (fictional)', note: 'Solar + battery + EV charging host', scope: '1 site' },
  { email: 'facilities@example.invalid', label: 'Harbour Foods facilities (fictional)', note: 'Single C&I site', scope: '1 site' },
  { email: 'technician@example.invalid', label: 'REAP O&M technician', note: 'Granted one site only', scope: '1 site · limited' },
];
/** C.9I: Experience Centre deep links may also open Field work in Energy as REAP's synthetic field roles. The sign-in
 *  list above is unchanged; this only widens the development-only ?as= allow-list. */
export const DEEP_LINK_ACCOUNTS = PUBLIC_DEMO ? [] : [...ACCOUNTS.map((a) => a.email), 'service.manager@example.invalid', 'field.supervisor@example.invalid'];

/** The same colours as ProvenanceTag: one word has one colour in every product (stage 5). */
const P = {
  measured: { bg: 'var(--tp-status-ok-bg)', fg: 'var(--tp-status-ok-fg)', label: 'MEASURED', title: 'Read directly from a meter or device' },
  reported: { bg: 'var(--tp-status-info-bg)', fg: 'var(--tp-gov800)', label: 'REPORTED', title: 'Supplied by a vendor platform or a person' },
  calculated: { bg: 'var(--tp-status-neutral-bg)', fg: 'var(--tp-status-neutral-fg)', label: 'CALCULATED', title: 'Derived from measured or reported inputs' },
  estimated: { bg: 'var(--tp-status-warn-bg)', fg: 'var(--tp-status-warn-fg)', label: 'ESTIMATED', title: 'Model or assumption based' },
  simulated: { bg: 'var(--tp-teal100)', fg: 'var(--tp-color-brand)', label: 'SIMULATED', title: 'Synthetic data from a simulator — not real plant data' },
  unavailable: { bg: 'var(--tp-status-neutral-bg)', fg: 'var(--tp-status-neutral-fg)', label: 'NO DATA', title: 'Not available — shown as —' },
} as const;
type Src = keyof typeof P;

/** Weakest provenance of several totals (docs/53 §1); unavailable when none has data. */
const SRC_ORDER = ['measured', 'reported', 'calculated', 'estimated', 'simulated'] as const;
export const weakestSrc = (xs: (string | undefined)[]): Src => {
  const have = xs.filter((x): x is string => !!x && x !== 'unavailable');
  if (!have.length) return 'unavailable';
  return SRC_ORDER[Math.max(...have.map((x) => Math.max(0, SRC_ORDER.indexOf(x as 'measured'))))]!;
};
export const fmtKwh = (v: number | null | undefined) => (v == null ? '—' : v >= 10000 ? (v / 1000).toFixed(1) + ' MWh' : Math.round(v).toLocaleString('en-GB') + ' kWh');
export const pct = (v: number | null | undefined) => (v == null ? '—' : (v * 100).toFixed(1) + '\u00A0%');
const tile = (label: string, value: string, src: Src, note = '', opts: Record<string, string> = {}) => {
  const p = P[src];
  return { label, value, note, src: p.label, srcTitle: p.title, pBg: p.bg, pFg: p.fg, fg: src === 'unavailable' ? '#5F6270' : '#14151A', size: '26px', ...opts };
};
const KIND: Record<string, string> = { pv_array: 'PV array', inverter: 'Inverter', battery: 'Battery', meter: 'Meter', ev_charger: 'EV charger', gateway: 'Gateway', irradiance_sensor: 'Irradiance sensor' };
const WO_KIND: Record<string, string> = { corrective: 'corrective', preventive: 'preventive', inspection: 'inspection', thermal_drone: 'thermal drone', power_quality: 'power quality', commissioning: 'commissioning' };
const BUCKET_TITLE: Record<string, string> = { hour: 'Hourly generation and consumption', day: 'Daily generation and consumption', month: 'Monthly generation and consumption', year: 'Annual generation and consumption' };
const PERIOD_LABEL: Record<string, string> = { hour: '48 H', day: '30 D', month: '12 M', year: '3 Y' };
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function status(s: EnergySiteSummaryDto) {
  if (s.lifecycle === 'closed') return { status: 'CLOSED', stBg: '#F3F1EC', stFg: '#54576A' };
  if (s.lifecycle === 'planned') return { status: 'PLANNED · NO TELEMETRY', stBg: '#EEF1FE', stFg: '#2B54D8' };
  const u = s.underperformance;
  if (!u) return { status: 'NO DATA', stBg: '#F3F1EC', stFg: '#5F6270' };
  if (s.recentLow && u.severity !== 'investigate') { const bad = s.recentLow.severity === 'investigate'; return { status: `${bad ? 'INVESTIGATE' : 'WATCH'} · LAST 7 DAYS ${pct(s.recentLow.ratio)}`, stBg: bad ? '#FDF1EF' : '#FDF6E7', stFg: bad ? '#8E2B20' : '#7A4E06' }; }
  const label = u.severity === 'none' ? 'ON TRACK' : u.severity === 'watch' ? 'WATCH' : 'INVESTIGATE';
  const c = u.severity === 'none' ? ['#E6F4F0', '#0A6E55'] : u.severity === 'watch' ? ['#FDF6E7', '#7A4E06'] : ['#FDF1EF', '#8E2B20'];
  return { status: `${label} · ${pct(u.ratio)}`, stBg: c[0]!, stFg: c[1]! };
}

// Site sections (Phase 5.3). The tab is part of the URL (#/site/<id>/<tab>) so links, reload and Back keep it.
export const SITE_TABS = [
  ['overview', 'Overview'], ['performance', 'Performance'], ['resource', 'Solar resource'], ['equipment', 'Equipment'], ['commissioning', 'Setup & commissioning'], ['maintenance', 'Alarms & maintenance'],
  ['inspections', 'Inspections'], ['documents', 'Documents & warranty'], ['reports', 'Reports'], ['data', 'Data & integrations'],
] as const;
type SiteTab = (typeof SITE_TABS)[number][0];
const VIEW_TITLE = { portfolio: 'Portfolio', maintenance: 'Maintenance', field: 'Field work', edge: 'Edge & connectivity', privacy: 'Privacy and your data' } as const;
type Route = { name: 'portfolio' } | { name: 'maintenance' } | { name: 'field'; tab: string } | { name: 'edge' } | { name: 'privacy' } | { name: 'site'; id: string; tab: SiteTab };
const parseRoute = (): Route => {
  if (/^#\/maintenance(\?|$)/.test(location.hash)) return { name: 'maintenance' };
  if (/^#\/field(\/[a-z]+)?(\?|$)/.test(location.hash)) return { name: 'field', tab: /^#\/field\/([a-z]+)/.exec(location.hash)?.[1] ?? '' };
  if (/^#\/edge$/.test(location.hash)) return { name: 'edge' };
  if (/^#\/privacy$/.test(location.hash)) return { name: 'privacy' };
  const m = location.hash.match(/^#\/site\/([a-z0-9_]+)(?:\/([a-z]+))?$/);
  if (!m) return { name: 'portfolio' };
  const tab = (SITE_TABS.find(([id]) => id === m[2])?.[0] ?? 'overview') as SiteTab;
  return { name: 'site', id: m[1]!, tab };
};
// C.9.6.1 (C961-07): the portfolio's filters live in its hash (#/?q=…&life=…&att=…). Opening a facility remembers that
// hash, and "Back to portfolio" restores it, so filters survive portfolio → facility → back. Kept for the tab only
// (sessionStorage, best effort); a facility opened from a deep link returns to the unfiltered portfolio.
const RETURN_KEY = 'tropos.energy.portfolioReturn';
const portfolioReturn = () => {
  let h = '';
  try { h = sessionStorage.getItem(RETURN_KEY) ?? ''; } catch { /* storage unavailable */ }
  return /^#\/(\?[\w=&%.+-]*)?$/.test(h) ? h : '';
};
const errText = (e: unknown) => (e instanceof TroposApiError ? `${e.status === 404 ? 'Not found or not shared with your account.' : e.message}${e.correlationId ? ` (ref ${e.correlationId.slice(0, 8)})` : ''}` : 'Tropos Core could not be reached.');


/** C.9.4.8: the Idempotency-Key for each file the user chose, so a retry of the same file reuses it. */
const uploadKeys = new WeakMap<File, string>();

export function EnergyApp() {
  const [token, setToken] = useState<string | null>(store.get());
  const [route, setRoute] = useState<Route>(parseRoute());
  const [ui, setUi] = useState<{ asTable: boolean; dayIx: number | null; busy: string; toast: { msg: string; tone: string } | null; form: string | null }>({ asTable: false, dayIx: null, busy: '', toast: null, form: null });
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [bucket, setBucket] = useState<'hour' | 'day' | 'month' | 'year'>('day');
  // Demo: synthetic accounts via dev sign-in. Staging/production: managed identity provider (OIDC + PKCE).
  const [auth, setAuth] = useState<{ mode: 'dev' | 'oidc' | null; oidc: OidcSettings | null; profile: string; error: string }>({ mode: null, oidc: null, profile: 'demo', error: '' });
  // Phase 6.5: if the API's metadata cannot be read, the app does NOT fall back to development sign-in (it used to
  // assume mode 'dev' and profile 'demo', which in staging or production would have offered demo accounts). It
  // says Tropos Core cannot be reached and offers Retry; demo accounts appear only when the API says authMode 'dev'.
  const [metaTry, setMetaTry] = useState(0);
  useEffect(() => {
    (async () => {
      try {
        const meta: any = await createTroposClient({ baseUrl: API, timeoutMs: 15_000 }).meta();
        const oidc = meta.authMode === 'oidc' && meta.auth?.clientId ? { issuer: meta.auth.issuer, clientId: meta.auth.clientId, audience: meta.auth.audience, redirectUri: `${location.origin}/` } : null;
        let error = meta.authMode === 'oidc' && !oidc ? 'Sign-in is not configured (OIDC_CLIENT_ID missing on the API).' : '';
        if (oidc && (new URLSearchParams(location.search).has('code') || new URLSearchParams(location.search).has('error'))) {
          // C.7.2: completed by the web server (BFF); the IdP token never reaches the page.
          let ret = '';
          try { const r = await completeBffSignIn(location.href, kv); holder.adopt(r.accessToken); setToken(r.accessToken); ret = r.returnHash; }
          catch (e) { error = e instanceof Error ? e.message : 'Sign-in failed'; }
          history.replaceState(null, '', '/' + ret);
          if (ret) dispatchEvent(new HashChangeEvent('hashchange'));
        } else if (oidc) setToken(await holder.accessToken());
        setAuth({ mode: meta.authMode, oidc, profile: meta.profile ?? 'demo', error });
      } catch { setAuth({ mode: null, oidc: null, profile: 'unknown', error: 'Tropos Core cannot be reached, so sign-in is not available. Check your connection and retry.' }); }
    })();
  }, [metaTry]);
  const client = useMemo(() => auth.mode === 'oidc'
    ? createTroposClient({ baseUrl: API, getToken: () => holder.accessToken(), onUnauthorized: async () => { const ok = await holder.refresh(); if (!ok) setToken(null); return ok; }, timeoutMs: 20_000 })
    : createTroposClient({ baseUrl: API, getToken: () => token, timeoutMs: 20_000 }), [token, auth.mode]);

  useEffect(() => {
    const f = (e: HashChangeEvent) => {
      // C961-07: plain links into a facility (portfolio table, attention list) also remember the filtered portfolio.
      const from = e.oldURL ? new URL(e.oldURL).hash : '';
      if (location.hash.startsWith('#/site/') && !from.startsWith('#/site/')) { try { sessionStorage.setItem(RETURN_KEY, from); } catch { /* storage unavailable */ } }
      setRoute(parseRoute()); setUi((u) => ({ ...u, dayIx: null, asTable: false, form: null }));
    };
    addEventListener('hashchange', f); return () => removeEventListener('hashchange', f);
  }, []);
  // C.10.6: who is signed in is loaded like everything else, so a failure is said and can be tried again. Before, one lost
  // answer left the account without any permission for the rest of the visit ("No field work permissions").
  const account = useLoad(token && auth.mode ? () => client.me().catch((e) => {
    // Only an authentication failure ends the session; a network error leaves it for the next attempt.
    if (e instanceof TroposApiError && (e.status === 401 || e.status === 403)) { store.set(null); setToken(null); }
    throw e;
  }) : null, [token, auth.mode]);
  const me = useMemo(() => (account.data ? { name: account.data.user.displayName, roles: [...new Set(account.data.memberships.map((x) => x.role))].join(', '), permissions: account.data.permissions, tenants: account.data.memberships.map((x) => ({ id: x.tenantId, name: x.tenantName, role: x.role })) } : null), [account.data]);

  // Phase 6.5: form drafts (device, work order, dates) belong to one site and one account; clear them on a switch.
  useEffect(() => { setDraft({}); setUi((u) => ({ ...u, form: null, dayIx: null })); }, [route.name === 'site' ? route.id : null, token]); // eslint-disable-line react-hooks/exhaustive-deps
  const portfolio = useLoad(token ? () => client.energySites() : null, [token]);
  const siteId = route.name === 'site' ? route.id : null;
  // B54: the portfolio's attention list includes work, for those who may see it. Maintenance reads its own.
  const seesWork = (me?.permissions ?? []).includes('workorders.read');
  const siteWork = useLoad(token && seesWork && route.name === 'portfolio' ? () => client.request<{ attention: SiteWork[] }>('GET', '/v1/energy/maintenance/portfolio?pageSize=5') : null, [token, seesWork, route.name === 'portfolio']);
  const tab: SiteTab = route.name === 'site' ? route.tab : 'overview';
  const site = useLoad<EnergySiteDetail>(token && siteId ? () => client.energySite(siteId, { bucket: bucket as 'day', from: periodStart(bucket) }) : null, [token, siteId, bucket]);

  const rec = useLoad<Recommendations | null>(token && siteId ? () => client.recommendations(siteId).catch(() => null) : null, [token, siteId]);
  const devices = useLoad<{ data: any[] }>(token && siteId ? () => client.request('GET', `/v1/energy/devices?energySiteId=${siteId}`) : null, [token, siteId]);
  // What this deployment is, asked and not assumed (C.10.8): the header said "synthetic data" everywhere, also above a customer's own readings.
  const deployment = useLoad<{ capabilities: Record<string, { mode: string }> }>(() => client.request('GET', '/v1/capabilities'), []);
  const monitoring = deployment.data?.capabilities?.energy_monitoring?.mode ?? null; // null: not known (yet), and then nothing is claimed
  const adapters = useLoad<{ data: any[] }>(token ? () => client.request('GET', '/v1/integrations/adapters') : null, [token]);

  const can = (perm: string) => !!me?.permissions.includes(perm);
  const mayWrite = can('energy.write'); // Core gives received payloads only to people who may write; others do not ask (C.11C: a refusal on every site page)
  const raw = useLoad<{ data: any[] }>(token && siteId && mayWrite ? () => client.request('GET', `/v1/integrations/raw?energySiteId=${siteId}`) : null, [token, siteId, mayWrite]);
  // One function for the life of the page (C.11A). Panels load their lists in effects that use `toast` and `fetcher`. Both used to be new at every
  // drawing, so a panel that said something while loading loaded again, said it again, and asked the API some 45 times a second.
  // `done` counts what was done: then, and at a sign-in, `fetcher` is a new one and every panel on the page loads again.
  const [done, setDone] = useState(0);
  const toast = useCallback((msg: string, tone = 'ok') => {
    if (tone === 'ok') setDone((n) => n + 1);
    setUi((u) => ({ ...u, toast: { msg, tone } })); setTimeout(() => setUi((u) => (u.toast?.msg === msg ? { ...u, toast: null } : u)), 5000);
  }, []);
  // The answer says whether it was done: a form closes and empties itself only then (C.10.9). Two clicks are one change: the client sees to it.
  const [jobOnce] = useState(() => oncePerForm('job')), [alarmOnce] = useState(() => oncePerForm('job')); // one for each form
  const order = (body: object) => client.request('POST', '/v1/work-orders', body);
  const act = async (key: string, fn: () => Promise<unknown>, ok: string): Promise<boolean> => {
    setUi((u) => ({ ...u, busy: key }));
    try { await fn(); toast(ok); site.reload(); devices.reload(); raw.reload(); portfolio.reload(); setUi((u) => ({ ...u, form: null })); setDraft({}); return true; }
    catch (e) { toast(errText(e), 'warn'); return false; }
    finally { setUi((u) => ({ ...u, busy: '' })); }
  };

  const signIn = async (email: string, keepSection = false) => {
    if (auth.mode === 'oidc') { if (auth.oidc) location.assign(await beginBffSignIn(kv, { redirectUri: auth.oidc.redirectUri, returnHash: location.hash })); return; }
    try { const r = await createTroposClient({ baseUrl: API }).devLogin(email); store.set(r.token); setToken(r.token); if (!keepSection) location.hash = ''; }
    catch (e) { toast(errText(e), 'warn'); }
  };
  // Experience Centre deep link (development sign-in only): /?as=<synthetic account>. Ignored under OIDC.
  useEffect(() => {
    if (auth.mode !== 'dev') return;
    // A persona link always signs in as that persona (even if another demo account is signed in), then drops ?as=.
    const as = new URLSearchParams(location.search).get('as');
    // The previous account is dropped first: nothing of it may be shown while the new sign-in completes (C.10.6).
    if (as && DEEP_LINK_ACCOUNTS.includes(as)) { history.replaceState(null, '', '/' + location.hash); store.set(null); setToken(null); void signIn(as, true); }
  }, [auth.mode]); // eslint-disable-line react-hooks/exhaustive-deps
  const signOut = async () => {
    if (auth.mode === 'oidc') await holder.clear(); // revokes at Core and clears the cookie
    store.set(null); setToken(null); location.hash = '';
  };
  const authHeader = async () => ({ authorization: `Bearer ${auth.mode === 'oidc' ? await holder.accessToken() : token}` });
  const fetcher = useMemo(() => answeredBy(async (path, init = {}) => fetch(`${API}${path}`, { ...init, headers: { ...(init.headers as Record<string, string> | undefined), ...(await authHeader()) } })), [token, auth.mode, done]); // eslint-disable-line react-hooks/exhaustive-deps
  const uploadFile = async (ownerType: string, ownerId: string, file: File, kind: string) => {
    setUi((u) => ({ ...u, busy: 'upload' }));
    try {
      // C.9.4.8: one Idempotency-Key per chosen file. If the network drops before the answer arrives, the same request is
      // sent once more with the same key: Tropos returns the original document instead of storing a second copy.
      const idem = uploadKeys.get(file) ?? `up-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
      uploadKeys.set(file, idem);
      const send = async () => fetch(`${API}/v1/documents/upload?ownerType=${ownerType}&ownerId=${encodeURIComponent(ownerId)}&kind=${kind}`, { method: 'POST', headers: { ...(await authHeader()), 'content-type': file.type || 'application/octet-stream', 'x-filename': encodeURIComponent(file.name), 'idempotency-key': idem }, body: file });
      const r = await send().catch(async () => { await new Promise((res) => setTimeout(res, 1000)); return send(); });
      if (!r.ok) throw new TroposApiError(r.status, 'unprocessable', ((await r.json().catch(() => null)) as any)?.error?.message ?? `Upload failed (${r.status})`);
      toast(`${file.name} uploaded.`);
      return ((await r.json()) as { id: string }).id;
    } catch (e) { toast(errText(e), 'warn'); return null; } finally { setUi((u) => ({ ...u, busy: '' })); }
  };
  // C.10.9: the copy of one's own data was offered in Tropos Driver only; the people of a pilot use Energy and Field. Not `act`: an open form keeps its text.
  const myData = async () => {
    setUi((u) => ({ ...u, busy: 'my-data' }));
    try { saveFile(`tropos-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(await ownDataCopy(client.request), null, 2)); toast('A copy of what Tropos holds about you was saved as a file.'); }
    catch (e) { toast(errText(e), 'warn'); } finally { setUi((u) => ({ ...u, busy: '' })); }
  };
  const downloadDoc = async (id: string, name: string) => {
    try {
      const r = await fetch(`${API}/v1/documents/${id}/content`, { headers: await authHeader() });
      if (!r.ok) throw new TroposApiError(r.status, 'not_found', 'Download failed');
      const url = URL.createObjectURL(await r.blob());
      const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) { toast(errText(e), 'warn'); }
  };

  // ── portfolio ──
  // A closed facility (B25) keeps its page and its history; it is in no list of work and no choice for new work.
  const everySite = portfolio.data?.data ?? [], sites = everySite.filter((s) => s.lifecycle !== 'closed'), closedSites = everySite.filter((s) => s.lifecycle === 'closed');
  const pf = portfolio.data?.portfolio;
  const operating = sites.filter((s) => s.lifecycle !== 'planned');

  // ── site detail ──
  // Another period of the SAME site and account is being read: the page keeps its place, its name and what does not depend
  // on the period (equipment, alarms, work). The figures of the period before are never shown under the new one (`waiting`).
  const siteKey = token && siteId ? `${token}|${siteId}` : null;
  const kept = useRef<{ key: string; site: EnergySiteDetail } | null>(null);
  if (site.data && siteKey) kept.current = { key: siteKey, site: site.data };
  const d = site.data ?? (siteKey && kept.current?.key === siteKey ? kept.current.site : undefined);
  const waiting = !!d && !site.data;
  // The site's name is known from the portfolio before its own data arrives, so the page can open at once.
  const known = siteId ? everySite.find((s) => s.id === siteId) : undefined;
  // C.9.1 (A11Y-C91-01, WCAG 2.4.3) and C.10.6: the browser tab, the scroll position and the keyboard follow the screen. A
  // period or a section of the same site is not another screen: the page stays where it is.
  const [ask, question] = useAsk(), [setup, setSetup] = useState(0);
  const siteName = d?.name ?? known?.name;
  useScreen({
    product: 'Tropos Energy', title: !token ? null : siteId ? (siteName ? `${tab === 'overview' ? '' : `${SITE_TABS.find(([k]) => k === tab)![1]}, `}${siteName}` : null) : VIEW_TITLE[route.name as keyof typeof VIEW_TITLE],
    screen: !token ? null : siteId ? (siteName ? `site/${siteId}` : undefined) : route.name, part: route.name === 'site' ? tab : '', partContent: () => document.querySelector('.en-part'),
  });
  // Phase 6.5: a mutation for "this site" runs only if the data on screen belongs to the site in the address bar
  // (useLoad already hides other sites' data; this is the second line of defence). The API re-checks permissions.
  const onSite = (fn: () => unknown) => () => { if (!d || d.id !== siteId) { toast('The site changed while you were working. Nothing was sent; check the form and try again.', 'warn'); return; } void fn(); };
  const isPlanned = d?.lifecycle === 'planned', isClosed = d?.lifecycle === 'closed';
  let siteTiles: any[] = [], days: any[] = [], ticks: any[] = [], readout = { date: '', gen: '', con: '', state: '' }, chartLabel = '';
  if (d) {
    siteTiles = [
      isPlanned ? tile(`GENERATION (${PERIOD_LABEL[bucket]})`, '—', 'unavailable', 'Planned facility — no telemetry until commissioning') : tile(`GENERATION (${PERIOD_LABEL[bucket]})`, fmtKwh(d.generationKwh), weakestSrc([d.provenance?.generation]), d.generationKwh != null && d.figureNotes?.generation ? sentence(d.figureNotes.generation) : `Expected ${fmtKwh(d.expectedKwh)} (estimated)`),
      d.performanceRatio == null ? tile('PERFORMANCE RATIO', '—', 'unavailable', isPlanned ? 'Not commissioned' : 'Needs a reading of the sun for every quarter hour') : tile('PERFORMANCE RATIO', pct(d.performanceRatio), weakestSrc([d.provenance?.generation, 'calculated']), 'IEC 61724-1 simplified'),
      // C.9.0 (KPI-01): a ratio is only as good as its weakest input; derived from simulated data it is simulated, not "calculated".
      tile('SELF-CONSUMPTION', pct(isPlanned ? null : d.selfConsumption), isPlanned || d.selfConsumption == null ? 'unavailable' : weakestSrc([d.provenance?.generation, d.provenance?.gridExport, 'calculated']), isPlanned || !d.figureNotes?.selfConsumption ? 'Share of the solar energy used on site' : sentence(d.figureNotes.selfConsumption)),
      tile('SOLAR SHARE OF USE', pct(isPlanned ? null : d.selfSufficiency), isPlanned || d.selfSufficiency == null ? 'unavailable' : weakestSrc([d.provenance?.consumption, d.provenance?.gridImport, 'calculated']), isPlanned || !d.figureNotes?.selfSufficiency ? 'Share of the consumption supplied by the sun' : sentence(d.figureNotes.selfSufficiency)),
      isPlanned ? tile('GRID IMPORT / EXPORT', '—', 'unavailable', 'No interface meter data yet', { size: '18px' }) : tile('GRID IMPORT / EXPORT', [d.gridImportKwh, d.gridExportKwh].map((v) => fmtKwh(v).replace(' ', '\u00A0')).join(' / '), weakestSrc([d.provenance?.gridImport, d.provenance?.gridExport]), d.gridImportKwh == null || d.gridExportKwh == null ? 'One direction has no meter data — shown as —' : gridNote(d.figureNotes) ?? 'Site interface meter', { size: '18px' }),
      tile('READINGS RECEIVED', isPlanned ? '—' : pct(d.dataCompleteness), isPlanned ? 'unavailable' : 'calculated', !isPlanned && nightsOnly(d) ? 'Every reading by day; the source has none at night' : 'Share of the expected 15-minute readings'),
    ];
    // B53: a day without data keeps its place. A channel that sent nothing is "—", never 0.
    // Before the first and after the last day of operation no day is "without data" (C.11A).
    const inService = (t: string) => !d.commissionedOn || (t.slice(0, 10) >= d.commissionedOn.slice(0, bucket === 'year' ? 4 : bucket === 'month' ? 7 : 10) && (!d.closedOn || t.slice(0, 10) <= d.closedOn));
    const series = wholePeriod(d.series, d.period, bucket, d.timezone).filter((x) => !silent(x) || inService(x.t)), none = series.filter(silent).length;
    const val = (v: number | null) => (v == null ? '—' : `${v.toLocaleString('en-GB', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} kWh`);
    if (series.length) {
      const max = Math.max(1, ...series.map((x) => Math.max(x.generationKwh ?? 0, x.consumptionKwh ?? 0)));
      const rawStep = max / 4, mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
      const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= rawStep)!;
      const nTicks = Math.ceil(max / step), nice = step * nTicks;
      for (let i = 0; i <= nTicks; i++) { const v = i * step; ticks.push({ pos: (i / nTicks) * 100 + '%', label: v >= 1000 ? v / 1000 + 'k' : String(Math.round(v * 10) / 10) }); }
      const last = series.reduce((a, x, i) => (silent(x) ? a : i), 0); // opens on the newest one that has data
      const sel = ui.dayIx == null ? last : Math.min(ui.dayIx, series.length - 1);
      days = series.map((x, i) => {
        const dt = new Date(x.t.slice(0, 10) + 'T12:00:00Z');
        const label = bucket === 'hour' ? `${x.t.slice(11, 13)}:00 ${dt.getUTCDate()} ${MON[dt.getUTCMonth()]}` : bucket === 'month' ? `${MON[dt.getUTCMonth()]} ${dt.getUTCFullYear()}` : bucket === 'year' ? String(dt.getUTCFullYear()) : `${dt.getUTCDate()} ${MON[dt.getUTCMonth()]}`;
        return {
          iso: bucket === 'hour' ? x.t.slice(0, 16) : bucket === 'month' ? x.t.slice(0, 7) : bucket === 'year' ? x.t.slice(0, 4) : x.t.slice(0, 10), label, genH: (((x.generationKwh ?? 0) / nice) * 100).toFixed(1) + '%', conH: (((x.consumptionKwh ?? 0) / nice) * 100).toFixed(1) + '%',
          tick: i % 5 === 4 || i === 0 ? label : '', mark: x.complete || silent(x) ? '' : '◌', silent: silent(x),
          aria: silent(x) ? `${label}: no data` : `${label}: generation ${x.generationKwh == null ? 'no data' : val(x.generationKwh)}, consumption ${x.consumptionKwh == null ? 'no data' : val(x.consumptionKwh)}${x.complete ? '' : `, incomplete ${bucket}`}`,
          pressed: i === sel ? 'true' : 'false', bg: i === sel ? '#F3F1EC' : 'transparent', pick: () => setUi((u) => (u.dayIx === i ? u : { ...u, dayIx: i })),
          genLabel: val(x.generationKwh), conLabel: val(x.consumptionKwh),
          dataLabel: silent(x) ? 'no data' : x.complete ? 'complete' : 'gaps · some 15-min intervals missing', dataFg: x.complete ? '#54576A' : '#7A4E06',
        };
      });
      const sx = series[sel]!;
      readout = { date: chartPeriod(sx.t, bucket), gen: val(sx.generationKwh), con: val(sx.consumptionKwh), state: silent(sx) ? 'no data received' : sx.complete ? `complete ${bucket}` : `◌ incomplete ${bucket} — some intervals missing` };
      chartLabel = `${BUCKET_TITLE[bucket]}, ${series.length} periods in local time (${d.timezone})${none ? `, ${none} without data` : ''}. Generation ${fmtKwh(d.generationKwh)}, consumption ${fmtKwh(d.consumptionKwh)}. Use Show table for values.`;
    } else {
      chartLabel = isPlanned ? 'No figures: this facility is planned.' : 'No intervals received in this period.';
    }
  }
  const writeEnergy = can('energy.write') && !isClosed;
  const writeWo = can('workorders.write') && !isClosed;
  const devStyle: Record<string, [string, string]> = { SIMULATED: [P.simulated.bg, P.simulated.fg], 'NO TELEMETRY': ['#F3F1EC', '#5F6270'], 'NOT CONNECTED': ['#F3F1EC', '#5F6270'], CONNECTED: ['#E6F4F0', '#0A6E55'], FAULTED: ['#FDF1EF', '#8E2B20'], MAINTENANCE: ['#EEF1FE', '#2B54D8'], PLANNED: ['#EEF1FE', '#2B54D8'] };
  // C.10.9: a list that could not be loaded is not a facility without equipment: the table, the warranty claims and the choices of the forms were empty without a word.
  const noEquipment = siteId && devices.error && !devices.data ? <ErrorState title="The equipment of this facility could not be loaded" detail={devices.error} onRetry={devices.reload} /> : null;
  const devList = (devices.data?.data ?? []).map((x) => {
    const integ = d?.integrations.find((i) => i.deviceId === x.id)?.assessment;
    const st = deviceState(x, isPlanned, d?.recordKind === 'synthetic');
    const w = x.warrantyState === 'unknown' ? 'warranty unknown' : `warranty ${x.warrantyState} · ${onDay(x.warrantyUntil)}`;
    return {
      id: x.id, kind: KIND[x.kind] ?? x.kind, make: x.manufacturer, model: x.model, status: st, bg: devStyle[st]![0], fg: devStyle[st]![1],
      route: integ ? `Possible connection: ${integ.paths.map((p) => ACCESS_PATH_WORDS[p as AccessPath] ?? p.replace(/_/g, ' ')).join(' or ')}. ${integ.status === 'verify' ? 'Access to be confirmed with the manufacturer.' : integ.status === 'tested' ? 'Tested.' : 'Access agreed with the manufacturer.'}` : 'No connection to this equipment: the nameplate only.',
      extra: `${x.serial ? 'S/N ' + x.serial + ' · ' : ''}${x.capacityKwh != null ? x.capacityKwh + ' kWh · ' : ''}${w}`, warnFg: x.warrantyState === 'expired' ? '#8E2B20' : x.warrantyState === 'expiring' ? '#7A4E06' : '#5F6270',
      canEdit: writeEnergy && !isPlanned,
      toggleLabel: x.status === 'faulted' ? 'Mark in service' : 'Mark faulted',
      toggle: () => act('dev-' + x.id, () => client.request('POST', `/v1/energy/devices/${x.id}/update`, { status: x.status === 'faulted' ? 'in_service' : 'faulted' }), `${KIND[x.kind] ?? x.kind} ${x.model} updated.`),
      raiseWo: () => { setDraft({ woKind: 'corrective', woTitle: `Investigate ${x.manufacturer} ${x.model}`, woDevice: x.id }); setUi((u) => ({ ...u, form: 'wo' })); },
    };
  });
  /** On the overview the first of them; all in Alarms & maintenance. What is open stands first. */
  const listed = <T,>(rows: T[], open: number, truncated?: boolean) => {
    const first = tab === 'overview' ? 8 : rows.length;
    return { rows: rows.slice(0, first), more: rows.length > first ? `${rows.length - first}${truncated ? ' or more' : ''} others are in Alarms & maintenance.` : endOfList({ truncated }, rows.length, open) };
  };
  // On the overview they are read; they are worked on in Alarms & maintenance.
  const alarms: AlarmRow[] = (d?.alarms ?? []).map((a) => {
    const works = !a.clearedAt && writeWo && tab === 'maintenance';
    return { id: a.id, severity: a.severity, message: a.message, open: !a.clearedAt, job: a.workOrder, acknowledged: a.acknowledgedAt ? onDay(a.acknowledgedAt, d?.timezone) : null, busy: ui.busy === 'ack-' + a.id || ui.busy === 'wo-' + a.id,
      meta: `${onDay(a.raisedAt, d?.timezone)} · ${a.clearedAt ? 'cleared ' + onDay(a.clearedAt, d?.timezone) : 'open'} · ${a.source}`,
      acknowledge: works && !a.acknowledgedAt ? () => void act('ack-' + a.id, () => client.request('POST', `/v1/alarms/${a.id}/acknowledge`, {}), 'Alarm acknowledged.') : undefined,
      raise: works && !a.workOrder ? () => void act('wo-' + a.id, () => alarmOnce.send({ energySiteId: d!.id, kind: 'corrective', title: `Investigate: ${a.message}`.slice(0, 200), alarmId: a.id, ...(a.deviceId ? { deviceId: a.deviceId } : {}) }, order), 'Work order raised from the alarm.') : undefined };
  });
  const workOrders: JobRow[] = (d?.workOrders ?? []).map((w) => {
    const mayAnswer = can('reports.acknowledge') && w.state === 'done' && !w.customerAck; // the customer; not everybody who only reads
    const dev = devList.find((x) => x.id === w.deviceId);
    const next = w.state === 'open' ? 'scheduled' : w.state === 'scheduled' ? 'in_progress' : w.state === 'in_progress' ? 'done' : null;
    return {
      id: w.id, title: w.title, state: w.state, busy: ui.busy === 'wo-' + w.id,
      meta: `${WO_KIND[w.kind] ?? w.kind}${dev ? ' · ' + dev.make + ' ' + dev.model : ''}${w.dueOn ? ' · due ' + onDay(w.dueOn) : ''}${w.completedAt ? ' · closed ' + onDay(w.completedAt, d?.timezone) : ''}`,
      findings: w.findings ?? '',
      // Customer acknowledgement (energy owner): confirm or dispute completed work. REAP sees the result.
      ack: w.customerAck ? `Customer ${w.customerAck.status}${w.customerAck.at ? ' ' + onDay(w.customerAck.at, d?.timezone) : ''}${w.customerAck.note ? ': ' + w.customerAck.note : ''}`
        : w.state === 'done' ? 'Awaiting customer confirmation' : '',
      accept: mayAnswer ? () => void act('wo-' + w.id, () => client.request('POST', `/v1/work-orders/${w.id}/customer-acknowledgement`, { status: 'accepted' }), 'Thank you. The work is confirmed.') : undefined,
      dispute: async () => {
        const note = await ask({ title: `Dispute “${w.title}”?`, consequence: 'REAP is told what is wrong and follows up. The work stays on record.', confirmLabel: 'Send dispute', reason: { label: 'What is wrong with this work?' } });
        if (note != null) void act('wo-' + w.id, () => client.request('POST', `/v1/work-orders/${w.id}/customer-acknowledgement`, { status: 'disputed', note }), 'Dispute sent to REAP.');
      },
      // C.10.1: send a technician to this job (Field work); the API decides whether this person may.
      planHref: next && (writeWo || (me?.permissions ?? []).includes('field.dispatch')) ? `#/field?job=${w.id}` : '',
      nextLabel: next === 'done' ? 'Close with findings' : next === 'in_progress' ? 'Start work' : 'Schedule',
      advance: !writeWo || !next ? undefined : () => {
        if (next === 'done') { setDraft({ findingsFor: w.id, findings: '' }); setUi((u) => ({ ...u, form: 'findings' })); return; }
        if (next) act('wo-' + w.id, () => client.request('POST', `/v1/work-orders/${w.id}/state`, { state: next }), `Work order moved to ${next.replace('_', ' ')}.`);
      },
    };
  });
  const closeForm = () => setUi((u) => ({ ...u, form: null }));
  const jobs = <SiteJobs {...listed(workOrders, workOrders.filter((w) => !['done', 'cancelled'].includes(w.state)).length, d?.workOrdersTruncated)} forms={{
    form: ui.form, draft, canWrite: writeWo && !!d, busy: ui.busy === 'wo' || ui.busy === 'wo-' + draft.findingsFor, closing: workOrders.find((w) => w.id === draft.findingsFor)?.title ?? '',
    set: (k) => (e) => setDraft((x) => ({ ...x, [k]: e.target.value })), open: () => { setDraft({ woKind: 'inspection' }); setUi((u) => ({ ...u, form: 'wo' })); }, close: closeForm,
    kinds: Object.entries(WO_KIND).map(([value, label]) => ({ value, label })), devices: devList.map((x) => ({ id: x.id, label: `${x.kind} · ${x.make} ${x.model}` })),
    submit: onSite(() => act('wo', () => jobOnce.send({
      energySiteId: d!.id, kind: draft.woKind ?? 'inspection', title: (draft.woTitle ?? '').trim(), ...(draft.woDue ? { dueOn: draft.woDue } : {}), ...(draft.woDevice ? { deviceId: draft.woDevice } : {}),
    }, order), 'Work order raised.')),
    submitFindings: () => act('wo-' + draft.findingsFor, () => client.request('POST', `/v1/work-orders/${draft.findingsFor}/state`, { state: 'done', findings: (draft.findings ?? '').trim() }), 'Work order closed with findings. Linked alarm cleared and equipment returned to service.'),
  }} />;
  const recData = rec.data && rec.data.recommendations.length ? rec.data : null;
  const r0 = recData?.recommendations[0];

  const download = async (format: 'html' | 'csv') => {
    if (!d) return;
    setUi((u) => ({ ...u, busy: 'report-' + format }));
    try {
      const body = await client.request<string>('GET', `/v1/energy/sites/${d.id}/report?format=${format}`);
      const blob = new Blob([body], { type: format === 'csv' ? 'text/csv;charset=utf-8' : 'text/html;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      if (format === 'html') window.open(url, '_blank', 'noopener');
      else { const a = document.createElement('a'); a.href = url; a.download = `${d.id}-report.csv`; document.body.appendChild(a); a.click(); a.remove(); }
      setTimeout(() => URL.revokeObjectURL(url), 30_000);
      toast(format === 'html' ? 'Report opened in a new tab — use Print → Save as PDF.' : 'CSV downloaded (formula-safe).');
    } catch (e) { toast(errText(e), 'warn'); }
    finally { setUi((u) => ({ ...u, busy: '' })); }
  };

  // Option text stays short (vendor and the path's short name): a long option cannot be shown in a dropdown and made
  // WebKit draw the select at its full text width (D66-21). The full description is shown under the form.
  const shortPath = (p: string) => { const h = p.split(/ — |; | \(|, /)[0]!.trim(); return h.length <= 32 ? h : `${h.slice(0, 32).replace(/\s+\S*$/, '')}…`; };
  const ingestAdapters = (adapters.data?.data ?? []).map((a) => ({ key: a.key, label: `${a.vendor} · ${shortPath(String(a.path))}`, detail: `${a.vendor} · ${a.path}` }));
  const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
  const rawRows = (raw.data?.data ?? []).slice(0, 6).map((r: any) => ({
    label: `${r.adapter} · ${r.sourceRef ?? ''}`, meta: `${(r.receivedAt ?? '').slice(0, 16).replace('T', ' ')} UTC · ${r.normalisedRows ?? 0} intervals${r.error ? ' · rejected: ' + r.error : ''}`,
    bg: r.error ? '#FDF1EF' : '#E6F4F0', fg: r.error ? '#8E2B20' : '#0A6E55', state: r.error ? 'REJECTED' : 'NORMALISED',
  }));

  const set = (k: string) => (e: { target: { value: string } }) => setDraft((x) => ({ ...x, [k]: e.target.value }));
  const signedIn = !!token && !!me;
  const v = {
    // Development sign-in only: link back to the Experience Centre (the QA entry point).
    centreUrl: auth.mode === 'dev' && !PUBLIC_DEMO ? experienceCentreUrl(location) : null, publicDemo: PUBLIC_DEMO,
    signedIn, isSignin: !token, isPortfolio: !!token && !siteId, isSite: signedIn && !!siteId && !!siteName, hasSite: !!d, waiting: waiting && !site.error, withPeriod: !waiting,
    accounts: auth.mode === 'oidc'
      ? [{ email: '', label: 'Sign in with your REAP account', note: auth.error || (auth.profile === 'staging' ? 'Closed beta · invited users only · simulated vendor data' : 'Managed identity provider'), scope: 'MFA for managers', pick: () => signIn('') }]
      : auth.mode === null ? (auth.error ? [{ email: '', label: 'Tropos Core cannot be reached', note: auth.error, scope: 'Retry', pick: () => { setAuth((a) => ({ ...a, error: '' })); setMetaTry((n) => n + 1); } }] : [])
      : ACCOUNTS.map((a) => ({ ...a, pick: () => signIn(a.email) })),
    userLine: me ? `${me.name} · ${me.roles.split(', ').map((r) => ROLE_LABEL[r] ?? r.replace(/_/g, ' ')).join(', ')}` : '',
    signOut, myData, myDataBusy: ui.busy === 'my-data',
    // The four parts of the application (C.10.6): beside every page, a facility included, so nobody has to go back first.
    question,
    sections: !token ? null : [
      { href: '#/', label: 'Assets', on: route.name === 'portfolio' ? 'page' : siteId ? 'true' : undefined },
      ...((me?.permissions ?? []).includes('workorders.read') ? [{ href: '#/maintenance', label: 'Maintenance', on: route.name === 'maintenance' ? 'page' : undefined }] : []),
      // C.9F.1: Field Manager — dispatch, review, sync exceptions and service delegations.
      ...((me?.permissions ?? []).some((p) => ['field.dispatch', 'field.review', 'delegations.manage', 'delegations.approve'].includes(p)) ? [{ href: '#/field', label: 'Field work', on: route.name === 'field' ? 'page' : undefined }] : []),
      // C.9E.1: Edge gateways, equipment communication and observed values (read-only acquisition).
      ...((me?.permissions ?? []).includes('energy.read') && !PUBLIC_DEMO ? [{ href: '#/edge', label: 'Edge & connectivity', on: route.name === 'edge' ? 'page' : undefined }] : []),
    ],
    // C.9.6.3 (B34): the portfolio has two views, assets and maintenance (#/maintenance), both limited by the API.
    portfolioTitle: VIEW_TITLE[route.name as keyof typeof VIEW_TITLE],
    portfolioWorkspace: signedIn && !siteId ? (<>
      {route.name === 'maintenance' ? <MaintenanceWorkspace fetcher={fetcher} sites={sites} sitesFailed={!!portfolio.error} />
        : route.name === 'field' ? <FieldWorkspace fetcher={fetcher} open={route.tab} permissions={me?.permissions ?? []} tenants={me?.tenants ?? []} sites={sites.map((x) => ({ id: x.id, tenantId: x.tenantId, name: x.name }))} toast={toast} />
        : route.name === 'edge' ? <EdgeWorkspace fetcher={fetcher} sites={sites.map((x) => ({ id: x.id, tenantId: x.tenantId, name: x.name }))} toast={toast}
            canWrite={(t) => (me?.tenants ?? []).some((m) => m.id === t && m.role === 'energy_manager')} />
        : route.name === 'privacy' ? <div style={{ marginTop: 12 }}><PrivacyPage key={token ?? ""} request={client.request} noticeKey="work" sections={WORK_NOTICE} failure={errText} actions={<Button loading={ui.busy === 'my-data'} onClick={() => void myData()}>Download my data</Button>}>
            {(me?.permissions ?? []).includes('organisation.export') ? <OrganisationCopy fetcher={fetcher} accountKey={token ?? ''} /> : null}
          </PrivacyPage></div>
        // Without an answer there is no portfolio to describe: no zeros, no "nothing needs attention" (C.10.6).
        : !portfolio.data ? (portfolio.error ? null : <PortfolioLoading />)
        : <><WaitingForYou key={token ?? ''} fetcher={fetcher} accountKey={token ?? ''} /><PortfolioWorkspace register={writeEnergy ? () => setUi((u) => ({ ...u, form: 'site-new' })) : undefined} sites={sites} closed={closedSites} pf={pf} periodLabel="last 30 days" work={siteWork.data?.attention ?? []} loadingWork={siteWork.loading} missing={!seesWork ? 'work-not-shared' : siteWork.error ? 'work' : null} /></>}
    </>) : token && !siteId && route.name === 'portfolio' && !account.error ? <PortfolioLoading /> : null,
    portfolioSub: route.name === 'maintenance' ? 'Work orders, due dates and attention across the facilities you can see' : route.name === 'field' ? 'Plan visits, check what technicians recorded, and approve service providers' : route.name === 'privacy' ? 'What Tropos holds about you, and how to get a copy' : route.name === 'edge' ? 'Gateways, equipment communication, telemetry freshness and observed values, shown as separate facts' : pf ? `Last 30 days${sites[0]?.period ? ` (${periodWords(sites[0].period)})` : ''} · ${operating.length} operating site${operating.length === 1 ? '' : 's'}${sites.length > operating.length ? ` + ${sites.length - operating.length} planned` : ''} · ${pf.dcKwp.toFixed(1)} kWp DC` : '',
    backToPortfolio: () => { location.hash = portfolioReturn(); },
    tabs: siteId ? SITE_TABS.map(([id, label]) => ({ id, label, href: `#/site/${siteId}/${id}`, current: id === tab, count: id === 'maintenance' ? (d?.alarms ?? []).filter((a) => !a.clearedAt).length || null : null })) : null,
    show: {
      tiles: tab === 'overview' || tab === 'performance', chart: tab === 'overview' || tab === 'performance', recommendation: tab === 'performance',
      equipment: tab === 'equipment', alarms: tab === 'overview' || tab === 'maintenance', workOrders: tab === 'overview' || tab === 'maintenance',
      clientReport: tab === 'reports', ingestion: tab === 'data',
    },
    site: !d ? { name: siteName ?? '', sub: ' ' } : d ? { name: d.name, sub: `${d.portfolio} · ${d.segment} · ${d.parish} · ${d.dcKwp.toFixed(1)} kWp${d.acKw != null ? ` / ${d.acKw.toFixed(0)} kW AC` : ''}${d.recordKind === 'synthetic' ? ' · synthetic demo asset' : d.recordKind === 'project' ? ' · REAP project record' : ''} · ${(d as any).dataByFile ? `readings by file, up to ${new Date(String((d as any).latestIntervalAt)).toLocaleString('en-GB', { timeZone: d.timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} local` : `${readingsFrom((d as any).latestProvenance)} ${(d as any).telemetryFreshness === 'live' ? 'up to date' : (d as any).telemetryFreshness === 'stale' ? `stale (latest ${new Date(String((d as any).latestIntervalAt)).toLocaleString('en-GB', { timeZone: d.timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })} local)` : 'not available'}`}${isPlanned ? ` · planned${d.commissionedOn ? ', target commissioning ' + onDay(d.commissionedOn) : ', not yet commissioned'}` : d.commissionedOn ? ' · commissioned ' + onDay(d.commissionedOn) : ''} · times in ${d.timezone}` } : { name: '', sub: '' },
    closed: isClosed ? { on: onDay(d!.closedOn), href: `#/site/${d!.id}/commissioning` } : null,
    siteTiles, days, ticks, readout, chartLabel, outsideService: outsideNote(d?.outsideService?.readings, !!isPlanned),
    showChart: !waiting && !ui.asTable && days.length > 0, showTable: !waiting && ui.asTable && days.length > 0,
    tableLabel: ui.asTable ? 'Show chart' : 'Show table', tablePressed: ui.asTable ? 'true' : 'false',
    toggleTable: () => setUi((u) => ({ ...u, asTable: !u.asTable })),
    devices: devList, devicesState: devices.data ? (devList.length ? null : 'none') : devices.error ? (tab === 'equipment' ? noEquipment : null) : 'loading', siteAlarms: <SiteAlarms {...listed(alarms, alarms.filter((a) => a.open).length, d?.alarmsTruncated)} />, siteJobs: jobs,
    // What people use every month stands before the simulator (stage 5).
    siteImport: d && tab === 'data' ? <EnergyDataCard key={d.id} siteId={d.id} siteName={d.name} timeZone={d.timezone} canWrite={writeEnergy} fetcher={fetcher} onImported={() => { site.reload(); portfolio.reload(); }} /> : null,
    hasRec: !!r0, rec: r0 ? { title: r0.title, rationale: r0.rationale, notice: `Decision support only. Tropos does not control inverters, batteries or chargers${recData?.chargingSiteId ? ` (linked charging site: ${recData.chargingSiteId})` : ''}.` } : { title: '', rationale: '', notice: '' },

    // Phase 2
    // Field work needs no facilities to be drawn. The line above it went away a moment later, and its tabs jumped by their own height from under the pointer (C.11A).
    loading: !!token && ((route.name !== 'portfolio' && account.loading && !me) || (route.name !== 'portfolio' && !((route.name === 'field' || route.name === 'privacy') && me) && portfolio.loading && !portfolio.data) || (!!siteId && site.loading && !d && !known)),
    // Phase 6.6: say what could not be loaded, in plain words (failureText), not only the server's message.
    // C.9.1 (C91-ENG-02): an account without an Energy role (for example an organisation administrator, who manages people
    // but sees no energy data by role) is told what is missing and who can grant it, not shown a technical load error.
    error: me && !me.permissions.includes('energy.read')
      ? `Your account has no access to energy data. ${me.tenants.some((t) => t.role === 'org_admin') ? 'As administrator you invite people, in Tropos Operations under Users & access. To see the facilities yourself you need the role Energy owner as well: another administrator of your organisation, or REAP, can give it to you.' : 'An administrator of your organisation, or REAP, can invite you with the role Energy owner or Energy manager.'}`
      : account.error && !me && token ? `Your account could not be read, so nothing is shown. ${account.error}`
      : portfolio.error ? `The portfolio could not be loaded. ${portfolio.error}` : site.error ? `This site could not be loaded. ${site.error}` : '',
    retry: me && !me.permissions.includes('energy.read') ? null : () => { account.reload(); portfolio.reload(); site.reload(); siteWork.reload(); }, // retrying cannot grant access
    toast: ui.toast, toastDot: ui.toast?.tone === 'warn' ? '#E8A93B' : '#3FC59A',
    busy: ui.busy,
    canWriteEnergy: writeEnergy && !!d, simulatedData: monitoring === 'simulated',
    form: ui.form, draft,
    openForm: (f: string) => () => { setDraft(f === 'device' ? { kind: 'inverter', adapter: 'none' } : {}); setUi((u) => ({ ...u, form: u.form === f ? null : f })); },
    closeForm,
    set,
    deviceKinds: Object.entries(KIND).map(([value, label]) => ({ value, label })),
    adapterOptions: [{ key: 'none', label: 'No telemetry (nameplate only)' }, ...ingestAdapters],
    ingestAdapters,
    ingestDetail: (ingestAdapters.find((a) => a.key === (draft.ingestAdapter ?? ingestAdapters[0]?.key)) ?? ingestAdapters[0])?.detail ?? '',
    submitDevice: onSite(() => act('device', () => client.request('POST', `/v1/energy/sites/${d!.id}/devices`, {
      kind: draft.kind ?? 'inverter', manufacturer: (draft.manufacturer ?? '').trim(), model: (draft.model ?? '').trim(), serial: (draft.serial ?? '').trim(),
      adapter: isPlanned ? 'none' : draft.adapter ?? 'none', ...(draft.ratedKw ? { ratedKw: Number(draft.ratedKw) } : {}), ...(draft.kind === 'battery' && draft.capacityKwh ? { capacityKwh: Number(draft.capacityKwh) } : {}), ...(draft.warrantyUntil ? { warrantyUntil: draft.warrantyUntil } : {}),
    }), 'Equipment added to the asset register.')),
    downloadHtml: () => download('html'), downloadCsv: () => download('csv'),
    simulate: onSite(() => act('ingest', async () => {
      const r: any = await client.request('POST', `/v1/integrations/${draft.ingestAdapter ?? ingestAdapters[0]?.key}/simulate`, { energySiteId: d!.id, date: draft.ingestDate || yesterday });
      if (r.duplicate) throw new TroposApiError(409, 'conflict', 'That payload was already received (duplicate, ignored).');
    }, 'Simulated vendor payload received, stored raw and normalised to 15-minute intervals.')),
    ingestDate: draft.ingestDate || yesterday,
    rawRows, noRaw: !!raw.data && rawRows.length === 0, rawError: raw.error && !raw.data ? raw.error : adapters.error && !adapters.data ? adapters.error : null, retryRaw: () => { raw.reload(); adapters.reload(); },
    isPlanned: !!isPlanned,
    chartTitle: BUCKET_TITLE[bucket],
    periodChips: <PeriodChips value={bucket} onPick={(b) => { setBucket(b as 'day'); setUi((u) => ({ ...u, dayIx: null })); }} />,
    portfolioExtras: route.name !== 'portfolio' ? null : (<>
      {can('energy.write') ? (ui.form === 'site-new'
      ? <SiteForm mode="create" tenants={[...new Map((me?.tenants ?? []).filter((t) => t.role === 'energy_manager' || t.role === 'platform_admin').map((t) => [t.id, { id: t.id, name: t.name }])).values()]}
          onCancel={() => setUi((u) => ({ ...u, form: null }))}
          onSave={(f) => void act('site', () => client.request('POST', '/v1/energy/sites', { tenantId: f.tenantId, portfolio: f.portfolio, id: f.id, name: f.name, segment: f.segment, parish: f.parish, lat: Number(f.lat), lng: Number(f.lng), dcKwp: Number(f.dcKwp), ...(f.acKw ? { acKw: Number(f.acKw) } : {}), refYieldPerDay: Number(f.refYieldPerDay || 4.4), ...(f.targetCommissioningOn ? { targetCommissioningOn: f.targetCommissioningOn } : {}) }), 'Site registered. Next: say since when it has been in service.').then((done) => { if (done) location.hash = `#/site/${f.id}/commissioning`; })} />
      : <button onClick={() => setUi((u) => ({ ...u, form: 'site-new' }))} style={{ marginTop: '16px', minHeight: '34px', padding: '0 13px', border: '1px solid #174C4F', borderRadius: '8px', background: '#174C4F', color: '#F6F5F2', font: '600 12.5px Archivo,sans-serif', cursor: 'pointer' }}>Register a client site</button>) : null}
      {/* C.7.4: reporting consent for the organisation's administrator (Energy-only customers need no Operations access). */}
      {(me?.tenants ?? []).some((t) => t.role === 'org_admin')
        ? <ReportingConsentCard client={client} toast={(m, tone) => toast(m, tone)} tenants={[...new Map((me?.tenants ?? []).filter((t) => t.role === 'org_admin').map((t) => [t.id, { id: t.id, name: t.name }])).values()]} />
        : null}
    </>),
    // C.9.6.3: the answers an asset manager needs first lead the overview, above the period tiles and chart.
    siteGlance: isClosed ? null : d && waiting && tab === 'overview' ? <div className="tp-root" style={{ marginBottom: 12 }}><Skeleton height={148} /></div> : d && tab === 'overview' ? <div className="tp-root" style={{ marginBottom: 12 }}><SiteStatus site={d} period={periodWords(d.period, d.timezone)} work={workToDo(d.workOrders ?? [], localDate(new Date(), d.timezone), writeWo || !can('reports.acknowledge'))} /></div> : null,
    siteExtras: d ? (<>
      {tab === 'commissioning' && can('energy.write') ? (ui.form === 'site-edit'
        ? <SiteForm mode="edit" initial={{ name: d.name, dcKwp: String(d.dcKwp), acKw: d.acKw == null ? '' : String(d.acKw), refYieldPerDay: String(d.refYieldPerDay),
            ...(d.tariffs ? { currency: d.tariffs.currency ?? '', importTariff: inUnits(d.tariffs.importMinorPerKwh), exportCredit: inUnits(d.tariffs.exportCreditMinorPerKwh), tariffsConfirmed: d.tariffs.confirmed ? 'yes' : '', tariffSource: d.tariffs.source ?? '', tariffEffectiveFrom: d.tariffs.effectiveFrom ?? '', tariffEffectiveTo: d.tariffs.effectiveTo ?? '' } : {}) }} onCancel={() => setUi((u) => ({ ...u, form: null }))}
            onSave={(f, shown) => { const send = siteChanges(shown, f); if (Object.keys(send).length) void act('site-edit', () => client.request('POST', `/v1/energy/sites/${d.id}/update`, send), 'Site updated.'); else setUi((u) => ({ ...u, form: null })); }} />
        : <button onClick={() => setUi((u) => ({ ...u, form: 'site-edit' }))} style={{ marginTop: '12px', minHeight: '30px', padding: '0 11px', border: '1px solid #D8D5CF', borderRadius: '8px', background: '#fff', font: '600 12px Archivo,sans-serif', cursor: 'pointer' }}>Edit site details</button>) : null}
      {tab === 'commissioning' ? <MainAndSide main={<CommissioningCard siteId={d.id} fetcher={fetcher} toast={toast} onChanged={() => { setSetup((x) => x + 1); site.reload(); portfolio.reload(); }} canDecide={!!me?.tenants.some((t) => t.role === 'energy_owner' || t.role === 'energy_manager' || t.role === 'org_admin')} />}
        side={<><LifecycleCards key={`life-${setup}`} siteId={d.id} fetcher={fetcher} toast={toast} onChanged={() => { site.reload(); portfolio.reload(); }} />
          {isClosed ? null : <OnboardingCard key={`setup-${setup}`} siteId={d.id} fetcher={fetcher} />}</>} /> : null}
      <Stack>
        {/* C.9.5: Overview stays concise; onboarding and commissioning have their own tab, linked from a summary. */}
        {tab === 'overview' && !isClosed ? <SetupSummary siteId={d.id} fetcher={fetcher} href={`#/site/${d.id}/commissioning`} /> : null}
        {tab === 'resource' ? <SolarResourceCard client={client} kWp={d.dcKwp} siteName={d.name} /> : null}
        {tab === 'performance' && !isPlanned && !isClosed ? <OutputCheckCard key={`output-${d.id}`} client={client} siteId={d.id} toast={toast} onOrdered={() => site.reload()} /> : null}
        {tab === 'performance' && !isPlanned ? <CopilotCard key={d.id} client={client} siteId={d.id} /> : null}
        {/* C.9.6.2 (B31): controlled reports; every permission (prepare, approve, issue, acknowledge, money) is enforced by the API. */}
        {tab === 'reports' ? <ReportsWorkspace siteId={d.id} fetcher={fetcher} toast={toast} backHref={`#/site/${d.id}/overview`} /> : null}
        {tab === 'documents' ? <DocumentsCard client={client} siteId={d.id} canWrite={writeEnergy || writeWo} act={act} download={downloadDoc} upload={(file, kind) => uploadFile('energy_site', d.id, file, kind)} /> : null}
        {tab === 'maintenance' || tab === 'inspections' ? noEquipment : null}
        {tab === 'maintenance' ? <MaintenanceCard client={client} siteId={d.id} canWrite={writeWo} act={act} devices={devList.map((x) => ({ id: x.id, label: `${x.kind} · ${x.make} ${x.model}` }))} jobs={(d.workOrders ?? []).filter((w) => !['done', 'cancelled'].includes(w.state))} /> : null}
        {tab === 'maintenance' && (me?.permissions ?? []).includes('workorders.read') ? <SiteVisits siteId={d.id} fetcher={fetcher} /> : null}
        {tab === 'inspections' ? <InspectionsCard client={client} siteId={d.id} canRecord={writeWo} canDecide={writeEnergy} act={act} devices={devList.map((x) => ({ id: x.id, label: `${x.kind} · ${x.make} ${x.model}` }))} upload={(findingId, file) => uploadFile('finding', findingId, file, 'closure_evidence')} /> : null}
        {tab === 'documents' && noEquipment ? noEquipment : null}
        {tab === 'documents' ? (devList.length ? <WarrantyCard client={client} siteId={d.id} canWrite={writeEnergy} act={act} devices={devList.map((x) => ({ id: x.id, label: `${x.kind} · ${x.make} ${x.model}` }))} /> : null) : null}
        {tab === 'equipment' ? (devList.length ? <HistoryCard client={client} devices={devList.map((x) => ({ id: x.id, label: `${x.kind} · ${x.make} ${x.model}` }))} /> : null) : null}
      </Stack>
      {tab === 'reports' ? <ScheduleReport client={client} siteId={d.id} canWrite={writeEnergy} act={act} toast={toast} /> : null}
    </>) : null,
  };
  return <Template v={v} />;
}
