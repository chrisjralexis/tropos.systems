// C.11C: a text of blanks is no text. A facility called "    " stood in every list and could neither be seen nor opened, and ten blanks were a reason for access
// to a customer's data. Every text of the API that has to be given counts its characters without the blanks around it.
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { h = await harness(); });
afterAll(async () => { await h.close(); });

it('blanks are refused, and what stands around a text is not stored', async () => {
  const site = { tenantId: 'ten_reap', portfolio: 'SYNTHETIC', id: 'esite_c11c_blank', segment: 'commercial', parish: 'St. George', lat: 12, lng: -61.7, dcKwp: 10 }, post = (path: string, body: object, as: string = U.energyMgr) => h.req('POST', path, { as, body });
  expect((await post('/v1/energy/sites', { ...site, name: '     ' })).status).toBe(400); expect((await post('/v1/energy/sites', { ...site, name: '  SYNTHETIC roof  ' })).status).toBe(201);
  expect((await h.req('GET', '/v1/energy/sites/esite_c11c_blank', { as: U.energyMgr })).json.name).toBe('SYNTHETIC roof');
  expect((await post('/v1/work-orders', { energySiteId: site.id, kind: 'corrective', title: '    ' })).status).toBe(400);
  expect((await post('/v1/platform/incidents', { title: 'SYNTHETIC incident', severity: 'low', note: ' '.repeat(20) }, U.admin)).status).toBe(400);
});
it('no required text in the source is counted with its blanks', () => {
  const dir = path.resolve(import.meta.dirname, '../src/modules'), words = /\b(name|title|displayName|reason|note|text|description|faultDescription|observation|recommendation|findings|message|body|manufacturer|model|serial|statement|portfolio|question|label|summary|comment|resolution): z\.string\(\)\.min\(/;
  expect(readdirSync(dir).filter((f) => f.endsWith('.ts')).flatMap((f) => readFileSync(path.join(dir, f), 'utf8').split('\n').flatMap((l, i) => (words.test(l) ? [`${f}:${i + 1}`] : [])))).toEqual([]);
});
