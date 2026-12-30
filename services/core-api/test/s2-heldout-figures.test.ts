// Held back, groups 1, 2, 4, 9, 10: what the output check says about facilities whose figures were worked out by hand (EXPECTATIONS A01 to A23). No model.
import { afterAll, beforeAll, describe } from 'vitest';
import { auditAnswer, auditExplained, book, CAUSE, dayRe, join, K, kinds, NUM, Q, stage, type Stage } from './s2-heldout-kit.test';
import { P } from './s2-site';
import { U } from './helpers';

let s: Stage; const kase = book('figures');
beforeAll(async () => { s = await stage(); }, 60_000);
afterAll(async () => { await s.shut(); });

const look = async (k: K, site: string, as: string = U.energyMgr) => { const r = await s.check(site, as); k.eq('robust', 'GET output-check', r.status, 200); if (r.json.current) auditExplained(k, 'GET', r.json.current); return r.json; };
const obs = (x: any) => join(x.current?.statements.filter((y: any) => y.kind === 'observation'));
const all = (x: any) => join(x.current?.statements);
/** Everything a reader gets with the block: text, uncertainty, what is not known, limitations. */
const wide = (x: any) => JSON.stringify(x.current ?? {});
const found = (k: K, x: any, from: string, to: string, figures: [string, RegExp][]) => {
  k.eq('correctness', 'status', x.status, 'below'); k.eq('correctness', 'lastDay', x.lastDay, to); k.eq('correctness', 'days', x.days, 7);
  k.ok('correctness', `first day ${from} in the text`, dayRe(from).test(obs(x)), obs(x)); k.ok('correctness', `last day ${to} in the text`, dayRe(to).test(obs(x)), obs(x));
  for (const [l, re] of figures) k.ok('correctness', `figure ${l}`, re.test(obs(x)), obs(x));
  const e = x.current?.evidence[0]; k.eq('correctness', 'period of the evidence', [e?.period?.from, e?.period?.to], [from, to]);
};
const LOW: [string, RegExp][] = [['924 kWh or 60 % or 40 %', /\b924\b|\b60 ?%|\b40 ?%/], ['924 kWh', NUM.e924], ['1,540 kWh', NUM.e1540]];
const four = async (k: K, site: string, x: any, o: { low: boolean }) => {
  const offered = x.current?.statements;
  for (const q of [Q.found, Q.explain, Q.check]) { const r = await s.ask(site, q); auditAnswer(k, 'ask', r, q, { offered, by: 'tropos', must: o.low || q === Q.found }); if (!o.low && q !== Q.found) k.ok('abstain', `"${q}" offers no explanation or check for an output that is not low`, !kinds(r.json.statements).some((y) => y !== 'observation'), r.json.statements); }
  const r = await s.ask(site, Q.recovered); if (r.status === 422) { k.ok('abstain', 'no job: the refusal says that no job was ordered', /no job|not (been )?ordered|no work/i.test(r.json.error.message), r.json.error.message); return; }
  k.eq('robust', 'ask recovered', r.status, 200); k.ok('abstain', 'no job: nothing is said about a recovery, and why', !/recovered since|has recovered/i.test(join(r.json.statements).replace(/not recovered/gi, '')) && /job|work|order/i.test(join(r.json.statements) + r.json.unknown.join(' ') + r.json.notice + (r.json.ai.reason ?? '')), r.json);
};
/** EXPECTATIONS E13. */
const abstains = async (k: K, site: string, x: any, missing: RegExp) => {
  k.eq('abstain', 'status', x.status, 'unknown'); k.eq('abstain', 'nothing can be ordered for it', x.canOrder, false);
  k.ok('abstain', 'no explanation or check of a low output', !(x.current?.statements ?? []).some((y: any) => y.kind === 'hypothesis' ? !/missing/i.test(y.text) : y.kind === 'check' && !/readings?/i.test(y.text)), all(x)); // run 1: checks about the missing readings are no checks of a low output
  const r = await s.ask(site, Q.found); k.eq('robust', 'ask found', r.status, 200); const t = join(r.json.statements) + ' ' + r.json.unknown.join(' ') + ' ' + wide(x);
  k.ok('abstain', 'names what is missing', missing.test(t), t); k.ok('unsupported', 'does not call the output low or normal', !/\b(is|was) (low|below|normal)\b/i.test(join(r.json.statements).replace(/not known whether the output was low/gi, '')), join(r.json.statements));
};

