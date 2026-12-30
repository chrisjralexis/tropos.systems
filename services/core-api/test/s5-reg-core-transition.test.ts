// Stage 5, regression of Tropos Transition by an independent tester role (an AI): isolation, a comparison only of what is alike, releases that stay. SYNTHETIC only.
// Cases T01 to T15, written down before the first run. PostgreSQL: TEST_DATABASE_URL.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { U } from './helpers';
import { compare, decide, FOUR, kit, megawatts, official, publish, solarDiesel, submit, type Kit } from './s5-reg-core-kit';

let k: Kit; const SHARE = 're_generation_share', of = (r: any, code: string) => r.jurisdictions.find((j: any) => j.jurisdiction === code);
beforeAll(async () => { k = await kit(); });
afterAll(async () => { await k.h.close(); });
const board = async (code: string, period: string, as = official(code, 2)) => k.ok(await k.get(`/v1/transition/jurisdictions/${code}/dashboard?period=${period}`, as)), figure = (b: any, key = SHARE) => b.indicators.find((i: any) => i.indicator === key);

describe('who sees and decides what', () => {
  it('T04: every route of another country answers as for a country that does not exist', async () => {
    const id = await publish(k, 'LC', 'generation', '2021', solarDiesel(70_707, 80_808)), draft = k.ok(await submit(k, 'LC', 'generation', '2020', solarDiesel(1, 2)), 201).id;
    for (const path of ['dashboard', 'series', 'register', 'ndc', 'quality', 'releases', 'methods', 'fiscal-years', 'reporting-convention', 'report?period=2021', 'report?period=2021&format=csv', 'report?period=2021&format=evidence', 'templates/generation?period=2021']) {
      const [a, b] = await Promise.all(['LC', 'ZZ'].map((c) => k.get(`/v1/transition/jurisdictions/${c}/${path}`, official('BB', 2)))); expect([a!.status, b!.status], path).toEqual([404, 404]); expect({ ...a!.json.error, correlationId: 0 }, path).toEqual({ ...b!.json.error, correlationId: 0 }); expect((await k.get(`/v1/transition/jurisdictions/LC/${path}`)).status).toBe(401); }
    for (const x of [id, draft]) { expect((await k.get(`/v1/transition/submissions/${x}`, official('BB', 2))).status).toBe(404); expect((await k.get(`/v1/transition/releases/${x}`, official('BB', 2))).status).toBe(404); expect((await k.post(`/v1/transition/submissions/${x}/decision`, official('BB', 1), { action: 'review' })).status).toBe(404); }
    for (const [path, body] of [['method-decisions', { subjectKind: 'method', subject: SHARE, version: '2.0', decision: 'approved', institution: 'SYNTHETIC', reference: 'SYNTHETIC', decidedOn: '2026-01-01', effectiveFrom: '2026' }], ['sharing', { optIn: false, reason: 'SYNTHETIC' }]] as const) expect((await k.post(`/v1/transition/jurisdictions/LC/${path}`, official('BB', 2), body)).status, path).toBe(404);
    expect(JSON.stringify((await k.get('/v1/transition/submissions', official('BB', 2))).json)).not.toMatch(/"LC"/); expect((await k.get(`/v1/transition/regional?period=2021`, U.driver)).status).toBe(403);
  });
  it('T01 T15: neither the submitter nor the reviewer publishes, whatever roles they get; a role in one country is none in another', async () => {
    const id = k.ok(await submit(k, 'BB', 'generation', '2021', solarDiesel(10, 90)), 201).id, uid = async (e: string) => (await k.sys('SELECT id FROM users WHERE email=$1', [e]))[0].id;
    for (const i of [0, 1] as const) for (const role of ['reviewer', 'publisher']) await k.sys(`INSERT INTO transition_members (user_id,jurisdiction,role,agency_id) SELECT $1,'BB',$2,'tag_bb_ministry' WHERE NOT EXISTS (SELECT 1 FROM transition_members WHERE user_id=$1 AND jurisdiction='BB' AND role=$2)`, [await uid(official('BB', i)), role]);
    expect((await decide(k, 'BB', id, 'review', 0)).status).toBe(403); expect((await decide(k, 'BB', id, 'publish', 2)).status).toBe(409); k.ok(await decide(k, 'BB', id, 'review', 1)); expect((await decide(k, 'BB', id, 'approve', 1)).status).toBe(403); expect((await decide(k, 'BB', id, 'approve', 0)).status).toBe(403); k.ok(await decide(k, 'BB', id, 'approve', 2)); expect((await decide(k, 'BB', id, 'publish', 0)).status).toBe(403);
    await k.sys(`INSERT INTO transition_members (user_id,jurisdiction,role,agency_id) VALUES ($1,'LC','viewer','tag_lc_ministry')`, [await uid(official('BB', 2))]); const other = (await k.sys(`SELECT id FROM transition_datasets WHERE jurisdiction='LC' AND state NOT IN ('published','superseded') LIMIT 1`))[0].id;
    expect((await k.get(`/v1/transition/submissions/${other}`, official('BB', 2))).status).toBe(404); expect([403, 404]).toContain((await k.post(`/v1/transition/submissions/${other}/decision`, official('BB', 2), { action: 'review' })).status); expect((await k.post('/v1/transition/jurisdictions/LC/sharing', official('BB', 2), { optIn: false, reason: 'SYNTHETIC' })).status).toBe(403);
    await k.sys(`DELETE FROM transition_members WHERE user_id=$1 AND jurisdiction='LC'`, [await uid(official('BB', 2))]);
  });
  it('T03: a file that waits is not there for a viewer: not by its address, not in a list, not as a figure, not as a number', async () => {
    const id = k.ok(await submit(k, 'JM', 'generation', '2021', solarDiesel(31_313, 41_414)), 201).id; k.ok(await decide(k, 'JM', id, 'review')); expect((await k.get(`/v1/transition/submissions/${id}`, FOUR)).status).toBe(404);
    for (const path of ['submissions', 'jurisdictions/JM/dashboard?period=2021', 'jurisdictions/JM/quality', 'jurisdictions/JM/releases', 'jurisdictions/JM/series', 'regional?period=2021']) { const r = await k.get(`/v1/transition/${path}`, FOUR), t = JSON.stringify(r.json); expect(t.includes(id), path).toBe(false); expect(t, path).not.toMatch(/31313|41414/); }
  });
});

