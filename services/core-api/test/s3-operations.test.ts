// Tropos Operations as evidence (docs/120 §4.2): which chargers need investigation, and missing data kept apart from an outage. One small network of its
// own, so that the counts can be made by hand. A charger counts as in contact for 15 minutes (docs/handbook, STALE_AFTER_S.chargerStatus).
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CHARGER_QUESTIONS } from '@tropos/shared';
import { stateOfCharger } from '../src/services/charger-evidence';
import { U } from './helpers';
import { bench3, slugOf, type Bench } from './s3-bench';

let b: Bench, op = '', partOp = ''; const NET = 'ten_s3net', REF = `operations.chargers:${NET}`, Q = CHARGER_QUESTIONS;
const site = (id: string, name: string, lifecycle = 'live') => b.sys(`INSERT INTO sites (id, tenant_id, network, name, address, parish, lat, lng, access, lifecycle, hours) VALUES ($1,$2,'s3',$3,'SYNTHETIC','St George',12,-61,'public',$4,'24 h')`, [id, NET, name, lifecycle]);
async function charger(id: string, siteId: string, seen: number | null, status: string[], o: { alarm?: string; lifecycle?: string } = {}) {
  await b.sys(`INSERT INTO chargers (id, tenant_id, site_id, ocpp_id, protocol, adapter, last_seen_at, lifecycle) VALUES ($1,$2,$3,$4,'ocpp1.6j','csms.test',$5,$6)`, [id, NET, siteId, id.toUpperCase().replace(/_/g, '-'), seen == null ? null : b.at(-seen), o.lifecycle ?? 'live']);
  for (const [i, x] of status.entries()) await b.sys(`INSERT INTO connectors (charger_id, connector_no, tenant_id, standard, power_kw, mode, status, status_observed_at) VALUES ($1,$2,$3,'Type 2',22,'AC',$4,$5)`, [id, i + 1, NET, x, b.at(-(seen ?? 0))]);
  if (o.alarm) await b.sys(`INSERT INTO alarms (id, tenant_id, charger_id, vendor_code, severity, message, source, raised_at) VALUES ($1,$2,$3,'ocpp:GroundFailure:c1',$4,'GroundFailure: call John on 555 0100, cost 40 USD','reported',$5)`, [`alm_${id}`, NET, id, o.alarm, b.at(-60)]);
}
beforeAll(async () => {
  b = await bench3({ AI_PROVIDER: 'mock' });
  await b.sys(`INSERT INTO tenants (id, slug, name, kind, plan_id) VALUES ($1,'s3net','SYNTHETIC network','cpo','internal')`, [NET]);
  op = await b.person('usr_s3_op', NET, 'charge_operator'); await site('s3-mall', 'Cost U Less parking'); await site('s3-quay', 'Quay'); await site('s3-plan', 'Planned', 'planned'); partOp = await b.person('usr_s3_part', NET, 'charge_operator', ['s3-quay']);
  await charger('chg_s3_fault', 's3-mall', 2, ['available', 'faulted'], { alarm: 'major' });
  await charger('chg_s3_quiet', 's3-mall', 95, ['available', 'inuse']);
  await charger('chg_s3_fine', 's3-mall', 1, ['available']);
  await charger('chg_s3_still', 's3-mall', 3, ['inuse'], { alarm: 'critical' });
  await charger('chg_s3_q1', 's3-quay', 200, ['faulted']); await charger('chg_s3_q2', 's3-quay', 201, ['available']);
  await charger('chg_s3_new', 's3-quay', null, ['available']); await charger('chg_s3_shut', 's3-quay', 4, ['offline', 'offline']);
  await charger('chg_s3_plan', 's3-plan', null, ['planned']); await charger('chg_s3_gone', 's3-quay', 9000, ['offline'], { lifecycle: 'retired' });
});
afterAll(async () => { await b.h.close(); });