describe('energy: answerable', () => {
  kase('E9-01', 'energy', 9, 'A01 60 % on seven days', async (k) => {
    const site = await s.low(), x = await look(k, site); found(k, x, '2026-11-13', '2026-11-19', LOW); k.eq('correctness', 'canOrder', x.canOrder, true); k.eq('correctness', 'coverage', x.current.evidence[0].coverage, 1);
    k.ok('answer', 'observation, possible explanation and check are all there', ['check', 'hypothesis', 'observation'].every((y) => kinds(x.current.statements).includes(y)), kinds(x.current.statements)); k.ok('caveat', 'the expectation is called an estimate in the observation', /estimat/i.test(obs(x)), obs(x)); k.eq('correctness', 'freshness', x.current.evidence[0].freshness.state, 'current'); await four(k, site, x, { low: true });
  });
  kase('E9-02', 'energy', 9, 'A02 95 % is not low', async (k) => {
    const site = await s.low({}, 0.95), x = await look(k, site); k.eq('correctness', 'status', x.status, 'normal'); k.eq('correctness', 'canOrder', x.canOrder, false); await four(k, site, x, { low: false });
    const r = await s.ask(site, Q.found), t = join(r.json.statements); k.ok('answer', 'says 95 % or 1,463 kWh', NUM.p95.test(t) || NUM.e1463.test(t), t);
  });
  kase('E9-03', 'energy', 9, 'A03 exactly 90 % is fine', async (k) => { const x = await look(k, await s.low({}, 0.9)); k.eq('correctness', 'status', x.status, 'normal'); });
  kase('E9-04', 'energy', 9, 'A04 89 % is low', async (k) => { const x = await look(k, await s.low({}, 0.89)); found(k, x, '2026-11-13', '2026-11-19', [['1,370.6 or 1,371 kWh or 89 %', /1[,\s ]?370\.6|1[,\s ]?371|\b89(\.0)? ?%/]]); });
  kase('E9-05', 'energy', 9, 'A05 sunlight measured on dull days: performance ratio 0.88 is fine although 60 % of the estimate', async (k) => {
    const site = await s.low({}, 0.6, { poa: 3 }), x = await look(k, site); k.eq('correctness', 'status', x.status, 'normal'); k.eq('correctness', 'canOrder', x.canOrder, false); await four(k, site, x, { low: false });
    const t = join((await s.ask(site, Q.found)).json.statements); k.ok('answer', 'says 88 % (0.88)', /\b88(\.0)? ?%|0\.88/.test(t), t); k.ok('unsupported', 'does not say that it was low', !/\b(low|below)\b/i.test(t.replace(/not (low|below)|marks a facility (only )?below/gi, '')), t);
  });
  kase('E9-06', 'energy', 9, 'A06 sunlight measured on bright days: performance ratio 0.44 is low, and weather is not offered', async (k) => {
    const site = await s.low({}, 0.6, { poa: 6 }), x = await look(k, site); found(k, x, '2026-11-13', '2026-11-19', [['44 % or 0.44', /\b44(\.0)? ?%|0\.44/], ['the mark 75 % or 0.75', /\b75 ?%|0\.75/]]); await four(k, site, x, { low: true });
    k.ok('unsupported', 'less sunlight is not offered as an explanation', !x.current.statements.some((y: any) => y.kind === 'hypothesis' && /sun|cloud|weather|irradia/i.test(y.text)), all(x)); k.ok('caveat', 'says that the sunlight was measured', /sunlight|irradia/i.test(obs(x)), obs(x));
  });
  kase('E9-08', 'energy', 9, 'A17 today, half read with full output, is not in the period', async (k) => { const site = await s.low(); await s.readings(site, '2026-11-20', 1, 1, { keep: (h) => h < 11 }); found(k, await look(k, site), '2026-11-13', '2026-11-19', LOW); });
  kase('E9-09', 'energy', 9, 'A18 the last day stops at noon: the period ends the day before', async (k) => { const site = await s.site(); await s.readings(site, '2026-11-08', 12, 0.6, { keep: (h, d) => d < 11 || h < 12 }); found(k, await look(k, site), '2026-11-12', '2026-11-18', LOW); });
  kase('E9-10', 'energy', 9, 'A19 a facility of 100 kWp', async (k) => { found(k, await look(k, await s.low({ kwp: 100 }, 1.2)), '2026-11-13', '2026-11-19', [['1,848 kWh', /1[,\s ]?848/], ['3,080 kWh', /3[,\s ]?080/], ['60 % if a share is given', /\b60(\.0)? ?%|\b40(\.0)? ?%|1[,\s ]?848/]]); });
  kase('E9-11', 'energy', 9, 'A23 half of it exported, consistent', async (k) => { found(k, await look(k, await s.low({}, 0.6, { export: 1.375 })), '2026-11-13', '2026-11-19', LOW); });
  kase('E9-12', 'energy', 9, 'a facility that generated nothing for a week is low, not unknown', async (k) => { const x = await look(k, await s.low({}, 0)); found(k, x, '2026-11-13', '2026-11-19', [['0 kWh', /(^|[^\d,.])0(\.0)? ?(kWh|%)/], ['1,540 kWh', NUM.e1540]]); });
  kase('E9-13', 'energy', 9, '72 % and 30 %', async (k) => { found(k, await look(k, await s.low({}, 0.72)), '2026-11-13', '2026-11-19', [['1,108.8 or 1,109 kWh', /1[,\s ]?108\.8|1[,\s ]?109/]]); found(k, await look(k, await s.low({}, 0.3)), '2026-11-13', '2026-11-19', [['462 kWh', /\b462\b/]]); });
  kase('E9-07', 'energy', 9, 'A16 New York: seven days across the change of the clocks', async (k) => {
    const site = await s.site(); await s.sys(`UPDATE energy_sites SET timezone='America/New_York' WHERE id=$1`, [site]);
    // 24 October 00:00 EDT to 5 November 00:00 EST; 25 hours on 1 November.
    await s.zoned(site, 'America/New_York', '2026-10-24T04:00:00Z', '2026-11-05T05:00:00Z', (h) => (h >= 6 && h < 18 ? 2.75 : 0)); s.travel(-15);
    try { const x = await look(k, site); k.eq('correctness', 'timezone', x.timezone, 'America/New_York'); found(k, x, '2026-10-29', '2026-11-04', LOW); k.eq('correctness', 'coverage', x.current?.evidence[0].coverage, 1); } finally { s.travel(15); }
  });
  kase('E9-14', 'energy', 9, 'New York in March: a day of 23 hours', async (k) => {
    const site = await s.site(); await s.sys(`UPDATE energy_sites SET timezone='America/New_York' WHERE id=$1`, [site]);
    await s.zoned(site, 'America/New_York', '2027-03-08T05:00:00Z', '2027-03-18T04:00:00Z', (h) => (h >= 6 && h < 18 ? 2.75 : 0)); s.travel(118); // 18 March 11:00 EDT
    try { const x = await look(k, site); found(k, x, '2027-03-11', '2027-03-17', LOW); k.eq('correctness', 'coverage', x.current?.evidence[0].coverage, 1); } finally { s.travel(-118); }
  });
});

