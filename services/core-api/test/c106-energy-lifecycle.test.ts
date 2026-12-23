// C.10.6: closing a facility (B25) and accepting equipment that replaced other equipment (B39). Two people, a reason or a checklist,
// a date, nothing deleted, nothing new for a closed facility from any writer, and nothing for another customer. Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { createApp } from '../src/http/app';
import { generateMaintenance } from '../src/modules/maintenance';
import { COMMISSIONING_ITEMS } from '../src/modules/energy-commissioning';

let h: Awaited<ReturnType<typeof harness>>;
const SITE = 'esite_harbour_cold', DEV = 'edev_harbour_inv3', TODAY = '2026-11-20', DAY = 86_400_000;
const REASON = 'SYNTHETIC: the cold store is being demolished; the array was taken down.';
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const post = (as: string, path: string, body: unknown = {}) => h.req('POST', path, { as, body });
const life = async (as = U.harbour, id = SITE) => (await h.req('GET', `/v1/energy/sites/${id}/lifecycle`, { as })).json;
const ask = (as: string, body: Record<string, unknown> = {}) => post(as, `/v1/energy/sites/${SITE}/closures`, { kind: 'close', closedOn: TODAY, reason: REASON, ...body });
const audits = (action: string) => sys('SELECT actor_user_id, detail FROM audit_events WHERE action=$1 ORDER BY id', [action]);
const upload = async () => {
  const r = await createApp(h.deps, h.svc).request(`/v1/documents/upload?ownerType=energy_site&ownerId=${SITE}&kind=commissioning_report`, { method: 'POST', headers: { authorization: `Bearer ${await h.token(U.energyMgr)}`, 'content-type': 'application/pdf', 'x-filename': 'SYNTHETIC-as-built.pdf' }, body: Buffer.from('%PDF-1.4\n% SYNTHETIC\n%%EOF\n') });
  expect(r.status).toBeLessThan(300); return ((await r.json()) as { id: string }).id;
};
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

