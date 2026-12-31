// Stage 6A: what the reader of a report finds first, and what a corrected report says about itself (renderer 3.2). Facility of 50 kWp, 4.4 kWh expected for each kWp
// and day, tariffs of 1.00 and 0.40: a day of 220 kWh expected. Synthetic.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { stampAt } from '../src/services/report-words';
import { U } from './helpers';
import { bench, DAY, day, daylight, NEXT, plain, stamp } from './s1-site';

let b: Awaited<ReturnType<typeof bench>>;
beforeAll(async () => { b = await bench(); });
afterAll(async () => { await b.close(); });
/** The three parts of the summary, by their names. */
const summary = (html: string) => Object.fromEntries([...html.matchAll(/<th scope="row">(.*?)<\/th><td>(.*?)<\/td>/g)].map((m) => [m[1], plain(m[2]!)]));
/** `kwh` in the 48 quarter hours of daylight, all of it used on site; the consumption is 6 kWh in each quarter hour. */
const sunny = (kwh: number) => day(['generation', 'consumption', 'grid_import', 'grid_export'], (h) => { const g = daylight(h) ? kwh / 48 : 0; return { generation: g, consumption: 6, grid_import: Number((6 - g).toFixed(4)), grid_export: 0 }; });

describe('the summary', () => {
  it('keeps apart what was read, what is estimated and what needs review', async () => {
    const id = await b.site(); b.ok(await b.send(id, sunny(132))); // 60 % of 220
    const s = summary(await b.preview(id, 'html'));
    expect(s['What the readings show']).toBe('The facility generated 132 kWh, according to the file or portal that supplied the readings. A reading was received for every quarter hour of the day.');
    expect(s['What is estimated']).toBe('Generation was 40.0% below the 220 kWh expected for the days with readings. The expectation comes from the reference yield of the facility and does not know the weather. Savings from solar energy: EC$ 132.00, at a tariff that nobody has confirmed yet.');
    expect(s['What needs review']).toBe('Why the output was low. The readings do not show the cause. Whether the tariff is the one on the bill.');
  });
  it('says for how long nothing was generated, and that nothing waits where nothing does', async () => {
    const id = await b.site({ confirmed: true }); b.ok(await b.send(id, day(['generation'], (h) => ({ generation: daylight(h) && !(h >= 10 && h < 12) ? 5.5 : 0 })))); // two of twelve hours
    const html = await b.preview(id, 'html'), s = summary(html);
    expect(s['What the readings show']).toContain('In about 2 hours of daylight the readings show no generation.');
    expect(s['What is estimated']).toContain('Savings from solar energy are not stated, because the readings do not prove them');
    expect(plain(await b.document(await b.draft(id), 'html'))).toContain('The rates were confirmed against a bill of the utility.');
    const good = await b.site({ confirmed: true }); b.ok(await b.send(good, sunny(220)));
    expect(summary(await b.preview(good, 'html'))['What needs review']).toBe('Nothing in this report is waiting for a decision. This says nothing about the condition of the installation.');
  });
  it('names no amount and no tariff to somebody who may not see money', async () => {
    const id = await b.site(); b.ok(await b.send(id, sunny(132)));
    await b.sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ('usr_s6_reader','s6.reader@example.invalid','SYNTHETIC caretaker',false)`); await b.sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ('usr_s6_reader','ten_harbour','om_technician')`);
    const html = await b.preview(id, 'html', 's6.reader@example.invalid'); expect(summary(html)['What the readings show']).toContain('132 kWh'); expect(JSON.stringify(summary(html))).not.toMatch(/EC\$|tariff|saving/i); expect(html).not.toMatch(/EC\$|Financial assumptions/);
  });
});

