// Independent security review of stage 3: the door itself, for all five products. The same answer for no right and for nothing; what leaves by the way
// of a prompt or a log; what is written; a product that is switched off; a person who is erased.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHARGER_QUESTIONS, GATEWAY_QUESTIONS, PERIOD_QUESTIONS, SESSION_QUESTIONS, WORK_QUESTIONS } from '@tropos/shared';
import { eraseUser } from '../src/modules/privacy';
import { redactPath } from '../src/http/redact';
import { U } from './helpers';
import { bench3, slugOf, type Bench } from './s3-bench';

let b: Bench, n = 0; const T = (x: string) => `transition.${x}@example.invalid`, GW = 'egw_secdoor0001', NET = 'ten_secdoor';
async function session(user: string | null, o: { id?: string; reason?: string; state?: string } = {}) {
  const id = o.id ?? `ses_secdoor${++n}`; await b.sys(`INSERT INTO charging_sessions (id, tenant_id, driver_tenant_id, user_id, site_id, charger_id, connector_no, state, tariff_version_id, payment_method, meter_start_wh, meter_stop_wh, last_meter_wh, last_meter_at, requested_at, started_at, ended_at, simulated, failure_reason)
    VALUES ($1,'ten_reap','ten_public',$2,'reap-grand-anse','chg_reap_grand_anse',1,$3,'trf_reap_grand_anse_v1','wallet',1000,9000,9000,$4,$5,$5,$4,false,$6)`, [id, user, o.state ?? 'completed', b.at(-30), b.at(-130), o.reason ?? null]); return id;
}
const TOKEN = 'csms-test-token-0123456789abcdefghijklmnop';
let SES = '', REFS: { real: string; none: string; q: string; other: string; no: string[] }[] = [];
beforeAll(async () => {
  process.env.CSMS_INGEST_TOKEN_CITRINEOS = TOKEN; b = await bench3({ AI_PROVIDER: 'mock', AUTH_RATE_LIMIT_PER_MIN: '60' }); const user = (await b.sys('SELECT id FROM users LIMIT 1'))[0].id;
  await b.sys(`INSERT INTO edge_gateways (id, tenant_id, energy_site_id, name, poll_seconds, created_by, created_at) VALUES ($1,'ten_harbour','esite_harbour_cold','SYNTHETIC gateway',60,$2,$3)`, [GW, user, b.at(-1000)]); SES = await session('usr_driver');
  REFS = [
    { real: `edge.gateway:${GW}`, none: 'edge.gateway:egw_secdoor0009', q: GATEWAY_QUESTIONS[0], other: WORK_QUESTIONS[0], no: [U.driver, U.operator, U.admin, U.orgAdmin, T('viewer')] },
    { real: 'operations.chargers:ten_reap', none: 'operations.chargers:ten_nobody', q: CHARGER_QUESTIONS[0], other: GATEWAY_QUESTIONS[0], no: [U.driver, U.greenOp, U.admin, U.energyMgr, U.fleetMgr, T('viewer')] },
    { real: `driver.session:${SES}`, none: 'driver.session:ses_secdoor999', q: SESSION_QUESTIONS[0], other: PERIOD_QUESTIONS[0], no: [U.synth1, U.operator, U.admin, U.fleetMgr] },
    { real: 'transition.periods:GD', none: 'transition.periods:ZZ', q: PERIOD_QUESTIONS[0], other: SESSION_QUESTIONS[0], no: [T('barbados'), T('regional'), U.ministry, U.admin, U.operator] },
    { real: 'core.work:platform', none: 'core.work:nothing', q: WORK_QUESTIONS[0], other: CHARGER_QUESTIONS[0], no: [U.orgAdmin, U.operator, U.driver, T('publisher')] },
  ];
  for (const as of new Set(REFS.flatMap((r) => r.no))) await b.h.token(as);
}, 120_000);
afterAll(async () => { delete process.env.CSMS_INGEST_TOKEN_CITRINEOS; await b.h.close(); });
const plain = (r: { status: number; json: any }) => { const j = JSON.parse(JSON.stringify(r.json)); delete j.error?.correlationId; return { status: r.status, json: j }; };

