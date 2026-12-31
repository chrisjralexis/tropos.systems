// Stage 5.1: a visit, a work order, a request for access, an inspection and the like are created once for each submitted form, however often it is sent; and a further
// visit for the same job stays possible at any time. Runs on PGlite and, with TEST_DATABASE_URL, on PostgreSQL, where requests really overlap.
// All people, organisations and work are synthetic.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const at = (days: number) => new Date(h.deps.now().getTime() + days * 86_400_000).toISOString();
const post = (path: string, as: string, body: object) => h.req('POST', path, { as, body });
const SVC = 's51.service@example.invalid', T1 = 's51.tech@example.invalid', OTHER = 's51.other@example.invalid', COLLEAGUE = 's51.manager@example.invalid';
const SITE = 'esite_harbour_cold', V = '/v1/field/visits';
let n = 0, delegation = '';
const key = () => `s51-key-${++n}`;

async function job(state = 'open') {
  const id = `wo_s51_${++n}`;
  await sys(`INSERT INTO work_orders (id, tenant_id, energy_site_id, kind, title, state, created_by) VALUES ($1,'ten_harbour',$2,'corrective',$3,$4,'usr_energymgr')`, [id, SITE, `SYNTHETIC ${id}`, state]);
  return id;
}
/** What the service company sends: a visit by its own technician for a customer's job. */
const form = (workOrderId: string, extra: object = {}) => ({ workOrderId, activity: 'corrective_maintenance', providerTenantId: 'ten_reap', assigneeUserId: 'usr_s51_t1', idempotencyKey: key(), ...extra });
const visitsOf = async (wo: string) => (await sys('SELECT id FROM service_visits WHERE work_order_id=$1 ORDER BY created_at, id', [wo])).map((r) => r.id as string);
async function agree() {
  const d = await post('/v1/service-delegations', SVC, { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: [SITE], activities: ['corrective_maintenance'], effectiveFrom: at(-1), expiresAt: at(60), idempotencyKey: key() });
  expect(d.status, JSON.stringify(d.json)).toBe(201);
  expect((await post(`/v1/service-delegations/${d.json.id}/decision`, U.harbour, { decision: 'approve' })).status).toBe(200);
  delegation = d.json.id;
}
/** Everything that the creation of a visit leaves behind, and what a technician or a customer could be told about it. */
async function traces(wo: string) {
  const ids = await visitsOf(wo);
  const count = async (sql: string, params: unknown[] = []) => Number((await sys(sql, params))[0].n);
  return {
    visits: ids.length,
    events: await count(`SELECT count(*) n FROM service_visit_events WHERE visit_id = ANY($1::text[]) AND action='create'`, [ids]),
    auditOfCustomer: await count(`SELECT count(*) n FROM audit_events WHERE action='field.visit.created' AND tenant_id='ten_harbour' AND detail->>'workOrderId'=$1`, [wo]),
    auditOfProvider: await count(`SELECT count(*) n FROM audit_events WHERE action='field.visit.created' AND tenant_id='ten_reap' AND detail->>'workOrderId'=$1`, [wo]),
    onTheList: (await h.req('GET', V, { as: T1 })).json.data.filter((v: { workOrderId: string }) => v.workOrderId === wo).length,
  };
}
const ONE = { visits: 1, events: 1, auditOfCustomer: 1, auditOfProvider: 1, onTheList: 1 };
const messages = async () => (await sys('SELECT (SELECT count(*) FROM notifications)::int AS notifications, (SELECT count(*) FROM outbound_messages)::int AS messages'))[0];

beforeAll(async () => {
  h = await harness();
  for (const [id, email, tenant, role] of [['usr_s51_svc', SVC, 'ten_reap', 'service_manager'], ['usr_s51_t1', T1, 'ten_reap', 'field_technician'], ['usr_s51_other', OTHER, 'ten_green', 'dispatcher'], ['usr_s51_own', COLLEAGUE, 'ten_harbour', 'energy_manager']]) {
    await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC Stage 5.1 user',false)`, [id, email]);
    await sys('INSERT INTO memberships (user_id,tenant_id,role) VALUES ($1,$2,$3)', [id, tenant, role]);
  }
  await agree();
});
afterAll(async () => { await h.close(); });

