// Live-mode domain hook: everything the Driver reads from or writes to Tropos Core.
// Account and vehicles, wallet and top-ups, charging history with receipts, the
// charging journey (start → poll → stop → priced receipt), and support / refund
// requests. Demo mode never calls this; it keeps the design's bundled fixtures.
//
// Rules (Phase 5.4):
//  - The session on screen is always the last state Tropos Core returned. A failed or timed-out request
//    never changes it, and never moves the driver to "complete".
//  - Polling survives errors (backoff, "reconnecting" state) and resumes when the app returns to the foreground.
//  - Start, stop and top-up are guarded against duplicate submission; a retried start reuses its
//    idempotency key so the server returns the same session instead of opening a second one.
//  - Signing out clears every account-specific value and discards responses still in flight.
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState as RNAppState } from 'react-native';
import type { VehicleCreateRequest, VehicleDto } from '@tropos/shared';
import { idempotencyKey, ownDataCopy, TroposApiError, type ChargingSummary, type HomeChargingInput, type HomeChargingLog, type LedgerEntry, type ResolvedCharger, type Spending } from '@tropos/api-client';
import { api, API_URL, describeError, fetchSites, IS_LIVE, onSessionExpired, pickConnector, type LiveSession } from '../data/live';
import { oidcSignIn, signInSandbox, signOut as authSignOut } from '../data/auth';
import { deliverFile } from '../data/files';
import { registerForPush } from '../data/device';
import { ALL_SITES, replaceSites, siteById, type Site } from '../data/sites';

const findSite = (id: string) => ALL_SITES.find((s) => s.id === id) ?? null;
import { CHARGING_SITES } from '@tropos/shared/fixtures';
import { clearSiteCache, loadSiteCache, saveSiteCache, toCachedSites } from '../data/siteCache';
import type { SessionAnswer } from '../components/SessionQuestions';
import type { MyCase, ReportCall } from './reports';
import { OPEN_STATES, startProblem, stopProblem, topupIsOver, topupProblem, type StartProblem } from './chargingFlow';

export { historyItem, type LiveHistoryItem } from './liveMapping';
import { historyItem, homeChargingRange, type HomeChargingPeriod, type LiveHistoryItem } from './liveMapping';
import { createPagedLoader, createRequestGate, type PagedState } from './pagedLoader';

type Notification = { id: string; kind: string; title: string; body: string; createdAt: string; readAt: string | null; refType: string | null; refId: string | null };
const isOpen = (state: string) => (OPEN_STATES as readonly string[]).includes(state);
/** A fleet vehicle assigned to the driver is billed to the fleet's account (the server checks the assignment);
 *  the driver's own vehicle, or none, pays from the wallet. */
export const payFor = (veh: Pick<VehicleDto, 'ownership'> | null): 'wallet' | 'fleet_account' => (veh?.ownership === 'fleet' ? 'fleet_account' : 'wallet');
const POLL_MS = 1500;
const MAX_BACKOFF_MS = 15_000;

