// Multi-brand energy adapters: vendor-shaped SIMULATED payloads + normalisers.
//
// Each adapter models the *shape and conventions* of a manufacturer's data path
// (units, timestamp format, power-vs-energy, cumulative counters, local time) as
// understood from public documentation. They are NOT verified against live vendor
// APIs — every one is "awaiting vendor access" until a credentialed test passes
// (see packages/shared/src/integrations/vendors.ts and docs/06-integrations.md).
//
// Normalised output: 15-minute UTC buckets with kWh (Tropos data standard).

import { instantsOfWallTime } from '@tropos/shared';
import { KWH_SCALE, reading, registerIntervals, storedShare } from './allocation';

export interface TruthPoint { t: number; /** epoch ms, UTC, start of 15-min interval */ genKwh: number | null }
export interface NormalisedInterval { intervalStart: string; generationKwh: number | null; quality: 'good' | 'missing' | 'suspect';
  /** Set when the manufacturer gave an hour and Tropos divided it: calculated, not reported. */ derivation?: 'hourly_split' }
export interface VendorAdapter {
  key: string;
  vendor: string;
  /** How data arrives in the real world (for documentation & UI). */
  path: string;
  /** Build a payload in the vendor's format from a truth series (simulator). */
  simulate(points: TruthPoint[], ctx: { tzOffsetH: number; sourceRef: string }): unknown;
  /** Convert the vendor payload into 15-min intervals. Throws on malformed input. */
  /** `timeZone`: for a vendor that writes local times, when the window may contain a change of the clocks. Without it the one offset is taken for all of them. */
  normalise(payload: unknown, ctx: { tzOffsetH: number; timeZone?: string }): NormalisedInterval[];
  status: 'simulated';
}

const Q = 900_000; // 15 min
const r4 = (x: number) => Math.round(x * 10_000) / 10_000;
const bucket = (ms: number) => Math.floor(ms / Q) * Q;
const iso = (ms: number) => new Date(ms).toISOString();

/** Sum energy samples into 15-min buckets. A bucket with a null sample is 'missing', and so is one with fewer samples than `expected`: power read once in a
 *  quarter instead of three times would count a third of the energy. */
function toBuckets(samples: { t: number; kwh: number | null }[], expected = 1): NormalisedInterval[] {
  const m = new Map<number, { kwh: number; missing: boolean; n: number }>();
  for (const s of samples) {
    const b = bucket(s.t);
    const cur = m.get(b) ?? { kwh: 0, missing: false, n: 0 }; cur.n++;
    if (s.kwh == null || !Number.isFinite(s.kwh)) cur.missing = true; else cur.kwh += s.kwh;
    m.set(b, cur);
  }
  for (const v of m.values()) if (v.n < expected) v.missing = true;
  return [...m.entries()].sort((a, b) => a[0] - b[0]).map(([t, v]) => ({ intervalStart: iso(t), generationKwh: v.missing ? null : r4(v.kwh), quality: v.missing ? 'missing' : 'good' }));
}
function assertObj(x: unknown, what: string): asserts x is Record<string, any> {
  if (!x || typeof x !== 'object') throw new Error(`malformed ${what} payload`);
}
const pad = (n: number, w = 2) => String(n).padStart(w, '0');
function localStamp(ms: number, tz: number) { const d = new Date(ms + tz * 3_600_000); return { y: d.getUTCFullYear(), mo: d.getUTCMonth() + 1, d: d.getUTCDate(), h: d.getUTCHours(), mi: d.getUTCMinutes(), s: d.getUTCSeconds() }; }
function fromLocal(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: number) { return Date.UTC(y, mo - 1, d, h, mi, s) - tz * 3_600_000; }

