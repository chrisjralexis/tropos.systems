// Tropos Operations — application logic.
// Ported from the original Tropos design prototype (DCLogic class in
// design/claude-design-2026-11-30/Tropos Operations.dc.html) to a React class component.
// Design fixtures remain for screens not yet backed by Tropos Core; API-backed data is merged in
// via `this.props.data` (see data.ts and docs/13-operations-parity.md).
import { hm } from './model/format';
import { toCsv } from '@tropos/shared';
import { Component } from 'react';
import { Template } from './Template';
import { navFor, screenTitle } from './model/screens';
import { failureText, TroposApiError } from '@tropos/api-client';
import { applyLive, authKnown, fetchCapabilities, AUTH, clientFor, initAuth, loadLive, rolesFor, signIn, signOut, ROLE_ACCOUNTS, welcome, type Live, type LiveExtras, type Role } from './live';
import { SignIn } from './SignIn';
import { CoreUnavailable } from './CoreUnavailable';
import { replaceAddress } from '@tropos/ui-web';
import { LatestOnly, afterLoadFailure, liveScreen } from './model/live-state';
import { actionsAllowed, authFailureKind } from './model/datasets';
import { withoutSamples } from './model/samples';

/** Role names as on the role bar (used by the Tropos Core unavailable screen). */
const ROLE_LABELS: Record<Role, string> = { fleet: 'Fleet manager', operator: 'Charge operator', orgrole: 'Organisation / government', admin: 'Tropos admin', driver: 'Fleet driver', ministry: 'Ministry / national', host: 'Site owner', energy: 'Energy orchestration' };

export interface OpsProps {
  startRole?: string;
  /** Screen to open (validated against the role's own navigation; anything else falls back to its first screen). */
  startView?: string;
  /** 'live' (default): connected screens read and write Tropos Core. 'demo': design samples only. */
  mode?: 'live' | 'demo';
}

export class OpsApp extends Component<OpsProps, any> {
  // Timers and counters used by the design logic.
  _busyT: any;
  _cmdT: any[] = [];
  _tid = 0;
  _seq = 0;
  _onKey: any;
  _onPop: any;
  _init: any;

  override state: any = {
    role: 'fleet', view: 'fleet-overview', currency: 'XCD', orgIx: 0,
    optimise: true, modal: null, confirm: null, sent: false,
    toasts: [], panel: null, unread: 3, busy: '',
    vFilter: 'all', depot: 'all', manual: false,
    fvOver: {}, fvEdit: null, accepted: {},
    noticeAck: '', fullNotice: false, auditFilter: 'ALL', auditExtra: [],
    caseState: {}, refundedExtra: 0, declineReason: '',
    supportPick: 'SP-2288', supportState: {}, framework: 'caricom', genReports: [],
    chgOver: {}, cmdFail: '', statementAt: '', testsDone: {}, cmd: null,
    live: {}, liveStatus: {}, liveErr: {}, liveTenant: {}, liveTenants: {}, liveEnergySite: null as string | null,
    authChecked: false, authRequired: false, authError: '', allowedRoles: null,
  };
  _poll: any;

  orgs = ['REAP Charge (Grenada)', 'Government of Grenada', 'Spice Isle Logistics', 'Blue Horizon Hotels'];

  // Tester script: [group, role, view, task]
  testList = [
    ['FLEET MANAGER', 'fleet', 'fleet-overview', 'On the overview, find the three vehicles that need action before departure.'],
    ['FLEET MANAGER', 'fleet', 'vehicles', 'Filter vehicles by depot, then by “Needs charge” and “Priority”. Check the count updates.'],
    ['FLEET MANAGER', 'fleet', 'readiness', 'Select EV-009. Change its departure and its required charge, then pause and resume charging.'],
    ['FLEET MANAGER', 'fleet', 'readiness', 'Confirm the vehicles with stale telemetry are clearly marked as old readings.'],
    ['FLEET MANAGER', 'fleet', 'schedule', 'Turn auto-optimise off, then switch to manual planning. Is it clear that nothing is sent to a charger?'],
    ['FLEET MANAGER', 'fleet', 'fleet-access', 'Find out who in the organisation can see vehicle location.'],
    ['CHARGE OPERATOR', 'operator', 'chargers', 'Hard reset GND-GA-03 and confirm the charger comes back available.'],
    ['CHARGE OPERATOR', 'operator', 'chargers', 'Send a command to GND-AIR-01 (offline). It should end in \u201ctimeout \u2014 command not delivered\u201d, never success.'],
    ['CHARGE OPERATOR', 'operator', 'chargers', 'Find the chargers whose heartbeat is stale or unavailable. None of them should say AVAILABLE.'],
    ['MINISTRY', 'ministry', 'national', 'Check that parishes and networks with fewer than 5 sessions show \u201csuppressed <5\u201d.'],
    ['CHARGE OPERATOR', 'operator', 'disputes', 'Refund CS-4409 in full. Decline CS-4390 with a reason.'],
    ['CHARGE OPERATOR', 'operator', 'support', 'Pick SP-2288 and send it a standard reply.'],
    ['CHARGE OPERATOR', 'operator', 'tariffs', 'Switch EC$ / USD in the header and check the tariff and revenue figures convert.'],
    ['ORGANISATION', 'orgrole', 'departments', 'Find the department that is over its budget.'],
    ['MINISTRY', 'ministry', 'emissions', 'Change the reporting period, generate a report and download the workings.'],
    ['SITE OWNER', 'host', 'host-site', 'Export the period statement and open the file.'],
    ['TROPOS ADMIN', 'admin', 'audit', 'Filter the audit log to Money, then Charger. Your own actions from earlier should appear, each with a correlation id.'],
    ['FLEET DRIVER', 'driver', 'notice', 'Read the full privacy notice and acknowledge it.'],
    ['EVERYONE', 'operator', 'sessions', 'Export CSV from any table and open it in a spreadsheet.'],
    ['EVERYONE', 'fleet', 'fleet-overview', 'Narrow the window to phone width. The section menu should become a scrolling row.'],
  ];

  knownIssues = [
    'Fleet overview and Vehicles use van numbers (Van 07); Vehicle readiness uses EV-001 to EV-010. They are two sample sets of the same fleet and are not reconciled yet.',
    'Switching organisation in the header changes its name only. The figures do not change per tenant.',
    'Export PDF opens the browser print dialog. Some embedded viewers block it — open the prototype full window.',
    'Schedule bars cannot be dragged yet. Manual planning pauses the automatic proposal but does not open an editor.',
    'Everything you change resets when the page reloads, apart from your test ticks.',
  ];

