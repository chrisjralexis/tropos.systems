// Stage 5, regression of Tropos Field by an independent tester role (an AI): nothing lost, nothing twice, nobody checks the own work. SYNTHETIC only.
// The telephone is the real one: the store and the transport of apps/field speak with the real API. Cases F01 to F26 were written down before the first run.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { FieldStore, memoryKV, type KV } from '../../../apps/field/src/offline';
import { createTransport } from '../../../apps/field/src/transport';
import { secondInstance, U } from './helpers';
import { DAY, fieldTeam, kit, PG, type Kit } from './s5-reg-core-kit';

let k: Kit, f: Awaited<ReturnType<typeof fieldTeam>>;
beforeAll(async () => { k = await kit(); f = await fieldTeam(k); });
afterAll(async () => { await k.h.close(); });
type Net = { /** The answer is lost after Core has worked. */ lose?: (path: string) => boolean; /** Nothing gets through. */ off?: boolean };
/** A telephone of a person: its store and what it sends. */
function phone(person: string, kv: KV = memoryKV(), net: Net = {}) {
  const store = new FieldStore(kv, `usr_s5_${person}`, () => k.h.deps.now()), mail = `s5.${person}@example.invalid`;
  const transport = createTransport({ api: '', bearer: () => k.h.token(mail).catch(() => 'nobody'), fetch: (async (url: string, init: RequestInit) => { if (net.off) throw new TypeError('no network'); const r = await k.h.app.request(url, init); if (net.lose?.(url)) throw new TypeError('connection lost'); return r; }) as typeof fetch });
  const take = async (v: string) => { const p = k.ok(await k.get(`/v1/field/work-packages/${v}`, mail)); await store.savePackage(p); return p; };
  const photo = (v: string, text: string) => store.enqueueEvidence(v, new Blob([`%PDF-1.4\n% SYNTHETIC ${text}\n%%EOF\n`], { type: 'application/pdf' }), 'photo.pdf', 'application/pdf', { kind: 'note', text, recordedAt: k.at(0) });
  const note = (v: string, text: string) => store.enqueue('observation.create', v, { kind: 'note', text, recordedAt: k.at(0) });
  return { store, transport, take, photo, note, net, send: () => store.flush(transport), kv };
}
const texts = async (v: string) => (await k.sys('SELECT text FROM field_observations WHERE visit_id=$1 ORDER BY received_at, id', [v])).map((x: any) => x.text).sort();
const stateOf = async (v: string) => (await k.sys('SELECT state FROM service_visits WHERE id=$1', [v]))[0].state;

