// Tropos Driver application state: one React context for navigation, the signed-in driver and every screen's data.
//
// Two data sources behind one interface:
//   • demo build (IS_LIVE false): synthetic fixtures from data/demo.ts and a simulated charging flow
//     (useDemoCharging); nothing leaves the device.
//   • live build (EXPO_PUBLIC_TROPOS_API_URL set): Tropos Core through useLiveDriver.ts; mapping from API shapes to
//     screen view models is in liveMapping.ts (pure, unit-tested).
// Rules kept here: charging phases come from the server's session state (phaseOf), never from a local timer in live
// mode; money is integer minor units and shown with the tax basis (splitInclusiveTax); unknown values render "—".
// Navigation is a simple stack (navigation.ts) with the Android back button wired to it.
// Size: ~1,100 lines. Extraction candidates are listed in docs/handbook/11-technical-debt.md.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { DerivedSite, NetworkId } from '../data/sites';
import { avoidedTransportKg, EMISSION_FACTORS, freshness, fromMinor, money as sharedMoney, splitInclusiveTax, toMinor } from '@tropos/shared';
import { siteById as currentSite } from '../data/sites';
import { BackHandler, Platform } from 'react-native';
import { backTarget, nextStack } from './navigation';
import { IS_LIVE } from '../data/live';
import { useLiveDriver, type LiveDriver, type LiveHistoryItem } from './useLiveDriver';
import { deliveredText, initialsOf, lastChargedLine, liveEvView, liveRetention, liveServices, monthView, vehicleView, type LiveEvView } from './liveMapping';
import { ledgerView, reportCall, reportTarget, siteTarget, type LedgerView, type ReportTarget } from './reports';
import { amount, canStop, currencyLabel as curLabel, estimateMinor, isTerminal, paymentLine, PHASE_LABEL, phaseOf, settlementOf, SETTLEMENT_HEADLINE, taxLabel, type ChargingPhase } from './chargingFlow';
import { useStationFilters } from './useStationFilters';
import { useDemoCharging } from './useDemoCharging';
import {
  ISSUE_REASONS, SCOPE_DEFS, ENERGY_BY_MONTH, ENERGY_BAR_SCALE, ENERGY_BAR_MAX_PX, SPLIT_ROWS, SERVICES, RETENTION, DEVICES, VEHICLE_LINK_LABEL, SESSIONS, TOPUP_AMOUNTS,
} from '../data/demo';

export type Screen =
  | 'welcome'
  | 'signin'
  | 'vehicle'
  | 'home'
  | 'map'
  | 'station'
  | 'scan'
  | 'session'
  | 'complete'
  | 'history'
  | 'account'
  | 'wallet'
  | 'topup'
  | 'notifications'
  | 'rewards'
  | 'garage'
  | 'homecharge'
  | 'issue'
  | 'reports'
  | 'connect'
  | 'consent'
  | 'ev'
  | 'analytics'
  | 'permissions'
  | 'privacy'
  | 'sessions'
  | 'directions';

export type NetFilter = 'all' | NetworkId;
export type MapMode = 'map' | 'list';

export interface RouteResult {
  /** Road km when `source = road`; straight-line km when `unavailable`. */
  km: number;
  /** Drive time from the routing service. `null` when there is no road route: never estimated. */
  mins: number | null;
  /** `road` = route from the configured routing service; `unavailable` = none configured or it failed. */
  source: 'road' | 'unavailable';
  reason?: 'not_configured' | 'failed';
  provider?: string | null;
  steps: { text: string; distance: string }[];
}

export type Currency = 'XCD' | 'USD';

/**
 * Operational scenarios from the design. In production these are driven by real
 * conditions — connectivity, payment authorisation, charger telemetry, and the
 * freshness of the vehicle-data feed — rather than being selected.
 */
export type Scenario = 'normal' | 'offline' | 'declined' | 'fault' | 'interrupted' | 'stale' | 'lost';

/**
 * Freshness of a connected-vehicle reading. `unavailable` means the value must
 * be withheld rather than shown as a stale number — see MyEvScreen.
 */
export type DataState = 'live' | 'stale' | 'unavailable';

// Demo-mode design values only. Live mode uses the tariff, tax rate and currency Tropos Core returns.
export const TARIFF_XCD = 1.85;
const VAT_RATE = 0.15;

export interface HistorySession {
  id: string;
  site: string;
  date: string;
  vehicle: string;
  kwh: string;
  costXcd: number;
  /** Live mode: the Core session behind this receipt (refund requests). */
  sessionId?: string;
  siteId?: string;
  receiptNumber?: string | null;
  paymentStatus?: string | null;
  /** Live: the session's own currency and priced gross (minor units). */
  currency?: string | null;
  grossMinor?: number | null;
}

export interface Receipt extends HistorySession {}
export type { LiveHistoryItem };

export type VehicleLink = 'live' | 'stale' | 'lost' | 'manual';

export interface Vehicle {
  name: string;
  plate: string;
  battery: string;
  connector: string;
  /** null when no supported integration supplies it — never a default or last-known value. */
  soc: number | null;
  monthKwh: string;
  monthCostXcd: number;
  sessions: string;
  active: boolean;
  link: VehicleLink;
  linkLabel: string;
  /** Fleet assignment set in Tropos Operations (live mode). */
  assignment?: string;
  /** Live: this month's personal spend for the vehicle, per currency (e.g. "EC$ 18.50 · Bds$ 12.00"). */
  monthSpendLabel?: string;
  /** Live: Core vehicle id and whether the driver owns it or it is a fleet vehicle assigned to them. */
  id?: string;
  ownership?: 'personal' | 'fleet';
}

export interface Scope {
  key: 'battery' | 'info' | 'odo' | 'loc' | 'ctrl';
  name: string;
  tag: 'REQUIRED' | 'OPTIONAL';
  why: string;
  required: boolean;
  on: boolean;
}

export interface AnalyticsTile {
  label: string;
  value: string;
  note: string;
  measured: boolean;
}

export interface EnergyBar {
  label: string;
  height: number;
  current: boolean;
}

export interface SplitRow {
  label: string;
  value: string;
  pct: `${number}%`;
  color: string;
}

export interface ConnectedService {
  name: string;
  shares: string;
  state: string;
  tone: 'success' | 'neutral' | 'brand';
  meta: string;
  action: string;
}

export interface RetentionRow {
  name: string;
  why: string;
  keep: string;
}

export interface DeviceSession {
  name: string;
  tag: string;
  where: string;
  when: string;
  action: string;
  current: boolean;
  unrecognised: boolean;
}

export interface IssueReason {
  label: string;
  selected: boolean;
}

/** Amounts are shown in the transaction's own currency. There is no conversion: Tropos has no verified
 *  exchange-rate source, so a second currency is never computed. */
function money(value: number, _currency?: Currency) {
  return value.toFixed(2);
}

/** Live Session screen: everything comes from the session Tropos Core returned. */
export interface LiveSessionView {
  phase: ChargingPhase; label: string; siteName: string; chargerLine: string;
  kwh: string; power: string; elapsed: string;
  /** Estimate from the session's tariff; null when the tariff or energy is unknown. */
  costEstimate: string | null; currency: string;
  canStop: boolean; stopping: boolean; stopError: string | null;
  link: 'ok' | 'retrying'; lastSyncAt: string | null; failureReason: string | null; simulated: boolean;
  /** The charging site's time zone, for every time shown on the screen. */
  timeZone: string;
}