describe('B39: equipment that replaced other equipment', () => {
  let device: string, record: string;
  const items = (over: Record<string, string> = {}) => COMMISSIONING_ITEMS.map((i) => ({ key: i.key, result: over[i.key] ?? 'pass' }));
  beforeAll(async () => {
    const claim = (await post(U.energyMgr, '/v1/warranty-claims', { deviceId: DEV, faultDescription: 'SYNTHETIC insulation fault' })).json.id;
    for (const status of ['submitted', 'approved']) await post(U.energyMgr, `/v1/warranty-claims/${claim}/status`, { status, note: 'SYNTHETIC step' });
    device = (await post(U.energyMgr, `/v1/warranty-claims/${claim}/status`, { status: 'replaced', note: 'SYNTHETIC exchange', replacement: { manufacturer: 'SYNTHETIC', model: 'INV-2', serial: 'SYN-0002' } })).json.replacementDeviceId;
  });

  it('a replacement is named, with what it replaced and that it has no acceptance; the facility itself stays commissioned', async () => {
    const l = await life();
    expect(l.replacements).toEqual([expect.objectContaining({ deviceId: device, replacedDeviceId: DEV, replacedOn: TODAY, records: [] })]);
    expect(l).toMatchObject({ state: 'operating', closedOn: null, canDecide: true });
  });
  it('the day of a replacement is the facility\'s own day: an evening in Grenada is not tomorrow', async () => {
    const at = h.deps.now().getTime(); h.advance(Date.parse('2026-11-21T01:30:00Z') - at); // 21:30 on the 20th there
    const claim = (await post(U.energyMgr, '/v1/warranty-claims', { deviceId: 'edev_harbour_inv2', faultDescription: 'SYNTHETIC evening exchange' })).json.id;
    for (const status of ['submitted', 'approved']) await post(U.energyMgr, `/v1/warranty-claims/${claim}/status`, { status, note: 'SYNTHETIC step' });
    await post(U.energyMgr, `/v1/warranty-claims/${claim}/status`, { status: 'replaced', note: 'SYNTHETIC exchange', replacement: { manufacturer: 'SYNTHETIC', model: 'INV-3', serial: 'SYN-0003' } });
    const l = await life(); expect(l.today).toBe(TODAY); expect(l.replacements.find((x: any) => x.replacedDeviceId === 'edev_harbour_inv2').replacedOn).toBe(TODAY);
    h.advance(at - h.deps.now().getTime());
  });
  it('only a recorded replacement can get a record, and only from people who work on this facility', async () => {
    expect((await post(U.energyMgr, '/v1/energy/devices/edev_harbour_inv1/recommissioning', { items: items() })).status).toBe(409);
    expect((await post(U.host, `/v1/energy/devices/${device}/recommissioning`, { items: items() })).status).toBe(404); // another customer
    expect((await post(U.driver, `/v1/energy/devices/${device}/recommissioning`, { items: items() })).status).toBe(404);
    expect((await h.req('POST', `/v1/energy/devices/${device}/recommissioning`, { body: { items: items() } })).status).toBe(401);
  });
  it('the technician prepares; an untested item, a foreign file and another person are refused', async () => {
    const r = await post(U.tech, `/v1/energy/devices/${device}/recommissioning`, { items: items().slice(0, 5) });
    expect(r.status, JSON.stringify(r.json)).toBe(201); record = r.json.id;
    expect((await post(U.tech, `/v1/energy/recommissioning/${record}/submit`)).status).toBe(422);
    expect((await post(U.energyMgr, `/v1/energy/devices/${device}/recommissioning`, { items: items() })).status).toBe(409);
    expect((await post(U.tech, `/v1/energy/devices/${device}/recommissioning`, { items: [{ key: 'documentation', result: 'pass', evidenceDocumentId: 'doc_of_somebody_else' }] })).status).toBe(422);
  });
  it('a failed item cannot be accepted; the rejected record is kept and a new one can follow', async () => {
    await post(U.tech, `/v1/energy/devices/${device}/recommissioning`, { items: items({ insulation_resistance: 'fail', battery_safety: 'not_applicable' }) });
    expect((await post(U.tech, `/v1/energy/recommissioning/${record}/submit`)).status).toBe(200);
    expect((await post(U.tech, `/v1/energy/devices/${device}/recommissioning`, { items: items() })).status).toBe(409); // no edit after submission
    expect((await post(U.tech, `/v1/energy/recommissioning/${record}/decision`, { decision: 'accepted', acceptedOn: TODAY })).status).toBe(403); // no right to accept, and it is their own
    expect((await post(U.harbour, `/v1/energy/recommissioning/${record}/decision`, { decision: 'accepted', acceptedOn: TODAY })).status).toBe(422);
    expect((await post(U.harbour, `/v1/energy/recommissioning/${record}/decision`, { decision: 'rejected' })).status).toBe(400);
    expect((await post(U.host, `/v1/energy/recommissioning/${record}/decision`, { decision: 'rejected', note: 'not mine' })).status).toBe(404);
    expect((await post(U.harbour, `/v1/energy/recommissioning/${record}/decision`, { decision: 'rejected', note: 'Insulation failed; repeat after drying.' })).json.status).toBe('rejected');
  });
  it('accepted by another person, on a date that can be true; its evidence stays; the facility\'s commissioning is untouched', async () => {
    const before = (await sys('SELECT commissioned_on::text AS d, commissioning_basis AS b FROM energy_sites WHERE id=$1', [SITE]))[0], doc = await upload();
    const r = await post(U.energyMgr, `/v1/energy/devices/${device}/recommissioning`, { items: items({ battery_safety: 'not_applicable' }).map((i) => (i.key === 'insulation_resistance' ? { ...i, evidenceDocumentId: doc } : i)) });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    expect((await post(U.energyMgr, `/v1/energy/recommissioning/${r.json.id}/submit`)).status).toBe(200);
    expect((await post(U.energyMgr, `/v1/energy/recommissioning/${r.json.id}/decision`, { decision: 'accepted', acceptedOn: TODAY })).status).toBe(403); // may accept, but not their own
    for (const [acceptedOn, status] of [['2026-11-19', 422], ['2026-11-21', 422], [undefined, 400]] as const) expect((await post(U.harbour, `/v1/energy/recommissioning/${r.json.id}/decision`, { decision: 'accepted', acceptedOn })).status).toBe(status);
    const twice = await Promise.all([1, 2].map(() => post(U.harbour, `/v1/energy/recommissioning/${r.json.id}/decision`, { decision: 'accepted', acceptedOn: TODAY })));
    expect(twice.map((x) => x.status).sort()).toEqual([200, 409]);
    expect((await life()).replacements.find((x: any) => x.deviceId === device).records.map((x: any) => x.status)).toEqual(['accepted', 'rejected']);
    expect((await sys('SELECT commissioned_on::text AS d, commissioning_basis AS b FROM energy_sites WHERE id=$1', [SITE]))[0]).toEqual(before);
    expect((await post(U.tech, `/v1/energy/devices/${device}/recommissioning`, { items: items() })).status).toBe(409);
    await expect(sys('UPDATE documents SET deleted_at=now() WHERE id=$1', [doc])).rejects.toThrow(/evidence/);
    await expect(sys(`UPDATE energy_recommissioning_records SET status='rejected', accepted_on=NULL WHERE id=$1`, [r.json.id])).rejects.toThrow(/final/);
    expect(await audits('energy.recommissioning.accepted')).toEqual([expect.objectContaining({ actor_user_id: 'usr_harbour' })]);
  });
});