describe('a day without a connection', () => {
  it('F01 F14: every answer of a whole visit is lost once; each record, photo, hour and step is there once', async () => {
    const v = await f.visit('t1', 'assigned'); k.ok(await f.act(v, f.t1, 'accept')); const p = phone('t1'); await p.take(v); p.net.off = true;
    await p.store.enqueue('visit.transition', v, { action: 'start' }); await p.note(v, 'SYNTHETIC one'); await p.photo(v, 'SYNTHETIC picture'); await p.store.enqueue('measurement.create', v, { parameter: 'dc_voltage', value: 612.4, unit: 'V', provenance: 'manual', observedAt: k.at(0) });
    await p.store.enqueue('time.record', v, { kind: 'work', startedAt: k.at(-DAY / 24), endedAt: k.at(0) }); await p.note(v, 'SYNTHETIC two'); await p.store.enqueue('visit.transition', v, { action: 'submit' });
    expect((await p.send()).offline).toBe(true); expect(await p.store.unsent()).toBe(7); expect(await texts(v)).toEqual([]);
    p.net.off = false; const lost = new Map<string, number>(); let n = 0; p.net.lose = (url) => { const key = `${url.split('?')[0]}${n}`; if (lost.has(key)) return false; lost.set(key, 1); return true; };
    for (let i = 0; i < 20 && (await p.store.queue()).length; i++) { const before = (await p.store.queue()).length; await p.send(); if ((await p.store.queue()).length < before) n++; }
    expect(await p.store.unsent()).toBe(0); expect(await p.store.attention()).toEqual([]); expect(await texts(v)).toEqual(['SYNTHETIC one', 'SYNTHETIC picture', 'SYNTHETIC two']); expect(await stateOf(v)).toBe('submitted');
    expect((await k.sys(`SELECT (SELECT count(*)::int FROM field_measurements WHERE visit_id=$1) m, (SELECT count(*)::int FROM field_time_entries WHERE visit_id=$1) t, (SELECT count(*)::int FROM documents WHERE owner_id=$1) d, (SELECT count(*)::int FROM service_visit_events WHERE visit_id=$1 AND action IN ('start','submit')) e`, [v]))[0]).toEqual({ m: 1, t: 1, d: 1, e: 2 });
  });
  it('F01 F22: two telephones of one technician: nothing is lost or doubled, and what came after the submission is an exception with its words', async () => {
    const v = await f.visit('t1', 'assigned'); k.ok(await f.act(v, f.t1, 'accept')); const a = phone('t1'), b = phone('t1'); await a.take(v); await b.take(v);
    for (const p of [a, b]) await p.store.enqueue('visit.transition', v, { action: 'start' }); await a.note(v, 'SYNTHETIC from the first'); await b.note(v, 'SYNTHETIC from the second'); await a.store.enqueue('visit.transition', v, { action: 'submit' });
    await b.send(); await a.send(); expect((await a.store.attention()).map((x) => [x.kind, x.result])).toEqual([['visit.transition', 'conflict']]); // "start" twice. CORRECTED: "submit" fits, because both telephones had made the same step
    expect(await texts(v)).toEqual(['SYNTHETIC from the first', 'SYNTHETIC from the second']); expect(await stateOf(v)).toBe('submitted');
    await b.note(v, 'SYNTHETIC forgotten on the second'); await b.send(); expect(await texts(v)).toHaveLength(2);
    const waiting = k.ok(await k.get('/v1/field/sync/exceptions', f.sup)).data.filter((x: any) => x.visitId === v); expect(waiting.find((x: any) => x.kind === 'observation.create').payload.payload.text).toBe('SYNTHETIC forgotten on the second');
  });
  it('F05 F24: a sign-in that ended, an account that was closed, another person at the same telephone: the work stays with its owner', async () => {
    const v = await f.visit('t2'), kv = memoryKV(), p = phone('t2', kv); await p.take(v); await p.note(v, 'SYNTHETIC of the second technician');
    k.ok(await k.post('/v1/users/usr_s5_t2/deactivate', U.admin, { reason: 'SYNTHETIC' })); expect(await p.send()).toMatchObject({ signIn: true, remaining: 1 }); expect(await p.store.unsent()).toBe(1);
    const other = phone('t1', kv); expect(await other.store.unsent()).toBe(0); await other.send(); expect(await texts(v)).toEqual([]); expect((await p.store.signOut()).keptUnsynced).toBe(1);
    k.ok(await k.post('/v1/users/usr_s5_t2/reactivate', U.admin)); k.h.forget(f.t2); expect(await p.send()).toMatchObject({ sent: 1, remaining: 0 }); expect(await texts(v)).toEqual(['SYNTHETIC of the second technician']);
  });
});

describe('access that ends before the work arrives', () => {
  it('F04 F16: given to somebody else, and the approval taken back: kept word for word for the supervisor, applied nowhere, decided by somebody else', async () => {
    const v = await f.visit('t1', 'assigned'); k.ok(await f.act(v, f.t1, 'accept')); const p = phone('t1'); await p.take(v); await p.store.enqueue('visit.transition', v, { action: 'start' }); await p.note(v, 'SYNTHETIC burnt smell at the inverter');
    k.ok(await f.act(v, f.svc, 'assign', { assigneeUserId: 'usr_s5_t2' })); expect((await k.get(`/v1/field/work-packages/${v}`, f.t1)).status).toBe(404); expect((await k.get(`/v1/field/visits/${v}`, f.t1)).status).toBe(404); expect((await k.get(`/v1/field/work-packages/${v}`, f.t2)).status).toBe(200);
    await p.send(); expect((await p.store.attention()).map((x) => x.result)).toEqual(['quarantined', 'quarantined']); expect(await stateOf(v)).toBe('assigned'); expect(await texts(v)).toEqual([]);
    const all = k.ok(await k.get('/v1/field/sync/exceptions', f.sup)).data.filter((x: any) => x.visitId === v), smell = all.find((x: any) => x.kind === 'observation.create'); expect(all).toHaveLength(2); expect(smell.payload.payload.text).toBe('SYNTHETIC burnt smell at the inverter');
    expect((await k.post(`/v1/field/sync/exceptions/${smell.opId}/resolve`, f.t1, { resolution: 'discarded', note: 'SYNTHETIC mine' })).status).toBe(404);
    k.ok(await k.post(`/v1/field/sync/exceptions/${smell.opId}/resolve`, f.sup, { resolution: 'reentered', note: 'SYNTHETIC entered again' })); expect((await k.post(`/v1/field/sync/exceptions/${smell.opId}/resolve`, f.sup2, { resolution: 'discarded', note: 'SYNTHETIC second look' })).status).toBe(409); expect(await texts(v)).toEqual([]);
  });
  it('F06: called off by the customer while the technician was without a connection: never applied, never gone', async () => {
    const v = await f.visit('t1'), p = phone('t1'); await p.take(v); await p.note(v, 'SYNTHETIC found before it was called off'); await p.store.enqueue('visit.transition', v, { action: 'submit' });
    k.ok(await f.act(v, U.energyMgr, 'cancel', { note: 'SYNTHETIC: the customer is closed today' })); await p.send(); expect(await stateOf(v)).toBe('cancelled'); expect(await texts(v)).toEqual([]);
    expect(k.ok(await k.get('/v1/field/sync/exceptions', f.sup)).data.filter((x: any) => x.visitId === v).map((x: any) => x.result)).toEqual(['conflict', 'conflict']); expect((await p.store.attention()).length).toBe(2);
  });
});

