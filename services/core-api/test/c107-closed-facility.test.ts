// C.10.7: closing a facility, or replacing equipment, does not rewrite what was true before. Found by using the closing of C.10.6 on
// dates, periods and writers its own tests had not tried. Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { COMMISSIONING_ITEMS } from '../src/modules/energy-commissioning';

let h: Awaited<ReturnType<typeof harness>>;
const SITE = 'esite_harbour_cold', LAST = '2026-11-20', DAY = 86_400_000;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const post = (as: string, path: string, body: unknown = {}) => h.req('POST', path, { as, body });
const get = async (as: string, path: string) => (await h.req('GET', path, { as })).json;
const portfolio = (from: string, to: string) => get(U.energyMgr, `/v1/energy/sites?from=${from}&to=${to}`);
const kpi = async (from: string, to: string, id: string) => (await get(U.harbour, `/v1/energy/sites/${SITE}/performance?from=${from}&to=${to}`)).kpis.find((k: any) => k.id === id);
const text = (html: string) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const report = async (from: string, to: string, format = 'html') => { const r = await h.req('GET', `/v1/energy/sites/${SITE}/report?from=${from}&to=${to}&format=${format}`, { as: U.harbour }); expect(r.status).toBe(200); return String(r.json); };
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('equipment that was replaced', () => {
  it('its outage stays in the month in which it happened, and ends with its service', async () => {
    await sys(`INSERT INTO alarms (id, tenant_id, energy_site_id, device_id, severity, message, source, raised_at) VALUES ('alm_c107','ten_harbour',$1,'edev_harbour_inv1','critical','SYNTHETIC inverter down','calculated','2026-10-31T04:00:00Z')`, [SITE]); // nobody clears it
    const october = await kpi('2026-10-25', '2026-11-05', 'inverter_availability');
    expect(october.value).toBeLessThan(90);
    const claim = (await post(U.energyMgr, '/v1/warranty-claims', { deviceId: 'edev_harbour_inv1', faultDescription: 'SYNTHETIC insulation fault' })).json.id;
    for (const status of ['submitted', 'approved']) await post(U.energyMgr, `/v1/warranty-claims/${claim}/status`, { status, note: 'SYNTHETIC step' });
    expect((await post(U.energyMgr, `/v1/warranty-claims/${claim}/status`, { status: 'replaced', note: 'SYNTHETIC exchange', replacement: { manufacturer: 'SYNTHETIC', model: 'INV-2', serial: 'SYN-C107' } })).status).toBeLessThan(300);
    expect((await kpi('2026-10-25', '2026-11-05', 'inverter_availability')).value).toBe(october.value); // was 100 % once the device was gone
    // The month of the exchange: three positions all the time, and the fault ends when the old device leaves (20 November).
    const inverters = Number((await sys(`SELECT count(*) AS n FROM energy_devices WHERE energy_site_id=$1 AND kind='inverter' AND decommissioned_on IS NULL`, [SITE]))[0].n);
    const whole = await kpi('2026-11-16', '2026-11-21', 'inverter_availability');
    if (whole.value != null) expect(whole.value).toBeCloseTo(100 * (1 - 4 / (5 * inverters)), 0); // 4 of 5 days, one of its inverters
  });
});

