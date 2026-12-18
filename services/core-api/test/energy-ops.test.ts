import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { generateMaintenance, runScheduledReports } from '../src/modules/maintenance';
import { validateUpload } from '../src/storage/objects';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const PDF = new TextEncoder().encode('%PDF-1.4\n% Tropos test commissioning report\n');
const upload = (as: string, q: string, bytes: Uint8Array, type: string, name: string) => h.token(as).then((t) => h.deps && fetchApp(`/v1/documents/upload?${q}`, { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': type, 'x-filename': encodeURIComponent(name) }, body: bytes }));
let fetchApp: (path: string, init: RequestInit) => Promise<Response>;
beforeAll(async () => {
  const { createApp } = await import('../src/http/app');
  const app = createApp(h.deps, h.svc);
  fetchApp = async (path, init) => app.request(path, init);
});

describe('secure document upload and download', () => {
  it('stores a validated file (server-side SHA-256), lists it and serves it as a sandboxed attachment', async () => {
    const r = await upload(U.energyMgr, 'ownerType=energy_site&ownerId=esite_harbour_cold&kind=commissioning_report', PDF, 'application/pdf', 'commissioning.pdf');
    expect(r.status).toBe(201);
    const doc = (await r.json()) as any;
    expect(doc.state).toBe('stored');
    expect(doc.sha256).toMatch(/^[a-f0-9]{64}$/);
    const list = await h.req('GET', '/v1/documents?ownerType=energy_site&ownerId=esite_harbour_cold', { as: U.harbour });
    expect(list.json.data.some((d: any) => d.id === doc.id)).toBe(true);
    const dl = await fetchApp(`/v1/documents/${doc.id}/content`, { headers: { authorization: `Bearer ${await h.token(U.harbour)}` } });
    expect(dl.status).toBe(200);
    expect(dl.headers.get('content-disposition')).toMatch(/attachment/);
    expect(dl.headers.get('content-security-policy')).toMatch(/sandbox/);
    expect(new Uint8Array(await dl.arrayBuffer())).toEqual(PDF);
  });
  it('rejects mismatched content, bad names and oversize bodies; other tenants cannot read or write', async () => {
    expect((await upload(U.energyMgr, 'ownerType=energy_site&ownerId=esite_harbour_cold&kind=photo', PDF, 'image/png', 'photo.png')).status).toBe(422); // bytes are not PNG
    expect((await upload(U.energyMgr, 'ownerType=energy_site&ownerId=esite_harbour_cold&kind=photo', PNG, 'image/png', '../../etc/passwd.png')).status).toBe(422);
    expect((await upload(U.energyMgr, 'ownerType=energy_site&ownerId=esite_harbour_cold&kind=photo', PNG, 'text/html', 'x.html')).status).toBe(422);
    expect((await upload(U.harbour, 'ownerType=energy_site&ownerId=esite_harbour_cold&kind=photo', PNG, 'image/png', 'roof.png')).status).toBe(404); // client is read-only
    expect((await upload(U.host, 'ownerType=energy_site&ownerId=esite_harbour_cold&kind=photo', PNG, 'image/png', 'roof.png')).status).toBe(404); // other tenant
    const ok = await upload(U.tech, 'ownerType=energy_site&ownerId=esite_harbour_cold&kind=thermal_image', PNG, 'image/png', 'thermal 01.png');
    expect(ok.status).toBe(201);
    const doc = (await ok.json()) as any;
    expect((await fetchApp(`/v1/documents/${doc.id}/content`, { headers: { authorization: `Bearer ${await h.token(U.host)}` } })).status).toBe(404);
    expect((await h.req('GET', '/v1/documents?ownerType=bogus&ownerId=x', { as: U.energyMgr })).status).toBe(404); // was a 500
    const big = new Uint8Array(16 * 1024 * 1024); big.set(PNG);
    expect((await upload(U.energyMgr, 'ownerType=energy_site&ownerId=esite_harbour_cold&kind=photo', big, 'image/png', 'big.png')).status).toBe(422);
    expect(validateUpload('a.csv', 'text/csv', new Uint8Array([0x61, 0, 0x62]))).toMatch(/does not match/);
  });
});

describe('time resolutions and freshness', () => {
  it('serves hourly, daily, monthly and annual buckets with honest completeness, and a freshness indicator', async () => {
    for (const b of ['hour', 'day', 'month', 'year']) {
      const r = await h.req('GET', `/v1/energy/sites/esite_coral_resort?bucket=${b}&from=2026-10-01&to=2026-11-20`, { as: U.energyMgr });
      expect(r.status).toBe(200);
      expect(r.json.bucket).toBe(b);
      expect(r.json.series.length).toBeGreaterThan(0);
    }
    const y = await h.req('GET', '/v1/energy/sites/esite_coral_resort?bucket=year&from=2026-10-01&to=2026-11-20', { as: U.energyMgr });
    expect(y.json.series[0].complete).toBe(false); // a partial year is never "complete"
    expect(['live', 'stale', 'unavailable']).toContain(y.json.telemetryFreshness);
    const planned = await h.req('GET', '/v1/energy/sites/esite_reap_200kwac', { as: U.energyMgr });
    expect(planned.json.telemetryFreshness).toBe('unavailable');
    expect(planned.json.latestIntervalAt).toBeNull();
    expect((await h.req('GET', `/v1/energy/sites/esite_coral_resort?bucket=year';DROP TABLE x;--`, { as: U.energyMgr })).json.bucket).toBe('day');
  });
});

describe('maintenance', () => {
  it('plans generate work orders ahead of the due date exactly once; assignment is limited to eligible people', async () => {
    const plan = await h.req('POST', '/v1/maintenance/plans', { as: U.energyMgr, body: { energySiteId: 'esite_harbour_cold', kind: 'preventive', title: 'Quarterly inverter inspection', everyDays: 90, firstDueOn: '2026-11-24' } });
    expect(plan.status).toBe(201);
    expect((await h.req('POST', '/v1/maintenance/plans', { as: U.energyMgr, body: { energySiteId: 'esite_harbour_cold', kind: 'preventive', title: 'x x x', everyDays: 30, firstDueOn: '2026-12-01', assigneeUserId: 'usr_driver' } })).status).toBe(422);
    expect(await generateMaintenance(h.deps)).toBe(1);
    expect(await generateMaintenance(h.deps)).toBe(0);
    const wo = (await h.deps.db.sys((q) => q.query<{ id: string; due_on: unknown }>(`SELECT id, due_on FROM work_orders WHERE plan_id=$1`, [plan.json.id]))).rows;
    expect(wo).toHaveLength(1);
    const next = (await h.req('GET', '/v1/maintenance/plans?energySiteId=esite_harbour_cold', { as: U.tech })).json.data.find((p: any) => p.id === plan.json.id);
    expect(next.nextDueOn).toBe('2027-02-22');
    const who = await h.req('GET', `/v1/work-orders/${wo[0]!.id}/assignees`, { as: U.energyMgr });
    expect(who.json.data.map((a: any) => a.userId)).toContain('usr_tech');
    expect((await h.req('POST', `/v1/work-orders/${wo[0]!.id}/assign`, { as: U.energyMgr, body: { assigneeUserId: 'usr_driver' } })).status).toBe(422);
    expect((await h.req('POST', `/v1/work-orders/${wo[0]!.id}/state`, { as: U.energyMgr, body: { state: 'scheduled', assigneeUserId: 'usr_driver' } })).status).toBe(422);
    const a = await h.req('POST', `/v1/work-orders/${wo[0]!.id}/assign`, { as: U.energyMgr, body: { assigneeUserId: 'usr_tech' } });
    expect(a.status).toBe(200);
  });
  it('alarms can be acknowledged by site maintainers only; device history combines work orders, alarms and documents', async () => {
    const al = (await h.deps.db.sys((q) => q.query<{ id: string; device_id: string }>(`SELECT id, device_id FROM alarms WHERE energy_site_id='esite_harbour_cold' AND device_id IS NOT NULL LIMIT 1`))).rows[0]!;
    expect((await h.req('POST', `/v1/alarms/${al.id}/acknowledge`, { as: U.harbour })).status).toBe(404);
    expect((await h.req('POST', `/v1/alarms/${al.id}/acknowledge`, { as: U.tech })).status).toBe(200);
    const hist = await h.req('GET', `/v1/energy/devices/${al.device_id}/history`, { as: U.energyMgr });
    expect(hist.json.events.some((e: any) => e.type === 'alarm' && /acknowledged/.test(e.detail))).toBe(true);
    expect((await h.req('GET', `/v1/energy/devices/${al.device_id}/history`, { as: U.host })).status).toBe(404);
  });
  it('scheduled monthly reports prepare a draft controlled report (C.9.6.2: never published unreviewed)', async () => {
    const s = await h.req('POST', '/v1/reports/schedules', { as: U.energyMgr, body: { energySiteId: 'esite_harbour_cold', cadence: 'monthly' } });
    expect(s.status).toBe(201);
    // The customer can see the facility but cannot prepare reports (403); another organisation cannot see it (404).
    expect((await h.req('POST', '/v1/reports/schedules', { as: U.harbour, body: { energySiteId: 'esite_harbour_cold', cadence: 'monthly' } })).status).toBe(403);
    expect((await h.req('POST', '/v1/reports/schedules', { as: U.host, body: { energySiteId: 'esite_harbour_cold', cadence: 'monthly' } })).status).toBe(404);
    h.advance(12 * 86_400_000); // into next month
    expect(await runScheduledReports(h.deps)).toBe(1);
    const docs = await h.req('GET', '/v1/documents?ownerType=energy_site&ownerId=esite_harbour_cold', { as: U.harbour });
    expect(docs.json.data.find((d: any) => d.kind === 'client_report')).toBeUndefined();
    const mine = await h.req('GET', '/v1/energy/sites/esite_harbour_cold/reports', { as: U.energyMgr });
    expect(mine.json.data[0].revisions[0]).toMatchObject({ state: 'draft', preparedBy: 'usr_energymgr' });
    // The customer sees nothing until a second person approves and it is issued.
    expect((await h.req('GET', '/v1/energy/sites/esite_harbour_cold/reports', { as: U.harbour })).json.data).toHaveLength(0);
    expect(await runScheduledReports(h.deps)).toBe(0); // advanced to the following month
  });
});
