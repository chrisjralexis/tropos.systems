// Phase 6 WS4–5: Energy pilot readiness — REAP's planned facility as a real project record (separate from synthetic
// assets), the owner onboarding checklist, and historical backfill / outage recovery for vendor connections.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U, confirmLegacyForTest } from './helpers';
import { pollConnections } from '../src/services/energy-connectors';
import { REAP_CONFERENCE_PILOT as P, dcAcRatio } from '@tropos/shared';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness({ ENERGY_CONNECTORS: 'on' }); });
afterAll(async () => { await h.close(); });
const sys = (sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows);

describe('REAP St Andrew facility: a planned project record, not a synthetic asset', () => {
  it('carries the described configuration, stays planned, and shows no figures', async () => {
    const r = await h.req('GET', '/v1/energy/sites/esite_reap_200kwac', { as: U.energyMgr });
    expect(r.status).toBe(200);
    expect(r.json).toMatchObject({ recordKind: 'project', acKw: 200, dcKwp: 223.2, parish: 'St. Andrew', lifecycle: 'planned', commissionedOn: null, locationPrecision: 'approximate',
      generationKwh: null, avoidedKgCo2: null, specificYield: null });
    const inverters = r.json.devices.filter((d: any) => d.kind === 'inverter');
    expect(inverters).toHaveLength(4);
    expect(inverters.every((d: any) => d.manufacturer === 'Huawei' && d.model === 'SUN2000-50KTL-M3')).toBe(true);
    expect(r.json.devices.some((d: any) => d.kind === 'gateway' && /SmartLogger3000A/.test(d.model))).toBe(true);
    expect(r.json.devices.every((d: any) => d.adapter === 'none')).toBe(true); // no connection until commissioning and verification
    expect((await sys(`SELECT count(*)::int n FROM energy_intervals WHERE energy_site_id='esite_reap_200kwac'`))[0].n).toBe(0);
  });

  it('Phase 6.5: the record agrees with the pilot specification (Conference, St Andrew) and is never shown as commissioned or connected', async () => {
    const r = (await h.req('GET', `/v1/energy/sites/${P.siteId}`, { as: U.energyMgr })).json;
    expect(r.name).toMatch(/Conference/);
    expect(r).toMatchObject({ acKw: P.capacity.acKw, dcKwp: P.capacity.dcKwp, parish: P.location.parish, timezone: P.timezone, lifecycle: P.status.lifecycle, commissionedOn: null });
    const inv = r.devices.filter((d: any) => d.kind === 'inverter');
    expect(inv).toHaveLength(P.inverters.count);
    const db = await sys(`SELECT kind, rated_kw, serial FROM energy_devices WHERE energy_site_id=$1`, [P.siteId]);
    expect(db.filter((d: any) => d.kind === 'inverter').reduce((a: number, d: any) => a + Number(d.rated_kw), 0)).toBe(P.capacity.acKw); // 4 × 50 kW
    expect(dcAcRatio(P.capacity)).toBe(1.116);
    expect(db.every((d: any) => /^PLANNED-/.test(d.serial))).toBe(true);   // placeholders until the as-built documents
    expect((r as any).telemetryFreshness).toBe('unavailable');
    expect(P.status).toMatchObject({ commissioned: false, telemetryConnected: false });
  });

  it('demo assets are marked synthetic; a site created through the API is a client record', async () => {
    const all = (await h.req('GET', '/v1/energy/sites', { as: U.energyMgr })).json.data;
    expect(all.filter((s: any) => s.id !== 'esite_reap_200kwac').every((s: any) => s.recordKind === 'synthetic')).toBe(true);
    const created = await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { id: 'esite_pilot_shop', tenantId: 'ten_reap', portfolio: 'Pilot clients', name: 'Pilot client rooftop',
      segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 30, acKw: 25 } });
    expect(created.status).toBe(201);
    const s = (await h.req('GET', '/v1/energy/sites/esite_pilot_shop', { as: U.energyMgr })).json;
    expect(s).toMatchObject({ recordKind: 'client', acKw: 25, locationPrecision: 'surveyed' });
  });
});