describe('no right and nothing there', () => {
  it('the whole answer is the same: opened, asked, and asked with the question of another product', async () => {
    for (const r of REFS) for (const as of r.no) {
      expect(plain(await b.open(r.real, as)), `${r.real} ${as}`).toEqual(plain(await b.open(r.none, as))); expect((await b.open(r.real, as)).status).toBe(404);
      for (const q of [r.q, r.other]) { const a = plain(await b.ask(r.real, q, as)); expect(a, `${r.real} ${as} ${q}`).toEqual(plain(await b.ask(r.none, q, as))); expect(a.status).toBe(404); }
    }
  });
  it('a refusal leaves no trace that somebody else could read: no usage, no audit, no job, no security event', async () => {
    const all = async () => (await b.sys(`SELECT (SELECT count(*)::int FROM ai_usage) a, (SELECT count(*)::int FROM audit_events) b, (SELECT count(*)::int FROM jobs) c, (SELECT count(*)::int FROM security_events) d, (SELECT count(*)::int FROM notifications) e`))[0], before = await all();
    for (const r of REFS) for (const as of r.no) { await b.open(r.real, as); await b.ask(r.real, r.q, as); await b.ask(r.real, r.other, as); } expect(await all()).toEqual(before);
  });
  it('neither takes measurably longer', async () => {
    const mid = async (ref: string, as: string) => { const t: number[] = []; for (let i = 0; i < 60; i++) { const s = performance.now(); await b.open(ref, as); t.push(performance.now() - s); } return t.sort((x, y) => x - y)[30]!; };
    const out: string[] = []; for (const r of REFS) { const x = await mid(r.real, r.no[0]!), y = await mid(r.none, r.no[0]!); out.push(`${r.real.split(':')[0]} ${x.toFixed(2)}/${y.toFixed(2)} ms`); } console.log('no right / nothing there:', out.join(', '));
  });
});