describe('one form, one visit', () => {
  it('sent again after a double click, a retry or a lost answer: the first answer, and nothing twice', async () => {
    const wo = await job(), f = form(wo), told = await messages();
    const first = await post(V, SVC, f);
    expect(first.status, JSON.stringify(first.json)).toBe(201);
    for (let i = 0; i < 3; i++) { const again = await post(V, SVC, f); expect([again.status, again.json]).toEqual([201, first.json]); }
    expect(await traces(wo)).toEqual(ONE);
    expect(await messages()).toEqual(told);
  });
  it('eight at the same moment: all get the one visit', async () => {
    const wo = await job(), f = form(wo);
    const all = await Promise.all(Array.from({ length: 8 }, () => post(V, SVC, f)));
    expect(all.map((r) => r.status)).toEqual(Array(8).fill(201));
    expect(new Set(all.map((r) => r.json.id)).size).toBe(1);
    expect(await traces(wo)).toEqual(ONE);
  });
  it('six that are all under way before the first is kept (PostgreSQL): the others wait for it and get its visit', async () => {
    const wo = await job(), f = form(wo); let asked!: Promise<{ status: number; json: any }[]>;
    const all = () => Promise.all(Array.from({ length: 6 }, () => post(V, SVC, f)));
    if (process.env.TEST_DATABASE_URL) {
      // The job is held, so that the visit of the first cannot be written yet, and the others arrive at its key.
      await h.deps.db.sys(async (q) => {
        await q.query('SELECT 1 FROM work_orders WHERE id=$1 FOR UPDATE', [wo]); asked = all(); await new Promise((r) => setTimeout(r, 800));
        const waiting = (await q.query<{ n: number }>(`SELECT count(*)::int n FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock'`)).rows[0]!.n;
        expect(waiting).toBe(6);
      });
    } else asked = all(); // the embedded database has one connection
    const r = await asked;
    expect(r.map((x) => x.status)).toEqual(Array(6).fill(201)); expect(new Set(r.map((x) => x.json.id)).size).toBe(1);
    expect(await traces(wo)).toEqual(ONE);
  });
  it('two contents under one key at the same moment: one visit, and the other content is refused', async () => {
    const wo = await job(), f = form(wo);
    const all = await Promise.all([0, 1, 2, 3, 4, 5].map((i) => post(V, SVC, { ...f, instructions: `SYNTHETIC ${i % 2}` })));
    expect(all.map((r) => r.status).sort()).toEqual([201, 201, 201, 409, 409, 409]);
    expect(all.filter((r) => r.status === 409).every((r) => r.json.error.details.reason === 'key_reused')).toBe(true);
    expect(await traces(wo)).toEqual(ONE);
  });
  it('a key that was used for other content is refused, says nothing of the first visit, and leaves it as it is', async () => {
    const wo = await job(), f = form(wo), first = await post(V, SVC, f);
    const r = await post(V, SVC, { ...f, instructions: 'SYNTHETIC something else' });
    expect(r.status).toBe(409); expect(r.json.error.details).toEqual({ reason: 'key_reused' }); expect(JSON.stringify(r.json)).not.toContain(first.json.id);
    expect(await traces(wo)).toEqual(ONE);
  });
  it('the answer can still be had when the job is finished or the visit cancelled meanwhile; no new one is made', async () => {
    const wo = await job(), f = form(wo), first = await post(V, SVC, f);
    expect((await post(`${V}/${first.json.id}/transition`, SVC, { action: 'cancel', note: 'SYNTHETIC not needed' })).status).toBe(200);
    await sys(`UPDATE work_orders SET state='cancelled' WHERE id=$1`, [wo]);
    const again = await post(V, SVC, f);
    expect([again.status, again.json]).toEqual([201, first.json]);
    expect(await visitsOf(wo)).toEqual([first.json.id]);
    expect((await sys('SELECT state FROM service_visits WHERE id=$1', [first.json.id]))[0].state).toBe('cancelled');
    expect((await post(V, SVC, form(wo))).status).toBe(409); // a new one for a finished job stays refused
  });
  it('a refused form uses up no key: it can be sent again when the reason is gone', async () => {
    const wo = await job('done'), f = form(wo);
    expect((await post(V, SVC, f)).status).toBe(409);
    await sys(`UPDATE work_orders SET state='open' WHERE id=$1`, [wo]);
    expect((await post(V, SVC, f)).status).toBe(201);
    expect(await traces(wo)).toEqual(ONE);
  });
  it('an unusable key is refused before anything happens', async () => {
    const wo = await job();
    for (const idempotencyKey of ['short', 'with spaces in it', 'x'.repeat(129)]) expect((await post(V, SVC, { ...form(wo), idempotencyKey })).status).toBe(400);
    expect(await visitsOf(wo)).toEqual([]);
  });
});