  override componentDidMount() {
    this._init = Object.assign({}, this.state);
    const next: any = {};
    try {
      const raw = window.localStorage.getItem('tropos-ops-tests-v1');
      if (raw) next.testsDone = JSON.parse(raw) || {};
    } catch (e) {}
    const r = (this.props || {}).startRole;
    if (r && r !== 'fleet') { next.role = r; next.view = this.navFor(r)[0][0]; }
    const sv = (this.props || {}).startView;
    if (sv && this.navFor(next.role || this.state.role).some((n) => n[0] === sv)) next.view = sv;
    // Browser Back/Forward move between screens (the URL carries ?role=&view=).
    this._onPop = () => {
      const q = new URLSearchParams(location.search);
      const role = q.get('role') || this.state.role, view = q.get('view');
      if (view && this.navFor(role).some((n) => n[0] === view)) this.setRole(role, view, true);
    };
    window.addEventListener('popstate', this._onPop);
    if (Object.keys(next).length) this.setState(next);
    if (this.liveMode()) {
      void this.startAuth(next.role || this.state.role);
      // Keep connected screens fresh (sessions advance, heartbeats age) without hammering the API.
      this._poll = setInterval(() => { if (document.visibilityState === 'visible' && !this.state.modal) this.loadRole(this.state.role, true); }, 20_000);
    }
    this._onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (this.state.modal) this.setState({ modal: null, confirm: null, sent: false, cmdFail: '' });
      else if (this.state.panel) this.setState({ panel: null });
    };
    try { window.addEventListener('keydown', this._onKey); } catch (e) {}
  }
  override componentWillUnmount() {
    try { window.removeEventListener('keydown', this._onKey); window.removeEventListener('popstate', this._onPop); } catch (e) {}
    clearTimeout(this._busyT);
    clearInterval(this._poll);
    (this._cmdT || []).forEach(clearTimeout);
  }

  nowHM() {
    try { return hm(new Date().toISOString()); }
    catch (e) { return '08:36'; }
  }

  /** The entries of the audit log that are on screen: what "Export CSV" writes. */
  auditShown: string[][] = [];
  keepAudit = (rows: string[][]) => { this.auditShown = rows; };
  toast(msg, tone?) {
    this._tid = (this._tid || 0) + 1;
    const id = this._tid;
    this.setState((st) => ({ toasts: (st.toasts || []).concat([{ id, msg, tone: tone || 'ok' }]).slice(-3) }));
    setTimeout(() => this.setState((st) => ({ toasts: (st.toasts || []).filter((t) => t.id !== id) })), 4600);
  }

  log(action, object?, cls?) {
    this._seq = (this._seq || 0) + 1;
    const entry = this.auditEntry({ time: this.nowHM(), actor: `${this.isDemo() ? 'M. Joseph' : ((this.state.live as any)?.[this.state.role]?.me?.user?.displayName ?? 'You')} (you)`, action, object, orgName: this.orgs[this.state.orgIx], cls, corr: this.corrId(Date.now() + ':' + this._seq + action) });
    this.setState((st) => ({ auditExtra: [entry].concat(st.auditExtra || []) }));
  }

  busyThen(key, ms, fn) {
    if (this.state.busy) return;
    this.setState({ busy: key });
    clearTimeout(this._busyT);
    this._busyT = setTimeout(() => { this.setState({ busy: '' }); fn(); }, ms);
  }

  download(name, head, rows) {
    // Phase 6.6: shared encoder; neutralises spreadsheet formulas in text people typed (CSV injection).
    const csv = toCsv([head].concat(rows));
    try {
      const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; a.style.display = 'none';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      this.toast('Downloaded ' + name + ' · ' + rows.length + (rows.length === 1 ? ' row' : ' rows'));
      return true;
    } catch (e) {
      this.toast('This viewer blocked the download. Open the prototype full window and try again.', 'warn');
      return false;
    }
  }

  // Audit categories as in the engineering build (audit_events.category)
  auditEntry(a) {
    const cat = this.auditCat(a.cls);
    const c = {
      money: { bg: '#FDF1EF', fg: '#8E2B20' }, consent: { bg: '#F1F3FE', fg: '#2B54D8' }, 'data access': { bg: '#F1F3FE', fg: '#2B54D8' },
      support: { bg: '#FDF6E7', fg: '#7A4E06' }, auth: { bg: '#E7F0EE', fg: '#0E3336' }, energy: { bg: '#E6F4F0', fg: '#0A6E55' },
    }[cat] || { bg: '#F2F0EB', fg: '#54576A' };
    const corr = a.corr || this.corrId(a.time + a.action + a.object);
    return Object.assign({}, a, { cat: cat.toUpperCase(), catKey: cat, bg: c.bg, fg: c.fg, corr, corrShort: corr.slice(0, 8) });
  }

  auditCat(cls) {
    return ({ CHARGER: 'charger', MONEY: 'money', PERMISSION: 'consent', TELEMETRY: 'data access', ELEVATION: 'support', FLEET: 'config', EXPORT: 'data access', AUTH: 'auth', ENERGY: 'energy', CONFIG: 'config', SUPPORT: 'support', CONSENT: 'consent' })[cls] || 'config';
  }

  corrId(seed) {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < seed.length; i++) { h1 = Math.imul(h1 ^ seed.charCodeAt(i), 16777619); h2 = Math.imul(h2 + seed.charCodeAt(i), 2246822519); }
    const hx = (n) => (n >>> 0).toString(16).padStart(8, '0');
    return hx(h1) + '-' + hx(h2).slice(0, 4) + '-' + hx(h1 ^ h2).slice(0, 4);
  }

  // Heartbeat freshness (STALE_AFTER_S.chargerStatus = 15 min). Demo clock 13:42:12 AST.
  hbInfo(hb) {
    if (hb == null || hb === '—') return { state: 'unavailable', last: 'never reported', secs: null };
    const m = String(hb).match(/^(\d+)([smh])$/);
    const secs = m ? Number(m[1]) * (m[2] === 'h' ? 3600 : m[2] === 'm' ? 60 : 1) : 0;
    const base = 13 * 3600 + 42 * 60 + 12 - secs;
    const p2 = (n) => String(n).padStart(2, '0');
    const last = p2(Math.floor(base / 3600)) + ':' + p2(Math.floor((base % 3600) / 60)) + ':' + p2(base % 60) + ' · ' + hb + ' ago';
    return { state: secs > 15 * 60 ? 'stale' : 'live', last, secs };
  }

  // Provenance: every KPI says MEASURED / REPORTED / CALCULATED / ESTIMATED, or NO DATA with "—".
  provenance(m) {
    // C.9.6.3 (C962-08): a figure is MEASURED only when a real meter, charger or vehicle produced it. The design
    // prototype's figures are SAMPLE values; in the sandbox and staging every charger and payment is simulated, so a
    // "measured" figure there is SIMULATED. Only a production deployment shows MEASURED.
    const synthetic = !this.liveMode() ? 'sample' : AUTH.profile === 'production' ? null : 'simulated';
    const P = {
      measured: synthetic === 'sample' ? { bg: '#F3F1EC', fg: '#54576A', label: 'SAMPLE', title: 'Illustrative figure from the design prototype; not Tropos data' }
        : synthetic === 'simulated' ? { bg: '#FDF6E7', fg: '#7A4E06', label: 'SIMULATED', title: 'Produced by the charging simulator (synthetic), not by a real meter, charger or vehicle' }
        : { bg: '#E6F4F0', fg: '#0A6E55', label: 'MEASURED', title: 'Read directly from a meter, charger or vehicle' },
      reported: { bg: '#EEF1FE', fg: '#2B54D8', label: 'REPORTED', title: 'Supplied by a third party or a person' },
      calculated: { bg: '#F3F1EC', fg: '#54576A', label: 'CALCULATED', title: 'Derived from measured or reported inputs' },
      estimated: { bg: '#FDF6E7', fg: '#7A4E06', label: 'ESTIMATED', title: 'Model or assumption based' },
      unavailable: { bg: '#F3F1EC', fg: '#5F6270', label: 'NO DATA', title: 'Not available — shown as —' },
    };
    const map = {
      fleetKpis: { VEHICLES: 'reported', 'CHARGING NOW': 'measured', 'READY TO DEPART': 'calculated', 'ACTION REQUIRED': 'calculated', 'ENERGY TODAY': 'measured', 'COST TODAY': 'calculated', 'ENERGY · MONTH': 'measured', 'KNOWN ENERGY · MONTH': 'measured', 'COST · MONTH': 'calculated', 'KNOWN COST · MONTH': 'calculated', 'COST / KM': 'calculated', UTILISATION: 'calculated' },
      costKpis: { 'ENERGY MTD': 'measured', 'KNOWN ENERGY MTD': 'measured', 'COST MTD': 'calculated', 'KNOWN COST MTD': 'calculated', 'COST / VEHICLE': 'calculated', 'COST / KM': 'calculated' },
      opKpis: { 'CHARGERS ONLINE': 'measured', 'CHARGERS OFFLINE': 'measured', 'ACTIVE SESSIONS': 'measured', 'ENERGY TODAY': 'measured', 'REVENUE TODAY': 'calculated', 'REVENUE MTD': 'calculated', UTILISATION: 'calculated', 'UPTIME 30D': 'calculated' },
      hostKpis: { 'ENERGY DELIVERED': 'measured', SESSIONS: 'measured', UTILISATION: 'calculated', UPTIME: 'calculated', 'YOUR SHARE': 'calculated' },
      portKpis: { SITES: 'reported', CHARGERS: 'reported', 'AVAILABLE NOW': 'measured', 'SESSIONS MTD': 'measured', 'NEEDS ATTENTION': 'measured', 'ENERGY MTD': 'measured', 'SPEND MTD': 'calculated', 'UPTIME 30D': 'calculated', 'CO₂ AVOIDED': 'estimated' },
      readyKpis: { 'IN THIS WINDOW': 'reported', 'READY TO GO': 'calculated', CHARGING: 'measured', 'WAITING BY PLAN': 'calculated', 'ACTION REQUIRED': 'calculated', 'STALE TELEMETRY': 'calculated' },
      disputeKpis: { 'OPEN CASES': 'reported', 'REFUNDED MTD': 'calculated', 'REFUND RATE': 'calculated', 'MEDIAN RESOLUTION': 'calculated', 'BREACHING SLA': 'calculated' },
      natKpis: { 'EVS REGISTERED': 'reported', 'PUBLIC SITES': 'reported', 'ENERGY YTD': 'measured', 'CO₂ AVOIDED YTD': 'estimated', 'NETWORK UPTIME': 'unavailable', 'PARISHES BELOW RATIO': 'calculated' },
      gridKpis: { 'SYSTEM PEAK': 'reported', 'CHARGING AT PEAK': 'measured', 'PEAK COINCIDENCE': 'calculated', 'AT 2030 TARGET': 'estimated' },
      energyTiles: { 'SOLAR NOW': 'measured', 'BATTERY SOC': 'measured', 'EV DEMAND': 'measured', 'BUILDING LOAD': 'calculated', GRID: 'measured' },
    };
    Object.keys(map).forEach((list) => {
      if (!Array.isArray(m[list])) return;
      m[list] = m[list].map((k) => {
        // Any figure Tropos does not hold ("—") is badged NO DATA, whatever its usual source.
        const src = k.value === '—' ? 'unavailable' : (map[list][k.label] || 'calculated');
        const p = P[src];
        const extra = src === 'unavailable'
          ? { value: '—', note: k.label === 'NETWORK UPTIME' ? 'Green Power and the GoG network do not report uptime to Tropos yet' : (k.value === '—' && k.note ? k.note : 'Not reported'), color: '#5F6270' }
          : {};
        return Object.assign({}, k, extra, { src: p.label, srcTitle: p.title, pBg: p.bg, pFg: p.fg });
      });
    });
    m.provKey = ['measured', 'reported', 'calculated', 'estimated', 'unavailable'].map((k) => ({ label: P[k].label, bg: P[k].bg, fg: P[k].fg, note: k === 'unavailable' ? 'shown as —' : k === 'measured' && synthetic ? (synthetic === 'sample' ? 'design sample, not data' : 'synthetic, not a real meter') : '' }));
    m.calculatedFromSynthetic = !!synthetic; // CALCULATED figures derived from simulated inputs inherit that status (see the legend)
    return m;
  }

  splitVat(grossXcd) {
    const usd = this.state.currency === 'USD';
    const g = Math.round((usd ? grossXcd / 2.7 : grossXcd) * 100);
    const n = Math.round(g / 1.15);
    const f = (x) => (x / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return { gross: f(g), net: f(n), vat: f(g - n), g, n, t: g - n };
  }

  saveTests(done) {
    try { window.localStorage.setItem('tropos-ops-tests-v1', JSON.stringify(done)); } catch (e) {}
  }

  money(xcd, dp?) {
    // Only the prototype converts. A recorded amount is shown as recorded (model/money.ts).
    const v = this.state.currency === 'USD' && !this.liveMode() ? xcd / 2.7 : xcd;
    const d = dp === undefined ? 0 : dp;
    return v.toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  }

  /** `popped`: the browser went back or forward, so the address is already right. */
  setRole(role, view, popped = false) {
    if (this.state.allowedRoles && !this.state.allowedRoles.includes(role)) { this.toast('Your account does not have this role.', 'warn'); return; }
    this.setState({ role, view, modal: null, confirm: null, sent: false, panel: null, fvEdit: null, refundKind: null, cmdFail: '' });
    if (!popped) this.syncUrl(role, view);
    if (this.liveMode() && !this.state.live[role]) this.loadRole(role);
  }

  /** Keep ?role=&view= in the address bar so a reload or a shared link opens the same screen, and Back works. */
  syncUrl(role, view) {
    try {
      const q = new URLSearchParams(location.search);
      if (q.get('role') === role && q.get('view') === view) return;
      history.pushState(null, '', this.addressOf(role, view));
    } catch (e) { /* history unavailable */ }
  }
  addressOf(role, view) {
    const at = typeof location === 'undefined' ? { pathname: '/', search: '', hash: '' } : location; // the tests compute a screen without a browser
    const q = new URLSearchParams(at.search);
    q.set('role', role); q.set('view', view);
    return `${at.pathname}?${q.toString()}${at.hash}`;
  }
  /** The first screen gets its own address too: Back from the second one had nowhere to go (C.10.6). */
  nameFirst(role, view) { try { if (!new URLSearchParams(location.search).get('view')) replaceAddress(this.addressOf(role, view)); } catch (e) { /* history unavailable */ } }

  // ── Tropos Core connection ──
  liveMode() { return (this.props.mode ?? 'live') === 'live'; }
  /** Demo: per-role dev sign-in. Staging/production: one IdP sign-in; only the person's own roles. */
  async startAuth(role: string) {
    try {
      const r = await initAuth();
      if (r.signInRequired) { this.setState({ authChecked: true, authRequired: true, authError: r.error ?? '' }); return; }
      if (AUTH.mode === 'oidc') {
        const me = await clientFor('', null).me();
        const caps = await fetchCapabilities();
        const allowed = rolesFor(me, caps);
        if (!allowed.length) {
          const blocked = rolesFor(me).length > 0;
          this.setState({ authChecked: true, authRequired: true, authError: blocked ? 'Your Operations roles depend on modules that are not enabled in this deployment (for example EV charging). Tropos Energy may be available instead.' : 'Your account has no Operations role. Ask your organisation administrator for access.' });
          return;
        }
        const first = allowed.includes(role as Role) ? role : allowed[0]!;
        this.setState({ authChecked: true, authRequired: false, allowedRoles: allowed, role: first, view: this.navFor(first)[0][0] });
        this.nameFirst(first, this.navFor(first)[0][0]);
        this.loadRole(first);
        if (welcome) this.toast(welcome);
        return;
      }
      this.setState({ authChecked: true });
      this.nameFirst(role, this.navFor(role).some((n) => n[0] === this.state.view) ? this.state.view : this.navFor(role)[0][0]);
      this.loadRole(role);
    } catch (e) {
      this.setState({ authChecked: true, liveStatus: { ...this.state.liveStatus, [role]: 'offline' }, liveErr: { ...this.state.liveErr, [role]: failureText(e) } });
    }
  }
  isDemo() { return !this.liveMode() || AUTH.profile === 'demo'; }
  /** Latest-request-wins per role: a slow answer for an earlier organisation is never applied (model/live-state). */
  _loads = new LatestOnly();
  /** Load Tropos Core data for a role in the organisation now selected for it. A failed refresh keeps data already
   *  loaded for THAT organisation; an organisation switch clears it first (pickOrg), so nothing stale is shown. */
  /** Phase 6.4: a failed reload marks the data STALE (shown with its age; money, charger and price actions paused),
   *  never "live"; a 401/403 clears the role's protected data (expired or revoked access). */
  loadRole(role: string, quiet = false, opts: { energySiteId?: string } = {}) {
    const r = role as Role;
    const current = this._loads.start(r);
    this.setState((st) => ({ liveStatus: { ...st.liveStatus, [r]: st.live[r] ? (quiet ? st.liveStatus[r] : 'refreshing') : 'loading' } }));
    loadLive(r, this.state.liveTenant[r] ?? null, { energySiteId: opts.energySiteId ?? this.state.liveEnergySite ?? null })
      .then((l) => { if (current()) this.setState((st) => ({ live: { ...st.live, [r]: l }, liveTenants: { ...st.liveTenants, [r]: l.tenants }, liveStatus: { ...st.liveStatus, [r]: 'live' }, liveErr: { ...st.liveErr, [r]: '' } })); })
      .catch((e) => {
        if (!current()) return;
        // Phase 6.5: an expired session (401) clears EVERY role's cached data and invalidates every outstanding load,
        // so a late answer cannot bring it back; a 403 is scoped to this role (model/live-state.ts afterLoadFailure).
        const kind = authFailureKind(e);
        if (kind === 'expired') this._loads.invalidateAll();
        this.setState((st) => { const n = afterLoadFailure(kind, r, st.live, st.liveStatus); return { ...(kind === 'expired' ? { liveTenants: {} } : {}), live: n.live as typeof st.live, liveStatus: n.status as typeof st.liveStatus, liveErr: { ...st.liveErr, [r]: failureText(e) } }; });
      });
  }
  /** Text for a failed action. Validation and conflict answers (400/409/422) keep the server's specific message
   *  ("already decided", "amount exceeds…"); everything else uses the shared plain description (Phase 6.6). */
  apiError(e: unknown) {
    if (e instanceof TroposApiError && [400, 409, 422].includes(e.status)) return `${e.message}${e.correlationId ? ' (ref ' + String(e.correlationId).slice(0, 8) + ')' : ''}`;
    return failureText(e);
  }


  navFor(role) { return navFor(role); }


  designVals() {
    const s = this.state;
    const cur = s.currency === 'USD' ? 'USD' : 'EC$';
    const orgs = this.orgs;
    const seg = (k) => ({
      b: s.role === k ? '#101116' : '#D8D5CF',
      g: s.role === k ? '#101116' : '#fff',
      c: s.role === k ? '#fff' : '#54576A',
    });
    const f = seg('fleet'), o = seg('operator'), a = seg('admin'), d = seg('driver'), e = seg('energy'), g = seg('orgrole'), mn = seg('ministry');
    const per = s.period || 'q3';
    const periodMeta = {
      m: { title: 'September 2026 · month to date', energy: '38.4', avoided: '19.1', km: '234', inj: '61' },
      q3: { title: 'Q3 2026 · July to September', energy: '112.7', avoided: '56.2', km: '688', inj: '58' },
      y: { title: '2026 · year to date', energy: '286.4', avoided: '142.8', km: '1,747', inj: '54' },
      b: { title: '2025–2026 · biennial', energy: '441.9', avoided: '218.6', km: '2,696', inj: '49' },
    };
    const pm = periodMeta[per] || periodMeta.q3;
    // displaced litres from delivered energy: 6.1 km/kWh at 8.1 l/100 km, landed cost EC$ 8.50/l
    const fuelM = (parseFloat(pm.energy.replace(/,/g, '')) * 1000 * 6.1 * 0.081 * 8.5) / 1000000;

    const parishes = [
      ['St. George', 6, 26, 214, '14.8 MWh', 612],
      ['St. David', 2, 8, 41, '3.1 MWh', 118],
      ['St. Andrew', 2, 9, 58, '4.2 MWh', 149],
      ['St. Patrick', 1, 5, 22, '1.4 MWh', 47],
      ['St. John', 1, 4, 19, '1.1 MWh', 36],
      ['St. Mark', 1, 2, 21, '0.7 MWh', 3],
      ['Carriacou', 1, 4, 11, '0.9 MWh', 4],
    ].map(([name, sites, connectors, evs, energy, sessions]: any) => {
      const suppressed = sessions < 5;
      const ratio = (connectors / evs) * 8;
      const ok = ratio >= 1;
      return {
        name, sites, connectors, evs, energy, ratio, ok, sessions, suppressed,
        sessionsLabel: suppressed ? 'suppressed <5' : String(sessions),
        energyLabel: suppressed ? 'suppressed <5' : energy,
        supFg: suppressed ? '#5F6270' : '#14151A',
        perEv: (evs / connectors).toFixed(1),
        w: Math.round(Math.min(1, ratio / 2) * 100) + '%',
        c: ok ? '#0E8F6E' : '#C13B2E',
        label: ok ? 'AT RATIO' : 'BELOW',
      };
    });
    const rawCases = [
      { id: 'CS-4412', driver: 'A. Charles', site: 'Grand Anse', tx: 'TX-90412', reason: 'Charging stopped at 41%', amount: 71.04, partial: 38.2, age: '31h', sla: 'BREACH', kwh: '38.4', claim: 'Session ended on its own after 18 minutes. I was billed for the full energy but the car reached 41%, not the 80% I paid a hold for.', evidence: 'MeterStop 38.4 kWh · StopTransaction reason EVDisconnected · connector fault logged 90 s earlier' },
      { id: 'CS-4409', driver: 'R. Baptiste', site: 'Port Louis Marina', tx: 'TX-90402', reason: 'Never started, card charged', amount: 44.2, partial: 44.2, age: '19h', sla: 'ON TRACK', kwh: '0.0', claim: 'The app said charging, the cable never locked. Nothing was delivered.', evidence: 'MeterStart equals MeterStop · 0.0 kWh delivered · authorisation captured in error' },
      { id: 'CS-4404', driver: 'T. Andall', site: 'True Blue Bay', tx: 'TX-90301', reason: 'Idle fee disputed', amount: 11.0, partial: 5.5, age: '2d', sla: 'AWAITING DRIVER', kwh: '15.8', claim: 'The bay was blocked by another car, I could not move mine.', evidence: 'Charge complete 18:22 · unplugged 18:59 · 37 connected minutes, 22 billable after the 15-minute grace at 0.50' },
      { id: 'CS-4398', driver: 'Visitor · +1 646', site: 'Maurice Bishop Airport', tx: 'TX-90244', reason: 'Charged twice', amount: 82.0, partial: 82.0, age: '4h', sla: 'ON TRACK', kwh: '41.0', claim: 'Two identical amounts left my card for one charge.', evidence: 'Two captures against one transaction id · acquirer duplicate suspected' },
      { id: 'CS-4390', driver: 'K. Bain', site: 'Grenville Town Centre', tx: 'TX-90188', reason: 'Overbilled energy', amount: 45.54, partial: 9.1, age: '6h', sla: 'ON TRACK', kwh: '25.3', claim: 'My car shows 21 kWh added, the receipt says 25.3.', evidence: 'Meter values continuous · vehicle-side losses not billable to driver under tariff GD-PUB-01' },
    ];
    const cst = s.caseState || {};
    rawCases.forEach((c) => { if (cst[c.id]) c.sla = cst[c.id]; });
    const isClosed = (c) => c.sla === 'REFUNDED' || c.sla === 'DECLINED';
    const selIx = Math.min(s.caseIx || 0, rawCases.length - 1);
    const caseList = rawCases.map((c, i) => {
      const active = i === selIx;
      const sc = c.sla === 'BREACH' ? { bg: '#FDF1EF', fg: '#8E2B20' }
        : c.sla === 'AWAITING DRIVER' ? { bg: '#FDF6E7', fg: '#7A4E06' }
        : c.sla === 'DECLINED' ? { bg: '#F2F0EB', fg: '#54576A' }
        : c.sla === 'REFUNDED' ? { bg: '#E7F0EE', fg: '#0E3336' } : { bg: '#E6F4F0', fg: '#0A6E55' };
      return Object.assign({}, c, {
        amountLabel: `${cur} ${this.money(c.amount, 2)}`,
        pick: () => this.setState({ caseIx: i, refundKind: null, declineReason: '' }),
        pressed: active ? 'true' : 'false',
        bg: active ? '#F1F3FE' : '#fff',
        border: active ? '1px solid #2B54D8' : '1px solid #E4E2DD',
        slaBg: sc.bg, slaFg: sc.fg,
      });
    });
    const selCase = Object.assign({}, rawCases[selIx], { amountLabel: `${cur} ${this.money(rawCases[selIx].amount, 2)}`, partialLabel: `${cur} ${this.money(rawCases[selIx].partial, 2)}` });
    const awaiting = rawCases.filter((c) => c.sla === 'AWAITING DRIVER').length;
    const breaching = rawCases.filter((c) => c.sla === 'BREACH');
    const refundedMtd = 412.6 + (s.refundedExtra || 0);
    const openCases = rawCases.filter((c) => !isClosed(c));
    const supportList = [
      ['SP-2291', 'In-app', 'A. Charles', 'Charger stopped at 41%', 'TX-90412', 'M. Joseph', '14m', 'OPEN'],
      ['SP-2288', 'WhatsApp', 'R. Baptiste', 'Cannot start with RFID tag', 'TX-90402', 'Unassigned', '1h 08m', 'OPEN'],
      ['SP-2284', 'Phone', 'Visitor · +1 646', 'Card declined at Grand Anse', '—', 'M. Joseph', '2h 41m', 'WAITING'],
      ['SP-2280', 'In-app', 'K. Bain', 'Receipt not received', 'TX-90366', 'D. Peters', '5h 12m', 'WAITING'],
      ['SP-2274', 'In-app', 'Spice Isle Logistics', 'Depot bay 3 offline since 06:00', '—', 'M. Joseph', '9h 30m', 'ESCALATED'],
      ['SP-2266', 'WhatsApp', 'T. Andall', 'Idle fee query', 'TX-90301', 'D. Peters', '1d 04h', 'RESOLVED'],
    ];
    const sst = s.supportState || {};
    supportList.forEach((r) => { if (sst[r[0]]) r[7] = sst[r[0]]; });
    const supportOpen = supportList.filter((r) => r[7] !== 'RESOLVED').length;
    const supSel = supportList.filter((r) => r[0] === s.supportPick)[0] || supportList[0];
    const words = ['no', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

    const rawFleet0 = [
      { id: 'EV-001', model: 'e-Transit', soc: 91, range: 370, status: 'READY', source: 'GEOTAB', age: 'live · 40 s', departs: '06:00', needs: '80%', charger: 'Unplugged', power: '—', readyBy: 'READY', depot: 'GRAND ANSE DEPOT', why: 'No charging scheduled. The vehicle is already above its 80% departure requirement and the depot supply is better spent on EV-003.' },
      { id: 'EV-002', model: 'e-Transit', soc: 42, range: 168, status: 'CHARGING', source: 'GEOTAB', age: 'live · 1 m', departs: '06:15', needs: '80%', charger: 'GA-B2 · 22 kW', power: '21.6 kW', readyBy: '04:10', depot: 'GRAND ANSE DEPOT', why: 'Charging at full available power since 22:00. Needs 24 kWh, which takes 68 minutes, so it finishes well before the 06:15 departure even if it is interrupted once.' },
      { id: 'EV-003', model: 'eVito', soc: 19, range: 74, status: 'PRIORITY', source: 'GEOTAB', age: 'live · 30 s', departs: '06:45', needs: '70%', charger: 'GA-B1 · 60 kW', power: '57.2 kW', readyBy: '05:52', depot: 'GRAND ANSE DEPOT', why: 'Prioritised because it departs at 06:45 and needs a further 31 kWh. It holds the only 60 kW bay until 05:52; EV-006 waits because its own deadline is two hours later.' },
      { id: 'EV-004', model: 'eVito', soc: 78, range: 310, status: 'READY', source: 'GEOTAB', age: 'live · 2 m', departs: '07:00', needs: '60%', charger: 'Unplugged', power: '—', readyBy: 'READY', depot: 'TRUE BLUE DEPOT', why: 'Above requirement. No action needed before 07:00.' },
      { id: 'EV-005', model: 'Kona', soc: 64, range: 250, status: 'WAITING', source: 'OEM API', age: 'live · 4 m', departs: '08:30', needs: '70%', charger: 'Queued for GA-B1', power: '0.0 kW', readyBy: '06:30', depot: 'GRAND ANSE DEPOT', why: 'Deliberately deferred. It needs 4 kWh and has until 08:30, so it charges after EV-003 releases the fast bay rather than competing for site capacity now.' },
      { id: 'EV-006', model: 'eVito', soc: 33, range: 132, status: 'WAITING', source: 'OEM API', age: 'live · 3 m', departs: '09:00', needs: '70%', charger: 'Queued for GA-B1', power: '0.0 kW', readyBy: '07:40', depot: 'GRAND ANSE DEPOT', why: 'Queued behind EV-003. Needs 24 kWh and has a 09:00 deadline, so waiting costs nothing and keeps the depot under its 120 kW limit.' },
      { id: 'EV-007', model: 'e-Transit', soc: 57, range: 228, status: 'DATA STALE', source: 'GEOTAB', age: '1 h 12 m ago', departs: '06:30', needs: '80%', charger: 'GA-B4 · 22 kW', power: '20.8 kW', readyBy: '05:05 est.', depot: 'GRAND ANSE DEPOT', why: 'The charger is delivering power, but the vehicle has not reported since 04:58 — the 57% is over an hour old. Readiness is estimated from the meter, not from the car, and is marked as such.' },
      { id: 'EV-008', model: 'Kona', soc: 12, range: 47, status: 'ACTION REQUIRED', source: 'OEM API', age: '3 h 20 m ago', departs: '06:00', needs: '70%', charger: 'Not plugged in', power: '—', readyBy: 'WILL MISS', depot: 'TRUE BLUE DEPOT', why: 'Not plugged in and not reporting. At 12% it cannot reach 70% by 06:00 on any available bay. Someone has to walk to the vehicle — Tropos cannot fix this remotely.' },
      { id: 'EV-009', model: 'eVito', soc: 28, range: 112, status: 'ACTION REQUIRED', source: 'GEOTAB', age: 'live · 2 m', departs: '06:30', needs: '70%', charger: 'GA-B6 · faulted', power: '0.0 kW', readyBy: 'WILL MISS', depot: 'GRAND ANSE DEPOT', why: 'Plugged into GA-B6, which faulted on overtemperature at 01:14. The vehicle reports normally; the charger does not. Move it to GA-B3 and it still makes 06:30 with nine minutes to spare.' },
      { id: 'EV-010', model: 'e-Transit', soc: 45, range: 180, status: 'ACTION REQUIRED', source: 'GEOTAB', age: '2 h 05 m ago', departs: '06:00', needs: '80%', charger: 'No comms · TB-B2', power: 'unknown', readyBy: 'UNKNOWN', depot: 'TRUE BLUE DEPOT', why: 'Neither the vehicle nor the charger has reported for two hours. Tropos cannot tell whether it is charging. Treat the 45% as unverified and check it physically before the 06:00 run.' },
    ];
    const fo = s.fvOver || {};
    const rawFleet = rawFleet0.map((v) => {
      const o = fo[v.id];
      if (!o) return v;
      const n = Object.assign({}, v);
      if (o.departs) n.departs = o.departs;
      if (o.needs) n.needs = o.needs;
      if (o.priority && !o.paused) {
        n.status = 'PRIORITY';
        n.why = 'Prioritised by you at ' + o.priorityAt + '. It takes the next fast bay ahead of the automatic order; vehicles behind it keep their deadlines unless the depot reaches its 120 kW limit.';
      }
      if (o.paused) {
        n.status = 'WAITING'; n.power = '0.0 kW';
        n.why = 'Charging paused by you at ' + o.pausedAt + '. Nothing resumes until you resume it, and the ready-by time no longer assumes this vehicle is charging.';
        if (n.readyBy !== 'READY') n.readyBy = 'PAUSED';
      }
      return n;
    });
    const fvIx = Math.min(s.fvIx === undefined ? 2 : s.fvIx, rawFleet.length - 1);
    const statusStyle = {
      READY: { bg: '#E6F4F0', fg: '#0A6E55', dot: '#0E8F6E' },
      CHARGING: { bg: '#F1F3FE', fg: '#2B54D8', dot: '#2B54D8' },
      PRIORITY: { bg: '#FDF6E7', fg: '#7A4E06', dot: '#B4700A' },
      WAITING: { bg: '#F2F0EB', fg: '#54576A', dot: '#9A9DA8' },
      'DATA STALE': { bg: '#FDF6E7', fg: '#7A4E06', dot: '#B4700A' },
      'ACTION REQUIRED': { bg: '#FDF1EF', fg: '#8E2B20', dot: '#C13B2E' },
      OFFLINE: { bg: '#F2F0EB', fg: '#54576A', dot: '#9A9DA8' },
    };
    const fleetVehicles = rawFleet.map((v, i) => {
      const st = statusStyle[v.status];
      const st2 = v.age.indexOf('ago') >= 0;
      return {
        id: v.id, model: v.model, soc: v.soc + '%', range: v.range + ' km', status: v.status,
        source: v.source, age: v.age, departs: v.departs, needs: v.needs, charger: v.charger, readyBy: v.readyBy,
        pick: () => this.setState({ fvIx: i, fvEdit: null }),
        pressed: i === fvIx ? 'true' : 'false',
        rowBg: i === fvIx ? '#F7F9FF' : 'transparent',
        socColor: v.soc < 25 ? '#C13B2E' : (st2 ? '#5F6270' : '#14151A'),
        ageColor: st2 ? '#85631C' : '#5F6270',
        readyColor: v.readyBy === 'WILL MISS' ? '#C13B2E' : (v.readyBy === 'READY' ? '#0A6E55' : (v.readyBy === 'PAUSED' ? '#7A4E06' : '#54576A')),
        stBg: st.bg, stFg: st.fg, stDot: st.dot,
      };
    });
    const staleList = rawFleet.filter((v) => v.age.indexOf('ago') >= 0);
    const staleCount = staleList.length;
    const staleIds = staleList.map((v) => v.id);
    const fvRaw = rawFleet[fvIx];
    const fv = {
      id: fvRaw.id, model: fvRaw.model, depot: fvRaw.depot, soc: fvRaw.soc + '%', needs: fvRaw.needs,
      power: fvRaw.power, readyBy: fvRaw.readyBy, why: fvRaw.why,
      readyLight: fvRaw.readyBy === 'WILL MISS' ? '#E58A7D' : '#E3E52C',
    };

    const belowNames = parishes.filter((x) => !x.ok).map((x) => x.name);
    const marginal = parishes.filter((x) => !x.ok && x.ratio >= 0.95).map((x) => x.name);

    const shownTag = (tag: string) => (this.liveMode() ? (tag === 'MVP' ? '' : 'PREVIEW') : tag);
    const nav = this.navFor(s.role).map(([id, label, tag]: any) => ({
      id, label, tag: shownTag(tag), href: this.addressOf(s.role, id),
      go: () => { this.setState({ view: id, fvEdit: null, refundKind: null }); this.syncUrl(s.role, id); },
      current: s.view === id ? 'page' : undefined,
      tagColor: tag === 'MVP' ? '#5F6270' : (tag === 'FUTURE' ? '#8A5A08' : '#54576A'),
    }));

    const t = screenTitle(s.view, this.liveMode());
    const phaseStyles = { 'MVP': ['#EEF1FE', '#2B54D8'], 'POST-MVP': ['#F1F0EC', '#5F6270'], 'FUTURE': ['#E3E52C', '#174C4F'] };
    const ph = phaseStyles[t[2]];

    const barH = [42, 61, 38, 74, 88, 52, 33, 67, 80, 95, 58, 71, 86, 64];
    const revH = [55, 48, 72, 64, 81, 39, 44, 76, 88, 69, 92, 74, 83, 97];

    const st = {
      ready: ['#E6F4F0', '#0E8F6E', '#0A6E55'],
      charging: ['#EEF1FE', '#2B54D8', '#2B54D8'],
      waiting: ['#F1F0EC', '#9A9DA8', '#5F6270'],
      attention: ['#FDF6E7', '#B4700A', '#7A4E06'],
      offline: ['#FDF1EF', '#C13B2E', '#8E2B20'],
    };
    const veh = (name, reg, driver, soc, status, depot, departs, priority) => {
      const k = st[status];
      return {
        name, reg, driver, soc, socPct: soc + '%',
        socColor: soc < 30 ? '#C13B2E' : (soc < 60 ? '#B4700A' : '#0E8F6E'),
        status: status.toUpperCase(), stBg: k[0], stDot: k[1], stFg: k[2],
        range: Math.round(soc * 3.3), depot, departs, priority,
        prColor: priority === 'HIGH' ? '#C13B2E' : (priority === 'MED' ? '#8A5A08' : '#5F6270'),
      };
    };

    const chg = (id, site, hw, power, status, heartbeat, util, connectors) => {
      const ov = (s.chgOver || {})[id];
      if (ov) { status = ov.status; heartbeat = ov.hb; }
      const hb = this.hbInfo(heartbeat);
      // A charger that hasn't reported recently is never 'available': its status is unknown.
      if (hb.state !== 'live' && status !== 'offline' && status !== 'faulted') status = 'unknown';
      const hbStyle: any = { live: ['#E6F4F0', '#0A6E55'], stale: ['#FDF6E7', '#7A4E06'], unavailable: ['#F3F1EC', '#5F6270'] }[hb.state];
      const k = st[status === 'available' ? 'ready' : (status === 'charging' ? 'charging' : (status === 'faulted' ? 'offline' : (status === 'offline' ? 'offline' : 'waiting')))];
      return {
        id, site, hw, power, connectors, heartbeat: heartbeat == null ? '—' : heartbeat, util,
        status: status.toUpperCase(), stBg: k[0], stDot: k[1], stFg: k[2],
        hbColor: status === 'offline' || status === 'faulted' ? '#C13B2E' : '#54576A',
        hbState: hb.state.toUpperCase(), hbBg: hbStyle[0], hbFg: hbStyle[1], lastSeen: hb.last,
        open: () => this.setState({ modal: { id, site, status: status.toUpperCase(), heartbeat: heartbeat == null ? '—' : heartbeat, util, fresh: hb.state, last: hb.last }, confirm: null, sent: false, cmdFail: '', cmd: null }),
      };
    };

    const pay = (label) => {
      const k = label === 'PAID' ? st.ready : (label === 'FAILED' ? st.offline : st.waiting);
      return { payment: label, pBg: k[0], pDot: k[1], pFg: k[2] };
    };
    const sess = (id, driver, charger, start, dur, kwh, cost, p) =>
      Object.assign({ id, driver, charger, start, dur, kwh, cost: this.money(cost, 2), rawCost: cost }, pay(p));

    const out = {
      currency: cur,
      toggleCurrency: () => this.setState({ currency: s.currency === 'USD' ? 'XCD' : 'USD' }),
      org: orgs[s.orgIx],
      tenants: orgs.map((name, i) => ({ id: String(i), name })), tenantId: String(s.orgIx), pickOrg: (id: string) => this.setState({ orgIx: Number(id) }),
      setFleet: () => this.setRole('fleet', 'fleet-overview'),
      setOperator: () => this.setRole('operator', 'op-overview'),
      setOrgRole: () => this.setRole('orgrole', 'portfolio'),
      bOrgRole: g.b, gOrgRole: g.g, cOrgRole: g.c,
      setAdmin: () => this.setRole('admin', 'admin'),
      setDriver: () => this.setRole('driver', 'driver'),
      setEnergy: () => this.setRole('energy', 'energy'),
      setHost: () => this.setRole('host', 'host-site'),
      bHost: seg('host').b, gHost: seg('host').g, cHost: seg('host').c,
      vHostSite: s.view === 'host-site', vHealth: s.view === 'health',
      openStatement: () => this.setState({ sent: true }),
      hostKpis: [
        { label: 'ENERGY DELIVERED', value: '4 180 kWh', note: 'September, this site' },
        { label: 'SESSIONS', value: '312', note: '84 unique drivers' },
        { label: 'UPTIME', value: '99.2%', note: 'Connector-hours available' },
        { label: 'YOUR SHARE', value: cur + ' 1 420', note: 'Due 5 October' },
      ],
      hostShare: [
        { label: 'Gross charging revenue', note: 'All sessions at this site', value: cur + ' 7 733', color: '#0E2E30', font: '600 14px Archivo,sans-serif', valueFont: '600 15px \'JetBrains Mono\',monospace' },
        { label: 'Energy cost and processing fees', note: 'Utility and card fees', value: '\u2212 ' + cur + ' 3 946', color: '#D8D5CF', font: '500 13.5px Archivo,sans-serif', valueFont: '500 14px \'JetBrains Mono\',monospace' },
        { label: 'Operator and platform fees', note: 'REAP Charge operation, Tropos software', value: '\u2212 ' + cur + ' 2 367', color: '#D8D5CF', font: '500 13.5px Archivo,sans-serif', valueFont: '500 14px \'JetBrains Mono\',monospace' },
        { label: 'Host share · 18.4% of gross', note: 'Per agreement HA-2026-014', value: cur + ' 1 420', color: '#0A6E55', font: '600 14px Archivo,sans-serif', valueFont: '600 16px \'JetBrains Mono\',monospace' },
      ],
      hostEvents: [
        { dot: '#C13B2E', title: 'GA-03 faulted for 2 h 14 m', body: 'EVSE overtemperature on 11 September. Resolved by REAP the same day; excluded from your uptime figure.' },
        { dot: '#0E8F6E', title: 'Busiest day: Saturday 6 September', body: '31 sessions, 412 kWh. Both DC bays occupied for six consecutive hours.' },
        { dot: '#9A9DA8', title: 'Tariff unchanged since 1 July', body: 'Any change to the public price requires 14 days notice to you under the host agreement.' },
      ],
      services: [
        ['Tropos API', 'OPERATIONAL', 'p95 210 ms over the last hour'],
        ['Database', 'OPERATIONAL', 'Replication lag under 1 s'],
        ['CPMS / OCPP', 'DEGRADED', 'Two chargers reconnecting after a carrier outage in St. Andrew'],
        ['Payments', 'OPERATIONAL', 'Authorisation success 98.4% today'],
        ['Email', 'OPERATIONAL', 'Receipts delivering normally'],
        ['Push notifications', 'OPERATIONAL', 'No queue backlog'],
        ['OEM vehicle APIs', 'DEGRADED', 'One provider rate-limiting; affected vehicles show stale data rather than a wrong figure'],
        ['Map services', 'OPERATIONAL', 'Tiles and geocoding responding'],
      ].map((v) => {
        const c = v[1] === 'OPERATIONAL' ? { bg: '#E6F4F0', fg: '#0A6E55' }
          : v[1] === 'DEGRADED' ? { bg: '#FDF6E7', fg: '#7A4E06' } : { bg: '#FBEDEA', fg: '#9A2D22' };
        return { name: v[0], state: v[1], note: v[2], bg: c.bg, fg: c.fg };
      }),
      setMinistry: () => this.setRole('ministry', 'national'),
      vDisputes: s.view === 'disputes', vSupport: s.view === 'support',
      vReadiness: s.view === 'readiness', vFleetAccess: s.view === 'fleet-access',
      vNotice: s.view === 'notice', vAudit: s.view === 'audit',
      vPrivacy: s.view === 'privacy', vApprovals: s.view === 'approvals', vIncidents: s.view === 'incidents', vIntegrations: s.view === 'integrations', vTerritories: s.view === 'territories', vReconciliation: s.view === 'reconciliation', vSubscriptions: s.view === 'subscriptions', vCsmsReview: s.view === 'csms-review', vPublicChargers: s.view === 'public-chargers',
      fleetVehicles, fv,
      readyKpis: [
        { label: 'IN THIS WINDOW', value: String(rawFleet.length) + ' / 28', note: 'departures before 09:00', color: '#14151A' },
        { label: 'READY TO GO', value: String(rawFleet.filter((v) => v.status === 'READY').length), note: 'above their departure SOC', color: '#0A6E55' },
        { label: 'CHARGING', value: String(rawFleet.filter((v) => v.status === 'CHARGING' || v.status === 'PRIORITY' || v.status === 'DATA STALE').length), note: 'drawing power now', color: '#2B54D8' },
        { label: 'WAITING BY PLAN', value: String(rawFleet.filter((v) => v.status === 'WAITING').length), note: 'deferred, still make deadline', color: '#14151A' },
        { label: 'ACTION REQUIRED', value: String(rawFleet.filter((v) => v.status === 'ACTION REQUIRED').length), note: 'every exception in the fleet', color: '#C13B2E' },
        { label: 'STALE TELEMETRY', value: String(rawFleet.filter((v) => v.age.indexOf('ago') >= 0).length), note: 'vehicle not reporting', color: '#85631C' },
      ],
      staleBanner: staleCount + (staleCount === 1 ? ' vehicle has' : ' vehicles have') + ' not reported in over an hour ('
        + staleIds.join(', ') + '). Their battery levels below are the last known values, not current ones — the charger state beside them is live where the charger is still talking. Do not dispatch on a stale reading.',
      readyScope: rawFleet.length + ' of 28 vehicles — those departing before 09:00. The other 18 are parked with no deadline today; all three fleet exceptions are in this window.',
      scopeNotes: [
        { label: 'Battery, charging and readiness', note: 'The operational data this view exists for. Read from the telematics provider or the carmaker.', dot: '#0E8F6E' },
        { label: 'Odometer and energy use', note: 'Used for cost per kilometre. Aggregated per vehicle, not per trip.', dot: '#0E8F6E' },
        { label: 'Vehicle location', note: 'Off for this fleet. Depot presence is inferred from which charger the vehicle is plugged into.', dot: '#C9C6BE' },
        { label: 'Driving behaviour and trip history', note: 'Off for this fleet. Turning it on notifies every affected driver first.', dot: '#C9C6BE' },
      ],
      fleetRoleCols: ['ADMIN', 'SUPERVISOR', 'DRIVER', 'FINANCE'],
      fleetAccessRows: [
        ['Battery and charging status', 'All vehicles in scope', '●', '◐', '◐', '○'],
        ['Vehicle readiness and schedule', 'Departure and required SOC', '●', '◐', '◐', '○'],
        ['Charging cost and energy', 'By vehicle and depot', '●', '◐', '○', '●'],
        ['Invoices and billing', 'Organisation level', '●', '○', '○', '●'],
        ['Odometer and efficiency', 'Per vehicle, aggregated', '●', '◐', '◐', '◐'],
        ['Vehicle location', 'Only if enabled for the fleet', '◐', '○', '◐', '○'],
        ['Driving behaviour', 'Only if enabled for the fleet', '◐', '○', '◐', '○'],
        ['Trip history', 'Individual journeys', '◐', '○', '◐', '○'],
        ['Driver assignment', 'Who is driving what', '●', '●', '◐', '○'],
        ['Audit log', 'Own organisation', '●', '○', '○', '◐'],
      ].map((row) => ({ label: row[0], note: row[1], cells: row.slice(2) })),
      monitorRows: [
        { label: 'Vehicle location', note: 'Where the vehicle is, from the telematics provider.', state: 'OFF', bg: '#F2F0EB', fg: '#54576A' },
        { label: 'Location during working hours only', note: 'Available when location is on; collection stops outside the shift pattern.', state: 'NOT SET', bg: '#F2F0EB', fg: '#54576A' },
        { label: 'Driving-behaviour analytics', note: 'Harsh braking, acceleration, speed against limit.', state: 'OFF', bg: '#F2F0EB', fg: '#54576A' },
        { label: 'Battery, charging and readiness', note: 'Required for depot scheduling. Cannot be turned off while the fleet uses Tropos charging.', state: 'ON', bg: '#E6F4F0', fg: '#0A6E55' },
      ],
      supportCommitments: [['First response, in-app', '2 HOURS'], ['First response, stranded driver', '15 MINUTES'], ['Refund decision', '24 HOURS'], ['Money back on the card', '3 WORKING DAYS']],
      noticeTag: 'SHOWN ONCE, ON ASSIGNMENT', offDuty: true,
      noticeVehicle: 'Van 07',
      noticeStates: [{ label: 'Vehicle location', state: 'DISABLED' }, { label: 'Driving-behaviour analytics', state: 'DISABLED' }, { label: 'Outside working hours', state: 'NOT COLLECTED' }],
      noticeNever: 'Location, driving behaviour and anything outside working hours. If the fleet ever wants one of these, you are shown a new notice before it starts.',
      noticeRetention: [{ label: 'Readiness and battery readings', period: '90 DAYS' }, { label: 'Charging and cost records', period: '7 YEARS' }, { label: 'Driver assignment history', period: '24 MONTHS' }, { label: 'Location', period: 'NOT HELD' }],
      noticeGets: [
        'Battery state of charge and estimated range',
        'Charging status and which charger you used',
        'Charging history, energy and cost',
        'Odometer reading',
        'Vehicle readiness against its departure time',
        'Depot charging activity',
      ],
      auditRows: [
        ['13:44', 'M. Joseph', 'Signed in with a passkey', 'Session · Chrome on macOS', 'REAP Charge (Grenada)', 'AUTH'],
        ['13:42', 'M. Joseph', 'Sent Reset to a charge point', 'GND-GA-01', 'REAP Charge (Grenada)', 'CHARGER'],
        ['13:31', 'M. Joseph', 'Refunded a disputed session in full', 'CS-4409 · 44.20', 'REAP Charge (Grenada)', 'MONEY'],
        ['12:58', 'A. Charles', 'Granted odometer permission', 'Vehicle G 4182', 'Driver account', 'PERMISSION'],
        ['12:40', 'D. Peters', 'Viewed vehicle telemetry', 'EV-003', 'Spice Isle Logistics', 'TELEMETRY'],
        ['11:21', 'L. Andall (customer admin)', 'Approved the support elevation', 'Scope: sessions and chargers', 'Spice Isle Logistics', 'ELEVATION'],
        ['11:19', 'Tropos support · R. Kumar', 'Requested a 60-minute support elevation', 'Spice Isle Logistics', 'Spice Isle Logistics', 'ELEVATION'],
        ['10:40', 'REAP asset manager', 'Acknowledged an energy alarm', 'esite_coral_resort · string 4', 'Coral Cove Resort', 'ENERGY'],
        ['10:31', 'Unknown', 'Failed sign-in · wrong one-time code (3rd attempt, locked 15 min)', 'ops@example.invalid', 'Spice Isle Logistics', 'AUTH'],
        ['10:04', 'L. Andall', 'Changed a charging priority', 'EV-003 · manual planning', 'Spice Isle Logistics', 'FLEET'],
        ['09:47', 'F. Charles', 'Published a new tariff version', 'trf_reap_grand_anse_v2 · 1.85/kWh', 'REAP Charge (Grenada)', 'CONFIG'],
        ['09:20', 'Tropos support · R. Kumar', 'Replied to a driver contact', 'SP-2266', 'REAP Charge (Grenada)', 'SUPPORT'],
        ['09:12', 'T. Andall', 'Revoked the carmaker connection', 'Vehicle G 7719', 'Driver account', 'PERMISSION'],
        ['08:36', 'Ministry analyst · C. Baptiste', 'Exported an aggregate report', 'Q3 2026 CARICOM return', 'Government of Grenada', 'EXPORT'],
      ].map(([time, actor, action, object, orgName, cls]: any) => this.auditEntry({ time, actor, action, object, orgName, cls })),
      disputeKpis: [
        { label: 'OPEN CASES', value: String(caseList.length), note: awaiting + (awaiting === 1 ? ' awaiting the driver' : ' awaiting the driver'), color: '#14151A' },
        { label: 'REFUNDED MTD', value: this.money(refundedMtd, 2), note: cur + ' across 9 sessions', color: '#14151A' },
        { label: 'REFUND RATE', value: '0.8%', note: 'of settled sessions', color: '#0A6E55' },
        { label: 'MEDIAN RESOLUTION', value: '6h 20m', note: 'target is under 24 hours', color: '#0A6E55' },
        { label: 'BREACHING SLA', value: String(breaching.length), note: breaching.length ? breaching[0].id + ' · ' + breaching[0].age + ' open' : 'none open', color: '#C13B2E' },
      ],
      supportHeading: words[supportOpen] + ' open contacts',
      cases: caseList,
      sel: selCase,
      refundDone: !!s.refunded,
      openRefund: () => this.setState({ refundKind: 'full' }),
      openPartial: () => this.setState({ refundKind: 'partial' }),
      openDecline: () => this.setState({ refundKind: 'decline' }),
      cancelRefund: () => this.setState({ refundKind: null }),
      commitRefund: () => this.setState({ refundKind: null, refunded: true }),
      refundOpen: !!s.refundKind,
      refundLabel: s.refundKind === 'decline' ? 'Decline this claim' : (s.refundKind === 'partial' ? 'Refund the disputed energy only' : 'Refund in full'),
      refundAmount: `${cur} ${this.money(s.refundKind === 'decline' ? 0 : s.refundKind === 'partial' ? selCase.partial : selCase.amount, 2)}`, // with its currency, as live
      refundWarning: s.refundKind === 'decline'
        ? 'The driver is told why, in the words you enter, and can escalate once. Declines are reviewed monthly.'
        : 'The refund is raised against the original authorisation and appears on the driver\u2019s statement within three working days. Your user id is written to the audit log.',
      supportRows: supportList.map(([id, channel, who, subject, session, owner, age, state]: any) => {
        const c = state === 'OPEN' ? { bg: '#E7F0EE', fg: '#174C4F' }
          : state === 'WAITING' ? { bg: '#FDF6E7', fg: '#7A4E06' }
            : state === 'ESCALATED' ? { bg: '#FDF1EF', fg: '#8E2B20' } : { bg: '#F2F0EB', fg: '#54576A' };
        return { id, channel, who, subject, session, owner, age, state, bg: c.bg, fg: c.fg };
      }),
      bMinistry: mn.b, gMinistry: mn.g, cMinistry: mn.c,
      vNational: s.view === 'national', vEmissions: s.view === 'emissions', vGrid: s.view === 'grid',
      natTarget: { title: 'National target · 20% EV share of new registrations by 2030', share: '4.1', shareLabel: '2026 · 4.1%', goalLabel: '2030 target · 20%', evs: '386', added: '+64', ratio: '1 : 6.7', fill: '20.5%' },
      natCoverageNote: 'Six parishes and dependency · sites operated by four licensed operators',
      hostSiteName: 'Grand Anse', hostHeading: 'Blue Horizon Grand Anse', hostSub: 'Camerhogne Park, Grand Anse, St. George · hosted for REAP Charge', hostBadge: 'HOST AGREEMENT ACTIVE',
      natKpis: [
        { label: 'EVS REGISTERED', value: '386', note: '4.1% of new registrations', color: '#14151A' },
        { label: 'PUBLIC SITES', value: '14', note: '58 connectors, 4 operators', color: '#14151A' },
        { label: 'ENERGY YTD', value: '286 MWh', note: 'metered at the charge point', color: '#14151A' },
        { label: 'CO₂ AVOIDED YTD', value: '142 t', note: 'against a petrol baseline', color: '#0A6E55' },
        { label: 'NETWORK UPTIME', value: '96.8%', note: 'national weighted average', color: '#0A6E55' },
        { label: 'PARISHES BELOW RATIO', value: String(belowNames.length), note: belowNames.join(', '), color: '#C13B2E' },
      ],
      natMonths: [
        ['JAN', 18.2], ['FEB', 20.1], ['MAR', 24.4], ['APR', 26.8], ['MAY', 29.6],
        ['JUN', 33.1], ['JUL', 36.9], ['AUG', 37.4], ['SEP', 38.4],
      ].map(([label, v]: any) => ({
        label, value: v.toFixed(1),
        h: Math.round((v / 40) * 108) + 'px',
        c: label === 'SEP' ? '#174C4F' : '#9FBFBB',
      })),
      parishes,
      ratioNote: 'Coverage compares public connectors per registered EV against the national planning ratio of one connector per eight EVs. '
        + (belowNames.length === 0
          ? 'Every parish currently meets it.'
          : belowNames.join(' and ') + (belowNames.length > 1 ? ' are below it' : ' is below it') + '. '
            + (marginal.length ? marginal.join(' and ') + ' sits within five per cent of the line, so one additional connector closes it.' : '')),
      periods: [
        ['m', 'Month'], ['q3', 'Quarter'], ['y', 'Year'], ['b', 'Biennial'],
      ].map(([k, label]: any) => ({
        label, chosen: per === k,
        pick: () => this.setState({ period: k }),
        bg: per === k ? '#101116' : '#fff',
        fg: per === k ? '#fff' : '#54576A',
        border: per === k ? '#101116' : '#D8D5CF',
      })),
      periodTitle: pm.title,
      emissionRows: [
        { label: 'Energy delivered to electric vehicles', basis: 'Metered at the charge point across all reporting operators.', value: pm.energy, unit: 'MWH' },
        { label: 'Greenhouse gas emissions avoided', basis: 'Grid factor for the period against an 8.1 l/100 km petrol baseline.', value: pm.avoided, unit: 'TONNES CO₂E' },
        { label: 'Electric vehicle-kilometres travelled', basis: 'Delivered energy at 6.1 km per kWh, or odometer data where supplied.', value: pm.km, unit: 'THOUSAND KM' },
        { label: 'Share of charging from renewable generation', basis: 'On-site solar plus the renewable share of grid supply in the period.', value: pm.inj, unit: 'PER CENT' },
        { label: 'Fuel import substitution', basis: 'Displaced litres at the customs-declared landed cost for the period.', value: fuelM.toFixed(2), unit: 'MILLION EC$' },
      ],
      reports: [
        { name: 'Q2 2026 · CARICOM transport decarbonisation', meta: 'Submitted 14 Jul 2026 · Ministry of Infrastructure · v2', state: 'ACCEPTED', bg: '#E6F4F0', fg: '#0A6E55' },
        { name: '2025 NDC biennial transparency input', meta: 'Submitted 03 Mar 2026 · restated 19 Apr after factor update', state: 'RESTATED', bg: '#FDF6E7', fg: '#7A4E06' },
        { name: 'IDB GN-3021 project indicator return', meta: 'Submitted 28 Jan 2026 · quarterly disbursement condition', state: 'ACCEPTED', bg: '#E6F4F0', fg: '#0A6E55' },
        { name: 'Q1 2026 · CARICOM transport decarbonisation', meta: 'Submitted 12 Apr 2026 · Ministry of Infrastructure', state: 'ACCEPTED', bg: '#E6F4F0', fg: '#0A6E55' },
      ],
      gridKpis: [
        { label: 'SYSTEM PEAK', value: '31.4 MW', note: 'yesterday at 19:00', color: '#14151A' },
        { label: 'CHARGING AT PEAK', value: '1.9 MW', note: '6% of system peak', color: '#14151A' },
        { label: 'PEAK COINCIDENCE', value: '0.61', note: 'charging load vs system peak', color: '#85631C' },
        { label: 'AT 2030 TARGET', value: '+9 MW', note: 'unmanaged evening charging', color: '#C13B2E' },
      ],
      loadHours: [
        ['00', 52, 3], ['02', 46, 4], ['04', 44, 2], ['06', 58, 2], ['08', 71, 3], ['10', 78, 4],
        ['12', 82, 5], ['14', 84, 5], ['16', 88, 4], ['18', 97, 6], ['20', 92, 7], ['22', 68, 5],
      ].map(([label, sys, ev]: any) => ({
        label,
        sys: Math.round((sys / 100) * 170) + 'px',
        ev: Math.round((ev / 100) * 170) + 'px',
        labelColor: label === '18' || label === '20' ? '#14151A' : '#5F6270',
      })),
      feeders: [
        ['Grand Anse 11 kV', 0.34, '2.9 MW free', '#0E8F6E'],
        ['St. George town 11 kV', 0.72, '0.8 MW free', '#B4700A'],
        ['Grenville 11 kV', 0.41, '1.7 MW free', '#0E8F6E'],
        ['Sauteurs 11 kV', 0.88, '0.2 MW free', '#C13B2E'],
        ['Hillsborough 11 kV', 0.55, '0.6 MW free', '#B4700A'],
      ].map(([name, u, value, c]: any) => ({ name, value, c, w: Math.round(u * 100) + '%' })),
      bFleet: f.b, gFleet: f.g, cFleet: f.c,
      bOperator: o.b, gOperator: o.g, cOperator: o.c,
      bAdmin: a.b, gAdmin: a.g, cAdmin: a.c,
      bDriver: d.b, gDriver: d.g, cDriver: d.c,
      bEnergy: e.b, gEnergy: e.g, cEnergy: e.c,
      nav,
      navTitle: { fleet: 'FLEET', operator: 'OPERATOR', orgrole: 'ORGANISATION', admin: 'TROPOS ADMIN', driver: 'FLEET DRIVER', energy: 'ENERGY', ministry: 'MINISTRY' }[s.role],
      navFooter: s.role === 'admin'
        ? 'No standing access to customer data. Support access needs a second approver and is logged.'
        : (s.role === 'orgrole' ? 'One contract, many departments. Each sees only its own scope.'
          : (s.role === 'ministry' ? 'National, across every licensed operator. Aggregate only — no personal or commercial data.'
            : (s.role === 'host' ? 'One site, the one you own. Revenue share and uptime, no driver data.' : 'You see the organisation named above. Other organisations’ data is not shown.'))),
      title: t[0], subtitle: t[1], phase: shownTag(t[2]), phaseBg: ph[0], phaseColor: ph[1],

      vFleetOverview: s.view === 'fleet-overview', vVehicles: s.view === 'vehicles',
      vSchedule: s.view === 'schedule', vDepot: s.view === 'depot', vCosts: s.view === 'costs',
      vOpOverview: s.view === 'op-overview', vChargers: s.view === 'chargers',
      vSessions: s.view === 'sessions', vTariffs: s.view === 'tariffs', vRevenue: s.view === 'revenue',
      vAdmin: s.view === 'admin', vDriver: s.view === 'driver', vEnergy: s.view === 'energy',
      vPortfolio: s.view === 'portfolio', vDepartments: s.view === 'departments', vAccess: s.view === 'access',
      portKpis: [
        { label: 'SITES', value: '14', note: '5 parishes', color: '#14151A' },
        { label: 'CHARGERS', value: '41', note: '39 online', color: '#14151A' },
        { label: 'AVAILABLE NOW', value: '26', note: 'of 58 connectors', color: '#0A6E55' },
        { label: 'NEEDS ATTENTION', value: '2', note: '1 faulted, 1 no comms', color: '#C13B2E' },
        { label: 'ENERGY MTD', value: '31 440', note: 'kWh', color: '#14151A' },
        { label: 'SPEND MTD', value: this.money(41500), note: cur, color: '#14151A' },
        { label: 'UPTIME 30D', value: '98.9%', note: 'contract target 98.0%', color: '#0A6E55' },
        { label: 'CO₂ AVOIDED', value: '19.4 t', note: 'vs petrol equivalent', color: '#14151A' },
      ],
      portfolio: [
        { site: 'Ministerial Complex', parish: 'St. George', dept: 'Central Administration', chargers: '8', status: 'ONLINE', energy: '6 210 kWh', uptime: '99.4%', stBg: st.ready[0], stDot: st.ready[1], stFg: st.ready[2], upColor: '#14151A' },
        { site: 'Maurice Bishop Airport', parish: 'St. George', dept: 'Airports Authority', chargers: '6', status: 'DEGRADED', energy: '5 480 kWh', uptime: '94.2%', stBg: st.attention[0], stDot: st.attention[1], stFg: st.attention[2], upColor: '#C13B2E' },
        { site: 'Port Louis Marina', parish: 'St. George', dept: 'Ports Authority', chargers: '4', status: 'ONLINE', energy: '4 120 kWh', uptime: '99.1%', stBg: st.ready[0], stDot: st.ready[1], stFg: st.ready[2], upColor: '#14151A' },
        { site: 'Grenville Depot', parish: 'St. Andrew', dept: 'Public Works', chargers: '7', status: 'ONLINE', energy: '5 060 kWh', uptime: '98.6%', stBg: st.ready[0], stDot: st.ready[1], stFg: st.ready[2], upColor: '#14151A' },
        { site: 'Sauteurs Health Centre', parish: 'St. Patrick', dept: 'Health Services', chargers: '4', status: 'ONLINE', energy: '2 940 kWh', uptime: '98.2%', stBg: st.ready[0], stDot: st.ready[1], stFg: st.ready[2], upColor: '#14151A' },
        { site: 'Gouyave Fisheries', parish: 'St. John', dept: 'Fisheries', chargers: '5', status: 'FAULTED', energy: '3 180 kWh', uptime: '91.8%', stBg: st.offline[0], stDot: st.offline[1], stFg: st.offline[2], upColor: '#C13B2E' },
        { site: 'Carriacou Ferry Terminal', parish: 'Carriacou', dept: 'Ports Authority', chargers: '3', status: 'ONLINE', energy: '1 620 kWh', uptime: '97.4%', stBg: st.ready[0], stDot: st.ready[1], stFg: st.ready[2], upColor: '#B4700A' },
        { site: 'St. David Police Post', parish: 'St. David', dept: 'Police Service', chargers: '4', status: 'ONLINE', energy: '2 830 kWh', uptime: '99.0%', stBg: st.ready[0], stDot: st.ready[1], stFg: st.ready[2], upColor: '#14151A' },
      ],
      departments: [
        { name: 'Public Works', spend: this.money(12400), budget: this.money(14000), w: '71%', budgetMark: '80%', c: '#174C4F', kwh: '9 380', vehicles: '18', perKm: this.money(0.38, 2) },
        { name: 'Health Services', spend: this.money(8620), budget: this.money(9500), w: '78%', budgetMark: '86%', c: '#174C4F', kwh: '6 520', vehicles: '11', perKm: this.money(0.41, 2) },
        { name: 'Police Service', spend: this.money(10900), budget: this.money(10000), w: '95%', budgetMark: '87%', c: '#C13B2E', kwh: '8 240', vehicles: '14', perKm: this.money(0.44, 2) },
        { name: 'Ports Authority', spend: this.money(5340), budget: this.money(7500), w: '46%', budgetMark: '65%', c: '#174C4F', kwh: '4 040', vehicles: '7', perKm: this.money(0.36, 2) },
        { name: 'Fisheries', spend: this.money(4240), budget: this.money(6000), w: '44%', budgetMark: '62%', c: '#174C4F', kwh: '3 260', vehicles: '6', perKm: this.money(0.39, 2) },
      ],
      orgUsers: [
        { name: 'Marcia Joseph', email: 'm.joseph@example.invalid', role: 'Account owner', scope: 'All 14 sites', spend: 'UNLIMITED', last: '4 min ago', pBg: '#E7F0EE', pFg: '#0E3336' },
        { name: 'Devon Alexis', email: 'd.alexis@example.invalid', role: 'Department admin', scope: 'Public Works · 3 sites', spend: 'TO BUDGET', last: '1 h ago', pBg: '#EEF1FE', pFg: '#2B54D8' },
        { name: 'Sherma Frederick', email: 's.frederick@example.invalid', role: 'Department admin', scope: 'Health Services · 2 sites', spend: 'TO BUDGET', last: '3 h ago', pBg: '#EEF1FE', pFg: '#2B54D8' },
        { name: 'Kern Baptiste', email: 'k.baptiste@example.invalid', role: 'Site supervisor', scope: 'Grenville Depot', spend: 'NO', last: 'Yesterday', pBg: '#F1F0EC', pFg: '#5F6270' },
        { name: 'Finance office', email: 'finance@example.invalid', role: 'Billing viewer', scope: 'All sites · reports only', spend: 'NO', last: '2 days ago', pBg: '#F1F0EC', pFg: '#5F6270' },
        { name: 'REAP support', email: 'support@example.invalid', role: 'Tropos support', scope: 'Read-only · audited', spend: 'NO', last: '6 days ago', pBg: '#FDF6E7', pFg: '#7A4E06' },
      ],

      fleetKpis: [
        { label: 'VEHICLES', value: '28', note: '2 depots', color: '#14151A' },
        { label: 'CHARGING NOW', value: '9', note: 'of 12 connectors', color: '#2B54D8' },
        { label: 'READY TO DEPART', value: '14', note: 'above minimum SOC', color: '#0A6E55' },
        { label: 'ACTION REQUIRED', value: '3', note: 'will miss departure', color: '#C13B2E' },
        { label: 'ENERGY TODAY', value: '612', note: 'kWh', color: '#14151A' },
        { label: 'COST TODAY', value: this.money(1132), note: cur, color: '#14151A' },
        { label: 'COST / KM', value: this.money(0.41, 2), note: cur + ' · fleet average', color: '#14151A' },
        { label: 'UTILISATION', value: '68%', note: 'connector hours', color: '#14151A' },
      ],
      fleetBoard: [
        { label: 'ACTION REQUIRED', count: 3, note: 'Will miss a departure' }, { label: 'READY', count: 14, note: 'At or above the charge needed' },
        { label: 'CHARGING', count: 9, note: 'Session in progress' }, { label: 'WAITING', count: 2, note: 'Below the charge needed, or no departure set' },
        { label: 'NO CURRENT DATA', count: 0, note: 'No reading, or an old one' },
      ],
      fleetSub: '28 vehicles across 2 depots',
      fleetCost: { keys: Array.from({ length: 14 }, (_, i) => new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10)), values: barH.map((h) => h * 14), otherCurrency: 0, currency: cur, sample: true },
      alerts: [
        { title: 'Van 07 will miss its 06:30 departure', body: 'At 34% and queued behind Van 12. Reassign to bay GA-B5 or delay 40 minutes.', dot: '#C13B2E', tag: 'ACTION' },
        { title: 'Charger GA-03 faulted', body: 'Connector 1 reported EVSE overtemperature at 11:04. Two vehicles rerouted.', dot: '#C13B2E', tag: 'FAULT' },
        { title: 'True Blue depot near load limit', body: 'Site drew 236 kW of a 250 kW cap at 19:40 yesterday.', dot: '#B4700A', tag: 'WATCH' },
      ],
      vehicles: [
        veh('Van 04 · e-Transit', 'G 7712', 'M. Joseph', 94, 'ready', 'Grand Anse', '06:30', 'LOW'),
        veh('Van 07 · e-Transit', 'G 7718', 'K. Baptiste', 34, 'attention', 'Grand Anse', '06:30', 'HIGH'),
        veh('Van 12 · eVito', 'G 8024', 'R. Noel', 62, 'charging', 'Grand Anse', '07:00', 'MED'),
        veh('Car 02 · Kona', 'G 4182', 'A. Charles', 88, 'ready', 'True Blue', '08:00', 'LOW'),
        veh('Van 15 · eVito', 'G 8031', 'S. Frederick', 51, 'charging', 'True Blue', '06:45', 'HIGH'),
        veh('Van 18 · e-Transit', 'G 7740', 'D. Alexis', 27, 'attention', 'True Blue', '06:15', 'HIGH'),
        veh('Car 05 · Leaf', 'G 4410', 'P. Mitchell', 72, 'waiting', 'Grand Anse', '09:00', 'LOW'),
        veh('Van 21 · eVito', 'G 8046', 'L. Andall', 80, 'ready', 'Grand Anse', '07:30', 'MED'),
      ],
      hours: ['18', '19', '20', '21', '22', '23', '00', '01', '02', '03', '04', '05'],
      schedule: [
        { vehicle: 'Van 07 · e-Transit', charger: 'GA-B1 · 60 kW', left: '2%', width: '34%', deadline: '70%', color: '#174C4F', textColor: '#E3E52C', label: '34 → 90%' },
        { vehicle: 'Van 18 · e-Transit', charger: 'TB-B2 · 60 kW', left: '4%', width: '38%', deadline: '66%', color: '#174C4F', textColor: '#E3E52C', label: '27 → 90%' },
        { vehicle: 'Van 12 · eVito', charger: 'GA-B3 · 22 kW', left: '30%', width: '40%', deadline: '78%', color: '#2B54D8', textColor: '#fff', label: '62 → 95%' },
        { vehicle: 'Van 15 · eVito', charger: 'TB-B1 · 22 kW', left: '38%', width: '32%', deadline: '74%', color: '#2B54D8', textColor: '#fff', label: '51 → 88%' },
        { vehicle: 'Car 05 · Leaf', charger: 'GA-B4 · 22 kW', left: '56%', width: '26%', deadline: '92%', color: '#2B54D8', textColor: '#fff', label: '72 → 100%' },
        { vehicle: 'Van 21 · eVito', charger: 'GA-B5 · 22 kW', left: '62%', width: '24%', deadline: '84%', color: '#2B54D8', textColor: '#fff', label: '80 → 100%' },
      ],
      optimise: s.optimise,
      optLabel: s.optimise ? 'Auto-optimise · on' : 'Auto-optimise · off',
      optBg: s.optimise ? '#101116' : '#fff',
      optFg: s.optimise ? '#fff' : '#54576A',
      optBorder: s.optimise ? '#101116' : '#D8D5CF',
      toggleOptimise: () => this.setState({ optimise: !s.optimise }),
      bays: [
        { id: 'GA-B1', vehicle: 'Van 07', detail: '58 kW · 34%', dot: '#2B54D8', bg: '#EEF1FE', border: '#C8CFE9', fg: '#22409F' },
        { id: 'GA-B2', vehicle: 'Van 12', detail: '21 kW · 62%', dot: '#2B54D8', bg: '#EEF1FE', border: '#C8CFE9', fg: '#22409F' },
        { id: 'GA-B3', vehicle: 'Free', detail: '22 kW AC', dot: '#0E8F6E', bg: '#E6F4F0', border: '#B9DFD2', fg: '#0A6E55' },
        { id: 'GA-B4', vehicle: 'Car 05', detail: 'Plugged, idle', dot: '#B4700A', bg: '#FDF6E7', border: '#E8D9B0', fg: '#7A4E06' },
        { id: 'GA-B5', vehicle: 'Free', detail: '60 kW DC', dot: '#0E8F6E', bg: '#E6F4F0', border: '#B9DFD2', fg: '#0A6E55' },
        { id: 'GA-B6', vehicle: 'Faulted', detail: 'Overtemperature', dot: '#C13B2E', bg: '#FDF1EF', border: '#EDC8C2', fg: '#8E2B20' },
      ],
      depotCost: this.money(1132),
      costKpis: [
        { label: 'ENERGY MTD', value: '8 412', note: 'kWh' },
        { label: 'COST MTD', value: this.money(15562), note: cur },
        { label: 'COST / VEHICLE', value: this.money(556), note: cur + ' · average' },
        { label: 'COST / KM', value: this.money(0.41, 2), note: cur },
      ],
      costRows: [
        { name: 'Van 07 · e-Transit', w: '96%', value: this.money(1284), perKm: this.money(0.46, 2) },
        { name: 'Van 18 · e-Transit', w: '88%', value: this.money(1176), perKm: this.money(0.44, 2) },
        { name: 'Van 12 · eVito', w: '71%', value: this.money(948), perKm: this.money(0.39, 2) },
        { name: 'Van 15 · eVito', w: '64%', value: this.money(856), perKm: this.money(0.38, 2) },
        { name: 'Van 21 · eVito', w: '52%', value: this.money(694), perKm: this.money(0.36, 2) },
        { name: 'Car 02 · Kona', w: '31%', value: this.money(412), perKm: this.money(0.28, 2) },
      ],
      opKpis: [
        { label: 'CHARGERS ONLINE', value: '22', note: 'of 24', color: '#14151A' },
        { label: 'CHARGERS OFFLINE', value: '2', note: '1 faulted, 1 no comms', color: '#C13B2E' },
        { label: 'ACTIVE SESSIONS', value: '7', note: 'across 6 sites', color: '#2B54D8' },
        { label: 'ENERGY TODAY', value: '1 284', note: 'kWh', color: '#14151A' },
        { label: 'REVENUE TODAY', value: this.money(2375), note: cur, color: '#14151A' },
        { label: 'REVENUE MTD', value: this.money(28640), note: cur, color: '#14151A' },
        { label: 'UTILISATION', value: '41%', note: 'connector hours', color: '#14151A' },
        { label: 'UPTIME 30D', value: '98.6%', note: 'target 99.0%', color: '#85631C' },
      ],
      // Design mode: the sample series is dated with the actual last 14 days and labelled as a sample.
      revSeries: { keys: Array.from({ length: 14 }, (_, i) => new Date(Date.now() - (13 - i) * 86_400_000).toISOString().slice(0, 10)), values: revH.map((h) => h * 25), otherCurrency: 0, currency: cur, sample: true },
      opAlerts: [
        { title: 'GA-03 faulted — EVSE overtemperature', body: 'Grand Anse · since 11:04 · 2 failed session starts', dot: '#C13B2E', tag: 'FAULT' },
        { title: 'AIR-01 no heartbeat for 46 minutes', body: 'Maurice Bishop Airport · last message 12:56', dot: '#C13B2E', tag: 'OFFLINE' },
        { title: 'Uptime below target at Grenville', body: '97.1% over 30 days · two comms dropouts', dot: '#B4700A', tag: 'WATCH' },
        { title: '4 failed payments today', body: 'All international cards · 3 retried successfully', dot: '#B4700A', tag: 'BILLING' },
      ],
      chargers: [
        chg('GND-GA-01', 'Grand Anse', 'Alpitronic HYC50', '60 kW', 'charging', '4s', '62%', 'CCS2 · CHAdeMO'),
        chg('GND-GA-02', 'Grand Anse', 'Alpitronic HYC50', '60 kW', 'available', '6s', '48%', 'CCS2'),
        chg('GND-GA-03', 'Grand Anse', 'Alpitronic HYC50', '60 kW', 'faulted', '11s', '0%', 'CCS2'),
        chg('GND-PL-01', 'Port Louis Marina', 'Zaptec Pro', '22 kW', 'charging', '3s', '55%', 'Type 2'),
        chg('GND-TB-01', 'True Blue Bay', 'Zaptec Pro', '22 kW', 'available', '22m', '37%', 'Type 2'),
        chg('GND-AIR-01', 'Airport', 'Kempower S-series', '120 kW', 'offline', '46m', '—', 'CCS2 ×2'),
        chg('GND-GV-01', 'Grenville', 'Zaptec Pro', '22 kW', 'preparing', '2s', '29%', 'Type 2'),
        chg('GND-CAR-01', 'Hillsborough, Carriacou', 'Zaptec Go', '11 kW', 'available', null, '—', 'Type 2'),
      ],
      opSessions: [
        sess('TX-90412', 'A. Charles', 'GND-GA-01', '14:06', '19:04', '27.3', 50.51, 'PAID'),
        sess('TX-90411', 'Visitor ···4417', 'GND-PL-01', '13:40', '41:12', '14.8', 27.38, 'PAID'),
        sess('TX-90410', 'Spice Isle · Van 12', 'GND-GA-02', '12:55', '55:30', '31.6', 50.56, 'INVOICED'),
        sess('TX-90409', 'K. Baptiste', 'GND-TB-01', '11:22', '1:12:40', '22.1', 40.89, 'PAID'),
        sess('TX-90408', 'Visitor ···9021', 'GND-GA-01', '10:48', '08:12', '3.4', 6.29, 'FAILED'),
        sess('TX-90407', 'Blue Horizon · Car 3', 'GND-GV-01', '09:30', '2:04:10', '38.9', 62.24, 'INVOICED'),
        sess('TX-90406', 'P. Mitchell', 'GND-GA-02', '08:15', '34:55', '18.2', 33.67, 'PAID'),
        sess('TX-90405', 'Visitor ···1180', 'GND-PL-01', '07:41', '26:30', '11.0', 20.35, 'PAID'),
      ],
      tariffRows: [
        { label: 'Energy', note: 'Per kWh delivered', value: cur + ' ' + this.money(1.85, 2) },
        { label: 'Connection fee', note: 'Once per session', value: cur + ' ' + this.money(2.0, 2) },
        { label: 'Time fee', note: 'Not applied on DC', value: '—' },
        { label: 'Idle fee', note: 'Per minute after 15 min', value: cur + ' ' + this.money(0.5, 2) },
        { label: 'Minimum charge', note: 'Per session', value: cur + ' ' + this.money(5.0, 2) },
      ],
      tariffExample: this.money(1.85 * 30 + 2, 2) + ' ' + cur,
      tariffAssign: [
        { scope: 'Public DC — all sites', detail: 'Default for drivers without an account', rate: cur + ' ' + this.money(1.85, 2) + '/kWh' },
        { scope: 'Public AC — all sites', detail: 'Type 2, 22 kW', rate: cur + ' ' + this.money(1.25, 2) + '/kWh' },
        { scope: 'Spice Isle Logistics', detail: 'Fleet contract · invoiced monthly', rate: cur + ' ' + this.money(1.42, 2) + '/kWh' },
        { scope: 'Blue Horizon Hotels', detail: 'Guest charging · host share 20%', rate: cur + ' ' + this.money(1.65, 2) + '/kWh' },
      ],
      waterfall: [
        { label: 'Gross charging revenue', note: '18 412 kWh delivered', value: this.money(33162), color: '#174C4F', font: '600 14px Archivo,sans-serif', valueFont: '600 15px \'JetBrains Mono\',monospace', valueColor: '#14151A' },
        { label: 'Energy cost', note: 'Grenlec supply · 0.94/kWh', value: '−' + this.money(17307), color: '#C9C6BE', font: '500 13.5px Archivo,sans-serif', valueFont: '500 14px \'JetBrains Mono\',monospace', valueColor: '#5F6270' },
        { label: 'Payment processing', note: '2.9% + fixed · card mix', value: '−' + this.money(1062), color: '#C9C6BE', font: '500 13.5px Archivo,sans-serif', valueFont: '500 14px \'JetBrains Mono\',monospace', valueColor: '#5F6270' },
        { label: 'Site-host share', note: 'Hotel and marina hosts', value: '−' + this.money(2653), color: '#C9C6BE', font: '500 13.5px Archivo,sans-serif', valueFont: '500 14px \'JetBrains Mono\',monospace', valueColor: '#5F6270' },
        { label: 'Tropos platform fee', note: '4% of gross', value: '−' + this.money(1326), color: '#C9C6BE', font: '500 13.5px Archivo,sans-serif', valueFont: '500 14px \'JetBrains Mono\',monospace', valueColor: '#5F6270' },
        { label: 'Net operator revenue', note: '33.0% margin', value: this.money(10814), color: '#E3E52C', font: '600 15px Archivo,sans-serif', valueFont: '600 19px \'JetBrains Mono\',monospace', valueColor: '#174C4F' },
      ],
      settlementsDue: this.money(8240),
      refunds: this.money(186),
      orgs: [
        { name: 'REAP Charge (Grenada)', type: 'Operator · first party', market: 'Grenada', sites: '6', chargers: '24', energy: '18 412 kWh', access: 'FULL', dot: '#E3E52C', aBg: '#EEF1FE', aFg: '#2B54D8' },
        { name: 'Spice Isle Logistics', type: 'Fleet', market: 'Grenada', sites: '2', chargers: '12', energy: '8 412 kWh', access: 'READ-ONLY', dot: '#2B54D8', aBg: '#F1F0EC', aFg: '#5F6270' },
        { name: 'Blue Horizon Hotels', type: 'Site host', market: 'Grenada', sites: '3', chargers: '7', energy: '2 106 kWh', access: 'READ-ONLY', dot: '#0E8F6E', aBg: '#F1F0EC', aFg: '#5F6270' },
        { name: 'Government of Grenada', type: 'Organisation · public sector', market: 'Grenada', sites: '14', chargers: '41', energy: '31 440 kWh', access: 'READ-ONLY', dot: '#174C4F', aBg: '#F1F0EC', aFg: '#5F6270' },
        { name: 'Castries Mobility', type: 'Operator', market: 'Saint Lucia', sites: '4', chargers: '9', energy: '3 980 kWh', access: 'READ-ONLY', dot: '#B4700A', aBg: '#F1F0EC', aFg: '#5F6270' },
        { name: 'Bridgetown Transit', type: 'Fleet · pilot', market: 'Barbados', sites: '1', chargers: '4', energy: '1 204 kWh', access: 'PENDING', dot: '#9A9DA8', aBg: '#FDF6E7', aFg: '#7A4E06' },
      ],
      driverHidden: ['Charging cost and tariffs', 'Revenue and invoices', 'Other drivers and vehicles', 'Charger configuration', 'Fleet-wide analytics'],
      energyTiles: [
        { label: 'SOLAR NOW', value: '128 kW', note: '182 kWp array', color: '#E3E52C' },
        { label: 'BATTERY SOC', value: '72%', note: '215 kWh usable', color: '#F1F5F3' },
        { label: 'EV DEMAND', value: '84 kW', note: '4 sessions', color: '#F1F5F3' },
        { label: 'BUILDING LOAD', value: '46 kW', note: 'Hotel block B', color: '#F1F5F3' },
        { label: 'GRID', value: '−2 kW', note: 'Exporting', color: '#E3E52C' },
      ],
      energyFlow: [
        { label: 'Solar → EV', w: '54%', value: '412 kWh', c: '#E3E52C' },
        { label: 'Solar → building', w: '31%', value: '236 kWh', c: '#A9C6C5' },
        { label: 'Solar → battery', w: '22%', value: '168 kWh', c: '#5E9A8E' },
        { label: 'Grid → EV', w: '12%', value: '92 kWh', c: '#2B54D8' },
      ],

      // The prototype's own words and figures, which the views used to hold as fallbacks (C.10.3C, model/samples.ts).
      schedTitle: 'Overnight plan', costRowsTitle: 'Cost by vehicle · this month', vehCountLabel: null,
      depotTitle: 'Grand Anse depot · bay layout', depotLoad: '184', depotCap: 'kW of 250 kW', depotLoadW: '74%', depotHeadroom: 'Headroom 66 kW · load cap enforced by the scheduler',
      depotEnergyLabel: 'ENERGY TODAY', depotEnergy: '612 kWh', depotCostLabel: 'COST TODAY', depotAvailLabel: 'AVAILABLE', depotAvail: '2 / 6', depotFaultsLabel: 'FAULTS', depotFaults: '1',
      drvClock: '06:12', drvState: 'READY TO DEPART', drvName: 'Van 04', drvMeta: 'G 7712 · e-Transit', drvSoc: '94', drvRange: '312 km', drvDeparts: '06:30', drvBay: 'GA-B4', drvNextLabel: "Tonight's bay", drvNext: 'GA-B2',
      energySiteName: 'Grand Anse site', energyLive: 'LIVE · 13:42', healthChecked: 'CHECKED 14:12 AST', periodLabel: 'September', failedPayments: '4', portCount: '14 sites, 41 chargers',
      natPeriodShort: 'MTD', natPeriodNote: 'September · groups under 5 sessions are suppressed', modalAbout: ' · OCPP 1.6J · firmware 4.2.11', modalMeter: '18 442 kWh', tariffSiteName: 'Public DC — Grand Anse',
      auditPolicy: "Entries are append-only and retained for 12 months. A customer administrator sees their own organisation's entries; Tropos staff actions inside a tenant appear in that tenant's log, not only in ours.",
      disputePolicy: "A refund over 150.00 EC$ or a second refund to the same driver in 30 days needs a second approver. Tariff GD-PUB-01 governs what is billable: energy at the meter, idle time after 15 minutes, nothing for vehicle-side losses.",
      emissionMethod: 'Emissions avoided uses the Grenlec published grid emission factor for the period and a displaced-fleet baseline of 8.1 litres per 100 km. Energy is metered at the charge point, not estimated. Vehicle-kilometres are derived from delivered energy at 6.1 km per kWh unless the operator supplies odometer data. Changing a factor restates the series and is recorded in the audit log — no figure is published without its workings attached.',
      gridSub: 'Yesterday · national system load in grey, public charging load in teal',
      gridNarrative: 'System peak falls at 19:00. Public charging currently contributes 1.9 MW of the 31.4 MW peak — six per cent. At the 2030 EV target and unmanaged charging, the same profile would add roughly 9 MW to the evening peak. Managed charging moves most of it past 22:00, which is the case for the smart-charging module rather than new generation.',

      modalOpen: !!s.modal,
      modalCharger: s.modal ? s.modal.id : '',
      modalSite: s.modal ? s.modal.site : '',
      modalStatus: s.modal ? s.modal.status : '',
      modalHeartbeat: s.modal ? s.modal.heartbeat : '',
      modalUtil: s.modal ? s.modal.util : '',
      closeModal: () => this.setState({ modal: null, confirm: null, sent: false }),
      confirmOpen: !!s.confirm && !s.sent,
      sentOpen: s.sent,
      confirmAction: s.confirm || '',
      askStart: () => this.setState({ confirm: 'REMOTE START', sent: false }),
      askStop: () => this.setState({ confirm: 'REMOTE STOP', sent: false }),
      askReset: () => this.setState({ confirm: 'HARD RESET', sent: false }),
      cancelConfirm: () => this.setState({ confirm: null, sent: false }),
      confirmSend: () => this.setState({ sent: true }),
    };
    return this.provenance(Object.assign(out, this.extraVals(s, out, {
      cur, rawCases, caseList, selCase, openCases, isClosed, supportList, supSel, rawFleet, fvRaw, fvIx, pm,
      parishes, refundedMtd,
    })));
  }

  extraVals(s, out, x) {
    const cur = x.cur;
    const busy = s.busy;
    const chipS = (on) => ({ bg: on ? '#101116' : '#fff', fg: on ? '#fff' : '#54576A', border: on ? '#101116' : '#D8D5CF', pressed: on ? 'true' : 'false' });
    const closePanels = () => this.setState({ panel: null });
    const go = (role, view) => () => { this.setRole(role, view); };

    // ── vehicles filter ──
    const depots = ['all', 'Grand Anse', 'True Blue'];
    const vehAll = out.vehicles;
    const vehShown = vehAll.filter((v) => {
      if (s.depot !== 'all' && v.depot !== s.depot) return false;
      if (s.vFilter === 'needs' && !(v.soc < 60 || v.status === 'ATTENTION')) return false;
      if (s.vFilter === 'priority' && v.priority !== 'HIGH') return false;
      return true;
    });
    const dChip = chipS(s.depot !== 'all');
    const vehChips = [
      Object.assign({ label: s.depot === 'all' ? 'All depots' : s.depot + ' depot', pick: () => this.setState({ depot: depots[(depots.indexOf(s.depot) + 1) % depots.length] }) }, dChip, { pressed: undefined }),
      Object.assign({ label: 'Needs charge', pick: () => this.setState({ vFilter: s.vFilter === 'needs' ? 'all' : 'needs' }) }, chipS(s.vFilter === 'needs')),
      Object.assign({ label: 'Priority', pick: () => this.setState({ vFilter: s.vFilter === 'priority' ? 'all' : 'priority' }) }, chipS(s.vFilter === 'priority')),
    ];

    // ── readiness actions ──
    const fv = x.fvRaw;
    const fo = (s.fvOver || {})[fv.id] || {};
    const setFo = (patch, msg, logAction) => {
      this.setState((st) => {
        const all = Object.assign({}, st.fvOver);
        all[fv.id] = Object.assign({}, all[fv.id], patch);
        return { fvOver: all, fvEdit: null };
      });
      if (msg) this.toast(msg);
      if (logAction) this.log(logAction, fv.id, 'FLEET');
    };
    const editing = s.fvEdit;
    const departOpts = ['05:30', '06:00', '06:30', '06:45', '07:00', '07:30', '08:00', '09:00'];
    const needOpts = ['50%', '60%', '70%', '80%', '90%', '100%'];
    const choiceStyle = (on) => ({ bg: on ? '#E3E52C' : 'transparent', fg: on ? '#174C4F' : '#F1F5F3', border: on ? '#E3E52C' : '#2A6467', pressed: on ? 'true' : 'false' });
    const fvChoices = editing === 'departs'
      ? departOpts.map((t) => Object.assign({ label: t, pick: () => setFo({ departs: t }, fv.id + ' departure set to ' + t + '. The plan has been recalculated.', 'Changed a departure time to ' + t) }, choiceStyle(fv.departs === t)))
      : editing === 'needs'
        ? needOpts.map((t) => Object.assign({ label: t, pick: () => setFo({ needs: t }, fv.id + ' must now reach ' + t + ' before ' + fv.departs + '.', 'Changed required state of charge to ' + t) }, choiceStyle(fv.needs === t)))
        : [];

    // ── audit ──
    const auditAll = (s.auditExtra || []).concat(out.auditRows);
    const af = s.auditFilter || 'ALL';
    const auditShown = af === 'ALL' ? auditAll : auditAll.filter((a) => a.catKey === af);
    const auditChips = [['ALL', 'All'], ['auth', 'Auth'], ['money', 'Money'], ['charger', 'Charger'], ['data access', 'Data access'], ['config', 'Config'], ['consent', 'Consent'], ['energy', 'Energy'], ['support', 'Support']]
      .map(([k, label]: any) => Object.assign({ label, pick: () => this.setState({ auditFilter: k }) }, chipS(af === k)));

    // ── disputes ──
    const sel = x.selCase;
    const cst = s.caseState || {};
    const selClosed = x.isClosed(sel);
    const disputeKpis = out.disputeKpis.slice();
    const awaitingN = x.openCases.filter((c) => c.sla === 'AWAITING DRIVER').length;
    disputeKpis[0] = Object.assign({}, disputeKpis[0], { value: String(x.openCases.length), note: awaitingN + ' awaiting the driver' });
    const breach = x.openCases.filter((c) => c.sla === 'BREACH');
    disputeKpis[4] = Object.assign({}, disputeKpis[4], { value: String(breach.length), note: breach.length ? breach[0].id + ' · ' + breach[0].age + ' open' : 'none open', color: breach.length ? '#C13B2E' : '#0E8F6E' });

    // ── support ──
    const supRows = out.supportRows.map((r) => Object.assign({}, r, {
      pick: () => this.setState({ supportPick: r.id }),
      pressed: r.id === x.supSel[0] ? 'true' : 'false',
      rowBg: r.id === x.supSel[0] ? '#F7F9FF' : 'transparent',
    }));
    const replyLabels = ['Why the hold is more than the charge', 'Resending a receipt', 'How idle fees work', 'RFID tag not recognised', 'Planned outage at a site'];
    const target = x.supSel;

    // ── emissions ──
    const fwList = [['caricom', 'CARICOM transport decarbonisation'], ['ndc', 'NDC biennial transparency report'], ['gcf', 'GCF / IDB project indicator set']];
    const fwName = (fwList.filter((f) => f[0] === s.framework)[0] || fwList[0])[1];
    const reports = (s.genReports || []).concat(out.reports).map((r) => Object.assign({}, r, {
      open: r.local
        ? () => this.download(r.file, ['Measure', 'Value', 'Unit', 'Method'], r.rows)
        : () => this.toast('Archived PDFs are not bundled in the test build. In production this opens ' + r.name + '.', 'info'),
    }));

    // ── site owner: hosted sites only, net / VAT / gross ──
    const hostRaw = [
      ['Blue Horizon Grand Anse', '4 connectors · REAP Charge', '41%', 7733],
      ['Blue Horizon Morne Rouge', '2 connectors · REAP Charge', '23%', 2940.4],
      ['Blue Horizon Lance aux Épines', '1 connector · REAP Charge', '17%', 1180.75],
    ];
    let tg = 0, tn = 0, tt = 0;
    const hostSites = hostRaw.map(([name, meta, util, gross]: any) => {
      const v = this.splitVat(gross); tg += v.g; tn += v.n; tt += v.t;
      return { name, meta, util, net: v.net, vat: v.vat, gross: v.gross, bg: 'transparent', font: '600 13.5px Archivo,sans-serif' };
    });
    const f2 = (x) => (x / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    hostSites.push({ name: 'All hosted sites', meta: 'September total', util: '33%', net: f2(tn), vat: f2(tt), gross: f2(tg), bg: '#FBFAF8', font: '600 14px Archivo,sans-serif' });
    const hostKpis = [
      { label: 'ENERGY DELIVERED', value: '4 180 kWh', note: 'September, Grand Anse' },
      { label: 'SESSIONS', value: '312', note: 'Grand Anse' },
      { label: 'UTILISATION', value: '41%', note: 'Connector-hours in use' },
      { label: 'UPTIME', value: '99.2%', note: 'Connector-hours available' },
      { label: 'YOUR SHARE', value: cur + ' 1 420', note: 'Due 5 October' },
    ];
    const natNetworks = [['REAP Charge', 412, '9.8 MWh'], ['Green Power', 236, '6.1 MWh'], ['Government of Grenada · public sites', 58, '1.6 MWh'], ['Other licensed operator', 3, '0.1 MWh']]
      .map(([name, n, e]: any) => ({ name, sessionsLabel: n < 5 ? 'suppressed <5' : String(n), energyLabel: n < 5 ? 'suppressed <5' : e, supFg: n < 5 ? '#5F6270' : '#14151A' }));

    // ── CSV per view ──
    const csvFor = {
      'fleet-overview': ['fleet-overview', ['Measure', 'Value', 'Note'], out.fleetKpis.map((k) => [k.label, k.value, k.note])],
      vehicles: ['vehicles', ['Vehicle', 'Registration', 'Driver', 'SOC %', 'Status', 'Range km', 'Depot', 'Departs', 'Priority'], vehShown.map((v) => [v.name, v.reg, v.driver, v.soc, v.status, v.range, v.depot, v.departs, v.priority])],
      readiness: ['vehicle-readiness', ['Vehicle', 'Model', 'SOC', 'Status', 'Source', 'Reading age', 'Departs', 'Needs', 'Charger', 'Ready by'], x.rawFleet.map((v) => [v.id, v.model, v.soc + '%', v.status, v.source, v.age, v.departs, v.needs, v.charger, v.readyBy])],
      schedule: ['charging-schedule', ['Vehicle', 'Charger', 'Plan'], out.schedule.map((r) => [r.vehicle, r.charger, r.label])],
      'fleet-access': ['data-access-matrix', ['Data category', 'Scope'].concat(out.fleetRoleCols), out.fleetAccessRows.map((r) => [r.label, r.note].concat(r.cells.map((c) => (c === '●' ? 'full' : c === '◐' ? 'aggregated or own' : 'none'))))],
      depot: ['depot-bays', ['Bay', 'Vehicle', 'Detail'], out.bays.map((b) => [b.id, b.vehicle, b.detail])],
      costs: ['cost-by-vehicle', ['Vehicle', 'Cost ' + cur, 'Cost per km ' + cur], out.costRows.map((r) => [r.name, r.value, r.perKm])],
      'op-overview': ['operator-overview', ['Measure', 'Value', 'Note'], out.opKpis.map((k) => [k.label, k.value, k.note])],
      chargers: ['chargers', ['Charger', 'Site', 'Hardware', 'Power', 'OCPP status', 'Heartbeat', 'Last seen', 'Utilisation', 'Connectors'], out.chargers.map((c) => [c.id, c.site, c.hw, c.power, c.status, c.hbState, c.lastSeen, c.util, c.connectors])],
      sessions: ['sessions', ['Session', 'Driver', 'Charger', 'Start', 'Duration', 'kWh', 'Cost ' + cur, 'Payment'], out.opSessions.map((r) => [r.id, r.driver, r.charger, r.start, r.dur, r.kwh, r.cost, r.payment])],
      disputes: ['disputes', ['Case', 'Driver', 'Site', 'Session', 'Reason', 'Amount', 'State', 'Open for'], x.caseList.map((c) => [c.id, c.driver, c.site, c.tx, c.reason, c.amountLabel, c.sla, c.age])],
      support: ['support-inbox', ['Case', 'Channel', 'From', 'Subject', 'Session', 'Owner', 'Waiting', 'State'], supRows.map((r) => [r.id, r.channel, r.who, r.subject, r.session, r.owner, r.age, r.state])],
      tariffs: ['tariffs', ['Component', 'Note', 'Value'], out.tariffRows.map((t) => [t.label, t.note, t.value])],
      revenue: ['settlement-waterfall', ['Line', 'Note', 'Value ' + cur], out.waterfall.map((w) => [w.label, w.note, w.value])],
      'host-site': ['host-revenue', ['Site', 'Utilisation', 'Net ' + cur, 'VAT ' + cur, 'Gross ' + cur], hostSites.map((h) => [h.name, h.util, h.net, h.vat, h.gross])],
      health: ['system-health', ['Service', 'State', 'Note'], out.services.map((v) => [v.name, v.state, v.note])],
      portfolio: ['portfolio', ['Site', 'Parish', 'Department', 'Chargers', 'Status', 'Energy', 'Uptime'], out.portfolio.map((r) => [r.site, r.parish, r.dept, r.chargers, r.status, r.energy, r.uptime])],
      departments: ['departments', ['Department', 'Spend ' + cur, 'Budget ' + cur, 'kWh', 'Vehicles', 'Cost per km ' + cur], out.departments.map((d) => [d.name, d.spend, d.budget, d.kwh, d.vehicles, d.perKm])],
      access: ['users-and-access', ['Name', 'Email', 'Role', 'Scope', 'Can spend', 'Last active'], out.orgUsers.map((u) => [u.name, u.email, u.role, u.scope, u.spend, u.last])],
      admin: ['organisations', ['Organisation', 'Type', 'Market', 'Sites', 'Chargers', 'MTD energy', 'Access'], out.orgs.map((o) => [o.name, o.type, o.market, o.sites, o.chargers, o.energy, o.access])],
      audit: ['audit-log', ['Time', 'Actor', 'Action', 'Object', 'Organisation', 'Category', 'Correlation id'], auditShown.map((a) => [a.time, a.actor, a.action, a.object, a.orgName, a.catKey, a.corr])],
      national: ['parish-coverage', ['Parish', 'Sites', 'Connectors', 'EVs', 'Sessions MTD', 'Energy MTD', 'EVs per connector', 'Against ratio'], x.parishes.map((r) => [r.name, r.sites, r.connectors, r.evs, r.sessionsLabel, r.energyLabel, r.perEv, r.label])],
      emissions: ['decarbonisation-workings', ['Measure', 'Value', 'Unit', 'Method'], out.emissionRows.map((r) => [r.label, r.value, r.unit, r.basis])],
      grid: ['feeder-headroom', ['Feeder', 'Headroom', 'Utilisation'], out.feeders.map((f) => [f.name, f.value, f.w])],
      energy: ['energy-dispatch', ['Flow', 'Energy'], out.energyFlow.map((f) => [f.label, f.value])],
      driver: ['driver-view', ['Hidden from fleet drivers'], out.driverHidden.map((h) => [h])],
      notice: ['privacy-notice', ['The organisation receives'], out.noticeGets.map((n) => [n])],
    };

    // ── tests ──
    const done = s.testsDone || {};
    let lastGroup = '';
    const tests = this.testList.map(([group, role, view, text], i) => {
      const key = 'ops-test-' + i;
      const first = group !== lastGroup; lastGroup = group;
      const where = (this.navFor(role).filter((n) => n[0] === view)[0] || [view, view])[1];
      return {
        key, group, first, text, where, done: !!done[key],
        fg: done[key] ? '#5F6270' : '#14151A',
        toggle: () => this.setState((st) => {
          const d = Object.assign({}, st.testsDone); d[key] = !d[key]; this.saveTests(d); return { testsDone: d };
        }),
        go: () => { this.setRole(role, view); },
      };
    });
    const doneN = tests.filter((t) => t.done).length;

    // ── header alerts ──
    const headerAlerts = [
      { title: 'Van 07 will miss its 06:30 departure', meta: 'Fleet manager · Vehicle readiness', dot: '#C13B2E', go: go('fleet', 'readiness') },
      { title: 'GND-GA-03 faulted — EVSE overtemperature', meta: 'Charge operator · Chargers', dot: '#C13B2E', go: go('operator', 'chargers') },
      { title: 'CS-4412 has breached its 24-hour SLA', meta: 'Charge operator · Refunds & disputes', dot: '#B4700A', go: go('operator', 'disputes') },
    ];

    const m = s.modal;
    const titleCase = (a) => a.toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());

    return {
      pFleet: out.bFleet === '#101116' ? 'true' : 'false',
      pOperator: s.role === 'operator' ? 'true' : 'false', pOrgRole: s.role === 'orgrole' ? 'true' : 'false',
      pAdmin: s.role === 'admin' ? 'true' : 'false', pDriver: s.role === 'driver' ? 'true' : 'false',
      pMinistry: s.role === 'ministry' ? 'true' : 'false', pHost: s.role === 'host' ? 'true' : 'false',
      pEnergy: s.role === 'energy' ? 'true' : 'false',

      toasts: (s.toasts || []).map((t) => ({ msg: t.msg, dot: t.tone === 'warn' ? '#E8A93B' : t.tone === 'info' ? '#A9C6C5' : '#3FC59A' })),
      closePanels,
      unread: String(s.unread),
      bellDot: s.unread > 0 ? '#E58A7D' : '#A9C6C5',
      bellLabel: `${s.unread} ${s.unread === 1 ? 'alert' : 'alerts'} unread`, userName: 'Marcia Joseph', userEmail: 'm.joseph@example.invalid', userInitials: 'MJ',
      alertsOpen: s.panel === 'alerts', alertsExpanded: s.panel === 'alerts' ? 'true' : 'false',
      toggleAlerts: () => this.setState({ panel: s.panel === 'alerts' ? null : 'alerts' }),
      markRead: () => { this.setState({ unread: 0, panel: null }); this.toast('All alerts marked as read.'); },
      headerAlerts,
      userOpen: s.panel === 'user', userExpanded: s.panel === 'user' ? 'true' : 'false',
      toggleUser: () => this.setState({ panel: s.panel === 'user' ? null : 'user' }),
      signOut: () => { this.setState({ panel: null }); this.toast('Sign-out is switched off in the test build so your session is not lost.', 'info'); },
      resetDemo: () => {
        clearTimeout(this._busyT);
        this.setState(Object.assign({}, this._init || {}, { testsDone: s.testsDone, toasts: [] }));
        setTimeout(() => this.toast('Demo data reset. Your test ticks were kept.'), 0);
      },

      testsOpen: s.panel === 'tests',
      openTests: () => this.setState({ panel: 'tests' }),
      tests, knownIssues: this.knownIssues,
      testsTotal: String(tests.length), testsDoneCount: String(doneN),
      testsPct: Math.round((doneN / tests.length) * 100) + '%',
      clearTests: () => { this.saveTests({}); this.setState({ testsDone: {} }); },
      copyResults: () => {
        const lines = ['Tropos Operations — test build 29 Nov 2026', doneN + ' of ' + tests.length + ' tasks done', '']
          .concat(tests.map((t) => (t.done ? '[x] ' : '[ ] ') + t.group + ' — ' + t.text));
        const text = lines.join('\n');
        try {
          navigator.clipboard.writeText(text).then(() => this.toast('Results copied. Paste them into your feedback.'), () => this.toast('Copying was blocked here. Use Export CSV on any screen instead.', 'warn'));
        } catch (e) { this.toast('Copying was blocked here. Use Export CSV on any screen instead.', 'warn'); }
      },

      exportCsv: () => {
        const c = csvFor[s.view];
        if (!c) { this.toast('Nothing tabular to export on this screen.', 'info'); return; }
        const ok = this.download('tropos-' + c[0] + '-2026-09-12.csv', c[1], c[2]);
        if (ok) this.log('Exported a CSV', c[0], 'EXPORT');
      },
      exportPdf: () => {
        this.setState({ panel: null });
        try { setTimeout(() => window.print(), 50); this.log('Printed a PDF', s.view, 'EXPORT'); }
        catch (e) { this.toast('This viewer blocked printing. Open the prototype full window and try again.', 'warn'); }
      },

      vehicles: vehShown, vehChips,
      vehCountLabel: (vehShown.length === vehAll.length ? 'SHOWING ' + vehAll.length : vehShown.length + ' OF ' + vehAll.length + ' SHOWN') + ' · 28 IN FLEET',
      vehNone: vehShown.length === 0,
      vehClear: () => this.setState({ vFilter: 'all', depot: 'all' }),

      manual: !!s.manual, manualPressed: s.manual ? 'true' : 'false',
      manLabel: s.manual ? 'Hand back to the plan' : 'Manual planning',
      manBg: s.manual ? '#B4700A' : '#fff', manFg: s.manual ? '#fff' : '#14151A', manBorder: s.manual ? '#B4700A' : '#D8D5CF',
      toggleManual: () => {
        const on = !s.manual;
        this.setState({ manual: on, optimise: on ? false : s.optimise });
        this.toast(on ? 'Manual planning on. The automatic proposal is paused for Grand Anse; nothing is sent to any charger.' : 'Planning handed back to the automatic proposal.');
        this.log(on ? 'Switched the charging plan to manual planning' : 'Handed the charging plan back to the automatic proposal', 'Grand Anse depot', 'FLEET');
      },
      toggleOptimise: () => {
        if (s.manual) { this.toast('Hand back from manual planning first.', 'warn'); return; }
        this.setState({ optimise: !s.optimise });
      },

      fvAccept: () => {
        this.setState((st) => { const a = Object.assign({}, st.accepted); a[fv.id] = this.nowHM(); return { accepted: a }; });
        this.toast('Plan accepted for ' + fv.id + '.'); this.log('Accepted the charging plan', fv.id, 'FLEET');
      },
      fvAcceptLabel: (s.accepted || {})[fv.id] ? 'Accepted · ' + s.accepted[fv.id] : 'Accept the plan',
      fvPrioritise: () => (fo.priority
        ? setFo({ priority: false }, fv.id + ' is back in the automatic order.', 'Removed a manual priority')
        : setFo({ priority: true, priorityAt: this.nowHM(), paused: false }, fv.id + ' moved to the front of the queue.', 'Changed a charging priority')),
      fvPrioLabel: fo.priority ? 'Remove priority' : 'Prioritise now',
      fvPause: () => (fo.paused
        ? setFo({ paused: false }, 'Charging resumed for ' + fv.id + '.', 'Resumed charging')
        : setFo({ paused: true, pausedAt: this.nowHM() }, 'Charging paused for ' + fv.id + '. It will not resume on its own.', 'Paused charging')),
      fvPauseLabel: fo.paused ? 'Resume charging' : 'Pause charging',
      fvEditDeparts: () => this.setState({ fvEdit: editing === 'departs' ? null : 'departs' }),
      fvEditNeeds: () => this.setState({ fvEdit: editing === 'needs' ? null : 'needs' }),
      fvDepartsOpen: editing === 'departs' ? 'true' : 'false', fvNeedsOpen: editing === 'needs' ? 'true' : 'false',
      fvEditing: !!editing,
      fvEditTitle: editing === 'departs' ? 'NEW DEPARTURE TIME FOR ' + fv.id : 'REQUIRED CHARGE AT DEPARTURE FOR ' + fv.id,
      fvChoices,

      ackNotice: () => {
        if (s.noticeAck) return;
        const t = this.nowHM();
        this.setState({ noticeAck: t }); this.toast('Notice acknowledged. The fleet can now see that you have read it.');
        this.log('Acknowledged the connected-vehicle notice', 'Van 07', 'PERMISSION');
      },
      ackLabel: s.noticeAck ? 'Acknowledged · ' + s.noticeAck : 'I understand',
      ackBg: s.noticeAck ? '#7FD3B4' : '#E3E52C', ackFg: '#174C4F',
      fullNotice: !!s.fullNotice, fullNoticeExpanded: s.fullNotice ? 'true' : 'false',
      fullNoticeLabel: s.fullNotice ? 'Hide full notice' : 'View full notice',
      toggleFullNotice: () => this.setState({ fullNotice: !s.fullNotice }),

      auditRows: auditShown, auditChips,
      auditCount: auditShown.length + (auditShown.length === 1 ? ' ENTRY' : ' ENTRIES'),

      disputeKpis,
      caseClosed: selClosed,
      refundDone: selClosed || sel.sla === 'AWAITING DRIVER' && !!cst[sel.id],
      refundDoneText: sel.sla === 'REFUNDED' ? 'Refund recorded · driver notified in the app · written to the audit log'
        : sel.sla === 'DECLINED' ? 'Decline recorded · the driver sees your reason and can escalate once'
          : 'Driver asked for more detail · the SLA clock pauses until they reply',
      isDecline: s.refundKind === 'decline',
      declineReason: s.declineReason || '',
      setDeclineReason: (e) => this.setState({ declineReason: e.target.value }),
      commitDisabled: busy === 'refund' || (s.refundKind === 'decline' && !(s.declineReason || '').trim()),
      commitLabel: busy === 'refund' ? 'Recording…' : (s.refundKind === 'decline' ? 'Decline and notify the driver' : 'Confirm and notify the driver'),
      commitRefund: () => {
        const kind = s.refundKind;
        const amt = kind === 'partial' ? sel.partial : kind === 'full' ? sel.amount : 0;
        this.busyThen('refund', 900, () => {
          this.setState((st) => {
            const c = Object.assign({}, st.caseState); c[sel.id] = kind === 'decline' ? 'DECLINED' : 'REFUNDED';
            return { refundKind: null, declineReason: '', caseState: c, refundedExtra: (st.refundedExtra || 0) + amt };
          });
          this.toast(kind === 'decline' ? sel.id + ' declined. ' + sel.driver + ' has been told why.' : this.money(amt, 2) + ' ' + cur + ' refunded on ' + sel.id + '. Back on the card within three working days.');
          this.log(kind === 'decline' ? 'Declined a disputed session' : 'Refunded a disputed session ' + (kind === 'partial' ? 'in part' : 'in full'), sel.id + ' · ' + this.money(amt, 2), 'MONEY');
        });
      },
      askDriver: () => {
        if (selClosed) { this.toast(sel.id + ' is already decided.', 'info'); return; }
        this.setState((st) => { const c = Object.assign({}, st.caseState); c[sel.id] = 'AWAITING DRIVER'; return { caseState: c, refundKind: null }; });
        this.toast(sel.driver + ' has been asked for more detail on ' + sel.id + '.');
      },

      supportRows: supRows,
      supportHeading: out.supportHeading,
      replyTarget: target[0] + ' · ' + target[2] + ' via ' + target[1],
      replies: replyLabels.map((label) => ({
        label,
        send: () => {
          if (target[7] === 'RESOLVED') { this.toast(target[0] + ' is resolved. Pick an open case first.', 'warn'); return; }
          this.setState((st) => { const m2 = Object.assign({}, st.supportState); m2[target[0]] = 'WAITING'; return { supportState: m2 }; });
          this.toast('“' + label + '” sent to ' + target[2] + ' on ' + target[1] + '. ' + target[0] + ' is now waiting on them.');
        },
      })),

      frameworks: fwList.map(([k, label]: any) => {
        const on = s.framework === k;
        return { label, pressed: on ? 'true' : 'false', pick: () => this.setState({ framework: k }),
          bg: on ? '#fff' : '#FBFAF8', border: on ? '#174C4F' : '#EFEDE8',
          tag: on ? 'SELECTED' : 'SELECT', tagBg: on ? '#E7F0EE' : 'transparent', tagFg: on ? '#174C4F' : '#5F6270' };
      }),
      reports,
      busyReport: busy === 'report',
      reportLabel: busy === 'report' ? 'Generating…' : 'Generate report',
      generateReport: () => this.busyThen('report', 1400, () => {
        const rows = out.emissionRows.map((r) => [r.label, r.value, r.unit, r.basis]);
        const file = 'tropos-report-' + (s.period || 'q3') + '-' + s.framework + '.csv';
        this.setState((st) => ({ genReports: [{ name: x.pm.title + ' · ' + fwName, meta: 'Generated ' + this.nowHM() + ' today by M. Joseph · draft, not submitted', state: 'DRAFT', bg: '#F1F3FE', fg: '#2B54D8', local: true, file, rows }].concat(st.genReports || []) }));
        this.toast('Draft report generated. It is at the top of Submitted reports, not yet sent.');
        this.log('Generated a decarbonisation report draft', x.pm.title, 'EXPORT');
      }),
      downloadWorkings: () => {
        const rows = out.emissionRows.map((r) => [r.label, r.value, r.unit, r.basis]).concat([
          ['Assumption: displaced petrol consumption', '8.1', 'l / 100 km', 'Displaced-fleet baseline'],
          ['Assumption: EV efficiency', '6.1', 'km / kWh', 'Used unless odometer data is supplied'],
          ['Assumption: landed fuel cost', '8.50', 'EC$ / l', 'Customs-declared, period average'],
        ]);
        if (this.download('tropos-workings-' + (s.period || 'q3') + '.csv', ['Measure', 'Value', 'Unit', 'Method'], rows)) this.log('Downloaded report workings', x.pm.title, 'EXPORT');
      },

      statementLabel: busy === 'statement' ? 'Preparing statement…' : (s.statementAt ? 'Exported · ' + s.statementAt + ' — export again' : 'Export period statement'),
      openStatement: () => this.busyThen('statement', 700, () => {
        const rows = out.hostKpis.map((k) => [k.label, k.note, k.value]).concat(out.hostShare.map((h) => [h.label, h.note, h.value]));
        if (this.download('blue-horizon-grand-anse-statement-2026-09.csv', ['Line', 'Note', 'Value'], rows)) {
          this.setState({ statementAt: this.nowHM() });
          this.log('Exported a host period statement', 'HA-2026-014', 'EXPORT');
        }
      }),

      hostSites, hostKpis, natNetworks,

      // ── command lifecycle: submitted → accepted → completed, or rejected / timeout ──
      cmdOpen: !!s.cmd,
      cmdBusy: !!s.cmd && ['submitted', 'accepted'].indexOf(s.cmd.phase) >= 0,
      cmdTitle: s.cmd ? s.cmd.action + ' \u00b7 ' + s.cmd.at : '',
      cmdSteps: (() => {
        if (!s.cmd) return [];
        const ph = s.cmd.phase;
        const S = { done: ['#E6F4F0', '#0A6E55', '#0E8F6E'], cur: ['#EEF1FE', '#2B54D8', '#2B54D8'], todo: ['#F3F1EC', '#5F6270', '#C9C6BE'], fail: ['#FDF6E7', '#7A4E06', '#B4700A'] };
        const steps = ph === 'rejected' || ph === 'timeout'
          ? [['submitted', 'done'], [ph, 'fail']]
          : [['submitted', ph === 'submitted' ? 'cur' : 'done'], ['accepted', ph === 'submitted' ? 'todo' : ph === 'accepted' ? 'cur' : 'done'], ['completed', ph === 'completed' ? 'done' : 'todo']];
        return steps.map(([k, st], i) => ({ label: k.toUpperCase(), bg: S[st][0], fg: S[st][1], dot: S[st][2], anim: st === 'cur' ? 'tpulse 1.2s infinite' : 'none', arrow: i < steps.length - 1 }));
      })(),
      cmdText: s.cmd ? ({
        submitted: 'Submitted to the charging system. Waiting for ' + (m ? m.id : 'the charger') + ' to accept \u2014 nothing has happened yet.',
        accepted: 'Accepted by the charger. Waiting for it to report the new state; this is not complete until it does.',
        completed: 'Completed \u2014 ' + (m ? m.id : 'the charger') + ' now reports ' + (m ? m.status : '') + '. Written to the audit log.',
        rejected: 'Rejected by the charger: connector reports Faulted. Send a hard reset first, or dispatch a technician.',
        timeout: 'Timeout \u2014 command not delivered. ' + (m ? m.id : 'The charger') + ' has not sent a heartbeat for ' + (m ? m.heartbeat : '') + '. Nothing has changed on the charger.',
      })[s.cmd.phase] : '',
      cmdBg: s.cmd ? ({ completed: '#E6F4F0', rejected: '#FDF6E7', timeout: '#FDF6E7' })[s.cmd.phase] || '#F7F9FF' : '#fff',
      cmdBorder: s.cmd ? ({ completed: '#B9DFD2', rejected: '#E8D9B0', timeout: '#E8D9B0' })[s.cmd.phase] || '#C8CFE9' : '#fff',
      cmdFg: s.cmd ? ({ completed: '#0A6E55', rejected: '#7A4E06', timeout: '#7A4E06' })[s.cmd.phase] || '#22409F' : '#14151A',
      modalFresh: m ? (m.fresh === 'live' ? 'LIVE \u00b7 ' : m.fresh === 'stale' ? 'STALE \u00b7 ' : 'UNAVAILABLE \u00b7 ') + (m.last || '') : '',
      busyCmd: false,
      sendLabel: 'Yes, send ' + (s.confirm || ''),
      confirmOpen: !!s.confirm && !s.cmd,
      askStart: () => this.setState({ confirm: 'REMOTE START', cmd: null }),
      askStop: () => this.setState({ confirm: 'REMOTE STOP', cmd: null }),
      askReset: () => this.setState({ confirm: 'HARD RESET', cmd: null }),
      cancelConfirm: () => this.setState({ confirm: null, cmd: null }),
      closeModal: () => { (this._cmdT || []).forEach(clearTimeout); this.setState({ modal: null, confirm: null, sent: false, cmdFail: '', cmd: null }); },
      confirmSend: () => {
        if (!m || s.cmd) return;
        const act = s.confirm;
        const id = m.id;
        (this._cmdT || []).forEach(clearTimeout);
        this._cmdT = [];
        const later = (ms, fn) => this._cmdT.push(setTimeout(() => { if (this.state.modal && this.state.modal.id === id) fn(); }, ms));
        this.setState({ cmd: { action: act, phase: 'submitted', at: this.nowHM() } });
        this.log('Submitted ' + titleCase(act) + ' to a charge point', id, 'CHARGER');
        const setPhase = (phase) => this.setState((st) => ({ cmd: Object.assign({}, st.cmd, { phase }) }));
        if (m.status === 'OFFLINE' || m.fresh !== 'live') {
          later(2400, () => { setPhase('timeout'); this.log(titleCase(act) + ' timed out \u2014 command not delivered', id, 'CHARGER'); this.toast(id + ': timeout \u2014 command not delivered.', 'warn'); });
          return;
        }
        if (m.status === 'FAULTED' && act === 'REMOTE START') {
          later(900, () => { setPhase('rejected'); this.log(titleCase(act) + ' rejected \u2014 connector Faulted', id, 'CHARGER'); this.toast(id + ' rejected the command.', 'warn'); });
          return;
        }
        const nextSt = act === 'REMOTE START' ? 'charging' : 'available';
        later(900, () => setPhase('accepted'));
        later(2200, () => {
          this.setState((st) => {
            const c = Object.assign({}, st.chgOver); c[id] = { status: nextSt, hb: '1s' };
            return { sent: true, chgOver: c, cmd: Object.assign({}, st.cmd, { phase: 'completed' }), modal: Object.assign({}, st.modal, { status: nextSt.toUpperCase(), heartbeat: '1s', fresh: 'live', last: '13:42:11 \u00b7 1s ago' }) };
          });
          this.toast(id + ' confirmed: now ' + nextSt + '.');
          this.log(titleCase(act) + ' completed \u2014 charger confirmed ' + nextSt, id, 'CHARGER');
        });
      },
    };
  }

  /** Design values, with connected screens replaced by Tropos Core data when signed in. */
  renderVals(): ReturnType<OpsApp['designVals']> & LiveExtras {
    const s = this.state;
    // B46 (C.10.3C): a live screen starts from the prototype's layout with every sample value removed.
    const base: any = this.liveMode() ? withoutSamples(this.designVals(), () => this.toast('This is not available from Tropos Core for your organisation; nothing was changed.', 'warn')) : this.designVals();
    const role = s.role as Role;
    const status = s.liveStatus[role];
    const defaults: LiveExtras = {
      bannerTitle: 'TEST BUILD · 29 NOV 2026', bannerText: 'Sample data only. No real drivers, payments or chargers are connected.',
      isPrototype: !this.liveMode(), isDemo: this.isDemo(), roleVisible: (r: string) => !s.allowedRoles || s.allowedRoles.includes(r), roleCount: s.allowedRoles ? s.allowedRoles.length : Object.keys(ROLE_LABELS).length, signOut: () => void signOut().then(() => location.assign('/')),
      dataNotice: '', dataNoticeBg: 'transparent', sampleNotice: '', tariffLive: false, tariffDraft: '', setTariffDraft: () => {}, publishTariff: () => {},
    };
    if (!this.liveMode()) return { ...base, ...defaults, dataNotice: 'Demo mode · design sample data only (add ?mode=live to connect to Tropos Core).', dataNoticeBg: '#F3F1EC' };
    const live: Live | undefined = s.live[role];
    const banner = AUTH.profile === 'demo' ? { bannerTitle: 'DEVELOPMENT SANDBOX', bannerText: 'Synthetic data from Tropos Core. Chargers and payments are simulated; equipment control is disabled.' }
      : { bannerTitle: AUTH.profile === 'staging' ? 'CLOSED BETA · STAGING' : 'TROPOS', bannerText: 'Chargers, payments and vendor data are simulated. Equipment control is disabled.' };
    // Organisations of the account as Tropos Core last named them, and the one that is chosen (C.10.6: a list, no longer a button
    // that went to the next one each time).
    const tenants: { id: string; name: string }[] = live?.tenants ?? s.liveTenants[role] ?? [];
    const chosen = live?.tenantId ?? s.liveTenant[role] ?? tenants[0]?.id ?? '';
    const organisation = { tenants, tenantId: chosen, pickOrg: (id: string) => {
      const next = tenants.find((t) => t.id === id);
      if (!next || next.id === chosen) return;
      // Drop the previous organisation's data, and anything half done with it, before loading the next: nothing from A may appear under B.
      this.setState((st) => ({ liveTenant: { ...st.liveTenant, [role]: next.id }, live: { ...st.live, [role]: undefined }, modal: null, confirm: null, panel: null, fvEdit: null, refundKind: null, declineReason: '', caseIx: 0, cmdFail: '', unreadLive: undefined }), () => this.loadRole(role));
      this.toast(`Showing ${next.name}.`, 'info');
    } };
    // This role or organisation is being read: the frame of the page stays, and its content says that it is waiting. Every value of
    // `base` is already without samples (withoutSamples), so nothing in the frame is a figure.
    if (!live) return { ...base, ...defaults, ...banner, ...organisation, org: tenants.find((t) => t.id === chosen)?.name ?? '', toggleCurrency: null };
    const client = clientFor(live.email, live.tenantId);
    const out = applyLive({ ...base, ...defaults, ...banner, ...organisation }, live, {
      s, cur: base.currency, money: (x, dp) => this.money(x, dp), setState: (p) => { this.setState(p); if (p.view) this.syncUrl(role, p.view); }, toast: (m, t) => this.toast(m, t),
      // Phase 6.6: the reload after a mutation is NOT quiet. It marks the role "refreshing", so money, charger and
      // price actions pause until the result is back (a quiet reload kept "live" and left them enabled). Only the
      // 20-second background poll is quiet; the server stays authoritative (claims, idempotency) in every case.
      reload: (o?: { energySiteId?: string }) => this.loadRole(role, false, o), client, apiError: (e) => this.apiError(e),
    });
    out.toggleCurrency = null; // amounts are shown in the currency they were recorded in
    out.dataNoticeBg = '#E6F4F0';
    // Stale or refreshing data is labelled with its age; actions that need current data are paused (model/datasets.ts).
    const dataState = status === 'stale' ? 'stale' : status === 'refreshing' ? 'refreshing' : 'current';
    if (dataState !== 'current') {
      out.dataNotice = dataState === 'stale'
        ? `Not current: last updated ${hm(live.loadedAt)}; the latest reload failed (${s.liveErr[role] ?? 'no answer'}). Refunds, charger commands and tariff changes are paused until Tropos Core answers.`
        : `Updating from Tropos Core… figures shown were loaded at ${hm(live.loadedAt)}.`;
      out.dataNoticeBg = dataState === 'stale' ? '#FDF6E7' : '#F3F1EC';
    }
    // Phase 6.5: also paused while a reload is running (refreshing): an action taken then would be based on figures
    // that are about to be replaced, for example a second refund on a case whose first decision is still loading.
    if (!actionsAllowed(dataState)) {
      const paused = () => this.toast(dataState === 'refreshing' ? 'Tropos Core is updating this screen. Wait for the update before acting; nothing was changed.' : 'The data on screen is not current. Retry the connection to Tropos Core before acting; nothing was changed.', 'warn');
      for (const k of ['commitRefund', 'confirmSend', 'publishTariff', 'askDriver']) if (typeof out[k] === 'function') out[k] = paused;
    }
    // CSV export of what is on screen for connected views.
    const csv: Record<string, [string, string[], any[][]]> = {
      chargers: ['chargers', ['Charger', 'Site', 'Hardware', 'Power', 'Status', 'Heartbeat', 'Last seen', 'Utilisation 30d', 'Connectors'], out.chargers.map((c) => [c.id, c.site, c.hw, c.power, c.status, c.hbState, c.lastSeen, c.util, c.connectors])],
      sessions: ['sessions', ['Session', 'Driver', 'Charger', 'Start', 'Duration', 'kWh', 'Cost', 'Payment'], out.opSessions.map((r) => [r.id, r.driver, r.charger, r.start, r.dur, r.kwh, r.cost, r.payment])],
      disputes: ['disputes', ['Case', 'Driver', 'Site', 'Receipt', 'Reason', 'Amount', 'State', 'Open for'], out.cases.map((c) => [c.id, c.driver, c.site, c.tx, c.reason, c.amountLabel, c.sla, c.age])],
      support: ['support-inbox', ['Case', 'Channel', 'From', 'Subject', 'Receipt', 'Owner', 'Waiting', 'State'], out.supportRows.map((r) => [r.id, r.channel, r.who, r.subject, r.session, r.owner, r.age, r.state])],
      tariffs: ['tariffs', ['Component', 'Note', 'Value'], out.tariffRows.map((t) => [t.label, t.note, t.value])],
      revenue: ['settlement-waterfall', ['Line', 'Note', 'Value'], out.waterfall.map((w) => [w.label, w.note, w.value])],
      vehicles: ['vehicles', ['Vehicle', 'Registration', 'Driver', 'SoC', 'Status', 'Depot', 'Departs', 'Priority'], out.vehicles.map((v) => [v.name, v.reg, v.driver, v.socPct, v.status, v.depot, v.departs, v.priority])],
      readiness: ['vehicle-readiness', ['Vehicle', 'Model', 'SoC', 'Status', 'Source', 'Reading age', 'Departs', 'Needs', 'Charger', 'Ready'], out.fleetVehicles.map((v) => [v.id, v.model, v.soc, v.status, v.source, v.age, v.departs, v.needs, v.charger, v.readyBy])],
      costs: ['cost-by-vehicle', ['Vehicle', 'Sessions', 'Sessions without a price', 'Known cost', 'Is it complete', 'Cost per km'], (out.costRowsAll ?? out.costRows).map((r) => [r.name, r.sessions, r.unpriced, r.value, r.note, r.perKm])],
      departments: ['departments', ['Department', 'Known spend', 'Is it complete', 'Budget', 'kWh', 'Vehicles'], out.departments.map((d) => [d.name, d.spend, d.note ?? 'every session has a price', d.budget, d.kwh, d.vehicles])],
      access: ['users-and-access', ['Name', 'Role', 'Scope', 'Two-step sign-in'], out.orgUsers.map((u) => [u.name, u.role, u.scope, u.last])],
      portfolio: ['portfolio', ['Site', 'Parish', 'Access', 'Chargers', 'State', 'Reason', 'Energy this month (kWh)', 'Sessions this month', 'Utilisation this month'], (out.portfolio as any[]).map((r) => [r.site, r.parish, r.dept, r.chargers, r.status, r.why ?? '', r.energyKwh ?? '', r.sessions ?? '', r.utilisation ?? ''])],
      national: ['parish-coverage', ['Parish', 'Sites', 'Connectors', 'Sessions', 'Energy'], out.parishes.map((r) => [r.name, r.sites, r.connectors, r.sessionsLabel, r.energyLabel])],
      'host-site': ['host-revenue', ['Site', 'Agreement', 'Utilisation', 'Net', 'VAT', 'Gross'], out.hostSites.map((h) => [h.name, h.meta, h.util, h.net, h.vat, h.gross])],
      audit: ['audit-log', ['Time', 'Actor', 'Action', 'Object', 'Organisation', 'Category', 'Correlation id'], []], // the entries on screen: see exportCsv
      health: ['system-health', ['Service', 'State', 'Note'], out.services.map((v) => [v.name, v.state, v.note])],
      admin: ['organisations', ['Organisation', 'Type', 'Market', 'Access'], out.orgs.map((o) => [o.name, o.type, o.market, o.access])],
    };
    if (out.console) out.console = { ...out.console, auditShown: this.keepAudit };
    // Phase 6.5: more connected screens export the live values on screen (never the design samples).
    Object.assign(csv, {
      'op-overview': ['operator-overview', ['Measure', 'Value', 'Note'], (out.opKpis ?? []).map((k: any) => [k.label, k.value, k.note])],
      'fleet-overview': ['fleet-overview', ['Measure', 'Value', 'Note'], (out.fleetKpis ?? []).map((k: any) => [k.label, k.value, k.note])],
      schedule: ['charging-schedule', ['Vehicle', 'Charger', 'Plan'], (out.schedule ?? []).map((r: any) => [r.vehicle, r.charger, r.label])],
      depot: ['depot-bays', ['Bay', 'Vehicle', 'Detail'], (out.bays ?? []).map((b: any) => [b.id, b.vehicle, b.detail])],
      'fleet-access': ['data-access-matrix', ['Data category', 'Scope', ...(out.fleetRoleCols ?? [])], (out.fleetAccessRows ?? []).map((r: any) => [r.label, r.note, ...(r.cells ?? []).map((c: string) => (c === '●' ? 'full' : c === '◐' ? 'aggregated or own' : 'none'))])],
      energy: ['energy-flow', ['Flow', 'Energy'], (out.energyFlow ?? []).map((f: any) => [f.label, f.value])],
      emissions: ['decarbonisation-summary', ['Measure', 'Value', 'Unit', 'Basis'], (out.emissionRows ?? []).map((r: any) => [r.label, r.value, r.unit, r.basis])],
      // Phase 6.6: the grid report's measured hourly charging profile (withheld hours stay "—", never 0).
      grid: ['charging-load-profile', ['Hour (local)', 'Average public charging load (kW)', 'Note'],
        ((live.data.grid?.chargingProfileKw ?? []) as { hour: number; avgKw: number | null; suppressed?: boolean }[]).map((x) => [`${String(x.hour).padStart(2, '0')}:00`, x.avgKw == null ? '—' : x.avgKw, x.avgKw == null ? 'withheld (fewer than five sessions)' : 'measured'])],
    });
    // Phase 6.6: a screen with no live export shows the button disabled, with the reason, instead of a button that
    // only answers "not available" when pressed.
    out.exportDisabledReason = csv[s.view] ? '' : 'Export is not available for this screen yet: there is no export from Tropos Core data for it.';
    // Phase 6.5: in live mode a screen WITHOUT a live table refuses to export. It used to fall back to the design
    // export, which downloaded the design's sample figures as a file that looked like Tropos Core data.
    out.exportCsv = () => {
      const c = csv[s.view] && s.view === 'audit' ? [...csv.audit!.slice(0, 2), this.auditShown] as typeof csv[string] : csv[s.view]; // the log loads after this was drawn
      if (!c) { this.toast('This screen has no export from Tropos Core data yet. Nothing was downloaded.', 'info'); return; }
      if (!c[2].length) { this.toast('Nothing to export: this data could not be loaded from Tropos Core, or there is none. Nothing was downloaded.', 'warn'); return; }
      // Provenance travels with the file: source, organisation, account and load time (ADR-0008).
      const rows = [...c[2], [], ['Source', `Tropos Core (${AUTH.profile}) · ${out.org ?? ''} · ${live.me.user.displayName} · loaded ${new Date(live.loadedAt).toISOString()}`], ...(dataState !== 'current' ? [['Status', `${dataState}: not current`]] : [])];
      if (this.download(`tropos-${c[0]}-${new Date().toISOString().slice(0, 10)}.csv`, c[1], rows)) this.toast('Exported from Tropos Core data on screen.');
    };
    return this.provenance(out);
  }

  override render() {
    const s = this.state;
    if (this.liveMode() && s.authRequired) return <SignIn profile={AUTH.profile} notice={AUTH.notice} error={s.authError} onSignIn={() => void signIn()} />;
    const role = s.role as Role;
    const screen = liveScreen(this.liveMode() ? 'live' : 'demo', !!s.live[role], s.liveStatus[role]);
    const waiting = screen === 'connecting' || screen === 'unavailable';
    // Without knowing the deployment (Core has not answered at all) or without a session there is no frame to show either: it would
    // have to guess who may see what.
    if (screen === 'unauthorised' || (waiting && (!s.authChecked || !authKnown))) {
      const roles = (Object.keys(ROLE_LABELS) as Role[]).filter((r) => r !== role && (!s.allowedRoles || s.allowedRoles.includes(r)));
      return <CoreUnavailable state={screen} account={ROLE_ACCOUNTS[role] ?? ''} error={s.liveErr[role] ?? ''} onRetry={() => this.loadRole(role)}
        roles={roles.map((r) => ({ id: r, label: ROLE_LABELS[r] }))} onRole={(r) => this.setRole(r, this.navFor(r)[0][0])} />;
    }
    const pending = waiting ? <CoreUnavailable inline state={screen} account={ROLE_ACCOUNTS[role] ?? ''} error={s.liveErr[role] ?? ''} onRetry={() => this.loadRole(role)} roles={[]} onRole={() => {}} /> : null;
    return <Template v={{ ...this.renderVals(), pending, screenKey: `${role}/${s.view}` }} />;
  }
}

export type OpsVals = ReturnType<OpsApp['renderVals']>;
