// Typed client for the Tropos Core API (v1). Runtime-agnostic: React Native,
// browsers and Node 18+ (global fetch). No retries on mutations — they use
// idempotency keys so a caller may safely repeat them itself.

import type {
  ApiError, CommandDto, EnergySiteSummaryDto, ErrorCode, Me, Money, SessionDto, SiteDto, TariffSummary, VehicleDto,
  StartSessionRequest, VehicleCreateRequest, ChargerCommandRequest, RefundRequest, ConsentGrantRequest, SupportCaseRequest,
} from '@tropos/shared';

export class TroposApiError extends Error {
  /** `invalid_response`: the server answered, but the body could not be read (Phase 6.6). `retryAfterSeconds`: from a
   *  429/503 `Retry-After` header, when the server sent one. */
  constructor(public status: number, public code: ErrorCode | 'network' | 'timeout' | 'invalid_response', message: string, public correlationId?: string, public details?: unknown, public retryAfterSeconds?: number) {
    super(message);
    this.name = 'TroposApiError';
  }
}

/** One plain-language description of a failed request, shared by the web applications (Phase 6.6), so the same
 *  failure reads the same everywhere and never as "nothing here". The reference lets support find the request. */
export function failureText(e: unknown): string {
  if (!(e instanceof TroposApiError)) return 'Something went wrong in this page. Reload to try again.';
  const ref = e.correlationId ? ` (ref ${e.correlationId.slice(0, 8)})` : '';
  const wait = e.retryAfterSeconds ? `Wait ${e.retryAfterSeconds} seconds, then try again.` : 'Wait a moment, then try again.';
  switch (true) {
    case e.code === 'network': return 'Tropos Core could not be reached. Check the connection, then try again.';
    case e.code === 'timeout': return 'Tropos Core did not answer in time. Try again.';
    case e.code === 'invalid_response': return `Tropos Core sent a response that could not be read. Try again; if it repeats, report it${ref}.`;
    case e.status === 403: return `Your account does not have access to this${ref}.`;
    case e.status === 404: return `Not found, or not shared with your account${ref}.`;
    case e.status === 409: return `This changed while you were working. Try again to load the latest${ref}.`;
    case e.status === 429: return `Too many requests. ${wait}`;
    case (e.code as string) === 'capability_disabled': return 'This function is not enabled in this deployment.'; // a decision, not a fault: waiting does not help
    case e.code === 'recovery_mode': return e.message; // restored from a backup: Core says it in words for people
    case e.status >= 500: return `Tropos Core is temporarily unavailable. ${wait}${ref}`;
    default: return `${e.message}${ref}`;
  }
}