/** Live Complete screen: the priced session and what happened to the payment. */
export interface LiveCompleteView {
  headline: string; ended: boolean; failed: boolean; failureReason: string | null;
  kwh: string; elapsed: string; window: string; siteName: string;
  tariffLine: string; idle: string | null; sessionFee: string | null; net: string; tax: string; taxLabel: string; total: string; currency: string;
  payment: { text: string; tag: string; tone: 'ok' | 'warn' | 'muted'; suggestTopup: boolean };
  receiptLine: string; receipt: HistorySession | null;
}

export interface TopupOption {
  amount: number;
  label: string;
  /** null: the selected station's price is not known in the wallet's currency. */
  kwh: number | null;
  selected: boolean;
}

interface AppContextValue {
  screen: Screen;
  currency: Currency;
  currencyLabel: string;
  /** Currency of the wallet (live) or the design's EC$ (demo). */
  walletCurrencyLabel: string;
  charging: boolean;
  receipt: Receipt | null;
  sessions: HistorySession[];
  scenario: Scenario;

  // session telemetry
  soc: number;
  socPct: `${number}%`;
  range: number;
  ringOffset: number;
  power: string;
  kwh: string;
  elapsed: string;
  cost: string;
  etaLabel: string;
  statusLabel: string;
  statusColor: string;
  paused: boolean;
  finalKwh: string;
  finalElapsed: string;
  finalCost: string;
  finalCostXcd: number;
  finalNet: string;
  finalVat: string;
  endMinute: string;

  // tariffs
  priceKwh: string;
  idleFee: string;
  hold: string;
  monthSpend: string;
  /** Month section heading, totals (live: from the driver's completed sessions this month). */
  monthLabel: string;
  monthKwhTotal: string;
  monthSessions: string;
  /** Live: the month's spend comes from the server summary. Other currencies and fleet-billed sessions are
   *  shown separately (never summed); null when there is nothing to say. */
  monthCurrency: string;
  monthOther: string | null;
  monthFleetNote: string | null;
  monthUnpaidNote: string | null;
  /** Live: the spending summary could not be loaded (figures show "—"). */
  monthUnavailable: boolean;
  /** C.9.3 live: measured charging summary from Tropos (own completed sessions); null before it loads or in the design demo. */
  chargingSummary: import('@tropos/api-client').ChargingSummary | null;
  /** Live: the charging summary could not be loaded (figures show "—"). */
  chargingSummaryUnavailable: boolean;
  /** C.9.4.6 live: the driver's manual home-charging log; null before it loads or in the design demo. */
  homeCharging: import('@tropos/api-client').HomeChargingLog | null;
  homeChargingUnavailable: boolean;
  /** ISO currency of the driver's wallet (live), used as the default for manual entries. */
  walletCurrencyCode: string | null;
  addHomeCharging: (e: import('@tropos/api-client').HomeChargingInput) => Promise<string | null>;
  deleteHomeCharging: (id: string) => Promise<string | null>;
  /** C.9.5: correct an entry; paged history for the selected reporting period (totals always cover the whole period). */
  updateHomeCharging: (id: string, e: import('@tropos/api-client').HomeChargingInput) => Promise<string | null>;
  homeChargingPeriod: import('./liveMapping').HomeChargingPeriod;
  /** C.9.6: user-initiated retry of the home-charging log (never automatic). */
  retryHomeCharging: () => void;
  /** C.9.6 (B28): charging-analytics period in calendar months, and its setter. */
  chargingSummaryMonths: number;
  setChargingSummaryMonths: (m: number) => void;
  setHomeChargingPeriod: (p: import('./liveMapping').HomeChargingPeriod) => void;
  loadMoreHomeCharging: () => Promise<void>;
  homeChargingLoadingMore: boolean;
  /** Signed-in person (live: from Core; demo: the design persona). */
  profile: { name: string; firstName: string; initials: string; email: string };
  /** Home vehicle card. soc null = not reported (shown as "—", never a guess). */
  homeVehicle: { name: string; meta: string; soc: number | null; rangeLabel: string; lastCharged: string;
    /** Live: where the battery level comes from ("SIMULATED DATA", "DATA STALE · …"); null when none is shown. */ source?: string | null };

  // scenario flags
  isOffline: boolean;
  faultActive: boolean;
  declinedOpen: boolean;

  // wallet
  balance: string;
  /** Energy the balance would buy at the selected station's price; null when that price or currency is not known. */
  balanceKwh: number | null;
  /** Live: wallet movements, newest first. */
  walletActivity: LedgerView[];
  autoTopUp: boolean;
  autoAmount: string;
  autoThreshold: string;
  topupOptions: TopupOption[];
  topupFee: string;
  topupTotal: string;
  topupDone: boolean;

  // notifications
  unreadCount: number;
  unreadLabel: string;
  hasUnread: boolean;

  // referrals
  referralCredit: string;
  referBonus: string;
  copied: boolean;
  copyLabel: string;

  // garage
  vehicles: Vehicle[];

  // home charging
  schedule: boolean;
  solar: boolean;
  homeCost: string;
  homeRate: string;

  // connected vehicle
  dataState: DataState;
  dataStale: boolean;
  dataLost: boolean;
  freshLabel: string;
  sourceLabel: string;
  evSoc: string;
  evSocPct: `${number}%`;
  evRange: string;
  evStatus: string;
  evPlug: string;
  evLimit: string;
  evUpdated: string;
  evOdo: string;
  /** Live: the active vehicle's own month, last session and consent; null in the design demo. */
  liveEv: LiveEvView | null;
  /** Battery level and range behind the arrival estimate (live: reported and current, or null). */
  arrivalFrom: { soc: number | null; rangeKm: number | null };
  scopes: Scope[];
  scopeSummary: string;

  // analytics
  analytics: AnalyticsTile[];
  energyBars: EnergyBar[];
  splitRows: SplitRow[];

  // privacy
  services: ConnectedService[];
  retention: RetentionRow[];
  devices: DeviceSession[];

  // report a problem
  issueReasons: IssueReason[];
  issueReasonLabel: string;
  issueSent: boolean;
  /** Live: Core support-case id once the report is filed. */
  issueRef: string | null;
  /** Live: the session or station the report is about; null = neither. */
  issueTarget: ReportTarget | null;
  setIssueTarget: (t: ReportTarget | null) => void;
  /** Live: the driver's last sessions, to choose what the report is about. */
  issueChoices: ReportTarget[];

  // charger network / map
  sites: DerivedSite[];
  filteredSites: DerivedSite[];
  selectedSite: DerivedSite;
  selectedId: string;
  query: string;
  netFilter: NetFilter;
  onlyAvail: boolean;
  dcOnly: boolean;
  publicOnly: boolean;
  fitsOnly: boolean;
  mapMode: MapMode;
  routeId: string;
  route: RouteResult | null;
  favs: Record<string, boolean>;
  /** First of the filtered list (the map's card). */
  nearestSite: DerivedSite;
  /** Closest station overall: Home must not change with the map's filters. */
  homeSite: DerivedSite;

