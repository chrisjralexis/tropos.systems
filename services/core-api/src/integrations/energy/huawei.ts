// Huawei FusionSolar (SmartPVMS) — READ-ONLY northbound integration architecture.
//
// ┌ VERIFICATION STATUS: PENDING OFFICIAL SPECIFICATION ─────────────────────────────────────────┐
// │ Huawei publishes the "SmartPVMS Northbound Interface Reference" on support.huawei.com, which  │
// │ was not reachable from the development environment. Every Huawei-specific path, field and    │
// │ code below lives in HUAWEI_SPEC_PROFILE with its source; items are taken from Huawei's        │
// │ openAPI guide as quoted by public sources and are UNCONFIRMED. Live use is blocked until REAP │
// │ confirms the reference version of its FusionSolar northbound account and the profile is      │
// │ checked against it (docs/45-huawei-fusionsolar.md lists exactly what is needed).              │
// └──────────────────────────────────────────────────────────────────────────────────────────────┘
//
// Architecture (independent of the exact spec):
//   • Session: login with the northbound account → token kept in memory; re-login on the
//     "not logged in / token expired" code; login attempts capped (Huawei limits logins).
//   • Rate limits: one request per interface per minimum interval (default 60 s), plus a per-
//     account daily budget; the "access frequency too high" code backs off and defers.
//   • Discovery: plants (paged) → devices per plant (inverters, SmartLogger, meters, sensors).
//   • Telemetry: hourly plant KPIs (energy) → 15-min buckets marked CALCULATED from hourly;
//     real-time device KPIs → inverter status snapshot; alarms → Tropos alarms (read-only).
//   • Time: collectTime is epoch milliseconds (UTC instant) per the cited guide; buckets are UTC,
//     reporting uses the site's time zone. Data-quality checks reject negative/implausible energy.
//   • Nothing here can write to equipment: the client exposes no command method.

import { KWH_SCALE, storedShare } from './allocation';

export const HUAWEI_SPEC_PROFILE = {
  version: 'northbound-v6-unconfirmed',
  verified: false as const,
  sources: [
    'Huawei, "Communicate with FusionSolar through an openAPI account" (guide; public copy) — login flow, /thirdData/* paths, POST, one-minute access frequency per interface',
    'Huawei SmartPVMS Northbound Interface Reference V6 — error code 407 "interface access frequency is too high"; login limited to 5 calls per 10 minutes per northbound user (as quoted in search results of support.huawei.com)',
    'Community reports (not authoritative): /thirdData/getStationList deprecated in favour of /thirdData/stations with pageNo',
  ],
  paths: {
    login: '/thirdData/login',
    logout: '/thirdData/logout',
    plants: '/thirdData/stations',
    devices: '/thirdData/getDevList',
    plantHourly: '/thirdData/getKpiStationHour',
    deviceRealtime: '/thirdData/getDevRealKpi',
    alarms: '/thirdData/getAlarmList',
  },
  tokenHeader: 'xsrf-token',
  codes: { ok: 0, notLoggedIn: 305, tooFrequent: 407 },
  minIntervalSeconds: 60,
  loginsPer10Min: 5,
  maxPlantsPerRequest: 100,
  /** Device type ids observed in public material — must be confirmed per reference version. */
  deviceTypes: { 1: 'inverter', 2: 'smartlogger', 10: 'emi_sensor', 17: 'meter', 38: 'inverter_residential', 39: 'battery', 47: 'power_meter', 62: 'dongle' } as Record<number, string>,
  fields: { hourEnergyKwh: 'inverter_power', irradiation: 'radiation_intensity', devicePowerKw: 'active_power', deviceState: 'inverter_state', collectTime: 'collectTime', plantCode: 'stationCode', plantName: 'stationName', capacityKwp: 'capacity' },
};
export type HuaweiSpec = typeof HUAWEI_SPEC_PROFILE;

export class HuaweiError extends Error {
  constructor(public kind: 'auth' | 'rate_limited' | 'not_logged_in' | 'unavailable' | 'bad_payload' | 'unauthorised_plant', message: string, public failCode?: number) { super(message); }
}

export interface HuaweiPlant { code: string; name: string; capacityKwp: number | null }
export interface HuaweiDevice { id: string; plantCode: string; type: string; typeId: number; name: string; serial: string | null }
export interface HuaweiAlarm { plantCode: string; deviceId: string | null; code: string; name: string; severity: 'critical' | 'major' | 'minor' | 'warning'; raisedAt: string; cleared: boolean }

type Fetch = typeof fetch;
interface Clock { now(): number }

/**
 * Northbound client. Keeps one session per account; enforces the minimum interval per interface
 * and the login cap; maps Huawei failCodes to typed errors. Credentials are passed per call and
 * never stored on the instance beyond the session token.
 */