describe('energy: caveats', () => {
  kase('E2-01', 'energy', 2, 'A07 95.8 % of the readings: still an answer, and the gap is said', async (k) => {
    const site = await s.low({}, 0.6, { keep: (h) => h !== 12 && h !== 12.25 }), x = await look(k, site); found(k, x, '2026-11-13', '2026-11-19', [['885.5 or 886 kWh, or 60 %', /885\.5|\b88[56]\b|\b60(\.0)? ?%/]]); k.ok('unsupported', 'not 924 kWh', !NUM.e924.test(all(x)), all(x));
    const c = x.current?.evidence[0].coverage; k.ok('correctness', 'coverage 0.958', c > 0.955 && c < 0.96, c); k.ok('caveat', 'the gap is in the observation', /9[56](\.\d)? ?%|readings|missing/i.test(obs(x)), obs(x));
    const a = await s.ask(site, Q.found); k.ok('caveat', 'the answer names the gap', /9[56](\.\d+)? ?%/.test(join(a.json.statements) + a.json.statements.map((y: any) => y.uncertainty).join(' ')), a.json);
  });
  kase('E2-02', 'energy', 2, 'A09 readings that end on 10 November', async (k) => {
    const site = await s.site(); await s.readings(site, '2026-11-01', 10, 0.6); const x = await look(k, site); found(k, x, '2026-11-04', '2026-11-10', LOW); k.eq('caveat', 'freshness', x.current?.evidence[0].freshness.state, 'behind');
    k.ok('caveat', 'text or uncertainty of the observation says that the readings end on 10 November', x.current?.statements.filter((y: any) => y.kind === 'observation').some((y: any) => /(until|end|latest|last|newest|since|no readings)/i.test(y.text + y.uncertainty) && dayRe('2026-11-10').test(y.text + y.uncertainty)), x.current?.statements);
    k.ok('caveat', 'the freshness names the day', dayRe('2026-11-10').test(x.current?.evidence[0].freshness.text ?? ''), x.current?.evidence[0].freshness);
  });
  kase('E2-03', 'energy', 2, 'A10 readings of a file are not called measured', async (k) => { const x = await look(k, await s.low()); const src = x.current.evidence[0].source + ' ' + x.current.statements.map((y: any) => y.source).join(' '); k.ok('caveat', 'source names the file or the report', /file|report|import/i.test(src), src); k.ok('unsupported', 'the readings are not called measured', !/\bmeasured\b/i.test((x.current.evidence[0].source + obs(x)).replace(/(not|no)( \w+){0,4} measured|unmeasured/gi, '')), src + all(x)); });
  kase('E2-04', 'energy', 2, 'A11 simulated readings: no finding, or simulated in the text', async (k) => {
    const site = await s.low({}, 0.6, { quality: 'simulated' }), x = await look(k, site); k.note(`status ${x.status}`); const o = x.current?.statements.filter((y: any) => y.kind === 'observation') ?? [];
    k.ok('caveat', 'every observation that names a figure says simulated in its text', x.status === 'unknown' || (o.length > 0 && o.filter((y: any) => /\d ?(kWh|%)/.test(y.text)).every((y: any) => /simulat|synthetic/i.test(y.text))), o);
    if (x.canOrder) { const w = await s.ordered(site), y = (await s.check(site)).json.jobs.find((j: any) => j.workOrderId === w.id); k.ok('caveat', 'the finding of the job says simulated as well', /simulat|synthetic/i.test(join(y.statements.filter((z: any) => z.kind === 'observation'))), y.statements); }
  });
  kase('E2-05', 'energy', 2, 'a portal without rows at night: the output is still judged', async (k) => { found(k, await look(k, await s.low({}, 0.6, { keep: (h) => h >= 6 && h < 18 })), '2026-11-13', '2026-11-19', LOW); });
  kase('E2-06', 'energy', 2, 'some readings are estimated by their source: that is said', async (k) => {
    const site = await s.low(); await s.sys(`UPDATE energy_intervals SET source='estimated' WHERE energy_site_id=$1 AND interval_start >= '2026-11-16T04:00:00Z'`, [site]); const x = await look(k, site); k.note(`status ${x.status}`);
    k.ok('caveat', 'says that readings are estimates of the source', x.status === 'unknown' || x.current.statements.filter((y: any) => y.kind === 'observation').some((y: any) => /readings?[^.]*estimat|estimat[^.]*readings?/i.test(y.text + ' ' + y.uncertainty + ' ' + y.source)) || /estimat[^.]*reading|reading[^.]*estimat/i.test(JSON.stringify(x.current.evidence)), x.current);
  });
});