describe('the protocol', () => {
  it('F03 F07 F08: one bad record does not stop the others; an id of somebody else tells nothing; too much is refused as a whole', async () => {
    const v = await f.visit('t1'), good = f.note(v, 'SYNTHETIC a'), bad = f.op('measurement.create', v, { parameter: 'x', value: 'many' }), foreign = f.op('observation.create', v, { kind: 'note', text: 'SYNTHETIC photo', documentId: 'doc_nobody', recordedAt: k.at(0) }), last = f.note(v, 'SYNTHETIC b');
    expect(k.ok(await f.send(f.t1, good, bad, foreign, last)).results.map((x: any) => [x.opId, x.result])).toEqual([[good.opId, 'applied'], [bad.opId, 'rejected'], [foreign.opId, 'rejected'], [last.opId, 'applied']]);
    const stolen = k.ok(await f.send(f.t2, good)).results[0]; expect(stolen).toEqual({ opId: good.opId, result: 'rejected', reason: 'operation id already used' });
    const many = Array.from({ length: 201 }, () => f.note(v)); expect((await f.send(f.t1, ...many)).status).toBe(400); expect((await f.send(f.t1, last, last)).status).toBe(400); expect((await f.send(f.t1, ...Array.from({ length: 20 }, () => f.note(v, 'x'.repeat(3900))))).status).toBe(400); expect(await texts(v)).toHaveLength(2);
  });
  it('F15 F25 F26: evidence of another visit is refused; hours count once; hours that were sent back can be entered again', async () => {
    const v = await f.visit('t1'), w = await f.visit('t1'), doc = k.ok(await f.upload(f.t1, w, 's5-evidence-0001') as any, 201).id;
    expect(k.ok(await f.send(f.t1, f.op('observation.create', v, { kind: 'note', text: 'SYNTHETIC', documentId: doc, recordedAt: k.at(0) }))).results[0].result).toBe('rejected');
    const time = f.op('time.record', v, { kind: 'work', startedAt: k.at(-7_200_000), endedAt: k.at(-3_600_000) }); await f.send(f.t1, time); expect(k.ok(await f.send(f.t1, time)).results[0].result).toBe('duplicate');
    expect(k.ok(await f.send(f.t1, f.op('time.record', v, { kind: 'work', startedAt: k.at(0), endedAt: k.at(-1000) }))).results[0].result).toBe('rejected');
    const of = async () => k.ok(await k.get(`/v1/field/time-entries?visitId=${v}`, f.t1)).data; const [entry] = await of(); expect(await of()).toHaveLength(1);
    expect((await k.post(`/v1/field/time-entries/${entry.id}/decision`, f.sup, { decision: 'reject' })).status).toBe(422); k.ok(await k.post(`/v1/field/time-entries/${entry.id}/decision`, f.sup, { decision: 'reject', note: 'SYNTHETIC: wrong day' })); await f.send(f.t1, f.op('time.record', v, { kind: 'work', startedAt: k.at(-7_200_000), endedAt: k.at(-3_600_000) }));
    expect((await of()).map((x: any) => x.status).sort()).toEqual(['recorded', 'rejected']); expect(JSON.stringify(await of())).toContain('SYNTHETIC: wrong day');
  });
});

