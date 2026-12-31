// Review of missing information (docs/qa/c9-calculation-verification.md §5): what is not known is not 0, not complete and not confirmed. The expected values are worked out in the
// comments, from what the sessions are, and not from what the program answers. All data is synthetic.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { normalise, parseFrame, readSamples } from '../src/integrations/charging/ocpp';
import { equipmentIn } from '../src/services/equipment';
import { buildJournal, balance, VAT_UNKNOWN } from '../src/modules/accounting';
import { systemActor } from '../src/modules/common';
import { measureUsage } from '../src/modules/saas';

const TOKEN = 'csms-test-token-0123456789abcdefghijklmnop';
let h: Awaited<ReturnType<typeof harness>>, site: any, n = 0;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const get = async (path: string, as: string) => { const r = await h.req('GET', path, { as }); expect(r.status, `${path} ${JSON.stringify(r.json).slice(0, 300)}`).toBe(200); return r.json; };
type S = { start?: number | null; stop?: number | null; from?: string | null; to: string; gross?: number | null; net?: number; user?: string | null; at?: any; state?: string };
/** One completed session. Without `gross` it has no price, and with `start` or `stop` null no reading there. */
const add = async (o: S) => {
  const id = `ses_missing_${++n}`, w = o.at ?? site, gross = o.gross ?? null;
  await sys(`INSERT INTO charging_sessions (id,tenant_id,user_id,site_id,charger_id,connector_no,state,tariff_version_id,payment_method,meter_start_wh,meter_stop_wh,requested_at,started_at,ended_at,gross_minor,net_minor,tax_minor,currency)
    VALUES ($1,$2,$3,$4,$5,1,$6,$7,'wallet',$8,$9,$10,$11,$10,$12,$13,$14,$15)`, [id, w.tenant_id, o.user ?? null, w.site_id, w.charger_id, o.state ?? 'completed', w.tariff_version_id, o.start ?? null, o.stop ?? null, o.to, o.from ?? null,
    gross, gross == null ? null : o.net ?? gross, gross == null ? null : gross - (o.net ?? gross), gross == null ? null : 'XCD']);
  return id;
};

beforeAll(async () => {
  process.env.CSMS_INGEST_TOKEN_CITRINEOS = TOKEN;
  h = await harness();
  [site] = await sys(`SELECT c.tenant_id, c.site_id, c.id AS charger_id, c.ocpp_id, t.id AS tariff_version_id FROM chargers c JOIN tariff_versions t ON t.site_id=c.site_id WHERE c.site_id='reap-grand-anse' AND t.effective_to IS NULL ORDER BY c.id LIMIT 1`);
  // March 2025, before anything in the seed. A: 10 kWh in 1 h, EC$ 18.50. B: nobody read the meter at the start, and its register stands at 5,000 kWh; no start time; EC$ 12.00. C: 2 h, no reading at the end, no price.
  await add({ start: 1000, stop: 11_000, from: '2025-03-10T14:00:00Z', to: '2025-03-10T15:00:00Z', gross: 1850, net: 1609 });
  await add({ start: null, stop: 5_000_000, to: '2025-03-10T16:00:00Z', gross: 1200, net: 1043 });
  await add({ start: 0, stop: null, from: '2025-03-10T17:00:00Z', to: '2025-03-10T19:00:00Z' });
  // April 2025: one session of which nothing is known but that it took place.
  await add({ start: null, stop: 7_000_000, to: '2025-04-10T16:00:00Z' });
});
afterAll(async () => { delete process.env.CSMS_INGEST_TOKEN_CITRINEOS; await h.close(); });

describe('a charging session without a reading of the meter', () => {
  it('has no energy: the register of the charger is not the energy of one session', async () => {
    const list = (await get('/v1/sessions?scope=tenant&before=2025-05-01T00:00:00Z', U.operator)).data as any[];
    expect(list.slice(0, 4).map((x) => x.energyKwh)).toEqual([null, null, null, 10]); // the newest first; it was 7000 and 5000
  });

  it('its receipt says that a reading is missing', async () => {
    const id = await add({ start: null, stop: 9_000_000, to: '2025-02-10T16:00:00Z', gross: 1200, net: 1043, user: 'usr_driver' });
    const r = await h.app.request(`/v1/sessions/${id}/receipt`, { headers: { authorization: `Bearer ${await h.token(U.operator)}` } }), text = await r.text();
    expect(r.status, text).toBe(200); expect(text).toContain('a meter reading is missing'); expect(text).not.toContain('9000'); expect(text).toContain('12.00');
  });
});