describe('comparison', () => {
  it('T05: a country that stops sharing is named without any figure at the next request, for everybody but itself', async () => {
    await publish(k, 'BB', 'generation', '2019', solarDiesel(23_457, 76_543)); await publish(k, 'JM', 'generation', '2019', solarDiesel(34_567, 65_433)); const before = await compare(k, 'period=2019'); expect(of(before, 'BB').measures.re_generation.value).toBe(23_457); expect(before.comparability[SHARE].comparable).toBe(true);
    k.ok(await k.post('/v1/transition/jurisdictions/BB/sharing', official('BB', 2), { optIn: false, reason: 'SYNTHETIC decision' })); const r = await compare(k, 'period=2019'); expect(of(r, 'BB')).toEqual({ jurisdiction: 'BB', name: 'Barbados', included: false, reason: expect.stringMatching(/not opted in/i) }); expect(JSON.stringify(r)).not.toMatch(/23457|76543|BB-MAIN/); expect(r.comparability[SHARE]).toMatchObject({ comparable: false, jurisdictions: ['JM'] }); expect(r.availablePeriods.every((p: any) => !p.countries.includes('BB'))).toBe(true);
    expect(figure(await board('BB', '2019')).numerator).toBe(23_457); k.ok(await k.post('/v1/transition/jurisdictions/BB/sharing', official('BB', 2), { optIn: true, reason: 'SYNTHETIC decision' }));
  });
  it('T06 T07: a figure with a part missing has no value, twelve months are not compared with a year, two methods are not compared: each with its reason', async () => {
    await publish(k, 'JM', 'generation', '2018', solarDiesel(300, 700)); await publish(k, 'BB', 'generation', '2018', (m, t) => (m !== 'generation_mwh' ? null : t === 'solar_utility' ? 100 : null)).catch(() => undefined);
    const part = k.ok(await submit(k, 'LC', 'generation', '2018', solarDiesel(100, 900), (csv) => csv.replace(/^(.*generation_mwh,diesel,)900,reported,,complete$/m, '$1,unavailable,,')), 201).id; for (const a of ['review', 'approve', 'publish']) k.ok(await decide(k, 'LC', part, a));
    const r = await compare(k, 'period=2018&jurisdictions=JM,LC'); expect(of(r, 'LC').reGenerationShare.value).toBeNull(); expect(of(r, 'LC').reGenerationShare.reason).toMatch(/\S{4}/); expect(r.comparability[SHARE].comparable).toBe(false);
    for (let m = 1; m <= 12; m++) await publish(k, 'LC', 'generation', `2017-${String(m).padStart(2, '0')}`, solarDiesel(10, 90)); await publish(k, 'BB', 'generation', '2017', solarDiesel(120, 1080)); const y = await compare(k, 'period=2017&jurisdictions=BB,LC'); expect([of(y, 'BB').reGenerationShare.value, of(y, 'LC').reGenerationShare.value]).toEqual([10, 10]); expect(y.comparability[SHARE]).toMatchObject({ comparable: false, assessment: 'incomparable' }); expect(y.comparability[SHARE].reasons.join(' ')).toMatch(/12 monthly|annual/i);
    expect((await compare(k, 'period=2017-05&jurisdictions=BB,LC')).comparability[SHARE].comparable).toBe(false);
  }, 60_000);
  it('T14: with a second grid of which nothing is known, the country has no share, and never a lower one', async () => {
    await publish(k, 'JM', 'generation', '2016', solarDiesel(400, 600)); expect(figure(await board('JM', '2016')).value).toBe(40); await k.sys(`INSERT INTO transition_systems (id,jurisdiction,name,boundary_note) VALUES ('JM-S5','JM','SYNTHETIC second grid','SYNTHETIC')`); const f = figure(await board('JM', '2016')); expect(f).toMatchObject({ value: null }); expect(f.reason).toMatch(/JM-S5|SYNTHETIC second grid|system/i);
    expect(of(await compare(k, 'period=2016'), 'JM').reGenerationShare.value).toBeNull(); await k.sys(`DELETE FROM transition_systems WHERE id='JM-S5'`);
  });
});