export interface ClientOptions {
  baseUrl: string;
  getToken?: () => string | null | Promise<string | null>;
  /** Called once when a request returns 401; return true after refreshing credentials to retry. */
  onUnauthorized?: () => Promise<boolean>;
  /** Organisation scope sent as x-tropos-tenant (multi-organisation users). */
  getTenant?: () => string | null;
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export interface SessionTokens { tokenType: 'Bearer'; accessToken: string; refreshToken: string; expiresIn: number; sessionId: string; refreshExpiresAt: string }

export function idempotencyKey(prefix = 'k'): string {
  const rnd = Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
  return `${prefix}-${Date.now().toString(36)}-${rnd}`;
}

/**
 * The key of a form that creates something (a visit, a work order). A person who presses twice, or again because no answer came, sends the same
 * content and with it the same key: Tropos creates one. Other content is another request with a key of its own. After a success the form starts
 * anew, so that the same content entered once more is a further one on purpose. One of these belongs to one form, for as long as it is shown.
 */
export function oncePerForm(prefix: string) {
  const keys = new Map<string, string>();
  return {
    async send<B extends object, T>(content: B, post: (body: B & { idempotencyKey: string }) => Promise<T>): Promise<T> {
      const what = JSON.stringify(content), key = keys.get(what) ?? idempotencyKey(prefix);
      keys.set(what, key);
      const answer = await post({ ...content, idempotencyKey: key });
      keys.clear();
      return answer;
    },
  };
}

export type SessionListItem = {
  id: string; siteId: string; siteName: string; chargerOcppId?: string; connectorNo?: number; state: string; vehicleId: string | null; vehiclePlate?: string | null;
  requestedAt: string; startedAt?: string | null; endedAt: string | null; energyKwh: number | null; gross: Money | null; net?: Money | null; tax?: Money | null;
  paymentMethod?: string; paymentId?: string | null; paymentStatus?: string | null; receiptNumber?: string | null; tariffVersionId?: string | null; failureReason?: string | null; simulated: boolean;
};
export type LedgerEntry = { kind: string; amountMinor: number; currency: string; sessionId: string | null; paymentId: string | null; siteId: string | null; receiptNumber: string | null; createdAt: string };
export type SessionView = SessionDto & {
  failureReason: string | null;
  /** Payment for a completed session: captured (settled) | failed | declined | pending; null until priced. */
  paymentId?: string | null; paymentStatus?: string | null; receiptNumber?: string | null; paymentMethod?: string | null;
  stopRequestedAt?: string | null;
  siteName?: string | null; chargerOcppId?: string | null; connectorStandard?: string | null; connectorPowerKw?: number | null;
  vehicleLabel?: string | null; territory?: string | null; timeZone?: string | null;
  tariff?: TariffSummary | null;
};
/** C.9.3: GET /v1/me/charging/summary — measured charger data for the caller's own completed sessions. */
export type ChargingSummary = {
  period: { from: string; to: string; months: number; timeZone: string; currentMonthPartial?: boolean };
  sessions: number;
  /** C.9.4.6: sessions with both meter readings; the rest are counted but add no energy. */
  sessionsWithEnergy: number; sessionsMissingEnergy: number; unpricedSessions: number; simulatedSessions: number;
  provenance: 'measured' | 'simulated' | 'mixed' | null;
  energyKwh: number | null; averageKwhPerSession: number | null; averageDurationMinutes: number | null; sessionsPerMonth: number;
  spendByCurrency: { currency: string; sessions: number; pricedSessions: number; grossMinor: number; refundedMinor: number }[];
  monthly: { month: string; partial: boolean; sessions: number; energyKwh: number | null; sessionsMissingEnergy: number; spendByCurrency: { currency: string; grossMinor: number }[] }[];
  basis: string;
};
/** C.9.4.6: a driver-entered home-charging record (never measured by Tropos). */
export type HomeChargingEntry = { id: string; vehicleId: string | null; startedAt: string; endedAt: string | null; energyKwh: number;
  tariffMinorPerKwh: number | null; costMinor: number | null; currency: string | null; note: string | null; source: 'manual'; createdAt: string; updatedAt: string };
export type HomeChargingInput = Omit<HomeChargingEntry, 'id' | 'source' | 'createdAt' | 'updatedAt' | 'vehicleId' | 'endedAt' | 'tariffMinorPerKwh' | 'costMinor' | 'currency' | 'note'>
  & Partial<Pick<HomeChargingEntry, 'vehicleId' | 'endedAt' | 'tariffMinorPerKwh' | 'costMinor' | 'currency' | 'note'>>;
export type HomeChargingCost = { currency: string; entries: number; costMinor: number };
/** C.9.5: one page of entries; totals and months cover every entry in the period (never truncated). */
export type HomeChargingLog = { data: HomeChargingEntry[]; nextCursor: string | null; source: 'manual'; basis: string;
  period: { from: string | null; to: string | null; timeZone: string };
  totals: { entries: number; energyKwh: number | null; uncostedEntries: number; costByCurrency: HomeChargingCost[]; complete: true };
  months: { month: string; entries: number; energyKwh: number; uncostedEntries: number; costByCurrency: HomeChargingCost[] }[] };
export type HomeChargingQuery = { from?: string; to?: string; limit?: number; cursor?: string };
/** energyKwh null: there were sessions, and none has both meter readings. */
export type SpendingBucket = { sessions: number; energyKwh: number | null; sessionsMissingEnergy: number; unpricedSessions: number; grossMinor: number; capturedMinor: number; refundedMinor: number; unpaidMinor: number; unpaidSessions: number };
export type Spending = {
  period: { kind: 'day' | 'month' | 'year'; label: string; timeZone: string; from: string; to: string };
  currencies: { currency: string; personal: SpendingBucket & { netMinor: number }; fleet: SpendingBucket }[];
  vehicles: { vehicleId: string | null; currency: string; paidBy: 'personal' | 'fleet'; sessions: number; energyKwh: number | null; sessionsMissingEnergy: number; unpricedSessions: number; grossMinor: number }[];
  basis: string;
};
export type ResolvedCharger = { siteId: string; siteName: string; chargerId: string; ocppId: string; connectorNo: number; standard: string; powerKw: number | null;
  status: string; statusObservedAt?: string | null; access: 'public' | 'restricted'; startable: boolean; tariff: TariffSummary | null };
export interface EnergySiteDetail extends EnergySiteSummaryDto {
  /** What a kWh from the grid costs and one delivered to it is worth, in minor units. null for a role that may not see money. */
  /** The energy a kilowatt-peak is expected to give on an average day: what "expected" rests on. */
  refYieldPerDay: number;
  tariffs: { importMinorPerKwh: number; exportCreditMinorPerKwh: number; currency: string | null; confirmed: boolean; source: string | null; effectiveFrom: string | null; effectiveTo: string | null; confirmedAt: string | null } | null;
  bucket: 'day' | 'hour'; timezone: string;
  /** null = the channel sent nothing in that hour, day, month or year (never 0). Periods without any record are not listed. */
  series: { t: string; generationKwh: number | null; consumptionKwh: number | null; gridImportKwh: number | null; gridExportKwh: number | null; batterySocPct: number | null; complete: boolean }[];
  /** Readings of the period from before or after the time of operation: kept and exported, in no figure (C.11A). */ outsideService: { readings: number; first: string | null; last: string | null };
  /** What is open comes first; `…Truncated`: older finished ones are not listed. */ alarmsTruncated: boolean; workOrdersTruncated: boolean;
  alarms: { id: string; deviceId: string | null; severity: string; message: string; source: string; raisedAt: string; clearedAt: string | null; acknowledgedAt: string | null; /** Its open job. */ workOrder: { id: string; title: string } | null }[];
  workOrders: { id: string; kind: string; title: string; state: string; dueOn: string | null; alarmId: string | null; deviceId: string | null; assigneeUserId: string | null; findings: string | null; completedAt: string | null;
    customerAck?: { status: 'accepted' | 'disputed'; at: string | null; note: string | null } | null }[];
  integrations: { deviceId: string; adapter: string; assessment: { vendor: string; status: string; paths: string[]; limitations: string[] } | null }[];
}
export interface Recommendations {
  mode: 'recommend'; controlEnabled: false; methodology: string; chargingSiteId: string | null;
  recommendations: { kind: string; title: string; rationale: string; source: string }[];
  hourly: { hour: number; surplusKw: number }[];
}

export function createTroposClient(opts: ClientOptions) {
  const f = opts.fetch ?? fetch;
  const base = opts.baseUrl.replace(/\/$/, '');

  /** A change that is on its way and asked for once more, word for word, is a second press of the same button, not a second change (C.10.7):
   *  both callers get the one answer. Once it is answered the same change can be asked for again. */
  const sending = new Map<string, Promise<unknown>>();
  function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
    if (method === 'GET') return send<T>(method, path, body);
    const key = `${opts.getTenant?.() ?? ''} ${path} ${JSON.stringify(body) ?? ''}`;
    const first = sending.get(key) as Promise<T> | undefined;
    if (first) return first;
    const p = send<T>(method, path, body).finally(() => sending.delete(key));
    sending.set(key, p);
    return p;
  }