describe('B25: closing a facility', () => {
  let request: string;
  it('names what is still open and closes nothing that people are working on', async () => {
    const open = (await life()).openWork.map((o: any) => o.key);
    expect(open).toContain('work_orders');
    const r = await ask(U.energyMgr); expect(r.status).toBe(409); expect(r.json.error.message).toMatch(/^finish this first: work orders that are not done or cancelled \(\d+\)/);
    await sys(`UPDATE work_orders SET state='cancelled' WHERE energy_site_id=$1 AND state NOT IN ('done','cancelled')`, [SITE]);
    const plan = (await post(U.energyMgr, '/v1/maintenance/plans', { energySiteId: SITE, kind: 'preventive', title: 'SYNTHETIC yearly check', everyDays: 365, firstDueOn: '2026-11-22' })).json.id;
    const r2 = await ask(U.energyMgr); expect(r2.status).toBe(409); expect(r2.json.error.message).toContain('maintenance plans');
    await post(U.energyMgr, `/v1/maintenance/plans/${plan}/deactivate`);
    expect((await life()).openWork).toEqual([]);
  });
  it('needs a reason, the last day of operation, and a person of this facility', async () => {
    expect((await ask(U.energyMgr, { reason: 'too short' })).status).toBe(400);
    expect((await ask(U.energyMgr, { closedOn: undefined })).status).toBe(400);
    expect((await ask(U.energyMgr, { closedOn: '2026-11-21' })).status).toBe(422); // tomorrow
    expect((await ask(U.energyMgr, { closedOn: '2026-11-01' })).json.error.message).toMatch(/has readings up to 2026-11-20/);
    expect((await ask(U.tech)).status).toBe(403); expect((await ask(U.host)).status).toBe(404); expect((await ask(U.operator)).status).toBe(404);
    expect((await h.req('GET', `/v1/energy/sites/${SITE}/lifecycle`, { as: U.host })).status).toBe(404);
    expect((await ask(U.energyMgr, { kind: 'reopen' })).status).toBe(409);
  });
  it('is asked for by one person and decided by another; nothing changes before that', async () => {
    const r = await ask(U.energyMgr); expect(r.status, JSON.stringify(r.json)).toBe(201); request = r.json.id;
    expect((await ask(U.harbour)).status).toBe(409); // one request at a time
    expect((await life()).state).toBe('operating');
    expect((await post(U.energyMgr, `/v1/energy/closures/${request}/decision`, { decision: 'applied' })).status).toBe(403);
    expect((await post(U.tech, `/v1/energy/closures/${request}/decision`, { decision: 'applied' })).status).toBe(403);
    expect((await post(U.host, `/v1/energy/closures/${request}/decision`, { decision: 'applied' })).status).toBe(404);
    expect((await post(U.harbour, `/v1/energy/closures/${request}/decision`, { decision: 'withdrawn' })).status).toBe(403);
    expect((await post(U.harbour, `/v1/energy/closures/${request}/decision`, { decision: 'rejected' })).status).toBe(400);
    expect((await post(U.energyMgr, `/v1/energy/closures/${request}/decision`, { decision: 'withdrawn' })).json.status).toBe('withdrawn');
    h.advance(60_000); request = (await ask(U.energyMgr)).json.id;
    // Work that begins after the request is seen again when it is decided.
    const wo = (await post(U.energyMgr, '/v1/work-orders', { energySiteId: SITE, kind: 'corrective', title: 'SYNTHETIC late work' })).json.id;
    expect((await post(U.harbour, `/v1/energy/closures/${request}/decision`, { decision: 'applied' })).status).toBe(409);
    await post(U.energyMgr, `/v1/work-orders/${wo}/state`, { state: 'cancelled' });
    // The date cannot be written around the decision, not even by the system.
    await expect(sys('UPDATE energy_sites SET closed_on=$2 WHERE id=$1', [SITE, TODAY])).rejects.toThrow(/approved request/);
  });
  it('two decisions at the same moment close it once', async () => {
    const before = (await h.req('GET', '/v1/energy/sites', { as: U.energyMgr })).json;
    const r = await Promise.all([1, 2].map(() => post(U.harbour, `/v1/energy/closures/${request}/decision`, { decision: 'applied', note: 'SYNTHETIC agreed' })));
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(await life()).toMatchObject({ state: 'closed', closedOn: TODAY });
    expect(await audits('energy.site.close_applied')).toHaveLength(1);
    const after = (await h.req('GET', '/v1/energy/sites', { as: U.energyMgr })).json, own = after.data.find((x: any) => x.id === SITE), was = before.data.find((x: any) => x.id === SITE);
    expect(own).toMatchObject({ lifecycle: 'closed', closedOn: TODAY, generationKwh: was.generationKwh }); // its own figures stay
    expect(after.portfolio).toMatchObject({ sites: before.portfolio.sites - 1, closedSites: 1, closedInPeriod: 1 });
    expect(after.portfolio.generationKwh).toBeCloseTo(before.portfolio.generationKwh, 3); // C.10.7: what it generated in this period, it did generate
    expect(after.portfolio.dcKwp).toBeCloseTo(before.portfolio.dcKwp - was.dcKwp, 3);
  });
  it('a closed facility takes nothing new from anybody, and the answer says why', async () => {
    const closed = expect.stringMatching(/closed on 2026-11-20/);
    for (const [path, body] of [['/v1/work-orders', { energySiteId: SITE, kind: 'corrective', title: 'SYNTHETIC' }], ['/v1/maintenance/plans', { energySiteId: SITE, kind: 'preventive', title: 'SYNTHETIC plan', everyDays: 30, firstDueOn: '2026-12-01' }],
      [`/v1/energy/sites/${SITE}/devices`, { kind: 'inverter', manufacturer: 'SYNTHETIC', model: 'X', serial: 'SYN-9', adapter: 'none' }], ['/v1/edge/gateways', { tenantId: 'ten_harbour', energySiteId: SITE, name: 'SYNTHETIC gateway' }],
      ['/v1/inspections', { energySiteId: SITE, kind: 'electrical', title: 'SYNTHETIC inspection', performedOn: TODAY }]] as const) {
      const r = await post(U.energyMgr, path, body); expect([path, r.status, r.json?.error?.message]).toEqual([path, 409, closed]);
    }
    await expect(sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title) VALUES ('wo_syn_direct','ten_harbour',$1,'corrective','SYNTHETIC')`, [SITE])).rejects.toThrow(/closed on/);
    await generateMaintenance(h.deps); // the stopped plan makes nothing
    expect((await sys(`SELECT count(*)::int AS n FROM work_orders WHERE energy_site_id=$1 AND state='open'`, [SITE]))[0].n).toBe(0);
  });
  it('late readings of the last day belong to the history; later ones are refused, also inside a mixed file', async () => {
    const put = (at: string[]) => sys(`INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, generation_kwh, source, quality, provider) SELECT 'ten_harbour', $1, t, 1, 'measured', 'good', 'synthetic' FROM unnest($2::timestamptz[]) t ON CONFLICT DO NOTHING`, [SITE, at]);
    await put(['2026-11-21T03:45:00Z']); // 23:45 on the last day in Grenada
    await expect(put(['2026-11-20T10:07:00Z', '2026-11-21T04:00:00Z'])).rejects.toThrow(/after that day are not accepted/); // midnight there
    expect(await sys(`SELECT 1 FROM energy_intervals WHERE energy_site_id=$1 AND interval_start='2026-11-20T10:07:00Z'`, [SITE])).toHaveLength(0); // all or nothing
    await put([]); // an empty statement is nobody's business
  });
  it('its history stays readable for its people: figures, work, documents, lifecycle and the report of an earlier period', async () => {
    const site = await h.req('GET', `/v1/energy/sites/${SITE}`, { as: U.harbour }); expect(site.status).toBe(200); expect(site.json.generationKwh).toBeGreaterThan(0);
    expect((await h.req('GET', `/v1/energy/sites/${SITE}/report?format=csv`, { as: U.harbour })).status).toBe(200);
    expect((await h.req('GET', `/v1/documents?ownerType=energy_site&ownerId=${SITE}`, { as: U.harbour })).status).toBe(200);
    const l = await life(); expect(l.requests.map((k: any) => k.status)).toEqual(['applied', 'withdrawn']); expect(l.requests[0]).toMatchObject({ reason: REASON, requestedBy: 'usr_energymgr', decidedBy: 'usr_harbour' });
  });
  it('is taken back only by two people as well; a decided request is final and cannot be deleted', async () => {
    h.advance(DAY);
    const r = await ask(U.harbour, { kind: 'reopen', closedOn: undefined, reason: 'SYNTHETIC: closed by mistake; the store stays in use.' }); expect(r.status, JSON.stringify(r.json)).toBe(201); expect(r.json.closedOn).toBe(TODAY);
    expect((await post(U.harbour, `/v1/energy/closures/${r.json.id}/decision`, { decision: 'applied' })).status).toBe(403);
    expect((await post(U.energyMgr, `/v1/energy/closures/${r.json.id}/decision`, { decision: 'applied' })).status).toBe(200);
    expect(await life()).toMatchObject({ state: 'operating', closedOn: null });
    expect((await post(U.energyMgr, '/v1/work-orders', { energySiteId: SITE, kind: 'corrective', title: 'SYNTHETIC after reopening' })).status).toBe(201);
    await expect(sys(`UPDATE energy_site_closures SET reason='another reason that is long enough' WHERE id=$1`, [r.json.id])).rejects.toThrow(/final/);
    await expect(h.deps.db.tx({ tenantIds: ['ten_harbour'], userId: 'usr_x' }, (q) => q.query('DELETE FROM energy_site_closures'))).rejects.toThrow(/permission denied/);
  });
  it('row-level security: another organisation reads neither table', async () => {
    for (const t of ['energy_site_closures', 'energy_recommissioning_records']) {
      const as = (tenant: string) => h.deps.db.tx({ tenantIds: [tenant], userId: 'usr_x' }, (q) => q.query<any>(`SELECT 1 FROM ${t}`)).then((r) => r.rows.length);
      expect(await as('ten_harbour'), t).toBeGreaterThan(0); expect(await as('ten_coral'), t).toBe(0);
    }
  });
});