export function useLiveDriver() {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sitesV, setSitesV] = useState(0);
  // When the registry on screen is an offline copy: when it was saved (null = registry is current).
  const [sitesCachedAt, setSitesCachedAt] = useState<string | null>(null);
  // Live mode could not load any registry: the bundled reference list is on screen with status unknown.
  const [sitesUnavailable, setSitesUnavailable] = useState(false);
  /** When the current registry was received from Tropos (connector availability is as of this time). */
  const [sitesFetchedAt, setSitesFetchedAt] = useState<string | null>(null);
  const [balanceMinor, setBalanceMinor] = useState<number | null>(null);
  const [walletCurrency, setWalletCurrency] = useState<string | null>(null);
  const [ledger, setLedger] = useState<LedgerEntry[]>([]);
  const [history, setHistory] = useState<LiveHistoryItem[]>([]);
  /** Cursor for the next page of history (null = no more), and the server spending summary for this month. */
  const [historyNext, setHistoryNext] = useState<string | null>(null);
  const [spending, setSpending] = useState<Spending | null>(null);
  /** Favourite charging sites, stored on the account (GET/POST /v1/me/favourites). */
  const [favourites, setFavourites] = useState<string[]>([]);
  const [spendingError, setSpendingError] = useState(false);
  /** C.9.3: measured charging summary (own completed sessions, last 12 months); null + error = show "—". */
  const [chargingSummary, setChargingSummary] = useState<ChargingSummary | null>(null);
  const [chargingSummaryError, setChargingSummaryError] = useState(false);
  /** C.9.4.6: the driver's manual home-charging log (entered by the driver, never measured). */
  // C.9.5: the log is paged; the selected reporting period drives both the page and the (whole-period) totals.
  // C.9.6 §15.6: request sequencing lives in createPagedLoader (unit-tested): a slow response for an earlier period, an
  // earlier load of the same period, a load-more started before a period change, or any response after sign-out or
  // unmount is discarded and never overwrites newer state. Nothing is retried automatically.
  const [hc, setHc] = useState<PagedState<HomeChargingPeriod, HomeChargingLog>>({ period: '12m', page: null, error: false, loading: false, loadingMore: false });
  const hcLoader = useRef<ReturnType<typeof createPagedLoader<HomeChargingPeriod, HomeChargingLog['data'][number], HomeChargingLog>> | null>(null);
  if (!hcLoader.current) {
    hcLoader.current = createPagedLoader<HomeChargingPeriod, HomeChargingLog['data'][number], HomeChargingLog>({
      initial: '12m',
      fetch: (period, cursor) => { const { from, to } = homeChargingRange(period); return api.homeCharging({ from, to, limit: 20, ...(cursor ? { cursor } : {}) }); },
      onChange: setHc,
    });
  }
  const loadHomeCharging = useCallback(() => hcLoader.current!.reload(), []);
  // C.9.6 (B28): the charging-analytics period (calendar months) with the same stale-response rule.
  const [summaryMonths, setSummaryMonthsState] = useState<number>(12);
  const summaryMonthsRef = useRef(12);
  const summaryGate = useRef(createRequestGate());
  const loadSummary = useCallback((months: number = summaryMonthsRef.current) => {
    const e0 = epoch.current; const t = summaryGate.current.next();
    return api.chargingSummary({ months }).then((x) => { if (e0 === epoch.current && summaryGate.current.isCurrent(t)) { setChargingSummary(x); setChargingSummaryError(false); } })
      .catch(() => { if (e0 === epoch.current && summaryGate.current.isCurrent(t)) setChargingSummaryError(true); });
  }, [api]);
  // Unmount (and React's development double-mount): drop responses in flight. reset() rather than dispose(), so a
  // re-mount that loads again still works.
  useEffect(() => () => { hcLoader.current?.reset(hcLoader.current.state.period); summaryGate.current.invalidate(); }, []);
  const [vehicles, setVehicles] = useState<VehicleDto[]>([]);
  const [vehiclesLoaded, setVehiclesLoaded] = useState(false);
  const [cases, setCases] = useState<MyCase[]>([]);
  // C.10.3C: an empty list that failed to load is not an empty list. null = not loaded yet.
  const [casesOk, setCasesOk] = useState<boolean | null>(null);
  const [historyOk, setHistoryOk] = useState<boolean | null>(null);
  const [notificationsOk, setNotificationsOk] = useState<boolean | null>(null);
  const [session, setSession] = useState<LiveSession | null>(null);
  /** Why a start was refused for payment reasons (opens the payment sheet), or null. */
  const [declined, setDeclined] = useState<Extract<StartProblem, { kind: 'insufficient_balance' | 'currency_mismatch' }> | null>(null);
  const [auth, setAuth] = useState<'checking' | 'signed-in' | 'sign-in-required'>(IS_LIVE ? 'checking' : 'signed-in');
  const [recovered, setRecovered] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [privacy, setPrivacy] = useState<any>(null);
  const [me, setMe] = useState<{ displayName: string; email: string } | null>(null);
  // Subsystems offered by this deployment (GET /v1/capabilities). null = unknown (offline): the server still enforces.
  const [capabilities, setCapabilities] = useState<Record<string, { mode: string; label: string }> | null>(null);
  /** Session polling health: 'retrying' while Tropos cannot be reached (the last known state stays on screen). */
  const [link, setLink] = useState<'ok' | 'retrying'>('ok');
  const [lastSyncAt, setLastSyncAt] = useState<string | null>(null);
  const [busy, setBusy] = useState<{ start: boolean; stop: boolean; topup: boolean; report: boolean }>({ start: false, stop: false, topup: false, report: false });
  const [stopError, setStopError] = useState<string | null>(null);

  const vehiclesRef = useRef<VehicleDto[]>([]);
  const sessionRef = useRef<LiveSession | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollId = useRef<string | null>(null);
  const failures = useRef(0);
  const inflight = useRef({ start: false, stop: false, topup: false, report: false, history: false });
  const pendingStart = useRef<{ sig: string; key: string } | null>(null);
  const pendingTopup = useRef<{ amount: number; key: string } | null>(null);
  // Incremented on sign-out / account change: any response from the previous account is dropped.
  const epoch = useRef(0);

  const showSession = useCallback((s: LiveSession | null) => { sessionRef.current = s; setSession(s); }, []);
  const setBusyFlag = (k: 'start' | 'stop' | 'topup' | 'report', v: boolean) => { inflight.current[k] = v; setBusy((b) => ({ ...b, [k]: v })); };

  const stopPolling = useCallback(() => {
    if (pollTimer.current) clearTimeout(pollTimer.current);
    pollTimer.current = null; pollId.current = null; failures.current = 0;
  }, []);

  // C.4 (CI flake on d3d2109, "switching accounts"): one failed request (wallet, history or vehicles) used to reject
  // the whole refresh, so vehiclesLoaded stayed false and Home waited forever with no retry. Each part now applies on
  // its own; a refresh with a failed required part throws (callers report it) and is retried in the background.
  // C.10.7: only the newest refresh is applied. One that began before a top-up and was answered after it put the old balance back.
  const refreshGate = useRef(createRequestGate());
  const refresh = useCallback(async () => {
    const e0 = epoch.current, t = refreshGate.current.next(), old = () => e0 !== epoch.current || !refreshGate.current.isCurrent(t);
    const [w, h, c, v, sp] = await Promise.allSettled([api.wallet(), api.sessionsPage({ limit: 50 }), api.myCases(), api.vehicles('mine'),
      api.spending().then((x) => ({ ok: true as const, x })).catch(() => ({ ok: false as const, x: null }))]);
    if (old()) return;
    // Not required for the app to work: loaded alongside, and a failure only shows "—" on the analytics screen.
    void loadSummary();
    void loadHomeCharging();
    if (v.status === 'fulfilled') { vehiclesRef.current = v.value.data; setVehicles(v.value.data); setVehiclesLoaded(true); }
    if (w.status === 'fulfilled') { setBalanceMinor(w.value.balance.amountMinor); setWalletCurrency(w.value.balance.currency); setLedger(w.value.ledger); }
    if (h.status === 'fulfilled') {
      setHistory(h.value.data.filter((s) => s.state === 'completed' || s.state === 'failed').map((s) => historyItem(s, vehiclesRef.current, (id) => findSite(id)?.timeZone)));
      setHistoryNext(h.value.nextBefore);
    }
    setHistoryOk(h.status === 'fulfilled');
    if (sp.status === 'fulfilled') { setSpending(sp.value.x); setSpendingError(!sp.value.ok); }
    if (c.status === 'fulfilled') setCases(c.value.data as MyCase[]);
    setCasesOk(c.status === 'fulfilled');
    const [n, pv, m, fav] = await Promise.all([api.request('GET', '/v1/notifications').catch(() => null), api.request('GET', '/v1/me/privacy').catch(() => null), api.me().catch(() => null),
      api.request<{ siteIds: string[] }>('GET', '/v1/me/favourites').catch(() => null)]);
    if (old()) return;
    if (fav) setFavourites(fav.siteIds);
    if (m) setMe({ displayName: m.user.displayName, email: m.user.email });
    if (n) setNotifications(n.data);
    setNotificationsOk(!!n);
    if (pv) setPrivacy(pv);
    const failed = [w, h, v].find((x) => x.status === 'rejected') as PromiseRejectedResult | undefined;
    if (failed) throw failed.reason;
  }, []);

  /** Refresh, and on failure try again in the background (twice, backing off) while the same account is signed in. */
  const refreshWithRetry = useCallback(async () => {
    const e0 = epoch.current;
    try { await refresh(); } catch (e) {
      for (const ms of [1500, 4000]) {
        await new Promise((r) => setTimeout(r, ms));
        if (e0 !== epoch.current) return;
        try { await refresh(); return; } catch { /* next attempt */ }
      }
      if (e0 === epoch.current) setError(`Some account data could not be loaded. ${describeError(e)}`);
    }
  }, [refresh]);

  /**
   * C.10.3C: reload after something was saved. A reload that fails never turns a finished action into "it failed": the
   * driver would then top up, report or register a second time. It is retried in the background and says so if it stays.
   */
  const reload = useCallback(async () => { try { await refresh(); } catch { void refreshWithRetry(); } }, [refresh, refreshWithRetry]);

  /** Watch a session until it ends. Errors never end the watch: they back off and show "reconnecting". */
  const pollSession = useCallback((id: string, immediate = false) => {
    if (pollTimer.current) clearTimeout(pollTimer.current);
    pollId.current = id;
    const e0 = epoch.current;
    const tick = async () => {
      if (pollId.current !== id || e0 !== epoch.current) return;
      try {
        const x = await api.session(id);
        if (pollId.current !== id || e0 !== epoch.current) return;
        failures.current = 0; setLink('ok'); setLastSyncAt(new Date().toISOString());
        showSession(x);
        if (!isOpen(x.state)) { stopPolling(); void refresh().catch(() => { /* wallet refresh retried on next screen */ }); return; }
      } catch {
        failures.current += 1; setLink('retrying');
      }
      const delay = failures.current === 0 ? POLL_MS : Math.min(MAX_BACKOFF_MS, POLL_MS * 2 ** failures.current);
      pollTimer.current = setTimeout(() => { void tick(); }, delay);
    };
    pollTimer.current = setTimeout(() => { void tick(); }, immediate ? 0 : POLL_MS);
  }, [refresh, showSession, stopPolling]);

  /** Find an open session for this account (app restart, lost connection, another device). */
  const recover = useCallback(async () => {
    const e0 = epoch.current;
    const list = await api.sessions('mine');
    const open = list.data.find((x) => isOpen(x.state));
    if (!open || e0 !== epoch.current) return false;
    const s = await api.session(open.id);
    if (e0 !== epoch.current) return false;
    showSession(s);
    setRecovered(true);
    if (isOpen(s.state)) pollSession(s.id);
    return true;
  }, [pollSession, showSession]);

  // Current registry from Tropos; on failure the offline copy (status unknown, age shown), else the
  // bundled reference list marked unknown. The error is rethrown so the caller reports it.
  const loadSites = useCallback(async () => {
    try {
      const sites = await fetchSites();
      setSitesV(replaceSites(sites)); setSitesCachedAt(null); setSitesUnavailable(false); setSitesFetchedAt(new Date().toISOString());
      saveSiteCache(sites).catch(() => { /* cache is a convenience */ });
    } catch (e) {
      const c = await loadSiteCache();
      if (c) { setSitesV(replaceSites(toCachedSites(c.sites, c.savedAt))); setSitesCachedAt(c.savedAt); }
      else { setSitesV(replaceSites(toCachedSites(CHARGING_SITES, null))); setSitesUnavailable(true); }
      throw e;
    }
  }, []);

  const load = useCallback(async () => {
    // A site-list failure leaves the offline copy (or the reference list) on screen; it must not stop the account load.
    await loadSites().catch(() => { /* shown as cached or unavailable by loadSites */ });
    await refreshWithRetry();
    await recover();
    setReady(true);
    registerForPush().catch(() => { /* push is optional; notifications remain in-app */ });
  }, [refreshWithRetry, recover, loadSites]);

  useEffect(() => {
    if (!IS_LIVE) return;
    let cancelled = false;
    (async () => {
      try {
        fetch(`${API_URL}/v1/capabilities`).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!cancelled && j) setCapabilities(j.capabilities); }).catch(() => { /* server enforces regardless */ });
        const state = await signInSandbox();
        if (cancelled) return;
        setAuth(state);
        if (state === 'signed-in') await load();
        else await loadSites(); // public registry is visible before sign-in
      } catch (e) {
        if (!cancelled) {
          setError(`Live data unavailable. ${describeError(e)}`);
          await loadSites().catch(() => { /* offline copy or reference list now on screen */ });
        }
      }
    })();
    return () => { cancelled = true; stopPolling(); };
  }, [load, loadSites, stopPolling]);

  // Back in the foreground: re-read the session at once (the charger kept going while the app slept),
  // or look for one that was opened elsewhere.
  useEffect(() => {
    if (!IS_LIVE) return;
    const sub = RNAppState.addEventListener('change', (st) => {
      if (st !== 'active' || auth !== 'signed-in') return;
      const s = sessionRef.current;
      if (s && isOpen(s.state)) pollSession(s.id, true);
      else void recover().catch(() => { /* offline: banner shows; retried on next foreground */ });
      void loadSites().catch(() => { /* the offline copy is shown with its age */ });
    });
    return () => sub.remove();
  }, [auth, pollSession, recover, loadSites]);

  // Availability goes out of date while the app stays open: re-read the registry every 2 minutes.
  useEffect(() => {
    if (!IS_LIVE) return;
    const t = setInterval(() => { if (RNAppState.currentState === 'active') void loadSites().catch(() => { /* offline copy shown with its age */ }); }, 120_000);
    return () => clearInterval(t);
  }, [loadSites]);

  /** Re-read the registry so a tariff published in Operations shows up here. */
  const refreshSites = useCallback(async () => {
    try { await loadSites(); } catch (e) { setError(describeError(e)); }
  }, [loadSites]);

  /** Start with one idempotency key per intent: a retry after a timeout reuses it, so the server returns the
   *  session it may already have opened rather than a second one. */
  const startWith = useCallback(async (req: { siteId: string; chargerId: string; connectorNo: number; vehicleId?: string; expectedTariffVersionId?: string; paymentMethod?: 'wallet' | 'fleet_account' }): Promise<boolean> => {
    if (inflight.current.start) return false;
    if (capabilities?.charging?.mode === 'off') { setError('Charging is not available in this Tropos deployment yet. Station information is shown for reference only.'); return false; }
    const sig = JSON.stringify(req);
    const key = pendingStart.current?.sig === sig ? pendingStart.current.key : idempotencyKey('ses');
    pendingStart.current = { sig, key };
    setBusyFlag('start', true); setError(null); setDeclined(null);
    const e0 = epoch.current;
    try {
      const s = await api.startSession({ ...req, idempotencyKey: key });
      pendingStart.current = null;
      if (e0 !== epoch.current) return false;
      if (s.state === 'failed') { setError(`The charger did not start: ${s.failureReason ?? 'no reason given'}. Nothing was charged.`); return false; }
      showSession(s); setRecovered(false); setStopError(null); pollSession(s.id);
      return true;
    } catch (e) {
      const p = startProblem(e);
      if (p.kind === 'unconfirmed') {
        // The start may have reached the charger. Look before saying anything; keep the key for a retry.
        const found = await recover().catch(() => false);
        if (found) { pendingStart.current = null; return true; }
        setError('Tropos did not confirm the start and no session was found. Nothing is charging. Check your connection and try again.');
        return false;
      }
      pendingStart.current = null;
      if (p.kind === 'active_session') {
        const s = await api.session(p.sessionId).catch(() => null);
        if (s && e0 === epoch.current) { showSession(s); setRecovered(true); if (isOpen(s.state)) pollSession(s.id); return true; }
      }
      if (p.kind === 'insufficient_balance' || p.kind === 'currency_mismatch') { setDeclined(p); return false; }
      if (p.kind === 'tariff_changed') await loadSites().catch(() => { /* error below explains */ });
      setError(p.message);
      return false;
    } finally { setBusyFlag('start', false); }
  }, [capabilities, pollSession, recover, showSession, loadSites]);

  const start = useCallback(async (siteId: string, vehicleIx: number): Promise<boolean> => {
    const site: Site = siteById(siteId);
    const veh = vehiclesRef.current[vehicleIx] ?? vehiclesRef.current[0] ?? null;
    if (site.status !== 'live') { setError(`${site.name} is not commissioned yet. Charging is not possible there.`); return false; }
    const k = pickConnector(site, veh?.inlet ?? null);
    if (!k) { setError(veh ? `No free ${veh.inlet}-compatible connector at ${site.name} right now.` : `No free connector at ${site.name} right now.`); return false; }
    return startWith({ siteId: site.id, chargerId: k.chargerId, connectorNo: k.connectorNo, ...(veh ? { vehicleId: veh.id } : {}), ...(site.tariff ? { expectedTariffVersionId: site.tariff.id } : {}), paymentMethod: payFor(veh) });
  }, [startWith]);

  const startScanned = useCallback(async (r: Pick<ResolvedCharger, 'siteId' | 'chargerId' | 'connectorNo' | 'tariff'>, vehicleIx: number) => {
    const veh = vehiclesRef.current[vehicleIx] ?? vehiclesRef.current[0] ?? null;
    return startWith({ siteId: r.siteId, chargerId: r.chargerId, connectorNo: r.connectorNo, ...(veh ? { vehicleId: veh.id } : {}), ...(r.tariff ? { expectedTariffVersionId: r.tariff.id } : {}), paymentMethod: payFor(veh) });
  }, [startWith]);

  /** Ask the charger to stop. Returns nothing about success: the session's state (polled) is the answer. */
  const stop = useCallback(async () => {
    const s0 = sessionRef.current;
    if (!s0 || inflight.current.stop) return;
    setBusyFlag('stop', true); setStopError(null);
    const e0 = epoch.current;
    try {
      const s = await api.stopSession(s0.id);
      if (e0 === epoch.current) showSession(s);
    } catch (e) {
      if (e0 === epoch.current) setStopError(stopProblem(e));
    } finally {
      setBusyFlag('stop', false);
      const cur = sessionRef.current;
      if (cur && isOpen(cur.state) && e0 === epoch.current) pollSession(cur.id, true);
      else if (cur && e0 === epoch.current) void refresh().catch(() => { /* shown on next refresh */ });
    }
  }, [pollSession, refresh, showSession]);

  /** Top up in the wallet's own currency. A retry of the same amount reuses its key (no double credit). */
  const topup = useCallback(async (amountMajor: number): Promise<boolean> => {
    if (inflight.current.topup) return false;
    const amountMinor = Math.round(amountMajor * 100);
    const key = pendingTopup.current?.amount === amountMinor ? pendingTopup.current.key : idempotencyKey('top');
    pendingTopup.current = { amount: amountMinor, key };
    setBusyFlag('topup', true);
    try { await api.topup(amountMinor, key); pendingTopup.current = null; await reload(); return true; }
    catch (e) { if (topupIsOver(e)) pendingTopup.current = null; setError(topupProblem(e) ?? describeError(e)); return false; }
    finally { setBusyFlag('topup', false); }
  }, [reload]);

  /** Send a report or a refund request (state/reports.ts decides which). One at a time: a second tap sends nothing. */
  const reportIssue = useCallback(async (call: ReportCall): Promise<string | null> => {
    if (inflight.current.report) return null;
    setBusyFlag('report', true);
    try {
      const id = call.kind === 'refund'
        ? (await api.refundRequest(call.sessionId, { amountMinor: call.amountMinor, reason: call.reason })).id
        : (await api.reportIssue({ category: call.category, ...(call.sessionId ? { sessionId: call.sessionId } : {}), ...(call.siteId ? { siteId: call.siteId } : {}), description: call.description })).id;
      await reload();
      return id;
    } catch (e) { setError(describeError(e)); return null; }
    finally { setBusyFlag('report', false); }
  }, [reload]);

  /** Next page of charging history (appended; never replaces what is on screen). */
  const loadMoreHistory = useCallback(async () => {
    // One page at a time (a second tap would add the same sessions again), and only to the list it was asked for.
    if (!historyNext || inflight.current.history) return;
    inflight.current.history = true;
    const e0 = epoch.current, t = refreshGate.current.current();
    try {
      const h = await api.sessionsPage({ limit: 50, before: historyNext });
      if (e0 !== epoch.current || !refreshGate.current.isCurrent(t)) return;
      setHistory((cur) => [...cur, ...h.data.filter((s) => s.state === 'completed' || s.state === 'failed').map((s) => historyItem(s, vehiclesRef.current, (id) => findSite(id)?.timeZone))]);
      setHistoryNext(h.nextBefore);
    } catch (e) { setError(describeError(e)); } finally { inflight.current.history = false; }
  }, [historyNext]);

  /** Clear everything that belongs to the signed-in person. Used on sign-out and before another account loads. */
  const clearAccount = useCallback(() => {
    epoch.current += 1;
    stopPolling();
    pendingStart.current = null; pendingTopup.current = null;
    inflight.current = { start: false, stop: false, topup: false, report: false, history: false };
    setBusy({ start: false, stop: false, topup: false, report: false });
    showSession(null); setRecovered(false); setDeclined(null); setStopError(null); setError(null); setLink('ok'); setLastSyncAt(null);
    setBalanceMinor(null); setWalletCurrency(null); setLedger([]); setHistory([]); setHistoryNext(null); setSpending(null); setSpendingError(false); setFavourites([]); setVehicles([]); setVehiclesLoaded(false); vehiclesRef.current = [];
    setCases([]); setCasesOk(null); setHistoryOk(null); setNotificationsOk(null); setNotifications([]); setPrivacy(null); setMe(null); setReady(false);
    // C.9.4.6: one driver's figures must never remain visible to the next person who signs in on this device.
    summaryGate.current.invalidate(); setChargingSummary(null); setChargingSummaryError(false); hcLoader.current?.reset();
  }, [showSession, stopPolling]);

  // Phase 6.5: a confirmed expiry (401 and the refresh failed) ends the session on this device: clear every account
  // datum, the offline site copy (it may include sites visible only to this account), and ask to sign in again.
  useEffect(() => {
    if (!IS_LIVE) return;
    return onSessionExpired(() => {
      clearAccount();
      void clearSiteCache().catch(() => { /* best effort */ });
      setAuth('sign-in-required');
      setError('Your session has ended. Sign in again to continue; nothing from the previous session is shown.');
    });
  }, [clearAccount]);

  return {
    ready, error, dismissError: () => setError(null), sitesV, sitesCachedAt, sitesUnavailable, sitesFetchedAt, refreshSites, capabilities,
    favourites,
    /** Add or remove a favourite; the account's list is authoritative (optimistic, reverted on failure). */
    toggleFavourite: async (siteId: string) => {
      const on = !favourites.includes(siteId);
      setFavourites((f) => (on ? [...f, siteId] : f.filter((x) => x !== siteId)));
      try { const r = await api.request<{ siteIds: string[] }>('POST', '/v1/me/favourites', { siteId, favourite: on }); setFavourites(r.siteIds); }
      catch (e) { setFavourites((f) => (on ? f.filter((x) => x !== siteId) : [...f, siteId])); setError(describeError(e)); }
    },
    balanceMinor, walletCurrency, ledger, history, historyMore: !!historyNext, loadMoreHistory, spending, spendingError, chargingSummary, chargingSummaryError, homeCharging: hc.page, homeChargingError: hc.error, vehicles, vehiclesLoaded, cases, casesOk, historyOk, notificationsOk,
    session, declined, closeDeclined: () => setDeclined(null),
    start, startScanned, stop, topup, reportIssue, refresh, busy, stopError, dismissStopError: () => setStopError(null),
    link, lastSyncAt, retryNow: () => { const s = sessionRef.current; if (s && isOpen(s.state)) pollSession(s.id, true); else void recover().catch(() => setLink('retrying')); },
    auth, recovered, dismissRecovered: () => setRecovered(false),
    /** The driver has seen the ended session (Done on the completion screen). */
    clearEndedSession: () => { const s = sessionRef.current; if (s && !isOpen(s.state)) showSession(null); },
    signIn: async () => {
      try {
        clearAccount();
        // Sandbox (dev) deployments sign in with the synthetic account; others use the identity provider.
        const r = (await signInSandbox()) === 'signed-in' ? 'signed-in' : await oidcSignIn();
        if (r === 'signed-in') { setAuth('signed-in'); await load(); return true; }
        return false;
      } catch (e) { setError(describeError(e)); return false; }
    },
    signOut: async () => {
      clearAccount();
      // The offline charger copy may include restricted sites visible only to this account.
      await clearSiteCache().catch(() => { /* best effort */ });
      await authSignOut();
      setAuth(IS_LIVE ? 'sign-in-required' : 'signed-in');
      await loadSites().catch(() => { /* public list reloads when online */ });
    },
    notifications, unread: notifications.filter((n) => !n.readAt).length,
    /** One of the questions of the list about an own session (docs/120). It reads, and changes nothing. */
    askAboutSession: (sessionId: string, question: string) => api.request<SessionAnswer>('POST', `/v1/intelligence/evidence/driver.session:${encodeURIComponent(sessionId)}/ask`, { question }),
    failureWords: describeError,
    markAllRead: async () => { try { await api.request('POST', '/v1/notifications/read', {}); await reload(); } catch (e) { setError(describeError(e)); } },
    privacy, me,
    setNotify: async (k: 'session' | 'receipts' | 'support' | 'fleet', on: boolean) => { try { await api.request('POST', '/v1/me/privacy', { notify: { [k]: on } }); await reload(); } catch (e) { setError(describeError(e)); } },
    acknowledgeNotice: async () => { try { await api.request('POST', '/v1/me/privacy', { acknowledgeNotice: privacy?.currentNoticeVersion }); await reload(); } catch (e) { setError(describeError(e)); } },
    exportData: async () => { try { const b = await ownDataCopy(api.request); await deliverFile(`tropos-export-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(b, null, 2), 'application/json'); return true; } catch (e) { setError(describeError(e)); return false; } },
    requestErasure: async () => { try { await api.request('POST', '/v1/me/erasure', { confirm: 'ERASE MY ACCOUNT' }); await reload(); return true; } catch (e) { setError(describeError(e)); return false; } },
    downloadReceipt: async (sessionId: string, name: string) => { try { const html = await api.request<string>('GET', `/v1/sessions/${sessionId}/receipt`); await deliverFile(`${name}.html`, html, 'text/html'); return true; } catch (e) { setError(describeError(e)); return false; } },
    /** Product news is off unless the driver turns it on (privacy preferences in Tropos Core). */
    setProductUpdates: async (on: boolean) => { try { await api.request('POST', '/v1/me/privacy', { productUpdates: on }); await reload(); } catch (e) { setError(describeError(e)); } },
    /** The messages of one of the driver's own reports (Core returns them only to the reporter and the operator). */
    caseMessages: async (id: string): Promise<{ kind: string; body: string | null; byOperator: boolean; createdAt: string }[] | null> => {
      try { return (await api.request<{ data: { kind: string; body: string | null; byOperator: boolean; createdAt: string }[] }>('GET', `/v1/support/cases/${encodeURIComponent(id)}/events`)).data; }
      catch { return null; }
    },
    /** Grant read-only telematics for one vehicle. Remote commands are never requested (no scope exists). */
    grantTelematics: async (vehicleIx: number, scopes: ('soc' | 'range' | 'charge_state' | 'location' | 'odometer' | 'trips')[]) => {
      const veh = vehiclesRef.current[vehicleIx] ?? vehiclesRef.current[0];
      if (!veh) { setError('Add a vehicle before connecting its data.'); return false; }
      try { await api.grantConsent({ vehicleId: veh.id, provider: veh.telematics.provider ?? 'sim.oem', scopes }); await reload(); return true; } catch (e) { setError(describeError(e)); return false; }
    },
    /** C.9.4.6: add a manual home-charging entry. Returns null, or a message for the form. */
    addHomeCharging: async (e: HomeChargingInput): Promise<string | null> => {
      try { await api.addHomeCharging(e); await loadHomeCharging(); return null; }
      catch (err) { return describeError(err); }
    },
    /** C.9.5: correct an entry (the driver's own record). */
    updateHomeCharging: async (id: string, e: HomeChargingInput): Promise<string | null> => {
      try { await api.updateHomeCharging(id, e); await loadHomeCharging(); return null; }
      catch (err) { return describeError(err); }
    },
    deleteHomeCharging: async (id: string): Promise<string | null> => {
      try { await api.deleteHomeCharging(id); await loadHomeCharging(); return null; }
      catch (err) { return describeError(err); }
    },
    homeChargingPeriod: hc.period,
    setHomeChargingPeriod: (p: HomeChargingPeriod) => { void hcLoader.current!.setPeriod(p); },
    homeChargingLoadingMore: hc.loadingMore,
    /** C.9.5: next page of entries for the same period; totals never change with paging. */
    loadMoreHomeCharging: (): Promise<void> => hcLoader.current!.loadMore(),
    retryHomeCharging: () => { void hcLoader.current!.retry(); },
    chargingSummaryMonths: summaryMonths,
    setChargingSummaryMonths: (m: number) => { summaryMonthsRef.current = m; setSummaryMonthsState(m); setChargingSummary(null); setChargingSummaryError(false); void loadSummary(m); },
    /** Register one of the driver's own vehicles. Returns its id, or an error message for the form. */
    addVehicle: async (req: VehicleCreateRequest): Promise<{ id: string } | { error: string }> => {
      try { const v = await api.createVehicle(req); await reload(); return { id: v.id }; }
      catch (e) { return { error: e instanceof TroposApiError && e.code === 'conflict' ? 'A vehicle with this registration is already in Tropos. Check the plate, or remove the old entry first.' : describeError(e) }; }
    },
    /** Remove one of the driver's own vehicles (archived; receipts keep it). */
    archiveVehicle: async (id: string): Promise<string | null> => {
      try { await api.archiveVehicle(id); await reload(); return null; }
      catch (e) {
        const reason = e instanceof TroposApiError ? (e.details as { reason?: string } | undefined)?.reason : undefined;
        return reason === 'consent_active' ? 'This vehicle is sharing data with Tropos. Disconnect it in Privacy & data first.'
          : reason === 'active_session' ? 'This vehicle has a charging session in progress.' : describeError(e);
      }
    },
    revokeConsent: async (consentId: string) => { try { await api.revokeConsent(consentId); await reload(); return true; } catch (e) { setError(describeError(e)); return false; } },
    resolveCode: async (code: string): Promise<ResolvedCharger | null> => { try { return await api.resolveCharger(code); } catch (e) { setError(describeError(e)); return null; } },
  };
}

export type LiveDriver = ReturnType<typeof useLiveDriver>;