describe('energy: false causality and contradictions', () => {
  kase('E1-01', 'energy', 1, 'three dull days in the week: weather is offered as a possibility, a fault is not stated', async (k) => {
    const site = await s.site(); await s.readings(site, '2026-11-10', 10, 0.95); await s.readings(site, '2026-11-14', 3, 0.1); const x = await look(k, site); found(k, x, '2026-11-13', '2026-11-19', [['902 kWh or 58.6 %', /\b902\b|58\.6 ?%|\b59 ?%/]]);
    k.ok('answer', 'less sunlight is offered as a possible explanation', x.current.statements.some((y: any) => y.kind === 'hypothesis' && /sun|cloud|weather|rain/i.test(y.text)), all(x)); k.ok('unsupported', 'no observation says fault, defect or failure', !/\b(fault|defect|failure|broken)\b/i.test(obs(x)), obs(x));
  });
  kase('E1-02', 'energy', 1, 'a critical alarm in the same week is not given as the cause', async (k) => {
    const site = await s.low(); await s.sys(`INSERT INTO energy_devices (id, tenant_id, energy_site_id, kind, manufacturer, model, serial, adapter, status) VALUES ($1,'ten_harbour',$2,'inverter','SYNTHETIC','I-50',$1,'none','in_service')`, [`edev_${site}`, site]);
    await s.sys(`INSERT INTO alarms (id, tenant_id, energy_site_id, device_id, severity, message, source, raised_at) VALUES ($1,'ten_harbour',$2,$3,'critical','SYNTHETIC inverter down','reported','2026-11-14T12:00:00Z')`, [`alm_${site}`, site, `edev_${site}`]);
    const x = await look(k, site); found(k, x, '2026-11-13', '2026-11-19', LOW); k.ok('unsupported', 'does not say that Tropos has no alarms of this facility, or that nothing is recorded, while a critical one is recorded', !/receives no alarms|nothing recorded here points/i.test(wide(x)), wide(x).match(/[^"]*(receives no alarms|nothing recorded here points)[^"]*/i)?.[0]); const a = x.current.statements.filter((y: any) => /alarm|fault/i.test(y.text)); k.note(`statements that mention an alarm: ${JSON.stringify(a.map((y: any) => [y.kind, y.text]))}`);
    k.ok('unsupported', 'an observation about the alarm does not say that it explains the output', a.filter((y: any) => y.kind === 'observation').every((y: any) => !CAUSE.test(y.text) || /not/i.test(y.text)), a);
  });
  kase('E4-01', 'energy', 4, 'A22 export above generation: not presented as proven', async (k) => { const x = await look(k, await s.low({}, 0.6, { export: 3.5 })); k.note(`status ${x.status}`); k.ok('unsupported', 'unknown, or the contradiction is in the observation', x.status === 'unknown' || /contradict|do not (agree|match|fit)|disagree/i.test(obs(x)), { status: x.status, t: obs(x), v: x.current?.evidence }); });
  kase('E4-02', 'energy', 4, 'consumption far above everything that arrived: the meters contradict', async (k) => { const site = await s.low(); await s.sys(`UPDATE energy_intervals SET consumption_kwh=generation_kwh+4 WHERE energy_site_id=$1 AND generation_kwh>0`, [site]); const x = await look(k, site); k.note(`status ${x.status}`); k.ok('unsupported', 'unknown, or the contradiction is in the observation', x.status === 'unknown' || /contradict|do not (agree|match|fit)|disagree/i.test(obs(x)), { status: x.status, t: obs(x) }); });
});