describe('work in a report', () => {
  it('has the days on which it was ordered and completed, and a finished repair is not followed by the advice to send somebody', async () => {
    const id = await b.site(); b.ok(await b.send(id, sunny(132)));
    const w = b.ok(await b.h.req('POST', '/v1/work-orders', { as: U.energyMgr, body: { energySiteId: id, kind: 'corrective', title: 'SYNTHETIC: exchange the connector' } }));
    await b.sys(`UPDATE work_orders SET created_at='2026-10-31T13:00Z' WHERE id=$1`, [w.id]);
    expect(await b.preview(id, 'html')).toMatch(/Investigate generation shortfall/);
    b.ok(await b.h.req('POST', `/v1/work-orders/${w.id}/state`, { as: U.energyMgr, body: { state: 'done', findings: 'SYNTHETIC: exchanged' } }));
    await b.sys(`UPDATE work_orders SET completed_at='2026-11-01T01:00Z' WHERE id=$1`, [w.id]); // still 31 October at the facility
    const text = plain(await b.preview(id, 'html')); expect(text).toMatch(/ordered 31 Oct 2026/); expect(text).toMatch(/Done · 31 Oct 2026/); expect(text).not.toMatch(/Investigate generation shortfall/);
    expect(text).toMatch(/Confirm that the output has recovered .*Corrective work was completed: SYNTHETIC: exchange the connector \(31 Oct 2026\)\..*A completed order does not show that the output has recovered/);
  });
});

describe('a corrected report', () => {
  it('names the revision that it replaces and what the customer was told; the issued one stays as it was', async () => {
    const id = await b.site(), rows = sunny(132).split('\n'); b.ok(await b.send(id, rows.filter((r) => !r.startsWith(stamp(40))).join('\n')));
    const first = await b.issue(id), report = (await b.sys('SELECT report_id FROM energy_report_revisions WHERE id=$1', [first.rv]))[0].report_id;
    expect(first.html).not.toContain('Replaces'); expect(first.csv).not.toContain('replaces_revision');
    b.ok(await b.send(id, sunny(132)));
    const second = b.ok(await b.h.req('POST', `/v1/energy/reports/${report}/revisions`, { as: U.energyMgr, body: { reason: 'SYNTHETIC internal reason of the correction', customerNotice: 'SYNTHETIC: a quarter hour was missing; worth EC$ 2.75.' } })).id;
    for (const what of ['submit', 'approve', 'issue']) b.ok(what === 'approve' ? await b.approve(second) : await b.step(second, what));
    const html = plain(await b.document(second, 'html'));
    expect(html).toMatch(/Replaces Revision 1, issued \d+ \w+ 2026, \d\d:\d\d \(UTC−4\), which is kept unchanged as a record\. SYNTHETIC: a quarter hour was missing; worth EC\$ 2\.75\./); expect(html).not.toContain('internal reason');
    expect(await b.document(second, 'csv')).toMatch(/^replaces_revision,1\r?$/m);
    expect([await b.document(first.rv, 'html'), await b.document(first.rv, 'csv')]).toEqual([first.html, first.csv]);
    // The word to the customer may name an amount, so the edition without amounts does not hold it.
    const restricted = (await b.sys(`SELECT content FROM energy_report_artifacts WHERE revision_id=$1 AND variant='restricted' AND format='html'`, [second]))[0].content; expect(restricted).toContain('Replaces'); expect(restricted).not.toMatch(/2\.75|quarter hour was missing/);
  });
});

it('a time is the one on the clock of the facility, and says which clock', () => {
  expect(stampAt('2026-12-22T01:05:00Z', 'America/Grenada')).toBe('21 Dec 2026, 21:05 (UTC−4)'); expect(stampAt('2026-07-01T12:00:00Z', 'Europe/London')).toBe('1 Jul 2026, 13:00 (UTC+1)'); expect(stampAt('2026-01-01T12:00:00Z', 'Europe/London')).toBe('1 Jan 2026, 12:00 (UTC)'); expect(stampAt(null, 'UTC')).toBe('—');
});
it('a report is as wide as the telephone, and a review of one day is not called annual', async () => {
  const id = await b.site(); b.ok(await b.send(id, sunny(200)));
  const html = (await b.raw('GET', `/v1/energy/sites/${id}/report?kind=annual&from=${DAY}&to=${NEXT}&format=html`, U.energyMgr)).text; expect(html).toContain('<meta name="viewport" content="width=device-width,initial-scale=1">'); expect(html).toContain('Performance review by month'); expect(html).not.toMatch(/Annual performance|Battery/);
});