describe('Tropos Core stops in the middle', () => {
  /** The next transaction that writes a key ends as `how` says; everything else, also a second one, runs as always. */
  async function stopping(how: 'before the key is completed' | 'after it was kept', run: () => Promise<unknown>) {
    const db = h.deps.db, tx = db.tx; let stopped = 0;
    db.tx = (async (ctx: never, fn: (q: any) => Promise<unknown>) => {
      let wrote = false;
      const out = await tx.call(db, ctx, (q) => fn({ query: async (sql: string, params: unknown[]) => {
        if (!stopped && /^UPDATE idempotency_keys/.test(sql)) { wrote = true; if (how === 'before the key is completed') { stopped++; throw new Error('SYNTHETIC: the process ended'); } }
        return q.query(sql, params);
      } }));
      if (wrote && !stopped) { stopped++; throw new Error('SYNTHETIC: the process ended'); }
      return out;
    }) as typeof db.tx;
    try { await run(); } finally { db.tx = tx; }
    expect(stopped).toBe(1);
  }
  it('before the key is completed: neither the visit nor the key is kept, and the retry makes the one visit', async () => {
    const wo = await job(), f = form(wo);
    await stopping('before the key is completed', async () => expect((await post(V, SVC, f)).status).toBe(500));
    expect(await traces(wo)).toEqual({ visits: 0, events: 0, auditOfCustomer: 0, auditOfProvider: 0, onTheList: 0 });
    expect((await post(V, SVC, f)).status).toBe(201);
    expect(await traces(wo)).toEqual(ONE);
  });
  it('while the same request waits behind it: that one has its turn, and makes the one visit', async () => {
    const wo = await job(), f = form(wo); let both: number[] = [];
    await stopping('before the key is completed', async () => { both = (await Promise.all([post(V, SVC, f), post(V, SVC, f)])).map((r) => r.status); });
    expect(both.sort()).toEqual([201, 500]);
    expect(await traces(wo)).toEqual(ONE);
  });
  it('after both were kept: the retry gets the visit, at once and also much later', async () => {
    const wo = await job(), f = form(wo);
    await stopping('after it was kept', async () => expect((await post(V, SVC, f)).status).toBe(500));
    const [id] = await visitsOf(wo);
    expect((await post(V, SVC, f)).json).toEqual({ id, state: 'assigned', version: 1 });
    await sys(`UPDATE idempotency_keys SET updated_at=updated_at - interval '2 days', created_at=created_at - interval '2 days' WHERE key=$1`, [f.idempotencyKey]);
    expect((await post(V, SVC, f)).json.id).toBe(id);
    expect(await traces(wo)).toEqual(ONE);
  });
});

describe('a further visit on purpose', () => {
  it('a second, a follow-up and a replacement visit each have a key of their own; nothing limits a job to one visit', async () => {
    const wo = await job(), first = form(wo, { scheduledStart: at(1) });
    const a = await post(V, SVC, first);
    const second = await post(V, SVC, { ...first, idempotencyKey: key() }); // the very same content, asked for once more
    const followUp = await post(V, SVC, form(wo, { instructions: 'SYNTHETIC look at it again', scheduledStart: at(8) }));
    expect((await post(`${V}/${a.json.id}/transition`, SVC, { action: 'cancel', note: 'SYNTHETIC another day' })).status).toBe(200);
    const instead = await post(V, SVC, form(wo, { scheduledStart: at(2) }));
    expect([a, second, followUp, instead].map((r) => r.status)).toEqual([201, 201, 201, 201]);
    expect(new Set([a, second, followUp, instead].map((r) => r.json.id)).size).toBe(4);
    expect(await traces(wo)).toEqual({ visits: 4, events: 4, auditOfCustomer: 4, auditOfProvider: 4, onTheList: 4 });
  });
  it('without a key every request is a visit, as before (clients from before Stage 5.1)', async () => {
    const wo = await job(), { idempotencyKey: _none, ...old } = form(wo);
    expect((await post(V, SVC, old)).status).toBe(201); expect((await post(V, SVC, old)).status).toBe(201);
    expect((await visitsOf(wo)).length).toBe(2);
  });
});