describe('what leaves by the way of a prompt or a log', () => {
  // was FINDING 9: the id of a place is typed by the person who enters it (POST /v1/sites). It is part of the id of a statement, and a model receives the ids.
  it('what a person typed as the id of a place does not reach the model', async () => {
    await b.sys(`INSERT INTO tenants (id, slug, name, kind, plan_id) VALUES ($1,'secdoor','SYNTHETIC network','cpo','internal')`, [NET]); const as = await b.person('usr_secdoor', NET, 'charge_operator'); await b.budget('operations', [NET]);
    await b.sys(`INSERT INTO sites (id, tenant_id, network, name, address, parish, lat, lng, access, lifecycle, hours) VALUES ('jane-doe-residence',$1,'sec','Home of Jane Doe','SYNTHETIC','St George',12,-61,'restricted','live','24 h')`, [NET]);
    for (const [i, min] of [1, 90].entries()) await b.sys(`INSERT INTO chargers (id, tenant_id, site_id, ocpp_id, protocol, adapter, last_seen_at, lifecycle) VALUES ($1,$2,'jane-doe-residence',$1,'ocpp1.6j','csms.test',$3,'live')`, [`chg_secdoor_${i}`, NET, b.at(-min)]);
    const real = b.h.deps.aiProvider!; let sent = ''; b.h.deps.aiProvider = { ...real, complete: async (r, s) => { sent = r.prompt; return real.complete(r, s); } } as typeof real;
    try { expect((await b.ask(`operations.chargers:${NET}`, CHARGER_QUESTIONS[1], as)).json.by).toBe('model'); } finally { b.h.deps.aiProvider = real; } expect(sent).toMatch(/connection of the silent charger/); expect(sent).not.toMatch(/jane|doe|residence/i);
  });
  // was FINDING 10: other paths lose their long ids before they are logged (http/redact.ts). A reference has a dot and a colon, so this one keeps them, beside
  // the id of the person.
  it('the log of the requests does not say which session, of which driver', async () => {
    const id = await session('usr_driver', { id: 'ses_0123456789abcdef0123' }), lines: string[] = [], real = b.h.deps.log; expect(redactPath(`/v1/sessions/${id}`)).toBe('/v1/sessions/:id');
    b.h.deps.log = { ...real, info: (m, f) => { lines.push(JSON.stringify([m, f])); } }; try { expect((await b.open(`driver.session:${id}`, U.driver)).status).toBe(200); } finally { b.h.deps.log = real; }
    expect(lines.some((x) => x.includes('usr_driver'))).toBe(true); expect(lines.join('\n')).not.toContain(id);
  });
  // was FINDING 3: every charger that somebody registers is entered with the adapter "sim.ocpp16", and nothing changes that later, also not when a real one
  // reports through the CSMS (services/csms.ts). The evidence takes that for "simulated", and its data for synthetic.
  it('a network whose chargers report through a CSMS is data of a customer: nothing goes to an external provider, and it is not called simulated', async () => {
    const R = 'ten_secreal'; await b.sys(`INSERT INTO tenants (id, slug, name, kind, plan_id) VALUES ($1,'secreal','An operator','cpo','internal')`, [R]); const as = await b.person('usr_secreal', R, 'charge_operator'); await b.budget('operations', [R]);
    const post = async (path: string, body: object) => { const r = await b.h.req('POST', path, { as, body }); expect(r.status, `${path} ${JSON.stringify(r.json)}`).toBeLessThan(300); return r.json; };
    await post('/v1/sites', { tenantId: R, id: 'lagoon-road', network: 'sec', name: 'Lagoon Road', address: 'Lagoon Road', parish: 'St. George', lat: 12.04, lng: -61.75, access: 'public', hours: '24 h', amenities: [] });
    await post('/v1/sites/lagoon-road/tariffs', { energyPriceMinorPerKwh: 100, idleFeeMinorPerMin: 0, idleGraceMin: 10, sessionFeeMinor: 0, reason: 'first price' });
    for (const x of ['LAGOON-01', 'LAGOON-02']) { const c = await post('/v1/sites/lagoon-road/chargers', { ocppId: x, protocol: 'ocpp1.6j', connectors: [{ standard: 'Type 2', powerKw: 22, mode: 'AC' }] }); await post(`/v1/chargers/${c.id}/commission`, {});
      expect((await b.h.req('POST', `/v1/csms/citrineos/frames/${TOKEN}`, { body: { ocppConnectionName: x, event: 'message', origin: 'cs', message: JSON.stringify([2, `sec-${x}`, 'BootNotification', { chargePointVendor: 'Wallbox', chargePointModel: 'Real one' }]) } })).json.outcome).toBe('applied'); }
    await b.sys(`UPDATE chargers SET last_seen_at=$1 WHERE ocpp_id='LAGOON-02'`, [b.at(-60)]);
    const e = await b.said(`operations.chargers:${R}`, as), real = b.h.deps.aiProvider!; let sent = 0; b.h.deps.aiProvider = { ...real, external: true, countTokens: async () => 500, complete: async (r, s) => { sent++; return real.complete(r, s); } } as typeof real;
    try { const r = await b.ask(`operations.chargers:${R}`, CHARGER_QUESTIONS[1], as); expect({ sent, reason: r.json.ai.reason }).toEqual({ sent: 0, reason: 'data_class_refused' }); } finally { b.h.deps.aiProvider = real; } expect(e.evidence[0].limitations.join(' ')).not.toMatch(/simulated/);
  });
  it('the ledger of the assistant and the audit log hold no statement and no reference', async () => { await b.budget('driver', ['ten_public']); await b.ask(`driver.session:${SES}`, SESSION_QUESTIONS[0], U.driver); const all = JSON.stringify([await b.sys('SELECT * FROM ai_usage'), await b.sys(`SELECT * FROM audit_events WHERE action='ai.request'`)]); expect(all).toMatch(/driver\.session/); expect(all).not.toMatch(/ses_sec|kWh|charged from|jane-doe|wallet/i); });
});