  // nav
  /** Previous screen (false when there is none, e.g. at Home). */
  goBack: () => boolean;
  goWelcome: () => void;
  goSignIn: () => void;
  goVehicle: () => void;
  goHome: () => void;
  goMap: () => void;
  goStation: () => void;
  goScan: () => void;
  goSession: () => void;
  goComplete: () => void;
  goHistory: () => void;
  goAccount: () => void;
  goWallet: () => void;
  goTopup: () => void;
  goNotifications: () => void;
  goRewards: () => void;
  goGarage: () => void;
  goHomeCharge: () => void;
  goIssue: () => void;
  /** Live: report a problem with one station. */
  goIssueSite: (site: { id: string; name: string; address: string }) => void;
  goReports: () => void;
  goConnect: () => void;
  goConsent: () => void;
  goEv: () => void;
  goAnalytics: () => void;
  goPermissions: () => void;
  goPrivacy: () => void;
  goSessions: () => void;
  goDirections: (id?: string) => void;
  logOut: () => void;
  /** true when connected to the Tropos Core API (sandbox); false = bundled demo data. */
  live: boolean;
  /** Live-mode domain API (auth, notifications, privacy, receipts, scanning). Screens use it directly
   *  rather than through more AppState fields. */
  liveDriver: LiveDriver;
  activeVehicleIndex: number;
  /** Live session phase: authorising → handshake → charging → completed (null in demo mode). */
  phase: string | null;
  liveError: string | null;
  dismissLiveError: () => void;
  /** Live only (null in demo mode). */
  liveSessionView: LiveSessionView | null;
  liveCompleteView: LiveCompleteView | null;
  /** Live: a charging session is open (not completed or failed). */
  sessionOpen: boolean;
  /** Session/receipt display strings: prototype copy in demo mode, derived from the session in live mode. */
  sessionSoc: string;
  sessionChargerLine: string;
  sessionWindow: string;
  invoiceLine: string;
  co2Line: string;
  paidLine: string;
  settledLabel: string;

  // actions
  startSession: () => void;
  /** Live: start on the exact charger/connector resolved from a scanned or typed code. */
  startScanned: (r: { siteId: string; chargerId: string; connectorNo: number; tariff: import('@tropos/api-client').ResolvedCharger['tariff'] }) => Promise<void>;
  stopSession: () => void;
  resumeSession: () => void;
  closeDeclined: () => void;
  payFromBalance: () => void;
  openReceipt: (s: HistorySession) => void;
  closeReceipt: () => void;
  toggleAutoTopUp: () => void;
  pickTopup: (amount: number) => void;
  confirmTopup: () => void;
  markAllRead: () => void;
  resetUnread: () => void;
  copyCode: () => void;
  selectVehicle: (index: number) => void;
  /** Live: make this vehicle active once it appears in the list (e.g. just registered). */
  selectVehicleId: (id: string) => void;
  toggleSchedule: () => void;
  toggleSolar: () => void;
  toggleScope: (key: Scope['key']) => void;
  authoriseVehicle: () => void;
  refreshVehicle: () => void;
  pickIssueReason: (index: number) => void;
  sendIssue: (note?: string) => void;
  refreshLive: () => void;
  selectSite: (id: string) => void;
  openStation: (id: string) => void;
  setQuery: (q: string) => void;
  setNetFilter: (n: NetFilter) => void;
  toggleOnlyAvail: () => void;
  toggleDcOnly: () => void;
  togglePublicOnly: () => void;
  toggleFitsOnly: () => void;
  clearFilters: () => void;
  setMapMode: (m: MapMode) => void;
  setRoute: (r: RouteResult | null) => void;
  toggleFav: (id: string) => void;
  /** Live: open what a notification is about (a session's receipt, or the session if still open). */
  openNotification: (n: { refType: string | null; refId: string | null }) => void;
  setScenario: (s: Scenario) => void;
  formatMoney: (xcd: number) => string;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppStateProvider({ children }: { children: React.ReactNode }) {
  // Domain hooks: live Core data, station finder, demo charging simulation.
  const live = useLiveDriver();
  // Active vehicle's port for the "fits my vehicle" filter (live: the registered vehicle; demo: the design Kona).
  const [inletForFilter, setInletForFilter] = useState<string | null>(IS_LIVE ? null : 'CCS2');
  const stations = useStationFilters(live.sitesV, inletForFilter);
  const [scenario, setScenarioState] = useState<Scenario>('normal');
  const demo = useDemoCharging(scenario);

  // Navigation and UI state.
  const [screen, setScreen] = useState<Screen>('welcome');
  const currency: Currency = 'XCD';
  const [charging, setCharging] = useState(false);
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [declined, setDeclined] = useState(false);
  const [paidFromBalance, setPaidFromBalance] = useState(false);
  const [unread, setUnread] = useState(2);
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Wallet (demo values; live values come from useLiveDriver).
  const [demoBalanceXcd, setDemoBalanceXcd] = useState(184.5);
  const [autoTopUp, setAutoTopUp] = useState(true);
  const [topupPick, setTopupPick] = useState(100);
  const [topupDone, setTopupDone] = useState(false);

  // Vehicle, consent and home-charging preferences.
  const [activeVehicle, setActiveVehicle] = useState(0);
  const [wantVehicleId, setWantVehicleId] = useState<string | null>(null);
  // Live: keep the active vehicle valid when the list changes (registered, removed, assignment ended).
  useEffect(() => {
    if (!IS_LIVE) return;
    if (wantVehicleId) { const ix = live.vehicles.findIndex((v) => v.id === wantVehicleId); if (ix >= 0) { setActiveVehicle(ix); setWantVehicleId(null); return; } }
    if (activeVehicle >= live.vehicles.length && activeVehicle !== 0) setActiveVehicle(0);
    setInletForFilter((live.vehicles[activeVehicle] ?? live.vehicles[0])?.inlet ?? null);
  }, [live.vehicles, wantVehicleId, activeVehicle]);
  const [schedule, setSchedule] = useState(true);
  const [solar, setSolar] = useState(false);
  const [perms, setPerms] = useState({ info: true, odo: true, loc: false, ctrl: false });

  // Issue reporting: which session the report is about, and the case id once sent.
  const [issueIx, setIssueIx] = useState(0);
  const [issueSent, setIssueSent] = useState(false);
  const [issueTarget, setIssueTarget] = useState<ReportTarget | null>(null);
  const [issueRef, setIssueRef] = useState<string | null>(null);

  useEffect(() => () => { if (copyTimerRef.current) clearTimeout(copyTimerRef.current); }, []);

  // Navigation history: forward navigation pushes, "back" pops (see navigation.ts for the rules).
  const navStack = useRef<Screen[]>([]);
  const go = useCallback((s: Screen) => setScreen((cur) => { navStack.current = nextStack(navStack.current, cur, s); return s; }), []);

  const { t, soc, resumed } = demo;
  const { selectedId } = stations.state;
  const liveSession = IS_LIVE ? live.session : null;
  const balanceXcd = IS_LIVE ? (live.balanceMinor == null ? 0 : live.balanceMinor / 100) : demoBalanceXcd;

  const startSession = useCallback(() => {
    if (IS_LIVE) {
      void live.start(selectedId, activeVehicle).then((ok) => { if (ok) go('session'); });
      return;
    }
    if (scenario === 'declined' && !paidFromBalance) { setDeclined(true); return; }
    setScreen('session');
    setCharging(true);
    demo.begin();
  }, [scenario, paidFromBalance, demo, live, selectedId, activeVehicle, go]);

  const payFromBalance = useCallback(() => {
    setDeclined(false);
    setPaidFromBalance(true);
    setScreen('session');
    setCharging(true);
    demo.begin();
  }, [demo]);

  const stopSession = useCallback(() => {
    // Live: only ask. The Complete screen opens when Tropos reports the session ended (effect below);
    // a failed or timed-out stop leaves the driver on the Session screen with the real state.
    if (IS_LIVE) {
      if (live.session) void live.stop();
      return;
    }
    demo.stop();
    setScreen('complete');
    setCharging(false);
  }, [demo, live]);

  const setScenario = useCallback((next: Scenario) => {
    demo.reset();
    setScenarioState(next);
    setDeclined(false);
    setPaidFromBalance(false);
    setCharging(false);
    // The vehicle-data scenarios are about the car, so they land on My EV.
    setScreen(next === 'stale' || next === 'lost' ? 'ev' : 'home');
  }, [demo]);

  const logOut = useCallback(() => {
    if (IS_LIVE) void live.signOut();
    demo.reset();
    navStack.current = [];
    setScreen('welcome');
    setCharging(false);
    setReceipt(null);
    setDeclined(false);
    // Nothing of the previous person survives into the next sign-in.
    setActiveVehicle(0); setIssueTarget(null); setIssueRef(null); setIssueSent(false); setTopupDone(false);
  }, [demo, live]);

  // Live: a session still in progress (app restarted, connection dropped, start retried) reopens on the
  // Session screen; a signed-out driver lands on Sign in rather than an empty account.
  // Shown once per recovery, as soon as the driver is past Welcome / Sign in (recovery often finishes during sign-in).
  const recoveryShown = useRef(false);
  useEffect(() => {
    if (!IS_LIVE) return;
    if (!live.recovered) { recoveryShown.current = false; return; }
    if (recoveryShown.current || screen === 'welcome' || screen === 'signin') return;
    recoveryShown.current = true;
    if (screen !== 'session') go('session');
  }, [live.recovered, screen, go]);
  // Live: the Complete screen opens only when Tropos reports the session ended, and only from the Session screen.
  const liveState = IS_LIVE ? live.session?.state ?? null : null;
  useEffect(() => {
    if (!IS_LIVE || !liveState) return;
    if (isTerminal(phaseOf({ state: liveState as never }))) setScreen((cur) => (cur === 'session' ? 'complete' : cur));
  }, [liveState]);
  useEffect(() => {
    if (IS_LIVE && live.auth === 'sign-in-required') setScreen((cur) => (cur === 'welcome' || cur === 'signin' ? cur : 'signin'));
  }, [live.auth]);

  const copyCode = useCallback(() => {
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 1600);
  }, []);