export const ADAPTERS: VendorAdapter[] = [
  {
    key: 'huawei.fusionsolar', vendor: 'Huawei FusionSolar', status: 'simulated',
    path: 'Northbound API — hourly station KPIs (inverter_power kWh), epoch-ms collectTime',
    simulate(points, ctx) {
      const hours = new Map<number, number | null>();
      for (const p of points) { const h = Math.floor(p.t / 3_600_000) * 3_600_000; const prev = hours.get(h); hours.set(h, p.genKwh == null || prev === null ? null : (prev ?? 0) + p.genKwh); }
      return { success: true, failCode: 0, data: [...hours].map(([t, v]) => ({ collectTime: t, stationCode: ctx.sourceRef, dataItemMap: { inverter_power: v == null ? null : v.toFixed(3) } })) };
    },
    normalise(payload) {
      assertObj(payload, 'Huawei');
      if (payload.success !== true) throw new Error(`Huawei failCode ${payload.failCode}`);
      // Hourly energy is split evenly into four 15-min buckets (calculated; resolution limit noted in UI).
      return toBuckets((payload.data as any[]).flatMap((r) => { const kwh = reading(r.dataItemMap?.inverter_power); return [0, 1, 2, 3].map((i) => ({ t: Number(r.collectTime) + i * Q, kwh: kwh == null ? null : storedShare(kwh, KWH_SCALE, 4, i) })); }))
        .map((x) => ({ ...x, derivation: 'hourly_split' as const }));
    },
  },
  {
    key: 'fronius.solarweb', vendor: 'Fronius', status: 'simulated',
    path: 'Local Solar API GetArchiveData — Wh per interval keyed by seconds offset from StartDate (local time)',
    simulate(points, ctx) {
      const start = points[0]!.t; const l = localStamp(start, ctx.tzOffsetH);
      const values: Record<string, number | null> = {};
      for (const p of points) values[String((p.t - start) / 1000)] = p.genKwh == null ? null : Math.round(p.genKwh * 1000);
      return { Head: { RequestArguments: { StartDate: `${l.y}-${pad(l.mo)}-${pad(l.d)}T${pad(l.h)}:${pad(l.mi)}:00${ctx.tzOffsetH < 0 ? '-' : '+'}${pad(Math.abs(ctx.tzOffsetH))}:00` }, Status: { Code: 0 } },
        Body: { Data: { 'inverter/1': { Data: { EnergyReal_WAC_Sum_Produced: { Unit: 'Wh', Values: values } } } } } };
    },
    normalise(payload) {
      assertObj(payload, 'Fronius');
      if (payload.Head?.Status?.Code !== 0) throw new Error('Fronius status not OK');
      const start = Date.parse(payload.Head.RequestArguments.StartDate);
      const out: { t: number; kwh: number | null }[] = [];
      for (const dev of Object.values(payload.Body.Data) as any[]) {
        const ch = dev.Data.EnergyReal_WAC_Sum_Produced;
        const f = ch.Unit === 'Wh' ? 1 / 1000 : ch.Unit === 'kWh' ? 1 : NaN;
        for (const [off, v] of Object.entries(ch.Values)) { const x = reading(v); out.push({ t: start + Number(off) * 1000, kwh: x == null ? null : x * f }); }
      }
      return toBuckets(out);
    },
  },
  {
    key: 'sma.ennexos', vendor: 'SMA', status: 'simulated',
    path: 'ennexOS / Sunny Portal API — channel Measurement.Metering.TotWhOut.Pv, ISO timestamps, Wh',
    simulate(points) {
      return { setType: 'EnergyAndPowerPv', set: [{ channelId: 'Measurement.Metering.TotWhOut.Pv', values: points.map((p) => ({ time: iso(p.t), value: p.genKwh == null ? null : Math.round(p.genKwh * 1000) })) }] };
    },
    normalise(payload) {
      assertObj(payload, 'SMA');
      const ch = (payload.set as any[]).find((x) => x.channelId === 'Measurement.Metering.TotWhOut.Pv');
      if (!ch) throw new Error('SMA PV energy channel missing');
      return toBuckets(ch.values.map((v: any) => { const x = reading(v.value); return { t: Date.parse(v.time), kwh: x == null ? null : x / 1000 }; }));
    },
  },
  {
    key: 'solis.cloud', vendor: 'Solis', status: 'simulated',
    path: 'SolisCloud API — 5-min AC power snapshots (pac, W), epoch-ms dataTimestamp; energy integrated',
    simulate(points) {
      const data: any[] = [];
      for (const p of points) for (let i = 0; i < 3; i++) data.push({ dataTimestamp: String(p.t + i * 300_000), pac: p.genKwh == null ? null : Math.round((p.genKwh / 0.25) * 1000), pacStr: 'W' });
      return { success: true, code: '0', data };
    },
    normalise(payload) {
      assertObj(payload, 'Solis');
      if (payload.code !== '0') throw new Error(`Solis code ${payload.code}`);
      // Power (W) × 5 min → Wh. Calculated from power; less exact than meter energy.
      return toBuckets((payload.data as any[]).map((r) => { const pac = reading(r.pac); return { t: Number(r.dataTimestamp), kwh: pac == null ? null : (pac * (r.pacStr === 'kW' ? 1000 : 1) * (5 / 60)) / 1000 }; }), 3);
    },
  },
  {
    key: 'sungrow.isolarcloud', vendor: 'Sungrow', status: 'simulated',
    path: 'iSolarCloud OpenAPI — point p83022 (Wh), time_stamp yyyyMMddHHmmss in plant local time',
    simulate(points, ctx) {
      return { result_code: '1', result_data: { p83022: points.map((p) => { const l = localStamp(p.t, ctx.tzOffsetH); return { time_stamp: `${l.y}${pad(l.mo)}${pad(l.d)}${pad(l.h)}${pad(l.mi)}00`, value: p.genKwh == null ? '--' : String(Math.round(p.genKwh * 1000)) }; }) } };
    },
    normalise(payload, ctx) {
      assertObj(payload, 'Sungrow');
      if (payload.result_code !== '1') throw new Error('Sungrow error');
      return toBuckets((payload.result_data.p83022 as any[]).map((r) => {
        const s = String(r.time_stamp);
        const t = fromLocal(+s.slice(0, 4), +s.slice(4, 6), +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12), +s.slice(12, 14), ctx.tzOffsetH);
        const x = reading(r.value); return { t, kwh: x == null ? null : x / 1000 }; // '--' is no value
      }));
    },
  },
  {
    key: 'enphase.enlighten', vendor: 'Enphase', status: 'simulated',
    path: 'Enlighten API v4 — production intervals, end_at (unix seconds), wh_del',
    simulate(points) {
      return { system_id: 1, granularity: 'day', intervals: points.map((p) => ({ end_at: (p.t + Q) / 1000, devices_reporting: p.genKwh == null ? 0 : 20, wh_del: p.genKwh == null ? 0 : Math.round(p.genKwh * 1000) })) };
    },
    normalise(payload) {
      assertObj(payload, 'Enphase');
      // end_at marks the END of the interval; devices_reporting 0 means no data, not zero production.
      return toBuckets((payload.intervals as any[]).map((r) => { const x = reading(r.wh_del); return { t: Number(r.end_at) * 1000 - Q, kwh: x == null || !reading(r.devices_reporting) ? null : x / 1000 }; }));
    },
  },
  {
    key: 'solaredge.monitoring', vendor: 'SolarEdge', status: 'simulated',
    path: 'Monitoring API site energy — QUARTER_OF_AN_HOUR, Wh, "YYYY-MM-DD HH:mm:ss" in site local time, null for missing',
    simulate(points, ctx) {
      return { energy: { timeUnit: 'QUARTER_OF_AN_HOUR', unit: 'Wh', values: points.map((p) => { const l = localStamp(p.t, ctx.tzOffsetH); return { date: `${l.y}-${pad(l.mo)}-${pad(l.d)} ${pad(l.h)}:${pad(l.mi)}:00`, value: p.genKwh == null ? null : p.genKwh * 1000 }; }) } };
    },
    normalise(payload, ctx) {
      assertObj(payload, 'SolarEdge');
      const e = payload.energy;
      if (e.timeUnit !== 'QUARTER_OF_AN_HOUR') throw new Error('SolarEdge: expected 15-min resolution');
      const f = { Wh: 1 / 1000, kWh: 1 }[String(e.unit)]; // Stage 5: whatever was not Wh was taken for kWh, also MWh and W
      if (f === undefined) throw new Error('SolarEdge: the unit of the energy is not Wh');
      let last = -Infinity;
      return toBuckets((e.values as any[]).flatMap((v) => {
        const [d, t] = String(v.date).split(' '); const [y, mo, dd] = d!.split('-').map(Number); const [h, mi, s] = t!.split(':').map(Number);
        const wall = Date.UTC(y!, mo! - 1, dd!, h!, mi!, s!), at = ctx.timeZone ? instantsOfWallTime(wall, ctx.timeZone) : [wall - ctx.tzOffsetH * 3_600_000];
        if (!at.length) return []; // an hour that the clocks left out has no energy
        last = at.find((x) => x > last) ?? at[0]!; // the repeated hour comes twice, in order
        return [{ t: last, kwh: reading(v.value) == null ? null : reading(v.value)! * f }];
      }));
    },
  },
  {
    key: 'goodwe.sems', vendor: 'GoodWe', status: 'simulated',
    path: 'SEMS (partner access, unconfirmed) — 5-min PV power curve {x:"HH:mm", y:kW} for a local date',
    simulate(points, ctx) {
      const l = localStamp(points[0]!.t, ctx.tzOffsetH);
      const pv: any[] = [];
      for (const p of points) for (let i = 0; i < 3; i++) { const s = localStamp(p.t + i * 300_000, ctx.tzOffsetH); pv.push({ x: `${pad(s.h)}:${pad(s.mi)}`, y: p.genKwh == null ? null : r4(p.genKwh / 0.25) }); }
      return { hasError: false, data: { date: `${l.y}-${pad(l.mo)}-${pad(l.d)}`, pv } };
    },
    normalise(payload, ctx) {
      assertObj(payload, 'GoodWe');
      if (payload.hasError) throw new Error('GoodWe error');
      const [y, mo, d] = String(payload.data.date).split('-').map(Number);
      return toBuckets((payload.data.pv as any[]).map((r) => { const [h, mi] = String(r.x).split(':').map(Number); return { t: fromLocal(y!, mo!, d!, h!, mi!, 0, ctx.tzOffsetH), kwh: reading(r.y) == null ? null : (reading(r.y)! * 5) / 60 }; }), 3);
    },
  },
  {
    key: 'deye.cloud', vendor: 'Deye / Sunsynk', status: 'simulated',
    path: 'Deye Cloud OpenAPI — cumulative TotalSolarProduction (kWh) per sample, unix seconds; deltas computed',
    simulate(points) {
      let cum = 15_234.5; const list: any[] = [{ time: points[0]!.t / 1000, itemList: [{ key: 'TotalSolarProduction', value: cum.toFixed(2), unit: 'kWh' }] }];
      for (const p of points) { if (p.genKwh != null) cum += p.genKwh; list.push({ time: (p.t + Q) / 1000, itemList: [{ key: 'TotalSolarProduction', value: p.genKwh == null ? null : cum.toFixed(4), unit: 'kWh' }] }); }
      return { success: true, dataList: list };
    },
    normalise(payload) {
      assertObj(payload, 'Deye');
      const rows = (payload.dataList as any[]).map((r) => ({ t: Number(r.time) * 1000, kwh: reading(r.itemList.find((i: any) => i.key === 'TotalSolarProduction')?.value) })).sort((a, b) => a.t - b.t);
      return toBuckets(registerIntervals(rows));
    },
  },
  {
    key: 'victron.vrm', vendor: 'Victron Energy', status: 'simulated',
    path: 'VRM API installation stats — records.solar_yield [[epoch ms, kWh]] at 15-min interval',
    simulate(points) {
      return { success: true, records: { solar_yield: points.map((p) => [p.t, p.genKwh]) }, totals: { solar_yield: points.reduce((a, p) => a + (p.genKwh ?? 0), 0) } };
    },
    normalise(payload) {
      assertObj(payload, 'Victron');
      if (!payload.success) throw new Error('VRM error');
      return toBuckets((payload.records.solar_yield as [number, number | null][]).map(([t, v]) => ({ t, kwh: reading(v) })));
    },
  },
  {
    key: 'sigenergy.mysigen', vendor: 'Sigenergy', status: 'simulated',
    path: 'HYPOTHETICAL shape — public API not confirmed; replace when access is granted',
    simulate(points) { return { points: points.map((p) => ({ ts: iso(p.t), pvEnergyWh: p.genKwh == null ? null : Math.round(p.genKwh * 1000) })) }; },
    normalise(payload) { assertObj(payload, 'Sigenergy'); return toBuckets((payload.points as any[]).map((p) => { const x = reading(p.pvEnergyWh); return { t: Date.parse(p.ts), kwh: x == null ? null : x / 1000 }; })); },
  },
  {
    key: 'modbus.sunspec', vendor: 'SunSpec Modbus (edge gateway)', status: 'simulated',
    path: 'Edge gateway reads SunSpec model 103 WH (accumulated Wh) with WH_SF scale factor; read-only registers',
    simulate(points) {
      let acc = 12_345_678; const samples: any[] = [{ ts: iso(points[0]!.t), WH: acc, WH_SF: 0 }];
      for (const p of points) { if (p.genKwh != null) acc += Math.round(p.genKwh * 1000); samples.push({ ts: iso(p.t + Q), WH: p.genKwh == null ? null : Math.round(acc / 10), WH_SF: p.genKwh == null ? null : 1 }); }
      return { model: 103, samples };
    },
    normalise(payload) {
      assertObj(payload, 'SunSpec');
      if (payload.model !== 103) throw new Error('expected SunSpec model 103');
      const s = (payload.samples as any[]).map((x) => { const wh = reading(x.WH); return { t: Date.parse(x.ts), kwh: wh == null ? null : (wh * 10 ** Number(x.WH_SF ?? 0)) / 1000 }; });
      return toBuckets(registerIntervals(s));
    },
  },
];

export const adapter = (key: string) => ADAPTERS.find((a) => a.key === key);