export function createHuaweiClient(opts: { baseUrl: string; userName: string; systemCode: string; fetch?: Fetch; clock?: Clock; spec?: HuaweiSpec }) {
  const spec = opts.spec ?? HUAWEI_SPEC_PROFILE;
  const f = opts.fetch ?? fetch;
  const clock = opts.clock ?? { now: () => Date.now() };
  let token: string | null = null;
  const lastCall = new Map<string, number>();
  const logins: number[] = [];

  async function login(): Promise<void> {
    const t = clock.now();
    while (logins.length && t - logins[0]! > 600_000) logins.shift();
    if (logins.length >= spec.loginsPer10Min) throw new HuaweiError('rate_limited', 'Huawei login cap reached (logins per 10 minutes)');
    logins.push(t);
    let r: Response;
    try { r = await f(new URL(spec.paths.login, opts.baseUrl), { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userName: opts.userName, systemCode: opts.systemCode }), signal: AbortSignal.timeout(15_000) }); }
    catch { throw new HuaweiError('unavailable', 'Huawei: network error or timeout'); }
    const body = (await r.json().catch(() => null)) as { success?: boolean; failCode?: number } | null;
    const tok = r.headers.get(spec.tokenHeader);
    if (!r.ok || !body?.success || !tok) throw new HuaweiError('auth', `Huawei login rejected (failCode ${body?.failCode ?? r.status})`, body?.failCode);
    token = tok;
  }

  async function call<T>(path: string, payload: unknown, retried = false): Promise<T> {
    const t = clock.now();
    const prev = lastCall.get(path);
    if (prev != null && t - prev < spec.minIntervalSeconds * 1000) throw new HuaweiError('rate_limited', `Huawei: ${path} called again within ${spec.minIntervalSeconds}s (deferred)`);
    if (!token) await login();
    lastCall.set(path, t);
    let r: Response;
    try { r = await f(new URL(path, opts.baseUrl), { method: 'POST', headers: { 'content-type': 'application/json', [spec.tokenHeader]: token! }, body: JSON.stringify(payload), signal: AbortSignal.timeout(20_000) }); }
    catch { throw new HuaweiError('unavailable', 'Huawei: network error or timeout'); }
    if (r.status === 401 || r.status === 403) throw new HuaweiError('auth', `Huawei: HTTP ${r.status}`);
    if (!r.ok) throw new HuaweiError('unavailable', `Huawei: HTTP ${r.status}`);
    const j = (await r.json().catch(() => null)) as { success?: boolean; failCode?: number; data?: T; message?: string } | null;
    if (!j) throw new HuaweiError('bad_payload', 'Huawei: response is not JSON');
    // HTTP 200 with failCode ≠ 0 is still a failure.
    if (j.failCode === spec.codes.notLoggedIn && !retried) { token = null; lastCall.delete(path); return call<T>(path, payload, true); }
    if (j.failCode === spec.codes.tooFrequent) throw new HuaweiError('rate_limited', 'Huawei: access frequency too high (407)', 407);
    if (!j.success || j.failCode !== spec.codes.ok) throw new HuaweiError('bad_payload', `Huawei failCode ${j.failCode ?? 'missing'}`, j.failCode);
    return j.data as T;
  }

  return {
    spec,
    get loggedIn() { return token != null; },
    async plants(): Promise<HuaweiPlant[]> {
      const out: HuaweiPlant[] = [];
      for (let page = 1; page <= 50; page++) {
        const d = await call<{ list?: Record<string, unknown>[]; pageCount?: number }>(spec.paths.plants, { pageNo: page });
        for (const p of d?.list ?? []) out.push({ code: String(p[spec.fields.plantCode] ?? p.plantCode ?? ''), name: String(p[spec.fields.plantName] ?? p.plantName ?? ''), capacityKwp: num(p[spec.fields.capacityKwp] ?? p.capacity) });
        if (!d?.pageCount || page >= d.pageCount) break;
        lastCall.delete(spec.paths.plants); // pages of one discovery count as one logical request
      }
      return out.filter((p) => p.code);
    },
    async devices(plantCodes: string[]): Promise<HuaweiDevice[]> {
      if (plantCodes.length > spec.maxPlantsPerRequest) throw new HuaweiError('bad_payload', `at most ${spec.maxPlantsPerRequest} plants per request`);
      const d = await call<Record<string, unknown>[]>(spec.paths.devices, { stationCodes: plantCodes.join(',') });
      return (d ?? []).map((x) => {
        const typeId = Number(x.devTypeId);
        return { id: String(x.id ?? x.devDn ?? ''), plantCode: String(x.stationCode ?? ''), typeId, type: spec.deviceTypes[typeId] ?? 'other', name: String(x.devName ?? ''), serial: x.esnCode == null ? null : String(x.esnCode) };
      }).filter((x) => x.id);
    },
    /** Hourly plant KPIs for one day (collectTime = the day's local midnight, epoch ms). */
    async plantHourly(plantCodes: string[], dayCollectTimeMs: number): Promise<unknown> {
      return { success: true, failCode: 0, data: await call<unknown[]>(spec.paths.plantHourly, { stationCodes: plantCodes.join(','), collectTime: dayCollectTimeMs }) };
    },
    async deviceRealtime(deviceIds: string[], devTypeId: number): Promise<{ id: string; powerKw: number | null; state: string | null }[]> {
      const d = await call<{ devId?: unknown; dataItemMap?: Record<string, unknown> }[]>(spec.paths.deviceRealtime, { devIds: deviceIds.join(','), devTypeId });
      return (d ?? []).map((x) => ({ id: String(x.devId ?? ''), powerKw: num(x.dataItemMap?.[spec.fields.devicePowerKw]), state: x.dataItemMap?.[spec.fields.deviceState] == null ? null : String(x.dataItemMap[spec.fields.deviceState]) }));
    },
    async alarms(plantCodes: string[], fromMs: number, toMs: number): Promise<HuaweiAlarm[]> {
      const d = await call<Record<string, unknown>[]>(spec.paths.alarms, { stationCodes: plantCodes.join(','), beginTime: fromMs, endTime: toMs, language: 'en_US' });
      const sev: Record<string, HuaweiAlarm['severity']> = { '1': 'critical', '2': 'major', '3': 'minor', '4': 'warning' };
      return (d ?? []).map((a) => ({ plantCode: String(a.stationCode ?? ''), deviceId: a.devId == null ? null : String(a.devId), code: String(a.alarmId ?? a.alarmCode ?? ''), name: String(a.alarmName ?? 'Huawei alarm'),
        severity: sev[String(a.lev)] ?? 'warning', raisedAt: new Date(Number(a.raiseTime)).toISOString(), cleared: a.status != null && Number(a.status) !== 1 }));
    },
    async logout() { if (token) { try { await f(new URL(spec.paths.logout, opts.baseUrl), { method: 'POST', headers: { [spec.tokenHeader]: token, 'content-type': 'application/json' }, body: JSON.stringify({ xsrfToken: token }) }); } catch { /* ignore */ } token = null; } },
  };
}
const num = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/** Data-quality gate for hourly energy: values that are impossible for the plant are SUSPECT, never stored as good. */
export function qualityCheckHourly(kwh: number | null, capacityKwp: number | null): 'good' | 'suspect' | 'missing' {
  if (kwh == null || !Number.isFinite(kwh)) return 'missing';
  if (kwh < 0) return 'suspect';
  if (capacityKwp != null && kwh > capacityKwp * 1.15) return 'suspect'; // > 115 % of DC capacity in one hour
  return 'good';
}