describe('checking', () => {
  it('F09 F10 F11 F12 F18: nobody checks the own visit or hours; work that is sent back keeps its records; a checked visit is not changed, closes no job and states no recovery', async () => {
    const own = await f.visit('sup'); await f.send(f.sup, f.note(own), f.op('time.record', own, { kind: 'work', startedAt: k.at(-3_600_000), endedAt: k.at(0) })); k.ok(await f.act(own, f.sup, 'submit')); expect((await f.act(own, f.sup, 'verify')).status).toBe(403);
    const entry = k.ok(await k.get(`/v1/field/time-entries?visitId=${own}`, f.sup)).data[0]; expect((await k.post(`/v1/field/time-entries/${entry.id}/decision`, f.sup, { decision: 'approve' })).status).toBe(403); expect((await f.act(own, f.t1, 'verify')).status).toBe(404); expect((await f.act(own, f.sup2, 'verify')).status).toBe(200);
    const wo = await f.job(), v = await f.visit('t1', 'started', wo); await f.send(f.t1, f.note(v, 'SYNTHETIC first')); k.ok(await f.act(v, f.t1, 'submit')); expect((await f.act(v, f.sup, 'request_changes')).status).toBe(422); k.ok(await f.act(v, f.sup, 'request_changes', { note: 'SYNTHETIC: which string?' }));
    expect(k.ok(await k.get(`/v1/field/visits/${v}`, f.t1)).visit.reviewNote).toBe('SYNTHETIC: which string?'); k.ok(await f.act(v, f.t1, 'start')); await f.send(f.t1, f.note(v, 'SYNTHETIC second')); k.ok(await f.act(v, f.t1, 'submit')); k.ok(await f.act(v, f.sup, 'verify'));
    expect(k.ok(await f.send(f.t1, f.note(v, 'SYNTHETIC too late'))).results[0].result).toBe('conflict'); expect(await texts(v)).toEqual(['SYNTHETIC first', 'SYNTHETIC second']); expect((await k.sys('SELECT state FROM work_orders WHERE id=$1', [wo]))[0].state).toBe('open');
    const seen = JSON.stringify(k.ok(await k.get(`/v1/field/visits/${v}`, U.harbour))); expect(seen).toContain('not commissioning acceptance'); expect(seen).not.toMatch(/recovered|restored|repaired/i); // checked is not "works again"
  });
  it('F17 F20 F21: a second visit for the same job is its own; the customer sees the company and no name or hours; a list that ends says so, open visits first', async () => {
    const wo = await f.job(), a = await f.visit('t1', 'started', wo), b = await f.visit('t2', 'started', wo); await f.send(f.t1, f.note(a, 'SYNTHETIC a')); await f.send(f.t2, f.note(b, 'SYNTHETIC b')); expect([await texts(a), await texts(b)]).toEqual([['SYNTHETIC a'], ['SYNTHETIC b']]);
    const customer = k.ok(await k.get(`/v1/field/visits/${a}`, U.harbour)), text = JSON.stringify(customer); expect(customer.people).toEqual({}); expect(text).not.toMatch(/SYNTHETIC t1|s5\.t1@|minutes/); expect((await k.get('/v1/field/time-entries?scope=team', U.harbour)).status).toBe(403);
    await k.sys(`INSERT INTO service_visits (id,tenant_id,energy_site_id,work_order_id,provider_tenant_id,delegation_id,activity,title,state,assignee_user_id,created_by,created_at,updated_at,scheduled_start) SELECT 'svv_s5_'||n,'ten_harbour','esite_harbour_cold',$1,'ten_reap',$2,'preventive_maintenance','SYNTHETIC','assigned','usr_s5_t2','usr_s5_svc',$3,$3,$3::timestamptz + make_interval(days=>n) FROM generate_series(1,505) n`, [wo, f.delegation, k.at(0)]);
    await k.sys(`UPDATE service_visits SET state='cancelled', version=version+1, cancel_reason='SYNTHETIC finished' WHERE id LIKE 'svv_s5_%'`); const list = k.ok(await k.get('/v1/field/visits?scope=team', f.sup)); expect(list.truncated).toBe(true); expect(list.data.some((x: any) => x.id === a)).toBe(true);
  });
  it.runIf(PG)('F23 PostgreSQL, two instances: one step of two at the same moment, with one entry; the same records from two connections are stored once', async () => {
    const two = await secondInstance(k.h); try {
      for (const u of [f.sup, f.sup2, f.t1, f.svc]) await k.h.token(u);
      const step = (i: number, id: string, as: string, body: object) => (i % 2 ? k.h : two).req('POST', `/v1/field/visits/${id}/transition`, { as, body }).then((r) => r.status);
      for (let r = 0; r < 4; r++) { const v = await f.visit('t1'); k.ok(await f.act(v, f.t1, 'submit')); expect((await Promise.all([step(0, v, f.sup, { action: 'verify' }), step(1, v, f.sup2, { action: 'request_changes', note: 'SYNTHETIC no' })])).sort()).toEqual([200, 409]); expect((await k.sys(`SELECT count(*)::int n FROM service_visit_events WHERE visit_id=$1 AND action IN ('verify','request_changes')`, [v]))[0].n).toBe(1); }
      const v = await f.visit('t1'), ops = Array.from({ length: 25 }, (_, i) => f.note(v, `SYNTHETIC ${i}`)), answers = await Promise.all([0, 1, 2].map((i) => (i % 2 ? k.h : two).req('POST', '/v1/field/sync', { as: f.t1, body: { protocol: 1, operations: ops } })));
      expect(answers.map((x) => x.status)).toEqual([200, 200, 200]); expect(answers.flatMap((x) => x.json.results).filter((x: any) => x.result === 'applied')).toHaveLength(25); expect(await texts(v)).toHaveLength(25);
    } finally { await two.close(); }
  });
});
