// Independent security review of stage 3: GET /v1/transition/jurisdictions/{code}/quality after the refactoring. With DUMP=<file> it writes what every
// role gets, to compare this version with the one before it.
import { writeFileSync } from 'node:fs';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { TRANSITION_DATASETS, TRANSITION_USERS } from '@tropos/shared/fixtures';
import { harness, U } from './helpers';

const T = (x: string) => `transition.${x}@example.invalid`; let h: Awaited<ReturnType<typeof harness>>; const sys = (t: string, p: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(t, p)).then((r) => r.rows);
beforeAll(async () => { h = await harness({ AUTH_RATE_LIMIT_PER_MIN: '60' }); }); afterAll(async () => { await h.close(); });
it('what every role gets', async () => {
  const f = (TRANSITION_DATASETS as any[]).find((d) => d.id === 'tds_gd_ev_2025')!, ids: string[] = [];
  for (const y of ['2024', '2023']) { const r = await h.req('POST', '/v1/transition/submissions', { as: T('stats-data'), body: { jurisdiction: 'GD', agencyId: 'tag_gd_stats', kind: 'ev', title: `Vehicles ${y}`, period: y, sourceStatement: 'SYNTHETIC test file for the review', csv: f.csv.replaceAll('2025', y), synthetic: true } }); expect(r.status).toBe(201); ids.push(r.json.id); }
  expect((await h.req('POST', `/v1/transition/submissions/${ids[1]}/decision`, { as: T('reviewer'), body: { action: 'return', note: 'SYNTHETIC: a figure is missing' } })).status).toBe(200);
  const mixed: Record<string, [string, string][]> = { 'mix.viewer.contributor@example.invalid': [['tag_gd_utility', 'viewer'], ['tag_gd_utility', 'contributor']], 'mix.contributor.reviewer@example.invalid': [['tag_gd_utility', 'contributor'], ['tag_gd_utility', 'reviewer']], 'mix.viewer.publisher@example.invalid': [['tag_gd_ministry', 'viewer'], ['tag_gd_ministry', 'publisher']] };
  for (const [email, roles] of Object.entries(mixed)) { const id = `usr_${email.split('@')[0]!.replaceAll('.', '_')}`; await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ($1,$2,'SYNTHETIC',false)`, [id, email]); for (const [a, r] of roles) await sys(`INSERT INTO transition_members (user_id, jurisdiction, agency_id, role) VALUES ($1,'GD',$2,$3)`, [id, a, r]); }
  const people = [...(TRANSITION_USERS as readonly any[]).filter((u) => ['GD', 'BB', null].includes(u.jurisdiction)).map((u) => u.email), ...Object.keys(mixed), U.admin, U.ministry, U.driver], out: Record<string, unknown> = {};
  for (const as of people) for (const code of ['GD', 'BB', 'gd', 'ZZ']) { const r = await h.req('GET', `/v1/transition/jurisdictions/${code}/quality`, { as }); const csv = await h.app.request(`/v1/transition/jurisdictions/${code}/quality?format=csv`, { headers: { authorization: `Bearer ${await h.token(as)}` } }); if (r.json?.error) delete r.json.error.correlationId;
    out[`${as} ${code}`] = { status: r.status, json: JSON.parse(JSON.stringify(r.json).replaceAll(ids[0]!, 'ID0').replaceAll(ids[1]!, 'ID1')), csv: csv.status === 200 ? await csv.text() : csv.status }; }
  if (process.env.DUMP) writeFileSync(process.env.DUMP, JSON.stringify(out, null, 1));
  // Only who sees every submission of the country is told that something was not submitted.
  if (!process.env.DUMP) for (const [k, v] of Object.entries(out) as [string, any][]) if (v.status === 200) expect(v.json.datasets.some((d: any) => d.state === 'not submitted'), k).toBe(/review|publish|barbados@/.test(k));
}, 100_000);