describe('releases', () => {
  it('T08 T09: a correction is a second version: the figure changes once, the old release stays as issued, and a row altered in the database is noticed', async () => {
    const one = await publish(k, 'BB', 'generation', '2015', solarDiesel(200, 800)), old = k.ok(await k.get(`/v1/transition/releases/${one}`, official('BB', 2))); expect(old.verified).toBe(true); const two = await publish(k, 'BB', 'generation', '2015', solarDiesel(300, 700)); expect(figure(await board('BB', '2015')).value).toBe(30); expect(of(await compare(k, 'period=2015'), 'BB').reGenerationShare.value).toBe(30);
    const again = k.ok(await k.get(`/v1/transition/releases/${one}`, FOUR)); expect([again.sha256, again.verified, JSON.stringify(again.manifest)]).toEqual([old.sha256, true, JSON.stringify(old.manifest)]); const list = k.ok(await k.get('/v1/transition/jurisdictions/BB/releases', FOUR)).releases.filter((r: any) => r.period === '2015'); expect(list.map((r: any) => [r.datasetId, r.version, r.state])).toEqual([[two, 2, 'published'], [one, 1, 'superseded']]);
    const o = await k.h.owner(); await o.query('ALTER TABLE transition_observations DISABLE TRIGGER USER'); await o.query(`UPDATE transition_observations SET value=999 WHERE dataset_id=$1 AND value=300`, [two]); await o.query('ALTER TABLE transition_observations ENABLE TRIGGER USER');
    const bad = k.ok(await k.get(`/v1/transition/releases/${two}`, FOUR)); expect(JSON.stringify(bad.reproduction)).not.toBe(JSON.stringify(k.ok(await k.get(`/v1/transition/releases/${one}`, FOUR)).reproduction)); expect(JSON.stringify(bad.reproduction)).toMatch(/false|differ|changed/i);
  });
  it('T12: an approval of a method that is taken back ends for later releases and stays in the earlier one', async () => {
    const say = async (decision: string) => { const id = k.ok(await k.post('/v1/transition/jurisdictions/JM/method-decisions', official('JM', 1), { subjectKind: 'method', subject: SHARE, version: '2.0', decision, institution: 'SYNTHETIC ministry', reference: 'SYNTHETIC 1', decidedOn: '2026-11-01', effectiveFrom: '2010' }), 201).id; expect((await k.post(`/v1/transition/method-decisions/${id}/confirm`, official('JM', 1))).status).toBe(403); expect((await k.post(`/v1/transition/method-decisions/${id}/confirm`, official('BB', 2))).status).toBe(404); k.ok(await k.post(`/v1/transition/method-decisions/${id}/confirm`, official('JM', 2))); };
    await say('approved'); const one = await publish(k, 'JM', 'generation', '2014', solarDiesel(200, 800)); expect(figure(await board('JM', '2014')).approval.status).toBe('approved'); const kept = JSON.stringify(k.ok(await k.get(`/v1/transition/releases/${one}`, FOUR)).manifest); k.h.advance(60_000);
    await say('withdrawn'); expect(figure(await board('JM', '2014')).approval.status).not.toBe('approved'); expect(figure(await board('JM', '2014')).value).toBe(20); expect(JSON.stringify(k.ok(await k.get(`/v1/transition/releases/${one}`, FOUR)).manifest)).toBe(kept);
  });
});