describe('what needs investigation', () => {
  it('counts every charger in operation once, and none that is planned or retired', async () => {
    const e = await b.said(REF, op);
    expect(e.text('value:summary')).toBe('8 chargers of this network are in operation: 1 is in contact and reports a fault, 3 have been silent for more than 15 min, 1 has never been in contact, 1 is in contact with an alarm still open, 1 is in contact and reports a connector out of service and 1 is in contact without anything to investigate.');
    expect(e.slugs.filter((x) => /^(fault|silent|never|alarm|closed)#/.test(x)).sort()).toEqual(['alarm#chg_s3_still', 'closed#chg_s3_shut', 'fault#chg_s3_fault', 'never#chg_s3_new', 'silent#chg_s3_q1', 'silent#chg_s3_q2', 'silent#chg_s3_quiet']);
    expect(JSON.stringify(e)).not.toMatch(/chg_s3_plan|chg_s3_gone/); expect(e.evidence[0].coverage).toBe(0.5);
  });
  it('groups without a charger are left out, but never that there is no fault or no silence', async () => { expect((await b.said('operations.chargers:ten_reap', U.operator)).text('value:summary')).toBe('8 chargers of this network are in operation: 1 is in contact and reports a fault, none has been silent for more than 15 min and 7 are in contact without anything to investigate.'); });
  it('a fault that the charger reports is evidence of an outage; silence never is, whatever was said before it', async () => {
    const e = await b.said(REF, op); expect(e.text('fault#chg_s3_fault')).toMatch(/in contact and reports a fault on connector 2\. That is evidence of an outage: the charger says so itself\. (It reported that .* ago|When it reported that is not recorded)\. At least one other connector does not report a fault\./);
    expect(e.text('silent#chg_s3_quiet')).toBe('This charger has not been in contact for 1 h 35 min. That is missing data and not evidence of an outage: whether it charges is not known.');
    expect(e.text('silent#chg_s3_q1')).toMatch(/^This charger has not been in contact for 3 h 20 min\. .*not evidence of an outage.* The last thing it reported was a fault on connector 1\.$/);
    for (const x of e.statements.filter((s) => slugOf(s).startsWith('silent#'))) expect(x.text).not.toMatch(/(?<!not evidence of an )outage|is broken|is down/i);
  });
  it('an alarm that is still open while the connector charges is no outage; a connector out of service is no fault', async () => { const e = await b.said(REF, op); expect(e.text('alarm#chg_s3_still')).toMatch(/no connector reports a fault now, but 1 alarm of high severity is still open for it\. That alone is no evidence of an outage/); expect(e.text('closed#chg_s3_shut')).toMatch(/connectors 1, 2 are out of service\. It reports no fault/); });
  it('whether the others at the place are silent too points to a shared connection, as a possibility', async () => { const e = await b.said(REF, op); expect(e.text('place#chg_s3_quiet')).toMatch(/3 other chargers are in contact, so the connection of the silent charger could be the reason/); expect(e.by.get('place#chg_s3_q1')!.kind).toBe('hypothesis'); expect(e.text('place#chg_s3_q1')).toMatch(/1 other charger is in contact, so the connection of the silent chargers could be/); });
  it('the last minute of contact counts: at 15 minutes in contact, after it silent', () => {
    const now = new Date('2026-11-20T15:00:00Z'), c = (min: number) => ({ lastSeenAt: new Date(now.getTime() - min * 60_000).toISOString(), connectors: [{ no: 1, status: 'faulted' }], alarms: 0 });
    expect(stateOfCharger(c(15), now)).toBe('fault'); expect(stateOfCharger(c(15.1), now)).toBe('silent'); expect(stateOfCharger({ ...c(1), lastSeenAt: null }, now)).toBe('never');
  });
  it('the text of an alarm, a driver and an amount are nowhere; a place whose name contains a word for money does not hide the evidence', async () => {
    const r = await b.open(REF, op); expect(r.status).toBe(200); const all = JSON.stringify(r.json); expect(all).not.toMatch(/John|555 0100|USD|GroundFailure|usr_/); expect(r.json.statements.find((x: any) => slugOf(x) === 'fault#chg_s3_fault').subject).toEqual({ id: 'chg_s3_fault', label: 'CHG-S3-FAULT · Cost U Less parking' });
  });
});

describe('who may see it', () => {
  it('another operator, a driver, a fleet manager, a platform administrator: as if it did not exist', async () => {
    for (const as of [U.operator, U.greenOp, U.driver, U.fleetMgr, U.admin]) { expect((await b.open(REF, as)).status, as).toBe(404); expect((await b.ask(REF, Q[0], as)).status, as).toBe(404); }
    expect((await b.open(REF)).status).toBe(401); expect((await b.open('operations.chargers:ten_nobody', op)).status).toBe(404);
  });
  it('somebody who has one site sees its chargers, is told that these are not all, and learns nothing of the others', async () => {
    const e = await b.said(REF, partOp); expect(e.text('value:summary')).toMatch(/^4 chargers at the sites you can see are in operation: none is in contact and reports a fault, 2 have been silent/);
    expect(JSON.stringify(e)).not.toMatch(/s3-mall|Cost U Less|chg_s3_(fault|quiet|fine|still)/); expect(e.evidence[0].limitations.join(' ')).toMatch(/Only the sites that you can see are counted/);
  });
});

describe('asking', () => {
  it('no charger that needs investigation is ever left out by a choice: the assistant is not asked', async () => { const r = await b.ask(REF, Q[0], op); expect(r.json.ai).toEqual({ status: 'not_asked', reason: 'one_answer' }); expect(r.json.statements).toHaveLength(8); });
  it('outage or missing data: both are always said, the assistant chooses only among the possible reasons, and it never receives a name', async () => {
    await b.budget('operations', [NET]); let seen = ''; const real = b.h.deps.aiProvider!; b.h.deps.aiProvider = { ...real, complete: async (r) => { seen = r.prompt; const last = (JSON.parse(r.prompt.slice(r.prompt.indexOf('<<EVIDENCE>>') + 12, r.prompt.lastIndexOf('<</EVIDENCE>>'))) as { id: string }[]).at(-1)!; return { text: JSON.stringify({ answered: true, statements: [last.id] }), inputTokens: 1, outputTokens: 1 }; } } as typeof real;
    const r = await b.ask(REF, Q[1], op); b.h.deps.aiProvider = real; expect(r.json.by).toBe('model'); expect(r.json.statements.filter((x: any) => /^(fault|silent|never|alarm|closed)#/.test(slugOf(x)))).toHaveLength(7); expect(r.json.statements.filter((x: any) => x.kind === 'hypothesis')).toHaveLength(1); expect(r.json.statements.map(slugOf).slice(0, 3)).toEqual(['value:summary', 'value:means:fault', 'value:means:silent']);
    expect(seen.length).toBeGreaterThan(100); expect(seen).not.toMatch(/Cost U Less|CHG-S3|Quay|chg_|s3-(mall|quay)/i);
  });
  it('without a budget the same facts come without the assistant', async () => { const r = await b.ask('operations.chargers:ten_reap', Q[1], U.operator); expect(r.status).toBe(200); expect(r.json.by).toBe('tropos'); expect(['unavailable', 'not_asked']).toContain(r.json.ai.status); });
});