describe('owner onboarding checklist', () => {
  it('is derived from records: the planned facility needs commissioning, serials and warranty; data steps are not applicable yet', async () => {
    const r = await h.req('GET', '/v1/energy/sites/esite_reap_200kwac/onboarding', { as: U.energyMgr });
    expect(r.status).toBe(200);
    const st = (k: string) => r.json.items.find((x: any) => x.key === k).status;
    expect(r.json).toMatchObject({ recordKind: 'project', lifecycle: 'planned' });
    expect(st('capacity')).toBe('done');
    expect(st('site_details')).toBe('todo'); // approximate location
    expect(st('equipment')).toBe('todo'); // placeholder serials never count as registered
    expect(st('commissioning')).toBe('todo');
    expect(st('data_source')).toBe('not_applicable');
    expect(st('first_data')).toBe('not_applicable');
    expect(r.json.progress.applicable).toBeLessThan(r.json.items.length);
  });

  it('progresses as the owner records real data, and synthetic assets say so', async () => {
    await h.req('POST', '/v1/energy/sites/esite_pilot_shop/devices', { as: U.energyMgr, body: { kind: 'inverter', manufacturer: 'Fronius', model: 'Symo 25.0-3-M', serial: 'FR-25-000123', ratedKw: 25 } });
    // C.9.5 F1: an existing facility is recorded by an audited legacy attestation, never by typing a date.
    expect((await h.req('POST', `/v1/energy/sites/esite_pilot_shop/legacy-commissioning`, { as: U.energyMgr, body: { inServiceOn: '2026-10-01', statement: 'SYNTHETIC test facility in service before Tropos; installer certificate held by the owner.' } })).status).toBe(201);
    await confirmLegacyForTest(h, 'esite_pilot_shop');
    const r = (await h.req('GET', '/v1/energy/sites/esite_pilot_shop/onboarding', { as: U.energyMgr })).json;
    const st = (k: string) => r.items.find((x: any) => x.key === k).status;
    expect(st('equipment')).toBe('done');
    expect(st('commissioning')).toBe('done');
    expect(st('data_source')).toBe('todo'); // commissioned, but no connection or import yet
    expect(r.note).toBeNull();
    const syn = (await h.req('GET', '/v1/energy/sites/esite_harbour_cold/onboarding', { as: U.energyMgr })).json;
    expect(syn.note).toMatch(/Synthetic/);
    // Stage 5: written for the owner of a facility: words for numbers of things, a day as people write it, no codes.
    const all = [...r.items, ...syn.items].map((x: any) => `${x.detail} ${x.action ?? ''}`).join(' | ');
    expect(all).not.toMatch(/\(s\)|\d{4}-\d{2}-\d{2}|energy_owner|\bsld\b|\b1 (inverters|meters|owners|readings)\b/);
    expect(syn.items.find((x: any) => x.key === 'commissioning').detail).toBe('commissioned 2 Aug 2023');
    expect(syn.items.find((x: any) => x.key === 'first_data').detail).toMatch(/^\d{1,3}(,\d{3})+ readings, of which \d{1,3}(,\d{3})+ synthetic$/);
  });

  it('is tenant-isolated (cross-tenant negative)', async () => {
    expect((await h.req('GET', '/v1/energy/sites/esite_harbour_cold/onboarding', { as: U.host })).status).toBe(404);
    expect((await h.req('GET', '/v1/energy/sites/esite_coral_resort/onboarding', { as: U.harbour })).status).toBe(404);
    expect((await h.req('GET', '/v1/energy/sites/esite_harbour_cold/onboarding')).status).toBe(401);
  });
});