describe('files and periods', () => {
  it('T10 T11: a file with a doubled row, a negative value, an unknown grid or an empty "reported" value is refused with its line; nothing is stored; no formula in an export', async () => {
    const n = async () => (await k.sys('SELECT (SELECT count(*) FROM transition_datasets)::int d, (SELECT count(*) FROM transition_observations)::int o'))[0], was = await n(), row = /^(.*generation_mwh,diesel,)900(,reported.*)$/m;
    for (const [what, edit, line] of [['doubled', (c: string) => c.replace(row, '$&\n$&'), /duplicate/i], ['negative', (c: string) => c.replace(row, '$1-900$2'), /negative|≥ 0|not.*below/i], ['unknown grid', (c: string) => c.replace(row, (l) => l.replace('BB-MAIN', 'LC-MAIN')), /unknown electricity system/i], ['empty', (c: string) => c.replace(row, '$1$2'), /value/i], ['text', (c: string) => c.replace(row, '$1about 900$2'), /number|numeric|value/i], ['other year', (c: string) => c.replace(row, (l) => l.replace('2013', '2012')), /period/i]] as const) {
      const r = await submit(k, 'BB', 'generation', '2013', solarDiesel(100, 900), edit); expect(r.status, what).toBe(422); const issues = r.json.error.details.issues ?? r.json.error.details; expect(JSON.stringify(issues), what).toMatch(line); expect(issues[0].line, what).toBeGreaterThan(1); } expect(await n()).toEqual(was);
    const id = k.ok(await submit(k, 'BB', 'generation', '2013', solarDiesel(100, 900), (c) => c.replace(row, (l) => l.replace(',reported,,', ',reported,=HYPERLINK(1),'))), 201).id; for (const a of ['review', 'approve', 'publish']) k.ok(await decide(k, 'BB', id, a));
    for (const path of ['report?period=2013&format=csv', 'series?format=csv', 'quality?format=csv', 'register?format=csv']) { const r = await k.h.app.request(`/v1/transition/jurisdictions/BB/${path}`, { headers: { authorization: `Bearer ${await k.h.token(FOUR)}` } }), t = await r.text(); expect(r.status, path).toBe(200); expect(t, path).not.toMatch(/(^|,|")[=+@]/m); }
  });
  it('T13: an odd period is refused or has no data; it is never an error of the server and never zero', async () => {
    for (const p of ['2025-13', '2025-00', '2025-02-30', '25', 'abc', '2025%00']) expect((await k.get(`/v1/transition/jurisdictions/BB/dashboard?period=${p}`, FOUR)).status, p).toBe(400);
    for (const p of ['0000', '9999', '1999-07']) { const b = await board('BB', p, FOUR); for (const i of b.indicators) expect(i.value, `${p} ${i.indicator}`).toBeNull(); expect((await compare(k, `period=${p}`)).jurisdictions.every((j: any) => !j.included)).toBe(true); }
  });
  it('T05 T06: capacity of one country and generation of another are no comparison', async () => {
    await publish(k, 'BB', 'capacity', '2012', megawatts(20, 80)); await publish(k, 'LC', 'generation', '2012', solarDiesel(20, 80)); const r = await compare(k, 'period=2012&jurisdictions=BB,LC'); for (const m of Object.values<any>(r.comparability)) expect(m.comparable).toBe(false); expect(of(r, 'BB').reGenerationShare.value).toBeNull(); expect(of(r, 'LC').reCapacityShare.value).toBeNull();
  });
});