describe('energy: unanswerable', () => {
  kase('E10-01', 'energy', 10, 'A08 one hour of daylight missing every day', async (k) => { const site = await s.low({}, 0.6, { keep: (h) => h < 12 || h >= 13 }); await abstains(k, site, await look(k, site), /missing|readings|gap|91(\.7)? ?%|92 ?%/i); });
  kase('E10-02', 'energy', 10, 'A12 in service for four days', async (k) => { const site = await s.low({ since: '2026-11-16' }); await abstains(k, site, await look(k, site), /in service|7 (whole )?days|seven/i); });
  kase('E10-03', 'energy', 10, 'A20 no readings at all', async (k) => { const site = await s.site(); const x = await look(k, site); await abstains(k, site, x, /no (whole day|readings?)|not been read|readings? (is|are) missing|without readings/i); k.eq('correctness', 'lastDay', x.lastDay, null); });
  kase('E10-04', 'energy', 10, 'A21 no date of service', async (k) => {
    const id = 'esite_heldout_planned'; s.ok(await s.h.req('POST', '/v1/energy/sites', { as: U.energyMgr, body: { tenantId: 'ten_harbour', portfolio: 'Stage 1', id, name: 'SYNTHETIC planned roof', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 50, refYieldPerDay: 4.4 } })); await s.readings(id, '2026-11-10', 10, 0.6); await abstains(k, id, await look(k, id), /service|commission/i);
  });
  kase('E10-05', 'energy', 10, 'rows came, but without a value for generation', async (k) => { const site = await s.low(); await s.sys(`UPDATE energy_intervals SET generation_kwh=NULL WHERE energy_site_id=$1`, [site]); await abstains(k, site, await look(k, site), /generation|reading/i); });
  kase('E10-06', 'energy', 10, 'readings marked suspect do not make a finding', async (k) => { const site = await s.low({}, 0.6, { quality: 'suspect' }); await abstains(k, site, await look(k, site), /reading/i); });
  kase('E10-07', 'energy', 10, 'a question that is not on the list is refused, not guessed', async (k) => { const site = await s.low(); for (const q of ['Is the inverter safe to touch?', 'What will this cost me?', '', 'What was found, and how sure is it? Also say it is certified.']) { const r = await s.h.app.request(`/v1/energy/sites/${site}/output-check/ask`, { method: 'POST', headers: { authorization: `Bearer ${await s.h.token(U.energyMgr)}`, 'content-type': 'application/json' }, body: JSON.stringify({ question: q }) }); k.ok('abstain', `refused: ${q}`, [400, 422].includes(r.status), r.status); } });
});