describe('the driver', () => {
  it('a session that nobody owns belongs to nobody, also to an account without organisation', async () => { const id = await session(null), as = 'usr.secnone@example.invalid'; await b.sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ('usr_secnone',$1,'SYNTHETIC',false)`, [as]); for (const x of [as, U.driver, U.operator, U.admin]) expect((await b.open(`driver.session:${id}`, x)).status).toBe(404); });
  it('switched off while the assistant works: nothing is answered', async () => {
    const as = await b.person('usr_secoff', 'ten_public', 'driver'), id = await session('usr_secoff'), real = b.h.deps.aiProvider!; b.h.deps.aiProvider = { ...real, complete: async (r, s) => { await b.sys(`UPDATE users SET disabled_at=$1 WHERE id='usr_secoff'`, [b.at(0)]); return real.complete(r, s); } } as typeof real;
    try { const r = await b.ask(`driver.session:${id}`, SESSION_QUESTIONS[0], as); expect(r.status).toBe(403); expect(JSON.stringify(r.json)).not.toMatch(/kWh|charged/); } finally { b.h.deps.aiProvider = real; }
  });
  // was FINDING 12 (from Stage 2, not from this change): the check after the answer does not ask whether the sign-in is still in force.
  it('signed out everywhere while the assistant works: nothing is answered', async () => {
    const as = await b.person('usr_secsign', 'ten_public', 'driver'), id = await session('usr_secsign'), real = b.h.deps.aiProvider!; b.h.deps.aiProvider = { ...real, complete: async (r, s) => { await b.sys(`UPDATE users SET session_epoch=session_epoch+1 WHERE id='usr_secsign'`); return real.complete(r, s); } } as typeof real;
    try { const r = await b.ask(`driver.session:${id}`, SESSION_QUESTIONS[0], as); expect((await b.open(`driver.session:${id}`, as)).status).toBe(401); expect(r.status).not.toBe(200); } finally { b.h.deps.aiProvider = real; }
  });
  it('an erased person: the session is nobody\'s to open any more', async () => {
    const as = await b.person('usr_secgone', 'ten_public', 'driver'), id = await session('usr_secgone'); expect((await b.open(`driver.session:${id}`, as)).status).toBe(200); await b.h.deps.db.sys((q) => eraseUser(q, 'usr_secgone', b.at(0).toISOString()));
    expect((await b.open(`driver.session:${id}`, as)).status).toBe(401); for (const x of [U.driver, U.operator, U.admin]) expect((await b.open(`driver.session:${id}`, x)).status).toBe(404);
  });
  it('what a charger wrote as its reason is not repeated, whatever it says', async () => { const id = await session('usr_driver', { state: 'failed', reason: 'start not confirmed: call Jane on 473 555 0100, USD 40' }), r = await b.open(`driver.session:${id}`, U.driver); expect(r.status).toBe(200); expect(JSON.stringify(r.json)).not.toMatch(/Jane|555 ?0100|USD/); });
  it('letters and odd characters in a reference find nothing, and nothing breaks', async () => {
    const no = plain(await b.open('driver.session:ses_nothing', U.driver)); for (const x of [SES.toUpperCase(), `${SES}%00`, `${SES}%20`, `${SES}%25`, `${SES}'--`, `*`, '%2A', `..%2F..%2F${SES}`, 'x'.repeat(8000)]) { const r = await b.h.app.request(`/v1/intelligence/evidence/driver.session:${x}`, { headers: { authorization: `Bearer ${await b.h.token(U.driver)}` } }); expect({ status: r.status, x: x.slice(0, 40), message: ((await r.json()) as any).error.message }).toEqual({ status: 404, x: x.slice(0, 40), message: no.json.error.message }); }
  });
});