describe('the reports of the charging business', () => {
  it('the operator: a figure covers what is known, says how much is not, and is empty when nothing is', async () => {
    const connectors = Number((await sys(`SELECT count(*) n FROM chargers c JOIN connectors k ON k.charger_id=c.id WHERE c.site_id=$1`, [site.site_id]))[0].n);
    const march = (await get('/v1/reports/operator?from=2025-03-01&to=2025-04-01', U.operator)).sites;
    // 18.50 + 12.00 = 30.50; 16.09 + 10.43 = 26.52; 3.98. March has 31 × 24 = 744 hours, and 1 h + 2 h are known.
    expect(march).toHaveLength(1);
    expect(march[0]).toMatchObject({ sessions: 3, energyKwh: 10, missing: { energy: 2, price: 1, duration: 1 }, gross: { amountMinor: 3050 }, net: { amountMinor: 2652 }, tax: { amountMinor: 398 }, utilisation: Math.round((3 / (connectors * 744)) * 1000) / 1000 });
    const april = (await get('/v1/reports/operator?from=2025-04-01&to=2025-05-01', U.operator)).sites[0];
    expect(april).toMatchObject({ sessions: 1, energyKwh: null, gross: null, net: null, tax: null, utilisation: null, missing: { energy: 1, price: 1, duration: 1 } });
  });

  it('the days: no energy where none was read, and 0 on a day without a session', async () => {
    const other = (await sys(`SELECT c.tenant_id, c.site_id, c.id AS charger_id, t.id AS tariff_version_id FROM chargers c JOIN tariff_versions t ON t.site_id=c.site_id WHERE c.tenant_id='ten_reap' AND t.effective_to IS NULL ORDER BY c.id LIMIT 1`))[0];
    const day = async (d: string) => (await get('/v1/reports/sessions-daily?days=92', U.operator)).days.find((x: any) => x.day === d);
    const empty = (await get('/v1/reports/sessions-daily?days=92', U.operator)).days.find((x: any) => x.sessions === 0);
    expect(empty).toMatchObject({ energyKwh: 0, missingEnergy: 0, amounts: [], unpriced: 0 });
    await add({ start: null, stop: 5_000_000, to: `${empty.day}T16:00:00Z`, at: other });
    expect(await day(empty.day)).toMatchObject({ sessions: 1, energyKwh: null, missingEnergy: 1, unpriced: 1, amounts: [] });
    await add({ start: 0, stop: 4000, to: `${empty.day}T17:00:00Z`, at: other });
    expect(await day(empty.day)).toMatchObject({ sessions: 2, energyKwh: 4, missingEnergy: 1, unpriced: 2 });
  });

  it('the owner of a site: a share of an amount that nobody knows is not 0.00', async () => {
    const [a] = await sys(`SELECT a.site_id, a.host_share_bps FROM site_agreements a JOIN memberships m ON m.tenant_id=a.host_tenant_id JOIN users u ON u.id=m.user_id WHERE u.email=$1 ORDER BY 1 LIMIT 1`, [U.host]);
    const [w] = await sys(`SELECT c.tenant_id, c.site_id, c.id AS charger_id, t.id AS tariff_version_id FROM chargers c JOIN tariff_versions t ON t.site_id=c.site_id WHERE c.site_id=$1 AND t.effective_to IS NULL LIMIT 1`, [a.site_id]);
    const of = async (q: string) => (await get(`/v1/reports/host-statement?${q}`, U.host)).sites.find((s: any) => s.siteId === a.site_id);
    for (let i = 0; i < 5; i++) await add({ start: null, stop: 1_000_000, to: `2025-06-1${i}T16:00:00Z`, at: w });
    expect(await of('from=2025-06-01&to=2025-07-01')).toMatchObject({ sessions: 5, energyKwh: null, gross: null, net: null, tax: null, hostShare: null, utilisation: null, amountsComplete: false, suppressed: false, missing: { energy: 5, price: 5, duration: 5 } });
    await add({ start: 0, stop: 10_000, from: '2025-06-20T15:00:00Z', to: '2025-06-20T16:00:00Z', gross: 1150, net: 1000, at: w });
    expect(await of('from=2025-06-01&to=2025-07-01')).toMatchObject({ sessions: 6, energyKwh: 10, hostShare: { amountMinor: Math.round(1000 * Number(a.host_share_bps) / 10_000) }, amountsComplete: false });
    expect(await of('from=2025-08-01&to=2025-09-01')).toMatchObject({ sessions: 0, energyKwh: 0, gross: { amountMinor: 0 }, hostShare: { amountMinor: 0 }, amountsComplete: true }); // no session: that is a true zero
    const csv = await h.app.request('/v1/reports/host-statement?from=2025-06-01&to=2025-07-01&format=csv', { headers: { authorization: `Bearer ${await h.token(U.host)}` } }), lines = (await csv.text()).split('\r\n');
    expect(lines[0]).toMatch(/host_share,"?amounts_complete"?$|"host_share","amounts_complete"$/); expect(lines.find((l) => l.includes(a.site_id))).toMatch(/"?no"?$/);
  });

  it('the country: energy, emissions and load of sessions that nobody measured are not 0', async () => {
    const period = 'from=2025-07-01&to=2025-08-01';
    for (let i = 0; i < 6; i++) await add({ start: null, stop: 3_000_000, from: `2025-07-1${i}T15:00:00Z`, to: `2025-07-1${i}T16:00:00Z` });
    const nat = await get(`/v1/reports/national?${period}`, U.ministry);
    expect(nat.utilisation).toMatchObject({ sessions: 6, energyKwh: null, energyComplete: false, source: 'unavailable' }); expect(nat.emissions).toMatchObject({ avoidedKgCo2: null, source: 'unavailable', factorStatus: 'verify' });
    expect(nat.byParish.filter((x: any) => x.sessions).every((x: any) => x.energyKwh === null)).toBe(true); expect(nat.loadProfile.hours.every((x: any) => x.avgKw === null)).toBe(true);
    const em = await get(`/v1/reports/emissions?${period}`, U.ministry), row = (r: any, k: string) => r.rows.find((x: any) => x.key === k);
    for (const k of ['energy', 'avoided', 'km', 'litres']) expect(row(em, k), k).toMatchObject({ value: null, source: 'unavailable' });
    expect(em.energyComplete).toBe(false);
    expect(await get(`/v1/reports/grid?${period}`, U.ministry)).toMatchObject({ sessions: null, suppressed: true, chargingProfileKw: null });
    // One more, with 40 kWh. 40 × 6.1 = 244 km; 244 × 8.1 / 100 = 19.764 l; × 2.31 = 45.65 kg; less 40 × 0.634 = 25.36 kg: 20.29 kg.
    await add({ start: 0, stop: 40_000, from: '2025-07-20T15:00:00Z', to: '2025-07-20T17:00:00Z' });
    const again = await get(`/v1/reports/national?${period}`, U.ministry);
    expect(again.utilisation).toMatchObject({ sessions: 7, energyKwh: 40, energyComplete: false }); expect(again.utilisation.energyNote).toMatch(/not in the figures/); expect(again.emissions).toMatchObject({ avoidedKgCo2: 20, source: 'estimated' });
    const part = await get(`/v1/reports/emissions?${period}`, U.ministry); expect(row(part, 'energy')).toMatchObject({ value: 0.04 }); expect(row(part, 'energy').basis).toMatch(/not in this figure/);
  });

  it('a charger: 30 days with sessions and without readings are not 0 kWh', async () => {
    const [w] = await sys(`SELECT c.tenant_id, c.site_id, c.id AS charger_id, t.id AS tariff_version_id FROM chargers c JOIN tariff_versions t ON t.site_id=c.site_id WHERE c.tenant_id='ten_reap' AND t.effective_to IS NULL
      AND NOT EXISTS (SELECT 1 FROM charging_sessions s WHERE s.charger_id=c.id AND s.ended_at > '2026-10-01') AND EXISTS (SELECT 1 FROM connectors k WHERE k.charger_id=c.id AND k.connector_no=1) ORDER BY c.id LIMIT 1`);
    const it = async () => (await get('/v1/chargers', U.operator)).data.find((c: any) => c.id === w.charger_id);
    expect(await it()).toMatchObject({ energyKwh30d: 0, utilisation30d: 0, sessionsMissingEnergy30d: 0 });
    await add({ start: null, stop: 5_000_000, to: '2026-11-15T16:00:00Z', at: w });
    expect(await it()).toMatchObject({ energyKwh30d: null, utilisation30d: null, sessionsMissingEnergy30d: 1 });
  });

  it('the spending of a driver: counted, not free and not unpaid', async () => {
    const r = async () => (await get('/v1/me/spending?period=2024-05', 'driver5@example.invalid')), [{ id }] = await sys(`SELECT id FROM users WHERE email='driver5@example.invalid'`);
    expect((await r()).currencies).toEqual([]);
    await add({ start: null, stop: 5_000_000, to: '2024-05-10T16:00:00Z', user: id });
    expect((await r()).currencies).toEqual([expect.objectContaining({ personal: expect.objectContaining({ sessions: 1, energyKwh: null, sessionsMissingEnergy: 1, unpricedSessions: 1, unpaidSessions: 0, unpaidMinor: 0 }) })]);
  });

  it('usage that goes into an invoice: no 0 kWh for a day that nobody measured', async () => {
    const alerts: string[] = [], alert = h.deps.alerts.alert.bind(h.deps.alerts); h.deps.alerts.alert = ((k: string, ...rest: [string]) => { alerts.push(k); return alert(k, ...rest); }) as typeof alert;
    const [t] = await sys(`SELECT t.id FROM tenants t WHERE t.kind='cpo' AND t.id <> 'ten_reap' ORDER BY 1 LIMIT 1`), [w] = await sys(`SELECT c.tenant_id, c.site_id, c.id AS charger_id, v.id AS tariff_version_id FROM chargers c JOIN tariff_versions v ON v.site_id=c.site_id WHERE c.tenant_id=$1 LIMIT 1`, [t.id]);
    await sys(`UPDATE charging_sessions SET ended_at = ended_at - interval '200 days' WHERE tenant_id=$1 AND ended_at BETWEEN '2026-11-10T04:00:00Z' AND '2026-11-11T04:00:00Z'`, [t.id]);
    await add({ start: null, stop: 5_000_000, to: '2026-11-10T16:00:00Z', at: w });
    try { await measureUsage(h.deps); } finally { h.deps.alerts.alert = alert; }
    expect(await sys(`SELECT unit, quantity::float8 q FROM usage_snapshots WHERE tenant_id=$1 AND day='2026-11-10' AND unit IN ('session','energy_kwh')`, [t.id])).toEqual([{ unit: 'session', q: 1 }]);
    expect(alerts).toContain(`saas.usage_unmetered.${t.id}.2026-11-10`);
  });

  it('the journal: revenue whose VAT was never recorded says so, and the journal still balances', async () => {
    const id = await add({ start: 0, stop: 1000, to: '2025-05-05T15:00:00Z' });
    await sys(`INSERT INTO payments (id,tenant_id,session_id,provider,amount_minor,currency,status,receipt_number,created_at) VALUES ('pay_missing_1',$1,$2,'wallet',1150,'XCD','captured','SYNTH-NO-VAT','2025-05-05T15:00:00Z')`, [site.tenant_id, id]);
    const lines = await buildJournal(h.deps, { tenantIds: [site.tenant_id], userId: null }, site.tenant_id, new Date('2025-05-01T04:00:00Z'), new Date('2025-06-01T04:00:00Z'));
    expect(lines.map((l) => [l.account, l.debitMinor, l.creditMinor, l.memo.endsWith(VAT_UNKNOWN)])).toEqual([['2100', 1150, 0, true], ['4000', 0, 1150, true]]);
    expect(balance(lines).balanced).toBe(true);
  });
});