describe('who may have the answer', () => {
  it('a key belongs to one person: a colleague with the same key makes a visit of their own, a stranger gets nothing', async () => {
    const wo = await job(), { providerTenantId: _p, assigneeUserId: _a, ...own } = form(wo);
    const mine = await post(V, U.energyMgr, own), theirs = await post(V, COLLEAGUE, own), none = await post(V, OTHER, own);
    expect([mine.status, theirs.status, none.status]).toEqual([201, 201, 404]);
    expect(theirs.json.id).not.toBe(mine.json.id); expect(JSON.stringify(none.json)).not.toContain(mine.json.id);
  });
  it('the customer ended the approval: no replay and no new visit; approved again, the first answer is there again', async () => {
    const wo = await job(), f = form(wo), first = await post(V, SVC, f);
    expect((await post(`/v1/service-delegations/${delegation}/revoke`, U.harbour, { reason: 'SYNTHETIC ended by the customer' })).status).toBe(200);
    for (const body of [f, { ...f, instructions: 'SYNTHETIC other' }, form(wo)]) {
      const r = await post(V, SVC, body); // the same answer for all three: also that a key was used is not said
      expect(r.status).toBe(404); expect(JSON.stringify(r.json)).not.toContain(first.json.id);
    }
    expect(await visitsOf(wo)).toEqual([first.json.id]);
    await agree();
    expect((await post(V, SVC, f)).json).toEqual(first.json);
    expect(await visitsOf(wo)).toEqual([first.json.id]);
  });
  it('somebody who has left the company gets no replay', async () => {
    const wo = await job(), f = form(wo), first = await post(V, SVC, f);
    await sys(`DELETE FROM memberships WHERE user_id='usr_s51_svc'`);
    const r = await post(V, SVC, f);
    await sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ('usr_s51_svc','ten_reap','service_manager')`);
    expect(r.status).toBe(404); expect(JSON.stringify(r.json)).not.toContain(first.json.id);
  });
});

describe('the same for what comes before a visit', () => {
  const jobs = async (title: string) => (await sys('SELECT id FROM work_orders WHERE title=$1', [title])).length;
  it('a work order: retries and requests at the same moment are one; the same job again on purpose is another', async () => {
    const title = `SYNTHETIC s51 pump ${++n}`, f = { energySiteId: SITE, kind: 'corrective', title, idempotencyKey: key() };
    const all = await Promise.all([1, 2, 3, 4].map(() => post('/v1/work-orders', U.energyMgr, f))), again = await post('/v1/work-orders', U.energyMgr, f);
    expect([...all, again].map((r) => r.status)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set([...all, again].map((r) => r.json.id)).size).toBe(1); expect(await jobs(title)).toBe(1);
    expect(Number((await sys(`SELECT count(*) n FROM audit_events WHERE action='workorder.created' AND target_id=$1`, [again.json.id]))[0].n)).toBe(1);
    expect((await post('/v1/work-orders', U.energyMgr, { ...f, kind: 'inspection' })).json.error.details.reason).toBe('key_reused');
    expect((await post('/v1/work-orders', U.energyMgr, { ...f, idempotencyKey: key() })).status).toBe(201); expect(await jobs(title)).toBe(2);
    expect((await post('/v1/work-orders', OTHER, f)).status).toBe(404);
  });
  it('a work order from an alarm: the retry gets the order, a second person still learns that there is one', async () => {
    const alarm = `alm_s51_${++n}`;
    await sys(`INSERT INTO alarms (id, tenant_id, energy_site_id, severity, message, source, raised_at) VALUES ($1,'ten_harbour',$2,'major','SYNTHETIC alarm','reported',$3)`, [alarm, SITE, at(0)]);
    const f = { energySiteId: SITE, kind: 'corrective', title: 'SYNTHETIC from alarm', alarmId: alarm, idempotencyKey: key() };
    const first = await post('/v1/work-orders', U.energyMgr, f);
    expect(first.status, JSON.stringify(first.json)).toBe(201);
    expect((await post('/v1/work-orders', U.energyMgr, f)).json).toEqual(first.json);
    expect((await post('/v1/work-orders', U.energyMgr, { ...f, idempotencyKey: key() })).json.error.details).toEqual({ reason: 'alarm_has_work_order', workOrderId: first.json.id });
  });
  it('a request for access: the customer is asked once', async () => {
    const reference = `SYNTHETIC s51 ${++n}`, f = { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: [SITE], activities: ['inspection'], effectiveFrom: at(0), expiresAt: at(9), reference, idempotencyKey: key() };
    const all = await Promise.all([1, 2, 3].map(() => post('/v1/service-delegations', SVC, f)));
    expect(all.map((r) => r.status)).toEqual([201, 201, 201]); expect(new Set(all.map((r) => r.json.id)).size).toBe(1);
    expect((await sys('SELECT id FROM service_delegations WHERE reference=$1', [reference])).length).toBe(1);
    expect((await post('/v1/service-delegations', OTHER, f)).status).toBe(403);
  });
});

describe('inspections, findings, plans, schedules and instruments', () => {
  const MGR = U.energyMgr;
  const count = async (table: string, column: string, value: string) => Number((await sys(`SELECT count(*) n FROM ${table} WHERE ${column}=$1`, [value]))[0].n);
  const audited = async (action: string, id: string) => Number((await sys(`SELECT count(*) n FROM audit_events WHERE action=$1 AND (target_id=$2 OR detail->>'finding'=$2)`, [action, id]))[0].n);
  const inspection = (title: string) => ({ energySiteId: SITE, kind: 'electrical', title, performedOn: at(-1).slice(0, 10), idempotencyKey: key() });
  /** Four at once and one later are one; other content is refused; a new key makes another; a stranger gets nothing. */
  async function once(path: string, as: string, form: { idempotencyKey: string }, other: object, action: string, kept: () => Promise<number>) {
    const all = [...await Promise.all([1, 2, 3, 4].map(() => post(path, as, form))), await post(path, as, form)];
    expect(all.map((r) => r.status), JSON.stringify(all[0]!.json)).toEqual([201, 201, 201, 201, 201]);
    expect(new Set(all.map((r) => r.json.id)).size).toBe(1); expect(all[4]!.json).toEqual(all[0]!.json);
    expect(await kept()).toBe(1); expect(await audited(action, all[0]!.json.id)).toBe(1);
    const reused = await post(path, as, { ...form, ...other });
    expect([reused.status, reused.json.error?.details]).toEqual([409, { reason: 'key_reused' }]);
    const stranger = await post(path, OTHER, form);
    expect([403, 404]).toContain(stranger.status); expect(JSON.stringify(stranger.json)).not.toContain(all[0]!.json.id);
    expect(await kept()).toBe(1);
    expect((await post(path, as, { ...form, idempotencyKey: key() })).status).toBe(201); expect(await kept()).toBe(2);
    return all[0]!.json.id as string;
  }

  it('an inspection; sent again later it is shown as it is by then', async () => {
    const title = `SYNTHETIC s51 inspection ${++n}`, f = inspection(title);
    const id = await once('/v1/inspections', MGR, f, { title: 'SYNTHETIC other' }, 'inspection.created', () => count('inspections', 'title', title));
    expect((await post(`/v1/inspections/${id}/submit`, MGR, {})).status).toBe(200);
    expect((await post('/v1/inspections', MGR, f)).json).toMatchObject({ id, status: 'submitted' });
  });
  it('a finding, which can become only one work order; the same key at another inspection is another finding', async () => {
    const [a, b] = [(await post('/v1/inspections', MGR, inspection('SYNTHETIC s51 A'))).json.id, (await post('/v1/inspections', MGR, inspection('SYNTHETIC s51 B'))).json.id];
    const f = { defectClass: 'cabling', severity: 'major', observation: 'SYNTHETIC loose connector', idempotencyKey: key() };
    const id = await once(`/v1/inspections/${a}/findings`, MGR, f, { severity: 'minor' }, 'inspection.finding.recorded', () => count('inspection_findings', 'inspection_id', a));
    const elsewhere = await post(`/v1/inspections/${b}/findings`, MGR, f);
    expect(elsewhere.status).toBe(201); expect(elsewhere.json.id).not.toBe(id); expect(await count('inspection_findings', 'inspection_id', b)).toBe(1);
    await sys(`UPDATE inspections SET status='closed' WHERE id=$1`, [a]);
    expect((await post(`/v1/inspections/${a}/findings`, MGR, f)).json).toEqual({ id, status: 'open' }); // the first answer, also after the end
    expect((await post(`/v1/inspections/${a}/findings`, MGR, { ...f, idempotencyKey: key() })).status).toBe(409);
  });
  it('a maintenance plan, which makes work orders for years', async () => {
    const title = `SYNTHETIC s51 plan ${++n}`;
    await once('/v1/maintenance/plans', MGR, { energySiteId: SITE, kind: 'preventive', title, everyDays: 90, firstDueOn: at(30).slice(0, 10), idempotencyKey: key() } as { idempotencyKey: string }, { everyDays: 30 }, 'maintenance.plan.created', () => count('maintenance_plans', 'title', title));
  });
  it('a report schedule and an instrument without a serial number', async () => {
    const before = await count('report_schedules', 'energy_site_id', SITE);
    await once('/v1/reports/schedules', MGR, { energySiteId: SITE, cadence: 'quarterly', idempotencyKey: key() } as { idempotencyKey: string }, { cadence: 'annual' }, 'report.schedule.created', async () => await count('report_schedules', 'energy_site_id', SITE) - before);
    const name = `SYNTHETIC s51 meter ${++n}`;
    await once('/v1/field/instruments', SVC, { tenantId: 'ten_reap', name, idempotencyKey: key() } as { idempotencyKey: string }, { model: 'X' }, 'field.instrument.registered', () => count('field_instruments', 'name', name));
  });
});