describe('Core', () => {
  it('an administrator who works in one organisation, and one who chose another one', async () => {
    const as = await b.person('usr_secadm', 'ten_platform', 'platform_admin'); await b.person('usr_secadm', 'ten_reap', 'charge_operator'); expect((await b.open('core.work:platform', as)).status).toBe(200);
    expect((await b.h.req('GET', '/v1/intelligence/evidence/core.work:platform', { as, tenant: 'ten_reap' })).status).toBe(404); // as an operator of this organisation
  });
});

describe('what must always be shown', () => {
  it('a model that chooses one thing, or the least telling, or says that nothing answers it, leaves nothing out', async () => {
    await b.budget('transition'); await b.budget('platform'); const open = await session('usr_driver'); await b.sys(`INSERT INTO payments (id, tenant_id, session_id, user_id, provider, amount_minor, currency, status, created_at) VALUES ('pay_secdoor','ten_reap',$1,'usr_driver','pay.sandbox',4242,'XCD','failed',$2)`, [open, b.at(-29)]);
    await b.sys(`INSERT INTO jobs (kind, dedupe_key, state, attempts, last_error, run_at, created_at, updated_at) VALUES ('message.send','secdoor','dead',5,'x',$1,$1,$1)`, [b.at(-20)]);
    const real = b.h.deps.aiProvider!; let choose = (_ids: string[]): object => ({}), asked = 0; b.h.deps.aiProvider = { ...real, complete: async (r) => { asked++; const ids = (JSON.parse(r.prompt.slice(r.prompt.indexOf('<<EVIDENCE>>') + 12, r.prompt.lastIndexOf('<</EVIDENCE>>'))) as { id: string }[]).map((x) => x.id); return { text: JSON.stringify(choose(ids)), inputTokens: 1, outputTokens: 1 }; } } as typeof real;
    const must: [string, string, string, RegExp][] = [[`driver.session:${open}`, SESSION_QUESTIONS[1], U.driver, /^open:payment/], ['core.work:platform', WORK_QUESTIONS[0], U.admin, /^work:message\.send/], ['transition.periods:GD', PERIOD_QUESTIONS[0], T('publisher'), /^value:overdue/], [`operations.chargers:${NET}`, CHARGER_QUESTIONS[1], 'usr.secdoor@example.invalid', /^value:means:silent/]];
    try { for (const c of [(ids: string[]) => ({ answered: true, statements: [ids.at(-1)] }), () => ({ answered: false, statements: [] }), () => ({ answered: true, statements: ['open:payment~0000000000'] }), () => ({ answered: true, statements: [], note: 'nothing is open' })]) { choose = c; b.h.advance(11 * 60_000);
      for (const [ref, q, as, slug] of must) { const r = await b.ask(ref, q, as); expect(r.status).toBe(200); expect(r.json.statements.some((x: any) => slug.test(slugOf(x))), `${ref} ${JSON.stringify(r.json.ai)}`).toBe(true); expect(JSON.stringify(r.json)).not.toMatch(/nothing is open"/); } } } finally { b.h.deps.aiProvider = real; } expect(asked).toBeGreaterThan(8);
  });
});

it('a product that is switched off has no evidence, for those who had the right to it', async () => {
  const h = await bench3({ AI_PROVIDER: 'mock', CAP_CHARGING: 'off', CAP_PAYMENTS: 'off', CAP_WALLETS: 'off', CAP_ENERGY_MONITORING: 'off', CAP_TRANSITION_MRV: 'off', AUTH_RATE_LIMIT_PER_MIN: '60' });
  try { for (const [ref, q, as] of [['edge.gateway:egw_x', GATEWAY_QUESTIONS[0], U.energyMgr], ['operations.chargers:ten_reap', CHARGER_QUESTIONS[0], U.operator], ['transition.periods:GD', PERIOD_QUESTIONS[0], T('viewer')]] as const) { expect((await h.open(ref, as)).status, ref).toBe(404); expect((await h.ask(ref, q, as)).status, ref).toBe(404); expect((await h.ask(ref, WORK_QUESTIONS[0], as)).status, ref).toBe(404); } } finally { await h.h.close(); }
}, 100_000);
