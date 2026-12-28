// Huawei FusionSolar northbound client against a SYNTHETIC fake server built from the (unconfirmed)
// spec profile. No real plant, account or client data. Tests the architecture: session, rate limits,
// discovery, telemetry normalisation, alarms, data quality, time zones and the live-use guard.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:http';
import { createHuaweiClient, HuaweiError, HUAWEI_SPEC_PROFILE as S, localDayStart, normaliseHourly, qualityCheckHourly } from '../src/integrations/energy/huawei';
import { harness, U } from './helpers';
import { pollConnections } from '../src/services/energy-connectors';

const PLANT = 'NE=900001'; // synthetic
const DAY = Date.UTC(2026, 10, 19, 4); // 2026-11-19 00:00 AST
let server: Server; let base = '';
const state = { logins: 0, failNext: 0 as number, calls: [] as string[], pages: 2 };
beforeAll(async () => {
  server = createServer(async (req, res) => {
    let b = ''; for await (const c of req) b += c;
    const body = b ? JSON.parse(b) : {};
    state.calls.push(req.url!);
    res.setHeader('content-type', 'application/json');
    const ok = (data: unknown) => res.end(JSON.stringify({ success: true, failCode: 0, data }));
    if (req.url === S.paths.login) {
      if (body.userName !== 'synthetic-user' || body.systemCode !== 'synthetic-code') return res.end(JSON.stringify({ success: false, failCode: 20001 }));
      state.logins++; res.setHeader(S.tokenHeader, `tok-${state.logins}`); return ok(null);
    }
    if (req.url === S.paths.logout) return ok(null);
    if (!String(req.headers[S.tokenHeader] ?? '').startsWith('tok-')) return res.end(JSON.stringify({ success: false, failCode: 305 }));
    if (state.failNext) { const code = state.failNext; state.failNext = 0; return res.end(JSON.stringify({ success: false, failCode: code })); }
    if (req.url === S.paths.plants) return ok({ pageCount: state.pages, list: body.pageNo === 1 ? [{ stationCode: PLANT, stationName: 'Synthetic 200 kWac plant', capacity: 240 }] : [{ stationCode: 'NE=900002', stationName: 'Synthetic rooftop', capacity: '12.5' }] });
    if (req.url === S.paths.devices) return ok([
      ...[1, 2, 3, 4].map((i) => ({ id: 1000 + i, stationCode: PLANT, devTypeId: 1, devName: `SUN2000-50KTL-M3 #${i} (synthetic)`, esnCode: `SYNTH-INV-${i}` })),
      { id: 2000, stationCode: PLANT, devTypeId: 2, devName: 'SmartLogger3000A (synthetic)', esnCode: 'SYNTH-SL-1' },
      { id: 3000, stationCode: PLANT, devTypeId: 999, devName: 'Unknown accessory' },
    ]);
    if (req.url === S.paths.plantHourly) return ok(Array.from({ length: 24 }, (_, h) => ({ collectTime: body.collectTime + h * 3_600_000, stationCode: PLANT,
      dataItemMap: { inverter_power: h < 6 || h > 18 ? 0 : h === 12 ? '999' : h === 13 ? null : (150 * Math.sin(((h - 6) / 12) * Math.PI)).toFixed(3) } })));
    if (req.url === S.paths.deviceRealtime) return ok([{ devId: 1001, dataItemMap: { active_power: 41.2, inverter_state: 512 } }]);
    if (req.url === S.paths.alarms) return ok([{ stationCode: PLANT, devId: 1003, alarmId: 2032, alarmName: 'Grid overvoltage (synthetic)', lev: 2, raiseTime: DAY + 13 * 3_600_000, status: 1 }]);
    res.statusCode = 404; res.end('{}');
  }).listen(0, '127.0.0.1');
  await new Promise((r) => server.once('listening', r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterAll(() => server.close());

function clockAt(t: number) { const c = { t, now: () => c.t, advance: (ms: number) => { c.t += ms; } }; return c; }

describe('Huawei FusionSolar northbound client (synthetic server, unconfirmed spec)', () => {
  it('logs in, discovers plants across pages and devices, maps types, and never exposes a command method', async () => {
    const clock = clockAt(DAY);
    const c = createHuaweiClient({ baseUrl: base, userName: 'synthetic-user', systemCode: 'synthetic-code', clock });
    const plants = await c.plants();
    expect(plants).toEqual([{ code: PLANT, name: 'Synthetic 200 kWac plant', capacityKwp: 240 }, { code: 'NE=900002', name: 'Synthetic rooftop', capacityKwp: 12.5 }]);
    const devs = await c.devices([PLANT]);
    expect(devs.filter((d) => d.type === 'inverter')).toHaveLength(4);
    expect(devs.find((d) => d.typeId === 2)?.type).toBe('smartlogger');
    expect(devs.find((d) => d.typeId === 999)?.type).toBe('other');
    expect(Object.keys(c).filter((k) => /command|control|write|set|start|stop/i.test(k))).toEqual([]);
    await expect(c.devices(Array.from({ length: 101 }, (_, i) => `NE=${i}`))).rejects.toThrow(/at most 100/);
  });

  it('enforces the per-interface interval locally, maps 407 to rate limiting and re-logs in after 305 once', async () => {
    const clock = clockAt(DAY);
    const c = createHuaweiClient({ baseUrl: base, userName: 'synthetic-user', systemCode: 'synthetic-code', clock });
    await c.deviceRealtime(['1001'], 1);
    await expect(c.deviceRealtime(['1001'], 1)).rejects.toMatchObject({ kind: 'rate_limited' });
    clock.advance(61_000);
    state.failNext = 407;
    await expect(c.deviceRealtime(['1001'], 1)).rejects.toMatchObject({ kind: 'rate_limited', failCode: 407 });
    clock.advance(61_000);
    const before = state.logins;
    state.failNext = 305;
    expect(await c.deviceRealtime(['1001'], 1)).toEqual([{ id: '1001', powerKw: 41.2, state: '512' }]);
    expect(state.logins).toBe(before + 1);
  });

  it('caps logins per 10 minutes and rejects bad credentials as auth errors', async () => {
    const clock = clockAt(DAY);
    const bad = createHuaweiClient({ baseUrl: base, userName: 'synthetic-user', systemCode: 'wrong', clock });
    await expect(bad.plants()).rejects.toMatchObject({ kind: 'auth' });
    const c = createHuaweiClient({ baseUrl: base, userName: 'synthetic-user', systemCode: 'wrong', clock });
    // The cap is 5 logins per 10 minutes: attempts 1–5 reach Huawei (and fail), the 6th is refused locally.
    for (let i = 0; i < 5; i++) await expect(c.alarms([PLANT], DAY, DAY + 86_400_000)).rejects.toBeInstanceOf(HuaweiError);
    await expect(c.alarms([PLANT], DAY, DAY + 86_400_000)).rejects.toMatchObject({ kind: 'rate_limited' });
  });

  it('normalises hourly energy into calculated 15-min intervals with quality checks; alarms map to severities', async () => {
    const c = createHuaweiClient({ baseUrl: base, userName: 'synthetic-user', systemCode: 'synthetic-code', clock: clockAt(DAY) });
    const raw = await c.plantHourly([PLANT], localDayStart(DAY + 10 * 3_600_000, -4));
    const rows = normaliseHourly(raw, 240);
    expect(rows).toHaveLength(96);
    expect(rows[0]!.intervalStart).toBe('2026-11-19T04:00:00.000Z'); // local midnight AST
    const at = (h: number) => rows.slice(h * 4, h * 4 + 4);
    expect(at(9).every((r) => r.quality === 'good' && r.derivation === 'hourly_split')).toBe(true);
    expect(at(9)[0]!.generationKwh).toBeCloseTo(Number((150 * Math.sin((3 / 12) * Math.PI)).toFixed(3)) / 4, 3);
    expect(at(12).every((r) => r.quality === 'suspect' && r.generationKwh === null)).toBe(true); // 999 kWh > 115 % of 240 kWp
    expect(at(13).every((r) => r.quality === 'missing' && r.generationKwh === null)).toBe(true);
    expect(qualityCheckHourly(-1, 240)).toBe('suspect');
    const alarms = await c.alarms([PLANT], DAY, DAY + 86_400_000);
    expect(alarms[0]).toMatchObject({ code: '2032', severity: 'major', cleared: false, deviceId: '1003', raisedAt: '2026-11-19T17:00:00.000Z' });
    expect(localDayStart(Date.UTC(2026, 10, 20, 2), -4)).toBe(Date.UTC(2026, 10, 19, 4)); // 22:00 local on the 19th
  });
});

describe('Huawei connector in Tropos (live use blocked until the specification is confirmed)', () => {
  it('refuses to enable by default; with testing override it polls a synthetic plant into calculated intervals', async () => {
    const h = await harness({ ENERGY_CONNECTORS: 'on', HUAWEI_BASE_URL: base });
    try {
      const r = await h.req('POST', '/v1/energy/connections', { as: U.energyMgr, body: { energySiteId: 'esite_harbour_cold', adapter: 'huawei.fusionsolar', sourceRef: PLANT, secretRef: 'env://HUAWEI_NB_HARBOUR' } });
      expect(r.status).toBe(201);
      expect(r.json.verification).toBe('pending_official_spec');
      expect((await h.req('POST', `/v1/energy/connections/${r.json.id}/enable`, { as: U.energyMgr, body: { enabled: true, reason: 'try live' } })).status).toBe(409);
      // Testing override (never allowed in production) to exercise the full path against the synthetic server.
      (h.deps.cfg as any).ALLOW_UNVERIFIED_CONNECTORS = 'on';
      expect((await h.req('POST', `/v1/energy/connections/${r.json.id}/enable`, { as: U.energyMgr, body: { enabled: true, reason: 'synthetic test' } })).status).toBe(200);
      const [res] = await pollConnections(h.deps, { env: { HUAWEI_NB_HARBOUR: 'synthetic-user:synthetic-code' }, force: r.json.id });
      expect(res).toMatchObject({ outcome: 'ok' });
      const q = (await h.deps.db.sys((qq) => qq.query<any>(`SELECT quality, count(*)::int n FROM energy_intervals WHERE provider='huawei.fusionsolar' GROUP BY 1 ORDER BY 1`))).rows;
      expect(q.find((x: any) => x.quality === 'good').n).toBeGreaterThan(0);
      // The impossible hour is stored as suspect (no value); the hour without data never overwrites held values.
      expect(q.find((x: any) => x.quality === 'suspect').n).toBe(4);
      expect(q.find((x: any) => x.quality === 'missing')).toBeUndefined();
      // C.11H: Tropos divided the hours, so the quarters are calculated. They were stored as reported: the connector dropped the mark on the way.
      const origin = (await h.deps.db.sys((qq) => qq.query<any>(`SELECT DISTINCT source FROM energy_intervals WHERE provider='huawei.fusionsolar' AND quality='good'`))).rows;
      expect(origin).toEqual([{ source: 'calculated' }]);
    } finally { await h.close(); }
  });
});