  async function send<T>(method: 'GET' | 'POST', path: string, body?: unknown, retried = false): Promise<T> {
    const headers: Record<string, string> = { accept: 'application/json' };
    const token = opts.getToken ? await opts.getToken() : null;
    if (token) headers.authorization = `Bearer ${token}`;
    const tenant = opts.getTenant?.();
    if (tenant) headers['x-tropos-tenant'] = tenant;
    if (body !== undefined) headers['content-type'] = 'application/json';
    const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = setTimeout(() => ctrl?.abort(), opts.timeoutMs ?? 10_000);
    let res: Response;
    try {
      res = await f(`${base}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctrl?.signal });
    } catch (e) {
      const aborted = (e as Error)?.name === 'AbortError';
      throw new TroposApiError(0, aborted ? 'timeout' : 'network', aborted ? 'The Tropos service did not respond in time' : 'Cannot reach the Tropos service');
    } finally {
      clearTimeout(timer);
    }
    const text = await res.text();
    const isJson = (res.headers.get('content-type') ?? '').includes('json');
    let json: unknown;
    try { json = text && isJson ? JSON.parse(text) : text || null; } catch {
      // A truncated or corrupted body is reported as such, never as "cannot reach" and never as an empty result.
      throw new TroposApiError(res.status, 'invalid_response', 'Tropos Core sent a response that could not be read');
    }
    if (res.status === 401 && opts.onUnauthorized && !retried && !path.startsWith('/v1/auth/')) {
      if (await opts.onUnauthorized()) return send<T>(method, path, body, true);
    }
    if (!res.ok) {
      const err = (json as ApiError | null)?.error;
      // Core answers every "not found" itself, in JSON. A 404 without that is the proxy in front: the web server is being updated (C.10.8).
      if (res.status === 404 && !err) throw new TroposApiError(503, 'upstream_unavailable', 'Tropos is not available at the moment');
      const ra = Number(res.headers.get('retry-after'));
      throw new TroposApiError(res.status, err?.code ?? 'internal', err?.message ?? `HTTP ${res.status}`, err?.correlationId, err?.details, Number.isFinite(ra) && ra > 0 ? ra : undefined);
    }
    return json as T;
  }

  const qs = (q: Record<string, string | undefined>) => {
    const e = Object.entries(q).filter(([, v]) => v != null) as [string, string][];
    return e.length ? `?${e.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&')}` : '';
  };

  return {
    /** Escape hatch for endpoints without a typed helper yet. */
    request: <T = any>(method: 'GET' | 'POST', path: string, body?: unknown) => call<T>(method, path, body),
    meta: () => call<{ environment: string; simulation: Record<string, boolean>; notice: string; energyControlEnabled: boolean }>('GET', '/v1/meta'),
    devLogin: (email: string) => call<{ token: string; expiresIn: number }>('POST', '/v1/auth/dev-login', { email }),
    exchangeSession: (idToken: string) => call<SessionTokens>('POST', '/v1/auth/session', { idToken }),
    refreshSession: (refreshToken: string) => call<SessionTokens>('POST', '/v1/auth/refresh', { refreshToken }),
    logout: () => call<{ signedOut: boolean }>('POST', '/v1/auth/logout', {}),
    authSessions: () => call<{ data: { id: string; method: string; mfa: boolean; userAgent: string | null; createdAt: string; lastUsedAt: string; expiresAt: string; current: boolean }[] }>('GET', '/v1/auth/sessions'),
    me: () => call<Me>('GET', '/v1/me'),
    sites: () => call<{ data: SiteDto[]; simulated: boolean }>('GET', '/v1/sites'),
    site: (id: string) => call<SiteDto>('GET', `/v1/sites/${encodeURIComponent(id)}`),
    startSession: (req: Omit<StartSessionRequest, 'idempotencyKey' | 'paymentMethod'> & { idempotencyKey?: string; paymentMethod?: StartSessionRequest['paymentMethod'] }) =>
      call<SessionView>('POST', '/v1/sessions', { paymentMethod: 'wallet', ...req, idempotencyKey: req.idempotencyKey ?? idempotencyKey('ses') }),
    session: (id: string) => call<SessionView>('GET', `/v1/sessions/${encodeURIComponent(id)}`),
    stopSession: (id: string) => call<SessionView>('POST', `/v1/sessions/${encodeURIComponent(id)}/stop`),
    resolveCharger: (code: string) => call<ResolvedCharger>('GET', `/v1/chargers/resolve${qs({ code })}`),
    sessions: (scope: 'mine' | 'tenant' = 'mine') => call<{ data: SessionListItem[] }>('GET', `/v1/sessions${qs({ scope })}`),
    /** One page of sessions, newest first; pass the previous page's nextBefore to continue. */
    sessionsPage: (q: { scope?: 'mine' | 'tenant'; before?: string; limit?: number } = {}) =>
      call<{ data: SessionListItem[]; nextBefore: string | null }>('GET', `/v1/sessions${qs({ scope: q.scope ?? 'mine', before: q.before, limit: q.limit ? String(q.limit) : undefined })}`),
    /** The caller's charging spend for a local period (YYYY | YYYY-MM | YYYY-MM-DD), grouped by currency. */
    spending: (q: { period?: string; timeZone?: string } = {}) => call<Spending>('GET', `/v1/me/spending${qs(q)}`),
    chargingSummary: (q: { months?: number; timeZone?: string } = {}) => call<ChargingSummary>('GET', `/v1/me/charging/summary${qs({ months: q.months?.toString(), timeZone: q.timeZone })}`),
    homeCharging: (q: HomeChargingQuery = {}) => {
      const p = new URLSearchParams(Object.entries(q).filter(([, v]) => v != null && v !== '').map(([k, v]): [string, string] => [k, String(v)]));
      const qs = p.toString(); // not URLSearchParams.size: older Hermes builds lack it
      return call<HomeChargingLog>('GET', `/v1/me/home-charging${qs ? `?${qs}` : ''}`);
    },
    addHomeCharging: (e: HomeChargingInput) => call<HomeChargingEntry>('POST', '/v1/me/home-charging', e),
    updateHomeCharging: (id: string, e: HomeChargingInput) => call<HomeChargingEntry>('POST', `/v1/me/home-charging/${encodeURIComponent(id)}`, e),
    deleteHomeCharging: (id: string) => call<{ id: string; deleted: true }>('POST', `/v1/me/home-charging/${encodeURIComponent(id)}/delete`, {}),
    wallet: () => call<{ balance: Money; ledger: LedgerEntry[]; simulated: boolean }>('GET', '/v1/wallet'),
    topup: (amountMinor: number, key = idempotencyKey('top'), method?: 'card_sandbox' | 'card_sandbox_decline') => call<{ balance: Money; receiptNumber?: string }>('POST', '/v1/wallet/topups', { amountMinor, idempotencyKey: key, ...(method ? { method } : {}) }),
    vehicles: (scope: 'mine' | 'tenant' = 'mine') => call<{ data: VehicleDto[] }>('GET', `/v1/vehicles${qs({ scope })}`),
    createVehicle: (req: VehicleCreateRequest) => call<{ id: string; make: string; model: string; plate: string; batteryKwh: number; inlet: string; kmPerKwh: number | null; ownership: 'personal' }>('POST', '/v1/vehicles', req),
    archiveVehicle: (id: string) => call<{ id: string; archived: true }>('POST', `/v1/vehicles/${encodeURIComponent(id)}/archive`, {}),
    grantConsent: (req: ConsentGrantRequest) => call<{ id: string }>('POST', '/v1/consents', req),
    revokeConsent: (id: string) => call<{ id: string; revokedAt: string; telemetryRowsErased: number }>('POST', `/v1/consents/${encodeURIComponent(id)}/revoke`),
    chargerCommand: (chargerId: string, req: Omit<ChargerCommandRequest, 'idempotencyKey'> & { idempotencyKey?: string }) =>
      call<CommandDto>('POST', `/v1/chargers/${encodeURIComponent(chargerId)}/commands`, { ...req, idempotencyKey: req.idempotencyKey ?? idempotencyKey('cmd') }),
    refund: (paymentId: string, req: Omit<RefundRequest, 'idempotencyKey'> & { idempotencyKey?: string }) =>
      call<{ id: string; paymentStatus: string }>('POST', `/v1/payments/${encodeURIComponent(paymentId)}/refunds`, { ...req, idempotencyKey: req.idempotencyKey ?? idempotencyKey('rfd') }),
    reportIssue: (req: SupportCaseRequest) => call<{ id: string; routedTo: string }>('POST', '/v1/support/cases', req),
    energySites: (q: { from?: string; to?: string } = {}) => call<{ data: EnergySiteSummaryDto[]; portfolio: { sites: number; dcKwp: number; closedSites: number; /** Closed by the end of the period, but in service for part of it: counted in the energy totals. */ closedInPeriod: number; /** Synthetic facilities listed but not totalled (outside demo). */ excludedSyntheticSites: number; generationKwh: number | null; generationSitesReporting: number; avoidedKgCo2: number | null; avoidedSitesReporting: number; openAlarms: number; estimatedSavings: Money | null }; period: { from: string; to: string; timeZone: string; basis: string }; simulated: boolean }>('GET', `/v1/energy/sites${qs(q)}`),
    energySite: (id: string, q: { from?: string; to?: string; bucket?: 'day' | 'hour' } = {}) => call<EnergySiteDetail>('GET', `/v1/energy/sites/${encodeURIComponent(id)}${qs(q)}`),
    recommendations: (id: string) => call<Recommendations>('GET', `/v1/energy/sites/${encodeURIComponent(id)}/recommendations`),
    nationalReport: (q: { from?: string; to?: string } = {}) => call<Record<string, unknown>>('GET', `/v1/reports/national${qs(q)}`),
    operatorReport: (q: { from?: string; to?: string } = {}) => call<Record<string, unknown>>('GET', `/v1/reports/operator${qs(q)}`),
    vendors: () => call<{ data: unknown[] }>('GET', '/v1/integrations/vendors'),
    // Phase 2
    tariffs: (siteId?: string) => call<{ data: any[] }>('GET', `/v1/tariffs${qs({ siteId })}`),
    publishTariff: (siteId: string, body: { energyPriceMinorPerKwh: number; idleFeeMinorPerMin?: number; idleGraceMin?: number; sessionFeeMinor?: number; effectiveFrom?: string; reason: string }) =>
      call<{ id: string; effectiveFrom: string }>('POST', `/v1/sites/${encodeURIComponent(siteId)}/tariffs`, body),
    supportCases: (kind?: 'disputes') => call<{ data: any[]; truncated: boolean }>('GET', `/v1/support/cases${qs({ kind })}`),
    myCases: () => call<{ data: any[]; truncated: boolean }>('GET', '/v1/support/cases/mine'),
    replyCase: (id: string, body: { body: string; state?: string }) => call<{ state: string }>('POST', `/v1/support/cases/${encodeURIComponent(id)}/reply`, body),
    decideCase: (id: string, body: { decision: 'refund' | 'decline'; amountMinor?: number; reason: string }) => call<{ refundId: string | null }>('POST', `/v1/support/cases/${encodeURIComponent(id)}/decision`, body),
    refundRequest: (sessionId: string, body: { amountMinor: number; reason: string }) => call<{ id: string }>('POST', `/v1/sessions/${encodeURIComponent(sessionId)}/refund-request`, body),
    fleetReadiness: () => call<{ data: any[] }>('GET', '/v1/fleet/readiness'),
    assign: (body: { vehicleId: string; userId: string; departureAt?: string; requiredSocPct?: number; note?: string }) => call<unknown>('POST', '/v1/fleet/assignments', body),
    fleetCosts: (q: { from?: string; to?: string } = {}) => call<{ data: any[]; totals: any }>('GET', `/v1/fleet/costs${qs(q)}`),
    departments: (q: { from?: string; to?: string } = {}) => call<{ data: any[] }>('GET', `/v1/departments${qs(q)}`),
    hostStatement: (q: { from?: string; to?: string } = {}) => call<{ sites: any[]; methodology: string }>('GET', `/v1/reports/host-statement${qs(q)}`),
    users: () => call<{ data: any[] }>('GET', '/v1/users'),
    tenants: () => call<{ data: any[] }>('GET', '/v1/tenants'),
    health: () => call<any>('GET', '/v1/system/health'),
    audit: (q: { category?: string; before?: string } = {}) => call<{ data: any[]; nextBefore: string | null }>('GET', `/v1/audit-events${qs(q)}`),
    payments: (sessionId?: string) => call<{ data: any[]; truncated: boolean }>('GET', `/v1/payments${qs({ sessionId })}`),
    workOrders: (q: { energySiteId?: string; chargerId?: string } = {}) => call<{ data: any[] }>('GET', `/v1/work-orders${qs(q)}`),
  };
}

type OwnCopy = Record<string, unknown> & { requestId: string; completeness: { complete: boolean; next: string | null; stored: Record<string, number>; received?: Record<string, number>; notIncluded: string[] } };
/**
 * C.11B: the copy of an organisation's records (POST /v1/organisation/export) as a file. `ask` is a signed-in fetch. The end of a ZIP file is its table of
 * contents: a file without it is half a file and is refused here, whatever the connection said.
 */
export async function organisationCopy(ask: (path: string, init: RequestInit) => Promise<Response>, organisationId: string, progress: (bytes: number) => void = () => {}): Promise<{ file: Blob; name: string }> {
  const broken = () => new TroposApiError(0, 'invalid_response', 'The connection broke off, so the copy is not complete and was not saved. Try again.');
  const r = await ask('/v1/organisation/export', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organisationId }) });
  if (!r.ok) { const e = ((await r.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null)?.error; throw new TroposApiError(r.status, (e?.code ?? 'internal') as ErrorCode, e?.message ?? `The copy could not be made (${r.status})`); }
  const parts: Uint8Array<ArrayBuffer>[] = []; let size = 0;
  try { const reader = r.body!.getReader(); for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value as Uint8Array<ArrayBuffer>); progress(size += value.length); } } catch { throw broken(); }
  const file = new Blob(parts, { type: 'application/zip' }), end = new Uint8Array(await file.slice(-22).arrayBuffer());
  if (end.length < 22 || end[0] !== 0x50 || end[1] !== 0x4b || end[2] !== 5 || end[3] !== 6) throw broken();
  return { file, name: /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'tropos-organisation.zip' };
}