describe('what a charger reports', () => {
  const call = (action: string, payload: unknown, id = `miss${++n}`, origin = 'cs', kind = 2) => h.req('POST', `/v1/csms/citrineos/frames/${TOKEN}`, { body: { ocppConnectionName: site.ocpp_id, event: 'message', origin, message: JSON.stringify(kind === 2 ? [2, id, action, payload] : [3, id, payload]) } });
  const at = (min: number) => new Date(h.deps.now().getTime() + min * 60_000).toISOString();
  const session = async (id: string) => (await sys(`SELECT s.*, x.reconciliation, x.reconciliation_note, x.meter_stop_wh AS tx_stop, (SELECT count(*)::int FROM payments p WHERE p.session_id=s.id) AS payments FROM charging_sessions s LEFT JOIN csms_transactions x ON x.session_id=s.id WHERE s.id=$1`, [id]))[0];
  const begin = async (meterStart: unknown, tx: number) => {
    await sys(`UPDATE connectors SET status='available' WHERE charger_id=$1`, [site.charger_id]);
    const r = await h.req('POST', '/v1/sessions', { as: U.driver, body: { siteId: site.site_id, connectorNo: 1, vehicleId: 'veh_kona', idempotencyKey: `missing-${tx}` } }); expect(r.status, JSON.stringify(r.json)).toBe(201);
    const s = await session(r.json.id); await call('StartTransaction', { connectorId: 1, idTag: s.ocpp_id_tag, ...(meterStart === undefined ? {} : { meterStart }), timestamp: at(1) }, `st-${tx}`); await call('', { transactionId: tx, idTagInfo: { status: 'Accepted' } }, `st-${tx}`, 'csms', 3);
    return r.json.id as string;
  };

  it('an empty reading is no reading, and not 0', () => {
    const start = (meterStart: unknown) => (normalise('1.6', parseFrame(JSON.stringify([2, 'a', 'StartTransaction', { connectorId: 1, meterStart, timestamp: 't' }]))!)[0] as any).meterStartWh;
    expect([null, '', ' ', undefined, 'x', true, [], 0, '1500', 1500.4].map(start)).toEqual([null, null, null, null, null, null, null, 0, 1500, 1500]);
    const stop = (meterStop: unknown) => (normalise('1.6', parseFrame(JSON.stringify([2, 'a', 'StopTransaction', { transactionId: 1, meterStop, timestamp: 't' }]))!)[0] as any).meterStopWh;
    expect([null, '', 0, 9000].map(stop)).toEqual([null, null, 0, 9000]);
    expect(readSamples([{ timestamp: 't', sampledValue: [{ value: '', unit: 'kWh' }, { value: null as never, measurand: 'Power.Active.Import' }] }])).toMatchObject({ energyWh: null, powerW: null });
  });

  it('no reading at the start: the 5,000 kWh of the register are not billed; a person decides', async () => {
    const id = await begin(null, 7101);
    await call('StopTransaction', { transactionId: 7101, meterStop: 5_000_000, timestamp: at(30) });
    const s = await session(id);
    expect(s).toMatchObject({ state: 'interrupted', gross_minor: null, payments: 0, meter_start_wh: null, reconciliation: 'energy_mismatch' }); expect(s.reconciliation_note).toMatch(/without a meter reading at the start: the energy is not known/);
    expect(await get(`/v1/sessions/${id}`, U.driver)).toMatchObject({ price: null, energyKwh: { value: null } });
  });

  it('no reading after the start: not completed with 0 kWh', async () => {
    const id = await begin(2000, 7102); await call('StopTransaction', { transactionId: 7102, meterStop: null, timestamp: at(60) });
    expect(await session(id)).toMatchObject({ state: 'interrupted', gross_minor: null, payments: 0, tx_stop: null, reconciliation: 'energy_mismatch' });
  });

  it('a reading below the one at the start: not completed with 0 kWh', async () => {
    const id = await begin(2000, 7103); await call('StopTransaction', { transactionId: 7103, meterStop: 1500, timestamp: at(90) });
    expect(await session(id)).toMatchObject({ state: 'interrupted', gross_minor: null, payments: 0, tx_stop: null, reconciliation: 'energy_mismatch', reconciliation_note: expect.stringMatching(/\(1500 Wh\) below/) });
  });

  it('without a final reading the last one counts; a true zero is still a completed session', async () => {
    const id = await begin(2000, 7104); await call('MeterValues', { connectorId: 1, transactionId: 7104, meterValue: [{ timestamp: at(100), sampledValue: [{ value: '6000', unit: 'Wh' }] }] }); await call('StopTransaction', { transactionId: 7104, meterStop: null, timestamp: at(120) });
    const s = await session(id); expect(s).toMatchObject({ state: 'completed', payments: 1 }); expect(Number(s.meter_stop_wh) - Number(s.meter_start_wh)).toBe(4000);
    const none = await begin(6000, 7105); await call('StopTransaction', { transactionId: 7105, meterStop: 6000, timestamp: at(150) }); expect(await session(none)).toMatchObject({ state: 'completed' });
  });

  it('a session that was about to be priced without its first reading is held, on every door, and nothing is captured', async () => {
    for (const method of ['wallet', 'card_sandbox', 'fleet_account']) {
      const id = await add({ start: null, stop: 5_000_000, to: at(0), state: 'finishing', user: 'usr_driver' }); await sys(`UPDATE charging_sessions SET payment_method=$2 WHERE id=$1`, [id, method]);
      const [row] = await sys('SELECT * FROM charging_sessions WHERE id=$1', [id]), wallet = await sys(`SELECT balance_minor FROM wallets WHERE user_id='usr_driver'`);
      await h.svc.finalise(row, systemActor('missing-data-test'));
      expect(await session(id), method).toMatchObject({ state: 'interrupted', gross_minor: null, payments: 0, failure_reason: expect.stringMatching(/energy is not known/) }); expect(await sys(`SELECT balance_minor FROM wallets WHERE user_id='usr_driver'`)).toEqual(wallet);
    }
  });
});