describe('vendor connection backfill and outage recovery', () => {
  const KEY = 'test-solaredge-key-not-real';
  const windows: string[] = [];
  /** SolarEdge-shaped response; empty (all null) when `empty` is set. */
  const fake = (empty = false) => (async (input: URL | string | Request) => {
    const u = new URL(String(input));
    windows.push(`${u.searchParams.get('startDate')}..${u.searchParams.get('endDate')}`);
    const start = new Date(`${u.searchParams.get('startDate')}T00:00:00-04:00`).getTime();
    const end = new Date(`${u.searchParams.get('endDate')}T23:45:00-04:00`).getTime();
    const values = [];
    for (let t = start; t <= Math.min(end, h.deps.now().getTime()); t += 900_000) {
      const l = new Date(t - 4 * 3_600_000);
      values.push({ date: `${l.toISOString().slice(0, 10)} ${l.toISOString().slice(11, 19)}`, value: empty ? null : 1000 });
    }
    return new Response(JSON.stringify({ energy: { timeUnit: 'QUARTER_OF_AN_HOUR', unit: 'Wh', values } }), { status: 200, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
  let id = '';

  it('a backfill walks forward one vendor window per poll from the chosen date to the present, without gaps', async () => {
    const c = await h.req('POST', '/v1/energy/connections', { as: U.energyMgr, body: { energySiteId: 'esite_harbour_cold', adapter: 'solaredge.monitoring', sourceRef: '4455667', secretRef: 'env://SOLAREDGE_KEY_PILOT' } });
    expect(c.status).toBe(201);
    id = c.json.id;
    await h.req('POST', `/v1/energy/connections/${id}/enable`, { as: U.energyMgr, body: { enabled: true, reason: 'Read-only pilot test authorised' } });
    const from = new Date(h.deps.now().getTime() - 70 * 86_400_000).toISOString().slice(0, 10);
    const b = await h.req('POST', `/v1/energy/connections/${id}/backfill`, { as: U.energyMgr, body: { from, reason: 'Load history for the pilot report' } });
    expect(b.status).toBe(200);
    expect(b.json.backfill).toMatchObject({ from, windows: 3 }); // 70 days in 28-day windows
    const env = { SOLAREDGE_KEY_PILOT: KEY };
    for (let i = 0; i < 4; i++) await pollConnections(h.deps, { fetchImpl: fake(), env, force: id });
    const starts = windows.map((w) => w.slice(0, 10));
    expect(starts[0]).toBe(new Date(new Date(`${from}T04:00:00Z`).getTime() - 3_600_000 - 4 * 3_600_000).toISOString().slice(0, 10)); // 1 h overlap before local midnight
    // Each window starts where the previous ended (1-hour overlap): no day is skipped.
    for (let i = 1; i < 3; i++) expect(windows[i]!.slice(0, 10) <= windows[i - 1]!.slice(12)).toBe(true);
    const conn = (await h.req('GET', '/v1/energy/connections?energySiteId=esite_harbour_cold', { as: U.energyMgr })).json.data.find((x: any) => x.id === id);
    expect(new Date(conn.dataThrough).getTime()).toBeGreaterThan(h.deps.now().getTime() - 2 * 86_400_000); // caught up
  });

  it('an empty past window (outage) does not stall the walk; its intervals stay missing, never zero', async () => {
    const from = new Date(h.deps.now().getTime() - 40 * 86_400_000).toISOString().slice(0, 10);
    await h.req('POST', `/v1/energy/connections/${id}/backfill`, { as: U.energyMgr, body: { from, reason: 'Re-check outage period' } });
    windows.length = 0;
    await pollConnections(h.deps, { fetchImpl: fake(true), env: { SOLAREDGE_KEY_PILOT: KEY }, force: id });
    const after = (await h.req('GET', '/v1/energy/connections?energySiteId=esite_harbour_cold', { as: U.energyMgr })).json.data.find((x: any) => x.id === id);
    expect(new Date(after.dataThrough).getTime()).toBeGreaterThan(new Date(`${from}T00:00:00Z`).getTime() + 20 * 86_400_000); // advanced past the empty window
    const zero = await sys(`SELECT count(*)::int n FROM energy_intervals WHERE energy_site_id='esite_harbour_cold' AND provider='solaredge.monitoring' AND generation_kwh = 0`);
    expect(zero[0].n).toBe(0);
  });

  it('backfill needs energy.write on the site, a past date within 3 years (cross-tenant negative)', async () => {
    const body = { from: '2026-01-01', reason: 'attempt' };
    expect((await h.req('POST', `/v1/energy/connections/${id}/backfill`, { as: U.host, body })).status).toBe(404);
    expect((await h.req('POST', `/v1/energy/connections/${id}/backfill`, { as: U.harbour, body })).status).toBe(403);
    expect((await h.req('POST', `/v1/energy/connections/${id}/backfill`, { as: U.energyMgr, body: { from: '2030-01-01', reason: 'future' } })).status).toBe(400);
    expect((await h.req('POST', `/v1/energy/connections/${id}/backfill`, { as: U.energyMgr, body: { from: '2020-01-01', reason: 'too old' } })).status).toBe(400);
  });
});