/**
 * The whole copy of a person's own data, as one object. A large one comes in parts; a part that cannot be read makes the call fail, so that
 * nobody saves a file with something missing. `complete` is true only when every list has exactly the records that were stored.
 * Core refuses the rest when something changed meanwhile (C.11C): then the copy is begun once more, and after that the person is told.
 */
export async function ownDataCopy(request: Ask): Promise<OwnCopy> {
  try { return await oneCopy(request); }
  catch (e) { if (!(e instanceof TroposApiError) || (e.details as { reason?: string } | undefined)?.reason !== 'changed_meanwhile') throw e; return oneCopy(request); }
}
type Ask = <T>(method: 'GET' | 'POST', path: string, body?: unknown) => Promise<T>;
async function oneCopy(request: <T>(method: 'GET' | 'POST', path: string, body?: unknown) => Promise<T>): Promise<OwnCopy> {
  const copy = await request<OwnCopy>('POST', '/v1/me/export', {}), { stored, notIncluded } = copy.completeness;
  const lists = Object.fromEntries(Object.keys(stored).map((k) => [k, [...((copy[k] ?? []) as unknown[])]]));
  for (let next = copy.completeness.next; next;) {
    const part = await request<{ records: Record<string, unknown[]>; next: string | null }>('POST', `/v1/me/export/${encodeURIComponent(copy.requestId)}/parts`, { after: next });
    if (part.next === next) throw new Error('the next part of the copy is the same part again');
    for (const [k, rows] of Object.entries(part.records)) { const to = (lists[k] ??= []); for (const r of rows) to.push(r); }
    next = part.next;
  }
  const received = Object.fromEntries(Object.entries(lists).map(([k, v]) => [k, v.length]));
  return { ...copy, ...lists, completeness: { complete: Object.entries(stored).every(([k, n]) => (received[k] ?? 0) === n), next: null, stored, received, notIncluded } };
}

export type TroposClient = ReturnType<typeof createTroposClient>;
export * from './auth';
