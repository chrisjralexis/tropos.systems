// C.10.8A: values that pass the checks of an endpoint and that the database cannot take. Found by sending damaged copies of every request of this suite:
// 29 endpoints answered "internal error" (500) to a mistake that the person could have corrected. Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { refusedByDatabase } from '../src/http/errors';

let h: Awaited<ReturnType<typeof harness>>;
const reported: unknown[] = [];
beforeAll(async () => { h = await harness(); const capture = h.deps.errors.capture; h.deps.errors.capture = (e, ...rest) => { reported.push(e); return capture(e, ...rest); }; });
afterAll(async () => { await h.close(); });
const count = async (table: string) => Number((await h.deps.db.sys((q) => q.query<{ n: string }>(`SELECT count(*) AS n FROM ${table}`))).rows[0]!.n);
const SITE = 'esite_harbour_cold';

describe('a value that cannot be stored is a mistake that can be corrected, not a failure of Tropos', () => {
  it('an empty choice from a form is no equipment and no alarm', async () => {
    const before = await count('work_orders');
    for (const link of [{ deviceId: '' }, { alarmId: '' }]) {
      const r = await h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: SITE, ...link, kind: 'corrective', title: 'SYNTHETIC look at the inverter' } });
      expect(r.status, JSON.stringify(link)).toBe(400); expect(r.json.error).toMatchObject({ code: 'bad_request', message: expect.stringMatching(/^the request refers to something that does not exist.*Nothing was stored$/) });
      expect(JSON.stringify(r.json)).not.toMatch(/work_orders|constraint|fkey/); // nothing about the tables
    }
    expect(await count('work_orders')).toBe(before);
  });
  it('a year that does not exist, a day that does not exist in an address, a capacity that rounds to nothing', async () => {
    const bad = [
      await h.req('POST', '/v1/inspections', { as: U.energyMgr, body: { energySiteId: SITE, kind: 'electrical', title: 'SYNTHETIC look at the inverter', performedOn: '0000-01-01' } }),
      await h.req('GET', '/v1/payments/reconciliation?date=2026-02-31&tenantId=ten_reap', { as: U.operator }),
      await h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { id: 'esite_c108a_tiny', tenantId: 'ten_harbour', portfolio: 'C108A', name: 'SYNTHETIC facility', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 20, acKw: 1e-9 } }),
    ];
    for (const r of bad) { expect(r.status).toBe(400); expect(r.json.error.message).toMatch(/^a date or a number in the request is outside what can be stored/); }
  });
  it('where the endpoint knows the mistake it says it better, with the same status, and nothing reaches the database (C.11E)', async () => {
    const before = [await count('work_orders'), reported.length];
    const r = await h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: SITE, kind: 'corrective', title: 'SYNTHETIC look at the inverter', dueOn: '0000-01-01' } });
    expect(r.status).toBe(400); expect(r.json.error).toMatchObject({ code: 'bad_request', message: 'check the year of the due date: 0000-01-01' });
    expect([await count('work_orders'), reported.length]).toEqual(before);
  });
  it('the error is reported all the same: an endpoint should have said it better', () => {
    expect(reported.map((e) => (e as { code?: string }).code)).toEqual(['23503', '23503', '22008', '22008', '23514']);
  });
  it('a fault of Tropos stays a fault: a missing table, a lost connection, a broken statement', () => {
    for (const code of [undefined, '42P01', '42601', '08006', '40001', '23502', '53300']) expect(refusedByDatabase(code), String(code)).toBeNull();
  });
});

describe('half of an emoji, where a page or a phone cut a text in the middle of one', () => {
  it('does not stop the record: the rest of the text is stored, in the table and in the audit log', async () => {
    const half = 'checked \u{1F600}'.slice(0, -1); // JSON writes it as \ud83d
    const r = await h.req('POST', `/v1/energy/sites/${SITE}/devices`, { as: U.energyMgr, body: { kind: 'inverter', manufacturer: half, model: 'SYNTHETIC-1', serial: 'C108A-1' } });
    expect(r.status).toBe(201);
    const row = (await h.deps.db.sys((q) => q.query<{ manufacturer: string; detail: unknown }>(`SELECT d.manufacturer, a.detail FROM energy_devices d JOIN audit_events a ON a.target_id = d.id WHERE d.serial='C108A-1'`))).rows[0]!;
    expect(row.manufacturer).toBe('checked \uFFFD'); expect(JSON.stringify(row.detail)).toContain('checked \uFFFD');
    const whole = await h.req('POST', `/v1/energy/sites/${SITE}/devices`, { as: U.energyMgr, body: { kind: 'inverter', manufacturer: 'checked \u{1F600} "\\ud83d" twice', model: 'SYNTHETIC-1', serial: 'C108A-2' } });
    expect(whole.status).toBe(201); expect((await h.deps.db.sys((q) => q.query<{ m: string }>(`SELECT manufacturer AS m FROM energy_devices WHERE serial='C108A-2'`))).rows[0]!.m).toBe('checked \u{1F600} "\\ud83d" twice'); // whole ones, and text about them, stay as they are
  });
});