describe('a facility that was closed', () => {
  let before: any, month: any;
  beforeAll(async () => {
    await sys(`UPDATE work_orders SET state='cancelled' WHERE energy_site_id=$1 AND state NOT IN ('done','cancelled')`, [SITE]);
    await sys('UPDATE maintenance_plans SET active=false WHERE energy_site_id=$1', [SITE]);
    before = await portfolio('2026-10-25', '2026-11-10'); month = await portfolio('2026-11-01', '2026-11-20');
    await sys(`INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, source, quality, provider) VALUES ('ten_harbour',$1,'2026-11-21T16:00:00Z','reported','missing','x')`, [SITE]);
    // A correction that nobody has decided is open work as well.
    const c = await post(U.energyMgr, `/v1/energy/sites/${SITE}/commissioning-corrections`, { reason: 'SYNTHETIC: the date in the file is another one.' }); expect(c.status, JSON.stringify(c.json)).toBe(201);
    const ask = () => post(U.energyMgr, `/v1/energy/sites/${SITE}/closures`, { kind: 'close', closedOn: LAST, reason: 'SYNTHETIC: the array was taken down for good.' });
    const refused = await ask(); expect(refused.status).toBe(409); expect(refused.json.error.message).toMatch(/corrections without a decision \(1\)/);
    expect((await post(U.harbour, `/v1/energy/commissioning-corrections/${c.json.id}/decision`, { decision: 'rejected', note: 'SYNTHETIC: the date is right.' })).status).toBe(200);
    const k = await ask(); expect(k.status, JSON.stringify(k.json)).toBe(201);
    expect((await post(U.harbour, `/v1/energy/closures/${k.json.id}/decision`, { decision: 'applied' })).status).toBe(200);
    h.advance(15 * DAY); // 5 December
  });

  it('stays in every total of a time in which it was in service, and counts as operating then', async () => {
    const after = await portfolio('2026-10-25', '2026-11-10');
    expect(after.portfolio).toMatchObject({ generationKwh: before.portfolio.generationKwh, avoidedKgCo2: before.portfolio.avoidedKgCo2, sites: before.portfolio.sites, dcKwp: before.portfolio.dcKwp, closedSites: 0, closedInPeriod: 0 });
    expect(after.data.find((s: any) => s.id === SITE).lifecycle).toBe('operating');
  });
  it('a period that it left half-way keeps what it generated, but no capacity; a later one knows nothing of it', async () => {
    const half = await portfolio('2026-11-01', '2026-11-25'), was = month.data.find((s: any) => s.id === SITE);
    expect(half.portfolio).toMatchObject({ sites: month.portfolio.sites - 1, closedSites: 1, closedInPeriod: 1 });
    expect(half.portfolio.generationKwh).toBeGreaterThan(was.generationKwh);
    const later = await portfolio('2026-11-22', '2026-12-01');
    expect(later.portfolio).toMatchObject({ closedSites: 1, closedInPeriod: 0 });
    expect(later.data.find((s: any) => s.id === SITE)).toMatchObject({ lifecycle: 'closed', dataCompleteness: null });
  });
  it('is complete when every reading until its last day arrived; nothing is missing after that', async () => {
    const s = await get(U.harbour, `/v1/energy/sites/${SITE}?from=2026-11-10&to=2026-11-30`);
    expect(s.dataCompleteness).toBeGreaterThan(0.94); // it stops at 11:00 on the last day; the 9 days after it are not asked for
    const c = await kpi('2026-11-10', '2026-11-30', 'data_completeness'); expect(c.value).toBeGreaterThan(94);
    const perf = await get(U.harbour, `/v1/energy/sites/${SITE}/performance?from=2026-11-10&to=2026-11-30`);
    expect(perf).toMatchObject({ lifecycle: 'closed', period: { days: 20, inServiceDays: 11 } });
    expect(perf.recommendations.map((r: any) => r.title)).not.toContain('Restore data completeness');
  });
  it('its last report says when it closed and what the shares are of; a report about earlier months does not change', async () => {
    const html = text(await report('2026-11-10', '2026-11-30'));
    expect(html).toContain('closed after 20 Nov 2026'); expect(html).toContain('In service on 11 of the 20 days of this period.');
    expect(html).not.toMatch(/Restore data completeness|days had no data|9 had no data/);
    const csv = await report('2026-11-10', '2026-11-30', 'csv'); expect(csv).toMatch(/closed_after,2026-11-20/); expect(csv).not.toMatch(/2026-11-2[2-9],/);
    const october = text(await report('2026-10-25', '2026-11-05')); expect(october).not.toMatch(/closed after|In service on/);
    const never = text(await report('2026-11-23', '2026-11-30')); expect(never).toContain('before this period began');
    const r = await post(U.energyMgr, `/v1/energy/sites/${SITE}/reports`, { kind: 'performance', from: '2026-11-22', to: '2026-11-30' });
    expect([r.status, r.json.error?.message]).toEqual([422, expect.stringMatching(/closed after 2026-11-20/)]);
  });
  it('the facts behind its figures cannot be changed any more, by nobody; its name can', async () => {
    const closed = expect.stringMatching(/closed on 2026-11-20/), items = COMMISSIONING_ITEMS.map((i) => ({ key: i.key, result: 'pass' }));
    for (const [path, body] of [[`/v1/energy/sites/${SITE}/update`, { dcKwp: 999 }], [`/v1/energy/sites/${SITE}/update`, { importTariffMinorPerKwh: 1 }], [`/v1/energy/sites/${SITE}/commissioning`, { items }],
      [`/v1/energy/sites/${SITE}/commissioning-corrections`, { reason: 'SYNTHETIC a correction after the closing' }]] as const) {
      const r = await post(U.energyMgr, path, body); expect([path, r.status, r.json?.error?.message]).toEqual([path, 409, closed]);
    }
    expect((await post(U.energyMgr, `/v1/energy/sites/${SITE}/update`, { name: 'SYNTHETIC cold store (closed)' })).status).toBe(200);
    await expect(sys('UPDATE energy_sites SET timezone=$2 WHERE id=$1', [SITE, 'UTC'])).rejects.toThrow(/kept as they were/);
    await sys(`INSERT INTO integration_connections (id, tenant_id, adapter, scope_ref, status, energy_site_id, mode, enabled, poll_interval_s, poll_state, created_at) VALUES ('con_c107','ten_harbour','huawei.fusionsolar','SYNTHETIC','pending_authorisation',$1,'live_readonly',false,900,'disabled',$2)`, [SITE, h.deps.now().toISOString()]);
    await expect(sys(`UPDATE integration_connections SET enabled=true WHERE id='con_c107'`)).rejects.toThrow(/closed on/);
  });
  it('a reading after the last day is refused also where a row "missing" already stands', async () => {
    const put = sys(`INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, generation_kwh, source, quality, provider) VALUES ('ten_harbour',$1,'2026-11-21T16:00:00Z',55,'reported','good','x')
      ON CONFLICT (energy_site_id, interval_start) DO UPDATE SET generation_kwh=EXCLUDED.generation_kwh, quality=EXCLUDED.quality`, [SITE]);
    await expect(put).rejects.toThrow(/after that day are not accepted/);
  });
  it('an AI answer about it says that it was not in service on all of the days', async () => {
    const r = await post(U.harbour, `/v1/energy/sites/${SITE}/copilot`, { question: 'How did this site perform over the last 30 days?' });
    expect(r.json.cautions.map((c: any) => c.text).join(' ')).toMatch(/in service on 1\d of these 30 days and was closed after 2026-11-20/);
  });
});

describe('the first month of a facility', () => {
  it('days before its commissioning are not missing data', async () => {
    const id = 'esite_coral_resort';
    const [was] = await sys('SELECT commissioned_on::text AS d FROM energy_sites WHERE id=$1', [id]);
    expect(was.d < '2026-11-01').toBe(true);
    const { serviceWindow } = await import('@tropos/shared');
    const at = (d: string) => new Date(`${d}T04:00:00Z`); // midnight in Grenada
    expect(serviceWindow(at('2026-11-01'), at('2026-12-01'), 'America/Grenada', '2026-11-16', null)).toMatchObject({ from: at('2026-11-16'), days: 15 });
    expect(serviceWindow(at('2026-11-01'), at('2026-12-01'), 'America/Grenada', null, '2026-10-15').days).toBe(0);
    expect(serviceWindow(at('2026-12-01'), at('2027-01-01'), 'America/Grenada', '2023-01-01', '2026-12-31').days).toBe(31); // the last day of a year is a whole day
    expect(serviceWindow(at('2027-01-01'), at('2027-02-01'), 'America/Grenada', '2023-01-01', '2026-12-31').days).toBe(0);
  });
});
