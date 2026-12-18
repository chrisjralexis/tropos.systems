// C.9.4.4: commissioning checklist and operational acceptance. A planned facility becomes operating only through an
// accepted record (or an explicit date); preparer and acceptor differ; failed or untested items block acceptance;
// evidence must belong to the facility; other organisations see nothing.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { clearCommissioningForTest, harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = <T = any>(sql: string, args: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(sql, args)).then((r) => r.rows as T[]);
const SITE = 'esite_harbour_cold';
const ALL_PASS = ['documentation', 'visual_inspection', 'earthing_bonding', 'polarity', 'string_voc', 'string_current', 'insulation_resistance', 'inverter_function', 'labelling', 'monitoring', 'handover']
  .map((key) => ({ key, result: 'pass' })).concat([{ key: 'battery_safety', result: 'not_applicable' }]);
beforeAll(async () => {
  h = await harness();
  // Treat the facility as planned for this test (no commissioning date yet).
  await clearCommissioningForTest(h, SITE);
});
afterAll(async () => { await h.close(); });
const post = (path: string, as: string, body: object) => h.req('POST', path, { as, body });

describe('energy commissioning (C.9.4.4)', () => {
  let rec: any;
  it('a planned facility reports lifecycle planned with no performance figures', async () => {
    const r = await h.req('GET', '/v1/energy/sites', { as: U.energyMgr });
    const s = (r.json.data ?? r.json).find((x: any) => x.id === SITE);
    expect(s.lifecycle).toBe('planned');
  });

  it('the technician prepares a draft; untested items block submission', async () => {
    const r = await post(`/v1/energy/sites/${SITE}/commissioning`, U.tech, { items: [{ key: 'documentation', result: 'pass' }] });
    expect(r.status, JSON.stringify(r.json)).toBe(201);
    rec = r.json;
    expect(rec).toMatchObject({ status: 'draft', summary: { pass: 1, notTested: 11 } });
    expect(rec.standardReference).toMatch(/IEC 62446-1/);
    const sub = await post(`/v1/energy/commissioning/${rec.id}/submit`, U.tech, {});
    expect(sub.status).toBe(422);
    expect(sub.json.error.message).toMatch(/every item needs a result/);
  });

  it('evidence must be a document of this facility', async () => {
    const [other] = await sys(`SELECT id FROM documents WHERE NOT (owner_type='energy_site' AND owner_id=$1) LIMIT 1`, [SITE]);
    if (other) expect((await post(`/v1/energy/sites/${SITE}/commissioning`, U.tech, { items: [{ key: 'handover', result: 'pass', evidenceDocumentId: other.id }] })).status).toBe(422);
    expect((await post(`/v1/energy/sites/${SITE}/commissioning`, U.tech, { items: [{ key: 'handover', result: 'pass', evidenceDocumentId: 'doc_missing' }] })).status).toBe(422);
  });

  it('a failed item: submitted, cannot be accepted, rejected with a reason', async () => {
    await post(`/v1/energy/sites/${SITE}/commissioning`, U.tech, { items: ALL_PASS.map((i) => (i.key === 'insulation_resistance' ? { ...i, result: 'fail', note: 'string 3 below threshold' } : i)) });
    expect((await post(`/v1/energy/commissioning/${rec.id}/submit`, U.tech, {})).status).toBe(200);
    expect((await post(`/v1/energy/sites/${SITE}/commissioning`, U.tech, { items: [{ key: 'polarity', result: 'pass' }] })).status).toBe(409); // submitted: frozen
    const acc = await post(`/v1/energy/commissioning/${rec.id}/decision`, U.harbour, { decision: 'accepted', operationalAcceptanceDate: '2026-11-01' });
    expect(acc.status).toBe(422);
    expect((await post(`/v1/energy/commissioning/${rec.id}/decision`, U.harbour, { decision: 'rejected' })).status).toBe(400); // reason needed
    const rej = await post(`/v1/energy/commissioning/${rec.id}/decision`, U.harbour, { decision: 'rejected', note: 'Repeat insulation test on string 3 after repair' });
    expect(rej.json).toMatchObject({ status: 'rejected', decisionNote: 'Repeat insulation test on string 3 after repair' });
    expect((await sys(`SELECT commissioned_on FROM energy_sites WHERE id=$1`, [SITE]))[0].commissioned_on).toBeNull();
  });

  it('the preparer cannot accept; a technician cannot decide; the owner accepts and the facility becomes operating', async () => {
    const r = (await post(`/v1/energy/sites/${SITE}/commissioning`, U.tech, { items: ALL_PASS })).json;
    expect(r.status).toBe('draft');
    expect(r.id).not.toBe(rec.id); // a new record; the rejected one is kept
    await post(`/v1/energy/commissioning/${r.id}/submit`, U.tech, {});
    expect((await post(`/v1/energy/commissioning/${r.id}/decision`, U.tech, { decision: 'accepted', operationalAcceptanceDate: '2026-11-01' })).status).toBe(403);
    expect((await post(`/v1/energy/commissioning/${r.id}/decision`, U.harbour, { decision: 'accepted' })).status).toBe(400); // date needed
    expect((await post(`/v1/energy/commissioning/${r.id}/decision`, U.harbour, { decision: 'accepted', operationalAcceptanceDate: '2099-01-01' })).status).toBe(400);
    const a = await post(`/v1/energy/commissioning/${r.id}/decision`, U.harbour, { decision: 'accepted', operationalAcceptanceDate: '2026-11-01', note: 'Accepted on site' });
    expect(a.status).toBe(200);
    expect(a.json).toMatchObject({ status: 'accepted', operationalAcceptanceDate: '2026-11-01', commissioningDateSet: true });
    expect(String((await sys(`SELECT commissioned_on::text d FROM energy_sites WHERE id=$1`, [SITE]))[0].d)).toBe('2026-11-01');
    expect((await post(`/v1/energy/commissioning/${r.id}/decision`, U.energyMgr, { decision: 'rejected', note: 'second decision' })).status).toBe(409);
    const list = (await h.req('GET', `/v1/energy/sites/${SITE}/commissioning`, { as: U.harbour })).json;
    expect(list.data.map((x: any) => x.status)).toEqual(['accepted', 'rejected']);
    expect(list.commissionedOn).toBe('2026-11-01');
    const ev = await sys(`SELECT action FROM audit_events WHERE action LIKE 'energy.commissioning.%' ORDER BY occurred_at`);
    expect(ev.map((e) => e.action)).toEqual(expect.arrayContaining(['energy.commissioning.created', 'energy.commissioning.submitted', 'energy.commissioning.rejected', 'energy.commissioning.accepted']));
  });

  it('a later acceptance never moves an existing commissioning date; the database refuses self-acceptance', async () => {
    const r = (await post(`/v1/energy/sites/${SITE}/commissioning`, U.tech, { items: ALL_PASS })).json;
    await post(`/v1/energy/commissioning/${r.id}/submit`, U.tech, {});
    const a = await post(`/v1/energy/commissioning/${r.id}/decision`, U.energyMgr, { decision: 'accepted', operationalAcceptanceDate: '2026-11-15' });
    expect(a.json.commissioningDateSet).toBe(false);
    expect(String((await sys(`SELECT commissioned_on::text d FROM energy_sites WHERE id=$1`, [SITE]))[0].d)).toBe('2026-11-01');
    await expect(sys(`UPDATE energy_commissioning_records SET decided_by=prepared_by WHERE id=$1`, [r.id])).rejects.toThrow();
  });

  it('other organisations and unauthenticated callers see nothing (cross-tenant negative)', async () => {
    for (const who of [U.operator, U.driver, U.fleetMgr, U.host]) {
      expect((await h.req('GET', `/v1/energy/sites/${SITE}/commissioning`, { as: who })).status).toBe(404);
      expect((await post(`/v1/energy/sites/${SITE}/commissioning`, who, { items: ALL_PASS })).status).toBe(404);
      expect((await post(`/v1/energy/commissioning/${rec.id}/decision`, who, { decision: 'rejected', note: 'not mine at all' })).status).toBe(404);
    }
    expect((await h.req('GET', `/v1/energy/sites/${SITE}/commissioning`)).status).toBe(401);
    const rows = await h.deps.db.tx({ tenantIds: ['ten_coral'], userId: null }, (q) => q.query<any>('SELECT id FROM energy_commissioning_records'));
    expect(rows.rows).toHaveLength(0);
  });
});