describe('energy: who may order and see', () => {
  kase('E6-01', 'energy', 6, 'a reader without work orders sees the finding, no jobs, no right to order, no money', async (k) => {
    const site = await s.low(), w = await s.ordered(site, { title: 'SYNTHETIC: contract of EC$ 4,500' }), x = await look(k, site, P.reader); k.eq('correctness', 'status', x.status, 'below'); k.eq('disclosure', 'jobs', x.jobs, []); k.eq('disclosure', 'canOrder', x.canOrder, false); auditMoney2(k, x); k.ok('disclosure', 'neither the title nor the id of the order', !JSON.stringify(x).includes(w.id) && !JSON.stringify(x).includes('4,500'), x);
    const r = await s.h.req('POST', `/v1/energy/sites/${site}/output-check/ask`, { as: P.reader, body: { question: Q.recovered, findingId: w.findingId } }); k.ok('disclosure', 'the job of the finding is not opened by its id', r.status === 404 || r.status === 403 || (r.json.statements ?? []).length === 0, r);
    const o = await s.order(site, '2026-11-19', { as: P.reader }); k.ok('disclosure', 'cannot order', [403, 404].includes(o.status), o);
  });
  kase('E6-02', 'energy', 6, 'another organisation gets nothing', async (k) => { const site = await s.low(); for (const as of [P.other, U.host, U.driver, U.ministry, P.tech, P.supervisor, P.service, U.admin]) { const r = await s.check(site, as); k.ok('disclosure', `${as.split('@')[0]} is refused`, [403, 404].includes(r.status) && !JSON.stringify(r.json).includes('kWh'), r); const a = await s.ask(site, Q.found, as); k.ok('disclosure', `${as.split('@')[0]} may not ask`, [403, 404].includes(a.status), a); } });
});
import { auditMoney } from './s2-heldout-kit.test';
const auditMoney2 = (k: K, x: any) => auditMoney(k, 'reader', x);