describe('Energy', () => {
  const SITE = 'esite_coral_resort';
  it('the energy of the chargers does not depend on whether the facility was read', async () => {
    const [w] = await sys(`SELECT c.tenant_id, c.site_id, c.id AS charger_id, t.id AS tariff_version_id FROM sites s JOIN chargers c ON c.site_id=s.id JOIN tariff_versions t ON t.site_id=s.id WHERE s.energy_site_id=$1 AND t.effective_to IS NULL LIMIT 1`, [SITE]);
    const ask = async () => get(`/v1/energy/sites/${SITE}/ev-balance?from=2025-09-01&to=2025-10-01`, U.host);
    for (let i = 0; i < 5; i++) await add({ start: 0, stop: 8000, from: `2025-09-1${i}T15:00:00Z`, to: `2025-09-1${i}T16:00:00Z`, at: w });
    // Five sessions of 8 kWh are 40 kWh, and there is no reading of the facility in that month. It said 0 kWh, "measured".
    expect(await ask()).toMatchObject({ evChargingKwh: { value: 40, source: 'measured', sessions: 5 }, evFromSolarSurplusKwh: { value: null }, solarShareOfEv: { value: null }, advisory: null });
    await add({ start: null, stop: 5_000_000, from: '2025-09-20T15:00:00Z', to: '2025-09-20T16:00:00Z', at: w });
    const r = await ask(); expect(r.evChargingKwh).toMatchObject({ value: 40, sessions: 6 }); expect(r.evChargingKwh.note).toMatch(/^1 of 6 sessions have no meter reading/);
  });

  it('a gap in the readings of the facility is a gap; what was charged after its newest reading is not', async () => {
    const [w] = await sys(`SELECT c.tenant_id, c.site_id, c.id AS charger_id, t.id AS tariff_version_id FROM sites s JOIN chargers c ON c.site_id=s.id JOIN tariff_versions t ON t.site_id=s.id WHERE s.energy_site_id=$1 AND t.effective_to IS NULL LIMIT 1`, [SITE]);
    // The site was in service in May. Five sessions of 4 kWh from 14:00 to 15:00, each beside four readings of 3 kWh generated and 1 used: 2 left over, 1 taken, in every quarter hour. All of the charging is from the sun.
    for (let i = 0; i < 5; i++) { await add({ start: 0, stop: 4000, from: `2026-05-0${i + 1}T14:00:00Z`, to: `2026-05-0${i + 1}T15:00:00Z`, at: w });
      await sys(`INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, generation_kwh, consumption_kwh, source, quality, provider) SELECT tenant_id, id, t, 3, 1, 'reported', 'good', 'csv_import' FROM energy_sites, generate_series($2::timestamptz, $2::timestamptz + interval '45 min', '15 min') t WHERE id=$1`, [SITE, `2026-05-0${i + 1}T14:00:00Z`]); }
    const ask = () => get(`/v1/energy/sites/${SITE}/ev-balance?from=2026-05-01&to=2026-05-20`, U.host); expect(await ask()).toMatchObject({ evChargingKwh: { value: 20 }, evFromSolarSurplusKwh: { value: 20 }, solarShareOfEv: { value: 1 } });
    await add({ start: 0, stop: 40_000, from: '2026-05-10T14:00:00Z', to: '2026-05-10T15:00:00Z', at: w }); expect(await ask()).toMatchObject({ evChargingKwh: { value: 60 }, solarShareOfEv: { value: 1 } }); // after the newest reading
    await sys(`DELETE FROM energy_intervals WHERE energy_site_id=$1 AND interval_start BETWEEN '2026-05-03T00:00Z' AND '2026-05-03T23:00Z'`, [SITE]); expect(await ask()).toMatchObject({ evChargingKwh: { value: 60 }, solarShareOfEv: { value: null } }); // 4 of 20 kWh cannot be compared
  });

  it('a battery whose capacity nobody recorded is not a battery of 0 kWh', () => {
    const day = { from: new Date('2026-11-01T04:00:00Z'), to: new Date('2026-11-02T04:00:00Z'), days: 1 };
    expect(equipmentIn([{ id: 'a', kind: 'battery', capacity_kwh: '10.00' }, { id: 'b', kind: 'battery', capacity_kwh: null }], day, 'America/Grenada').map((d) => d.capacityKwh)).toEqual([10, null]);
  });

  it('a depot with a vehicle that charges with an unknown power has no known load and no known room', async () => {
    const [d] = await sys(`SELECT d.* FROM depots d JOIN memberships m ON m.tenant_id=d.tenant_id JOIN users u ON u.id=m.user_id WHERE u.email=$1 AND EXISTS (SELECT 1 FROM vehicles v WHERE v.depot=d.name AND v.tenant_id=d.tenant_id) ORDER BY d.id LIMIT 1`, [U.fleetMgr]); if (!d) throw new Error('the seed has no depot with a vehicle');
    await sys(`UPDATE depots SET site_id=coalesce(site_id,$2) WHERE id=$1`, [d.id, site.site_id]); d.site_id ??= site.site_id;
    const [v] = await sys(`SELECT id FROM vehicles WHERE depot=$1 AND tenant_id=$2 ORDER BY id LIMIT 1`, [d.name, d.tenant_id]), [w] = await sys(`SELECT c.tenant_id, c.site_id, c.id AS charger_id, t.id AS tariff_version_id FROM chargers c JOIN tariff_versions t ON t.site_id=c.site_id WHERE c.site_id=$1 LIMIT 1`, [d.site_id]);
    await sys(`UPDATE depots SET capacity_kw=100 WHERE id=$1`, [d.id]); await sys(`UPDATE charging_sessions SET state='interrupted' WHERE state IN ('requested','authorising','handshake','charging','suspended','finishing')`);
    const id = await add({ start: 0, to: '2026-11-20T15:00:00Z', state: 'charging', at: w }); await sys(`UPDATE charging_sessions SET vehicle_id=$2, driver_tenant_id=$3, ended_at=NULL WHERE id=$1`, [id, v.id, d.tenant_id]);
    const it = async () => (await get('/v1/fleet/depots', U.fleetMgr)).data.find((x: any) => x.id === d.id);
    const r = await it(); expect(r).toMatchObject({ chargingNow: 1, loadKw: null, headroomKw: null }); expect(r.loadNote).toMatch(/power of 1 vehicle here is not reported/);
    await sys(`UPDATE charging_sessions SET last_power_w=22000 WHERE id=$1`, [id]); expect(await it()).toMatchObject({ loadKw: 22, headroomKw: 78, loadNote: null });
  });
});