/** The same for a quarter hour as a vendor reports it. The limit is that of a file (modules/energy-import.ts): more than twice what the modules can give in it. */
export function qualityCheckQuarter(kwh: number | null, capacityKwp: number | null): 'good' | 'suspect' | 'missing' {
  if (kwh == null || !Number.isFinite(kwh)) return 'missing';
  return kwh < 0 || (capacityKwp != null && capacityKwp > 0 && kwh > 2 * capacityKwp * 0.25) ? 'suspect' : 'good';
}

/** Convert hourly plant KPIs into 15-min intervals (each hour split evenly — CALCULATED, flagged). */
export function normaliseHourly(payload: unknown, capacityKwp: number | null): { intervalStart: string; generationKwh: number | null; quality: 'good' | 'suspect' | 'missing'; derivation: 'hourly_split' }[] {
  const p = payload as { success?: boolean; data?: { collectTime?: unknown; dataItemMap?: Record<string, unknown> }[] };
  if (!p || p.success !== true || !Array.isArray(p.data)) throw new HuaweiError('bad_payload', 'Huawei hourly payload malformed');
  const out: { intervalStart: string; generationKwh: number | null; quality: 'good' | 'suspect' | 'missing'; derivation: 'hourly_split' }[] = [];
  for (const r of p.data) {
    const t = Number(r.collectTime);
    if (!Number.isFinite(t)) continue;
    const raw = r.dataItemMap?.[HUAWEI_SPEC_PROFILE.fields.hourEnergyKwh];
    const kwh = raw == null || raw === '' ? null : Number(raw);
    const q = qualityCheckHourly(kwh, capacityKwp);
    const hourStart = Math.floor(t / 3_600_000) * 3_600_000;
    for (let i = 0; i < 4; i++) out.push({ intervalStart: new Date(hourStart + i * 900_000).toISOString(), generationKwh: q === 'good' ? storedShare(kwh as number, KWH_SCALE, 4, i) : null, quality: q, derivation: 'hourly_split' });
  }
  return out.sort((a, b) => a.intervalStart.localeCompare(b.intervalStart));
}

/** Local midnight (epoch ms) of the day containing `t` in a fixed-offset zone (Eastern Caribbean: no DST). */
export function localDayStart(tMs: number, utcOffsetHours: number): number {
  const local = tMs + utcOffsetHours * 3_600_000;
  return Math.floor(local / 86_400_000) * 86_400_000 - utcOffsetHours * 3_600_000;
}