  // Navigation history: forward navigation pushes, "back" pops (see navigation.ts for the rules).
  const goBack = useCallback((): boolean => {
    const t = backTarget(navStack.current, screen);
    if (!t) return false;
    navStack.current = t.stack;
    setScreen(t.screen);
    return true;
  }, [screen]);
  // Android system back: previous screen; at Home or Welcome the OS default (leave the app) applies.
  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', goBack);
    return () => sub.remove();
  }, [goBack]);
  const formatMoney = useCallback((xcd: number) => money(xcd, currency), [currency]);

  const value = useMemo<AppContextValue>(() => {
    const roundedSoc = Math.round(soc);
    const ls = IS_LIVE ? liveSession : null;
    const kwhNum = ls ? ls.energyKwh.value ?? 0 : t * 0.62;
    const secs = ls?.startedAt ? Math.max(0, Math.round(((ls.endedAt ? Date.parse(ls.endedAt) : Date.now()) - Date.parse(ls.startedAt)) / 1000)) : ls ? 0 : t * 26;
    const mm = String(Math.floor(secs / 60)).padStart(2, '0');
    const ss = String(secs % 60).padStart(2, '0');
    const paused = scenario === 'interrupted' && charging && t >= 5 && !resumed;
    const finalKwhNum = ls ? kwhNum : t === 0 ? 27.3 : kwhNum;
    // The published tariff is VAT-inclusive, so VAT comes out of the gross.
    // Live mode: the API's priced session (tariff version, integer minor units) is authoritative.
    // Live: the tariff version in force at the selected (or charging) site, as published in Operations.
    const priceSite = currentSite(ls?.siteId ?? selectedId);
    const tariffXcd = IS_LIVE ? priceSite?.price ?? TARIFF_XCD : TARIFF_XCD;
    const finalGrossXcd = ls?.price ? fromMinor(ls.price.gross) : fromMinor(sharedMoney(toMinor(finalKwhNum * tariffXcd)));
    const finalSplit = ls?.price ? { net: ls.price.net, tax: ls.price.tax } : splitInclusiveTax(sharedMoney(toMinor(finalGrossXcd)), VAT_RATE);
    const livePhase = ls?.state ?? null;
    const lsSite = ls ? currentSite(ls.siteId) : null;
    const hhmm = (iso: string | null) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Grenada' }) : '—');
    const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'America/Grenada' }) : '');
    // Estimated vs 8.1 L/100 km petrol, grid factor gd-grid-cm-2014 (to verify). Demo: the design's Kona (6.1 km/kWh);
    // live: the session vehicle's own efficiency, or no estimate when the session has no vehicle.
    const lsVehicle = ls?.vehicleId ? live.vehicles.find((v) => v.id === ls.vehicleId) ?? null : null;
    // Stage 5: the factor of the territory where the car was charged. A territory without one has no estimate; Grenada's is for Grenada.
    const grid = EMISSION_FACTORS.find((f) => f.territory === (ls ? ls.territory : 'GD'));
    const co2Kg = !grid ? null : ls ? (lsVehicle?.kmPerKwh != null && (ls.price || ls.energyKwh.value != null) ? avoidedTransportKg(finalKwhNum, lsVehicle.kmPerKwh, 8.1, grid) : null) : avoidedTransportKg(finalKwhNum, 6.1, 8.1, grid);
    const phaseLabel = ls ? PHASE_LABEL[phaseOf(ls)] : null;

    // Live views: built from the session Tropos Core returned (never the design's sample values).
    const sessCur = ls ? curLabel(ls.price?.gross.currency ?? ls.tariff?.currency ?? lsSite?.currency ?? null) : '—';
    const tz = ls?.timeZone ?? lsSite?.timeZone ?? 'America/Grenada';
    const at = (iso: string | null | undefined, o: Intl.DateTimeFormatOptions) => (iso ? new Date(iso).toLocaleString('en-GB', { ...o, timeZone: tz }) : '—');
    const liveSessionView: LiveSessionView | null = ls ? (() => {
      const ph = phaseOf(ls);
      const est = estimateMinor(ls.energyKwh.value, ls.tariff);
      return {
        phase: ph, label: PHASE_LABEL[ph], siteName: ls.siteName ?? lsSite?.name ?? ls.siteId,
        chargerLine: [ls.chargerOcppId, `connector ${ls.connectorNo}`, ls.connectorStandard, ls.vehicleLabel ?? 'no vehicle selected'].filter(Boolean).join(' · '),
        kwh: ls.energyKwh.value == null ? '—' : ls.energyKwh.value.toFixed(1),
        power: ls.powerKw.value == null ? '—' : ls.powerKw.value.toFixed(1),
        elapsed: ls.startedAt ? `${mm}:${ss}` : '—',
        costEstimate: est == null ? null : amount(est), currency: sessCur,
        canStop: canStop(ph) && !live.busy.stop, stopping: live.busy.stop || ph === 'stopping' || ph === 'finalising',
        stopError: live.stopError, link: live.link, lastSyncAt: live.lastSyncAt, failureReason: ls.failureReason, simulated: ls.simulated, timeZone: tz,
      };
    })() : null;
    const liveCompleteView: LiveCompleteView | null = ls && isTerminal(phaseOf(ls)) ? (() => {
      const p = ls.price;
      const st = settlementOf(ls), noPrice = ls.state === 'failed' ? '0.00' : '—'; // nothing is charged for a session that did not start; any other without a price is not free
      const fee = (m: { amountMinor: number } | undefined) => (m && m.amountMinor > 0 ? amount(m.amountMinor) : null);
      const receiptNo = ls.receiptNumber ?? null;
      return {
        headline: SETTLEMENT_HEADLINE[st], ended: true, failed: ls.state === 'failed', failureReason: ls.failureReason,
        kwh: deliveredText(ls),
        elapsed: ls.startedAt ? `${mm}:${ss}` : '—',
        siteName: ls.siteName ?? lsSite?.name ?? ls.siteId,
        window: `${ls.siteName ?? lsSite?.name ?? ls.siteId} · ${ls.chargerOcppId ?? 'charger'} · connector ${ls.connectorNo}\n${at(ls.startedAt ?? ls.endedAt, { day: 'numeric', month: 'short', year: 'numeric' })}, ${at(ls.startedAt, { hour: '2-digit', minute: '2-digit' })} — ${at(ls.endedAt, { hour: '2-digit', minute: '2-digit' })}`,
        tariffLine: ls.tariff ? `${sessCur} ${amount(ls.tariff.energyPriceMinorPerKwh)} / kWh` : '—',
        idle: fee(p?.idle), sessionFee: fee(p?.sessionFee),
        net: p ? amount(p.net.amountMinor) : noPrice, tax: p ? amount(p.tax.amountMinor) : noPrice,
        taxLabel: taxLabel(ls.tariff?.taxRate, ls.territory), total: p ? amount(p.gross.amountMinor) : noPrice, currency: sessCur,
        payment: paymentLine(ls),
        receiptLine: receiptNo ? `Sandbox receipt ${receiptNo} · tariff ${p?.tariffVersionId ?? ls.tariff?.id ?? '—'} · not a tax invoice` : st === 'not_charged' ? 'No receipt: nothing was charged.' : st === 'under_review' ? 'No receipt yet: the payment is under review with the provider.' : st === 'pending' ? 'No receipt yet: the payment is being confirmed.' : 'No receipt yet: the payment was not taken.',
        receipt: p ? { id: receiptNo ?? ls.id, site: ls.siteName ?? ls.siteId, date: `${at(ls.endedAt, { day: 'numeric', month: 'short', year: 'numeric' })} · ${at(ls.startedAt, { hour: '2-digit', minute: '2-digit' })}`,
          vehicle: ls.vehicleLabel ?? '—', kwh: p.energyKwh.toFixed(1), costXcd: p.gross.amountMinor / 100, sessionId: ls.id, siteId: ls.siteId,
          receiptNumber: receiptNo, paymentStatus: ls.paymentStatus ?? null, currency: p.gross.currency, grossMinor: p.gross.amountMinor } : null,
      };
    })() : null;
    const siteCur = curLabel(priceSite?.currency ?? live.walletCurrency ?? null);

    // Live: the active vehicle's own data points. No telemetry link → unavailable (never a figure).
    const liveVeh = IS_LIVE ? live.vehicles[activeVehicle] ?? live.vehicles[0] ?? null : null;
    const liveFresh = liveVeh && liveVeh.telematics.linked ? freshness(liveVeh.soc.observedAt, 3600) : null;
    const stale = IS_LIVE ? liveFresh === 'stale' : scenario === 'stale';
    const lost = IS_LIVE ? liveFresh == null || liveFresh === 'unavailable' || liveVeh?.soc.value == null : scenario === 'lost';
    const dataState: DataState = lost ? 'unavailable' : stale ? 'stale' : 'live';
    const primaryLink: VehicleLink = lost ? 'lost' : stale ? 'stale' : 'live';

    const demoVehicles: Vehicle[] = [
      {
        name: 'Kona Electric',
        plate: 'G 4182',
        battery: '64 kWh',
        connector: 'CCS2',
        soc: lost ? null : roundedSoc,
        monthKwh: '142',
        monthCostXcd: 263,
        sessions: '6',
        active: activeVehicle === 0,
        link: primaryLink,
        linkLabel: VEHICLE_LINK_LABEL[primaryLink],
      },
      {
        name: 'Leaf ZE1',
        plate: 'G 7719',
        battery: '40 kWh',
        connector: 'CHAdeMO',
        // Added manually: Tropos has no data source for this car's battery.
        soc: null,
        monthKwh: '48',
        monthCostXcd: 88.8,
        sessions: '2',
        active: activeVehicle === 1,
        link: 'manual',
        linkLabel: VEHICLE_LINK_LABEL.manual,
      },
    ];

    const liveMonth = monthView(live.spending, live.walletCurrency);
    // Live: the driver's own and assigned fleet vehicles from Tropos Core. Battery level is shown only
    // when the vehicle reports it; otherwise "—" (never a guess).
    // Live: never the design's sample cars, even when the account has none (Garage shows an empty state).
    const vehicles: Vehicle[] = IS_LIVE
      ? live.vehicles.map((v, i) => {
          const mine = vehicleView(live.spending, v.id);
          const personal = mine.spend.filter((x) => x.paidBy === 'personal');
          const fr = freshness(v.soc.observedAt, 3600);
          const link: VehicleLink = !v.telematics.linked ? 'manual' : fr === 'live' ? 'live' : fr === 'stale' ? 'stale' : 'lost';
          const simulated = (v.telematics.provider ?? '').startsWith('sim.') || v.soc.quality === 'simulated';
          const fresh = link === 'live' ? (simulated ? 'SIMULATED DATA' : 'CONNECTED') : link === 'stale' ? 'DATA STALE' : 'NO RECENT DATA';
          return {
            id: v.id, ownership: v.ownership ?? 'personal',
            name: v.model, plate: v.plate, battery: `${v.batteryKwh} kWh`, connector: v.inlet,
            soc: v.soc.value == null || link === 'lost' ? null : Math.round(v.soc.value),
            monthKwh: live.spending && mine.kwh != null ? mine.kwh.toFixed(0) : '—', monthCostXcd: (personal[0]?.minor ?? 0) / 100, sessions: live.spending ? String(mine.sessions) : '—',
            monthSpendLabel: live.spending ? (personal.length ? personal.map((x) => `${x.currency} ${(x.minor / 100).toFixed(2)}`).join(' · ') : mine.spend.length ? 'Fleet-billed' : mine.sessions ? 'Not priced' : live.walletCurrency ? `${curLabel(live.walletCurrency)} 0.00` : '0.00') : '—',
            active: activeVehicle === i, link,
            linkLabel: link === 'manual' ? `${VEHICLE_LINK_LABEL.manual}${v.ownership === 'fleet' ? ' · FLEET' : ''}` : `${fresh}${simulated ? '' : ' · ' + (v.telematics.provider ?? 'vehicle').toUpperCase()}${v.ownership === 'fleet' ? ' · FLEET' : ''}`,
            assignment: v.assignment ? `Fleet vehicle · ${v.assignment.departureAt ? 'departs ' + hhmm(v.assignment.departureAt) : 'no departure set'}${v.assignment.requiredSocPct != null ? ' · needs ' + v.assignment.requiredSocPct + '%' : ''}` : undefined,
          };
        })
      : demoVehicles;

    const scopes: Scope[] = SCOPE_DEFS.map((def) => {
      const required = def.key === 'battery' || def.key === 'info';
      return {
        ...def,
        required,
        on: required ? true : !!perms[def.key as keyof typeof perms],
      };
    });

    return {
      screen,
      currency,
      // Live: the currency of the selected station's tariff (or the wallet's); demo: the design's EC$.
      currencyLabel: IS_LIVE ? siteCur : 'EC$',
      walletCurrencyLabel: IS_LIVE ? curLabel(live.walletCurrency) : 'EC$',
      charging: IS_LIVE ? !!ls && !isTerminal(phaseOf(ls)) : charging,
      receipt,
      sessions: IS_LIVE ? live.history : SESSIONS,
      scenario,

      soc: roundedSoc,
      socPct: `${roundedSoc}%`,
      range: Math.round(roundedSoc * 3.9),
      ringOffset: IS_LIVE && liveSession ? 641 : 641 - (641 * roundedSoc) / 100,
      power: ls ? (ls.powerKw.value == null ? '—' : ls.powerKw.value.toFixed(1)) : t < 2 ? '12.4' : roundedSoc > 80 ? '31.7' : '57.2',
      kwh: kwhNum.toFixed(1),
      elapsed: `${mm}:${ss}`,
      cost: ls?.price ? money(fromMinor(ls.price.gross), currency) : money(kwhNum * tariffXcd, currency),
      etaLabel: ls
        ? 'BATTERY LEVEL NOT REPORTED'
        : paused
        ? 'WAITING FOR VEHICLE'
        : roundedSoc >= 92
          ? 'TARGET REACHED'
          : `FULL IN ~${Math.max(1, Math.round((92 - roundedSoc) / 2.4))} MIN`,
      statusLabel: phaseLabel ?? (paused ? 'PAUSED' : 'CHARGING'),
      statusColor: paused ? '#E8A93B' : '#E3E52C',
      paused,
      finalKwh: finalKwhNum.toFixed(1),
      finalElapsed: ls ? `${mm}:${ss}` : t === 0 ? '19:04' : `${mm}:${ss}`,
      finalCost: money(finalGrossXcd, currency),
      finalCostXcd: finalGrossXcd,
      // Integer minor-unit split so net + VAT always equals the gross shown.
      finalNet: money(fromMinor(finalSplit.net), currency),
      finalVat: money(fromMinor(finalSplit.tax), currency),
      endMinute: t === 0 ? '25' : String(6 + Math.floor(secs / 60)).padStart(2, '0'),

      priceKwh: IS_LIVE ? (priceSite?.price == null ? '—' : money(priceSite.price)) : money(tariffXcd, currency),
      idleFee: money(IS_LIVE ? priceSite?.idle ?? 0 : 0.5, currency),
      // Live: the territory's minimum wallet balance from the refusal (no card hold exists in the sandbox).
      hold: IS_LIVE ? (live.declined?.kind === 'insufficient_balance' && live.declined.minimumMinor != null ? amount(live.declined.minimumMinor) : '—') : money(150, currency),
      monthSpend: IS_LIVE ? liveMonth.spend ?? '—' : money(263, currency),
      monthLabel: IS_LIVE ? liveMonth.label : 'SEPTEMBER',
      monthKwhTotal: IS_LIVE ? liveMonth.kwh : '142',
      monthSessions: IS_LIVE ? liveMonth.sessions : '6',
      monthCurrency: IS_LIVE ? liveMonth.currency : 'EC$',
      monthOther: IS_LIVE ? liveMonth.other : null,
      monthFleetNote: IS_LIVE ? liveMonth.fleetNote : null,
      monthUnpaidNote: IS_LIVE ? liveMonth.unpaidNote : null,
      monthUnavailable: IS_LIVE && live.spendingError,
      chargingSummary: IS_LIVE ? live.chargingSummary : null,
      chargingSummaryUnavailable: IS_LIVE && live.chargingSummaryError,
      homeCharging: IS_LIVE ? live.homeCharging : null,
      homeChargingUnavailable: IS_LIVE && live.homeChargingError,
      walletCurrencyCode: IS_LIVE ? live.walletCurrency : null,
      addHomeCharging: IS_LIVE ? live.addHomeCharging : async () => 'Home charging records need a Tropos account (live build).',
      deleteHomeCharging: IS_LIVE ? live.deleteHomeCharging : async () => null,
      updateHomeCharging: IS_LIVE ? live.updateHomeCharging : async () => 'Home charging records need a Tropos account (live build).',
      homeChargingPeriod: IS_LIVE ? live.homeChargingPeriod : '12m',
      setHomeChargingPeriod: IS_LIVE ? live.setHomeChargingPeriod : () => undefined,
      loadMoreHomeCharging: IS_LIVE ? live.loadMoreHomeCharging : async () => undefined,
      homeChargingLoadingMore: IS_LIVE ? live.homeChargingLoadingMore : false,
      retryHomeCharging: IS_LIVE ? live.retryHomeCharging : () => undefined,
      chargingSummaryMonths: IS_LIVE ? live.chargingSummaryMonths : 12,
      setChargingSummaryMonths: IS_LIVE ? live.setChargingSummaryMonths : () => undefined,
      profile: IS_LIVE && live.me
        ? { name: live.me.displayName, firstName: live.me.displayName.split(' ')[0] ?? live.me.displayName, initials: initialsOf(live.me.displayName), email: live.me.email }
        : IS_LIVE ? { name: '—', firstName: '', initials: '—', email: '—' } : { name: 'Anderson Charles', firstName: 'Anderson', initials: 'AC', email: 'a.charles@example.invalid' },
      homeVehicle: IS_LIVE
        ? (() => {
            const v = live.vehicles[activeVehicle] ?? live.vehicles[0];
            const shown = vehicles[activeVehicle] ?? vehicles[0];
            // "No sessions yet" is only true once the history has loaded.
            const lastCharged = live.historyOk == null ? 'Loading your last session…' : !live.historyOk && !live.history.length ? 'Your last session could not be loaded' : lastChargedLine(live.history, new Date());
            if (!v) return { name: 'No vehicle yet', meta: 'Add one in Garage', soc: null, rangeLabel: '—', lastCharged, source: null };
            return { name: v.model, meta: `${v.plate} · ${v.batteryKwh} kWh`, soc: shown?.soc ?? null,
              rangeLabel: shown?.soc == null || v.range.value == null ? 'BATTERY LEVEL NOT REPORTED' : `${Math.round(v.range.value)} km range`,
              lastCharged, source: shown?.soc == null ? null : shown.linkLabel };
          })()
        : { name: 'Kona Electric', meta: 'G 4182 · 64 kWh', soc: roundedSoc, rangeLabel: `${Math.round(roundedSoc * 3.9)} km range`, lastCharged: 'Last charged 2 days ago · REAP Charge Grand Anse' },

      isOffline: scenario === 'offline',
      faultActive: scenario === 'fault',
      declinedOpen: declined || (IS_LIVE && !!live.declined),

      balance: IS_LIVE && live.balanceMinor == null ? '—' : money(balanceXcd, currency),
      balanceKwh: IS_LIVE && (live.balanceMinor == null || !priceSite?.price || priceSite.currency !== live.walletCurrency) ? null : Math.round(balanceXcd / tariffXcd),
      walletActivity: IS_LIVE ? live.ledger.map((l, i) => ledgerView(l, i, (id) => stations.sites.find((x) => x.id === id)?.name ?? null)) : [],
      autoTopUp,
      autoAmount: money(200, currency),
      autoThreshold: money(50, currency),
      topupOptions: TOPUP_AMOUNTS.map((amount) => ({
        amount,
        label: money(amount, currency),
        kwh: IS_LIVE && (!priceSite?.price || priceSite.currency !== live.walletCurrency) ? null : Math.round(amount / tariffXcd),
        selected: topupPick === amount,
      })),
      // Live sandbox: the simulated provider charges no card fee, so none is shown.
      topupFee: money(IS_LIVE ? 0 : topupPick * 0.025, currency),
      topupTotal: money(IS_LIVE ? topupPick : topupPick * 1.025, currency),
      topupDone,

      unreadCount: IS_LIVE ? live.unread : unread,
      unreadLabel: (IS_LIVE ? live.unread : unread) > 0 ? `${IS_LIVE ? live.unread : unread} new` : 'All read',
      hasUnread: (IS_LIVE ? live.unread : unread) > 0,

      referralCredit: money(75, currency),
      referBonus: money(25, currency),
      copied,
      copyLabel: copied ? 'Copied' : 'Copy',

      vehicles,

      schedule,
      solar,
      homeCost: money(81.6, currency),
      homeRate: money(0.85, currency),

      dataState,
      dataStale: stale,
      dataLost: lost,
      freshLabel: IS_LIVE
        ? (!liveVeh ? 'NO VEHICLE' : !liveVeh.telematics.linked ? 'NO DATA LINK' : lost ? 'NO RECENT DATA' : `${stale ? 'DATA STALE' : 'UPDATED'} · ${at(liveVeh.soc.observedAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).toUpperCase()}`)
        : stale ? 'DATA STALE · 3 H 40 M OLD' : lost ? 'CONNECTION LOST · 11 SEP' : 'LIVE',
      sourceLabel: IS_LIVE ? (!liveVeh?.telematics.linked ? 'NO PROVIDER' : (liveVeh.telematics.provider ?? '').startsWith('sim.') ? 'SIMULATED DATA' : (liveVeh.telematics.provider ?? '—').toUpperCase()) : 'Hyundai Bluelink',
      // When the connection is lost the readings are withheld, never shown as a
      // last-known number. This is a hard requirement of the design.
      evSoc: IS_LIVE ? (lost || liveVeh?.soc.value == null ? '—' : String(Math.round(liveVeh.soc.value))) : lost ? '—' : String(roundedSoc),
      evSocPct: IS_LIVE ? (lost || liveVeh?.soc.value == null ? '0%' : `${Math.round(liveVeh.soc.value)}%`) : lost ? '0%' : `${roundedSoc}%`,
      evRange: IS_LIVE ? (lost || liveVeh?.range.value == null ? '—' : String(Math.round(liveVeh.range.value))) : lost ? '—' : String(Math.round(roundedSoc * 3.9)),
      // Live: a Tropos session for this vehicle is the only charging status Tropos knows; the car's own plug state is not read.
      evStatus: IS_LIVE ? (ls && !isTerminal(phaseOf(ls)) && ls.vehicleId === liveVeh?.id ? 'Charging at a Tropos charger' : 'Charging status') : lost ? 'Unknown' : charging ? 'Charging' : 'Not charging',
      evPlug: IS_LIVE ? 'Not reported by the vehicle' : lost ? 'No data from the car' : charging ? 'Plugged in · 57.2 kW' : 'Unplugged',
      evLimit: IS_LIVE ? '—' : '80',
      evUpdated: IS_LIVE ? (liveVeh?.soc.observedAt ? at(liveVeh.soc.observedAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—') : stale ? '3 h 40 m ago' : lost ? '11 Sep, 08:14' : '2 minutes ago',
      evOdo: IS_LIVE ? '—' : '18 412',
      liveEv: IS_LIVE ? liveEvView(liveVeh, { history: live.history, spending: live.spending, privacy: live.privacy }) : null,
      arrivalFrom: IS_LIVE
        ? (lost || stale || !liveVeh ? { soc: null, rangeKm: null } : { soc: liveVeh.soc.value, rangeKm: liveVeh.range.value })
        : { soc: roundedSoc, rangeKm: roundedSoc * 3.9 },
      scopes,
      scopeSummary: `${scopes.filter((s) => s.on).length} of ${scopes.length}`,

      analytics: [
        { label: 'ENERGY', value: '142', note: 'kWh metered at the charger and the home unit', measured: true },
        { label: 'DISTANCE', value: '940', note: 'km from the car odometer', measured: true },
        {
          label: 'EFFICIENCY',
          value: '15.1',
          note: 'kWh / 100 km — energy over distance, includes charging losses',
          measured: false,
        },
        {
          label: 'CHARGING COST',
          value: money(263, currency),
          note: `EC$ paid, including VAT`,
          measured: true,
        },
        {
          label: 'COST / KM',
          value: money(0.28, currency),
          note: `EC$ — charging cost over odometer distance`,
          measured: false,
        },
        {
          label: 'FUEL NOT BOUGHT',
          value: money(384, currency),
          note: `EC$ — petrol at 8.1 l/100 km and 8.50 a litre`,
          measured: false,
        },
        { label: 'SESSIONS', value: '6', note: 'completed charging sessions', measured: true },
        {
          label: 'RENEWABLE SHARE',
          value: '41%',
          note: 'only sites where Tropos meters the solar; home excluded',
          measured: false,
        },
      ],
      energyBars: ENERGY_BY_MONTH.map(([label, v]) => ({
        label,
        height: Math.round((v / ENERGY_BAR_SCALE) * ENERGY_BAR_MAX_PX),
        current: label === 'SEP',
      })),
      splitRows: SPLIT_ROWS,

      // Live: from the person's actual consents and the retention the platform applies (never design copy).
      services: IS_LIVE ? (live.privacy ? liveServices(live.privacy, live.vehicles) : []) : SERVICES,
      retention: IS_LIVE ? liveRetention(live.privacy) : RETENTION,
      devices: DEVICES,

      issueReasons: ISSUE_REASONS.map((label, i) => ({ label, selected: issueIx === i })),
      issueReasonLabel: ISSUE_REASONS[issueIx],
      issueSent,
      issueRef,
      issueTarget, setIssueTarget,
      issueChoices: IS_LIVE ? live.history.slice(0, 5).map(reportTarget) : [],

      sites: stations.sites,
      filteredSites: stations.filteredSites,
      selectedSite: stations.selectedSite,
      ...stations.state,
      ...(IS_LIVE ? { favs: Object.fromEntries(live.favourites.map((id) => [id, true])) } : {}),
      nearestSite: stations.nearestSite,
      homeSite: stations.homeSite,

      goBack,
      goWelcome: () => go('welcome'),
      goSignIn: () => go('signin'),
      goVehicle: () => go('vehicle'),
      goHome: () => go('home'),
      goMap: () => go('map'),
      goStation: () => go('station'),
      goScan: () => go('scan'),
      goSession: () => go('session'),
      goComplete: () => go('complete'),
      goHistory: () => go('history'),
      goAccount: () => go('account'),
      goWallet: () => go('wallet'),
      goTopup: () => {
        setTopupDone(false);
        go('topup');
      },
      goNotifications: () => go('notifications'),
      goRewards: () => go('rewards'),
      goGarage: () => go('garage'),
      goHomeCharge: () => go('homecharge'),
      goIssue: () => {
        // From a receipt, the report is about that session; from Complete or Charging, about the session on screen.
        const known = receipt?.sessionId ? live.history.find((h) => h.sessionId === receipt.sessionId) : null;
        const target = known ? reportTarget(known)
          : receipt?.sessionId ? reportTarget({ sessionId: receipt.sessionId, siteId: receipt.siteId ?? '', site: receipt.site, date: receipt.date, kwh: receipt.kwh, grossMinor: receipt.grossMinor ?? null, currency: receipt.currency ?? null, receiptNumber: receipt.receiptNumber ?? null, paymentStatus: receipt.paymentStatus ?? null })
          : liveSession ? reportTarget({ sessionId: liveSession.id, siteId: liveSession.siteId, site: liveSession.siteName ?? lsSite?.name ?? 'Charging station', date: at(liveSession.startedAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
            kwh: liveSession.energyKwh.value == null ? '—' : liveSession.energyKwh.value.toFixed(1), grossMinor: liveSession.price?.gross.amountMinor ?? null, currency: liveSession.price?.gross.currency ?? liveSession.tariff?.currency ?? null,
            receiptNumber: liveSession.receiptNumber ?? null, paymentStatus: liveSession.paymentStatus ?? null }) : null;
        setIssueTarget(target);
        setReceipt(null);
        setIssueSent(false);
        setIssueRef(null);
        go('issue');
      },
      goIssueSite: (site) => { setIssueTarget(siteTarget(site)); setIssueIx(4); setIssueSent(false); setIssueRef(null); go('issue'); },
      goReports: () => go('reports'),
      goConnect: () => go('connect'),
      goConsent: () => go('consent'),
      goEv: () => go('ev'),
      goAnalytics: () => go('analytics'),
      goPermissions: () => go('permissions'),
      goPrivacy: () => go('privacy'),
      goSessions: () => go('sessions'),
      goDirections: (id?: string) => {
        stations.actions.directionsTo(id ?? selectedId);
        go('directions');
      },
      logOut,
      live: IS_LIVE,
      liveDriver: live,
      activeVehicleIndex: activeVehicle,
      sessionSoc: ls ? '—' : String(roundedSoc),
      sessionChargerLine: liveSessionView ? liveSessionView.chargerLine : 'GND-GA-01 · CCS2 · Kona Electric',
      liveSessionView, liveCompleteView, sessionOpen: !!ls && !isTerminal(phaseOf(ls)),
      sessionWindow: ls ? `${lsSite?.name ?? ls.siteId} · connector ${ls.connectorNo}\n${day(ls.startedAt)}, ${hhmm(ls.startedAt)} — ${hhmm(ls.endedAt)}` : '',
      invoiceLine: ls ? `Sandbox receipt ${(ls as { receiptNumber?: string | null }).receiptNumber ?? ls.id} · tariff ${ls.price?.tariffVersionId ?? '—'} · not a tax invoice` : 'Tax invoice INV-90418 · REAP Charge Ltd. · TIN 473-00-1182',
      co2Line: ls ? (co2Kg == null ? (grid ? 'No CO₂ estimate: the energy, the vehicle or its efficiency is not known' : 'No CO₂ estimate: no emission factor is recorded for this territory') : `≈ ${Math.round(co2Kg)} kg CO₂ avoided vs petrol`) : `≈ 18 kg CO₂ avoided vs petrol`,
      paidLine: liveCompleteView ? liveCompleteView.payment.text : 'Paid with Visa ···· 4417',
      settledLabel: liveCompleteView ? liveCompleteView.payment.tag : 'SETTLED',
      phase: livePhase,
      liveError: live.error,
      dismissLiveError: live.dismissError,

      startSession,
      startScanned: async (r) => {
        if (await live.startScanned(r, activeVehicle)) go('session');
      },
      stopSession,
      resumeSession: demo.resume,
      closeDeclined: () => { setDeclined(false); live.closeDeclined(); },
      payFromBalance,
      openReceipt: (s: HistorySession) => setReceipt({ ...s }),
      closeReceipt: () => setReceipt(null),
      toggleAutoTopUp: () => setAutoTopUp((v) => !v),
      pickTopup: (amount: number) => {
        setTopupPick(amount);
        setTopupDone(false);
      },
      confirmTopup: () => {
        if (IS_LIVE) { if (live.busy.topup) return; void live.topup(topupPick).then((ok) => setTopupDone(ok)); return; }
        setDemoBalanceXcd((b) => b + topupPick);
        setTopupDone(true);
      },
      markAllRead: () => { if (IS_LIVE) void live.markAllRead(); else setUnread(0); },
      resetUnread: () => setUnread(2),
      copyCode,
      selectVehicle: setActiveVehicle,
      selectVehicleId: setWantVehicleId,
      toggleSchedule: () => setSchedule((v) => !v),
      toggleSolar: () => setSolar((v) => !v),
      toggleScope: (key: Scope['key']) => {
        if (key === 'battery' || key === 'info') return; // required scopes are inert
        setPerms((p) => ({ ...p, [key]: !p[key as keyof typeof p] }));
      },
      authoriseVehicle: () => {
        setScenarioState('normal');
        if (IS_LIVE) {
          // Map the design's scope toggles onto the read-only consent scopes. "Remote commands" has no
          // scope: Tropos does not request vehicle control.
          const scopes: ('soc' | 'range' | 'charge_state' | 'location' | 'odometer')[] = ['soc', 'range', 'charge_state'];
          if (perms.odo) scopes.push('odometer');
          if (perms.loc) scopes.push('location');
          void live.grantTelematics(activeVehicle, scopes).then((ok) => { if (ok) go('ev'); });
          return;
        }
        go('ev');
      },
      refreshVehicle: () => setScenarioState('normal'),
      pickIssueReason: setIssueIx,
      sendIssue: (note = '') => {
        if (!IS_LIVE) { setIssueSent(true); return; }
        void live.reportIssue(reportCall(issueIx, ISSUE_REASONS[issueIx]!, note, issueTarget)).then((id) => { if (id) { setIssueRef(id); setIssueSent(true); } });
      },
      refreshLive: () => { void live.refresh(); void live.refreshSites(); },
      selectSite: stations.actions.selectSite,
      openStation: (id: string) => {
        stations.actions.selectSite(id);
        go('station');
      },
      setQuery: stations.actions.setQuery,
      setNetFilter: stations.actions.setNetFilter,
      toggleOnlyAvail: stations.actions.toggleOnlyAvail,
      toggleDcOnly: stations.actions.toggleDcOnly,
      togglePublicOnly: stations.actions.togglePublicOnly,
      toggleFitsOnly: stations.actions.toggleFitsOnly,
      clearFilters: stations.actions.clearFilters,
      setMapMode: stations.actions.setMapMode,
      setRoute: stations.actions.setRoute,
      toggleFav: IS_LIVE ? (id: string) => { void live.toggleFavourite(id); } : stations.actions.toggleFav,
      openNotification: (n: { refType: string | null; refId: string | null }) => {
        if (n.refType === 'support_case') { go('reports'); return; }
        if (n.refType !== 'session' || !n.refId) return;
        if (live.session?.id === n.refId && !isTerminal(phaseOf(live.session))) { go('session'); return; }
        const h = live.history.find((x) => x.sessionId === n.refId);
        if (h) setReceipt({ ...h }); else go('history');
      },
      setScenario,
      formatMoney,
    };
  }, [
    screen, currency, charging, t, soc, resumed, receipt, scenario, declined, balanceXcd, autoTopUp, topupPick, topupDone,
    unread, copied, activeVehicle, schedule, solar, perms, issueIx, issueSent, issueTarget, issueRef, selectedId,
    stations, live, demo, go, logOut, startSession, stopSession, payFromBalance, copyCode, setScenario, formatMoney,
  ]);

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppStateProvider');
  return ctx;
}
