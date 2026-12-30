// C.11B, B61: one file with everything an organisation has in Energy and Field. Two invented customers; the file is read by the checker that uses
// nothing of Tropos (scripts/check-organisation-copy.mjs).
import { ZipWriter } from '../src/services/zip';
import { createHash, randomBytes } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GRANTABLE_PERMISSIONS, parseCsvRecords } from '@tropos/shared';
// @ts-expect-error a script without types
import { checkCopy, readZip } from '../../../scripts/check-organisation-copy.mjs';
import { approveReport, harness, U } from './helpers';
import { describedAnswers } from './openapi';
import { COPIES_PER_DAY } from '../src/modules/organisation-export';
import { LISTS } from '../src/services/organisation-export';
import { loadConfig } from '../src/config';

let h: Awaited<ReturnType<typeof harness>>;
const A = 'ten_harbour', B = 'ten_c11b_b', SITE = 'esite_harbour_cold', B_OWNER = 'c11b.owner@example.invalid', PART = 'c11b.part@example.invalid', PATH = '/v1/organisation/export';
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const post = async (as: string, path: string, body: unknown) => { const r = await h.req('POST', path, { as, body }); if (r.status >= 300) throw new Error(`${path}: ${r.status} ${JSON.stringify(r.json)}`); return r.json; };
const ask = async (as: string, organisationId: string) => h.app.request(PATH, { method: 'POST', headers: { authorization: `Bearer ${await h.token(as)}`, 'content-type': 'application/json' }, body: JSON.stringify({ organisationId }) });
const copy = async (as: string, id: string) => { const r = await ask(as, id); expect(r.status, r.ok ? '' : await r.clone().text()).toBe(200); return checkCopy(Buffer.from(await r.arrayBuffer())) as { manifest: any; files: Map<string, Buffer>; wrong: string[] }; };
const rows = (c: { files: Map<string, Buffer> }, list: string): Record<string, string>[] => { const [head, ...body] = parseCsvRecords(c.files.get(`data/${list}.csv`)!.toString('utf8')).map((r) => r.cells); return body.map((r) => Object.fromEntries(head!.map((k, n) => [k, r[n]!]))); };
const upload = async (as: string, type: string, id: string, name: string, kind = 'photo', bytes = Buffer.from(`%PDF-1.4 SYNTHETIC ${name}`)) => {
  const r = await h.app.request(`/v1/documents/upload?ownerType=${type}&ownerId=${id}&kind=${kind}`, { method: 'POST', headers: { authorization: `Bearer ${await h.token(as)}`, 'content-type': 'application/pdf', 'x-filename': encodeURIComponent(name) }, body: bytes });
  expect(r.status, await r.clone().text()).toBe(201); return { ...(await r.json() as { id: string }), bytes };
};
/** The copies of the last hours are those of yesterday: the audit log cannot be changed, except by the owner of the schema. */
const forget = async () => (await h.owner()).exec(`ALTER TABLE audit_events DISABLE TRIGGER USER; UPDATE audit_events SET occurred_at = occurred_at - interval '2 days' WHERE action LIKE 'organisation.export.%'; ALTER TABLE audit_events ENABLE TRIGGER USER;`);

beforeAll(async () => {
  h = await harness({ ORGANISATION_EXPORT: 'synthetic' }); describedAnswers(h, PATH);
  await sys(`INSERT INTO tenants (id, slug, name, kind, territory, products, plan_id, timezone, currency) SELECT $1,'c11b-b','SYNTHETIC second customer',kind,territory,products,plan_id,timezone,currency FROM tenants WHERE id='ten_harbour'`, [B]);
  for (const [id, email, tenant, sites] of [['usr_c11b_b', B_OWNER, B, null], ['usr_c11b_p', PART, A, [SITE]]] as const) {
    await sys(`INSERT INTO users (id, email, display_name, mfa_enrolled) VALUES ($1,$2,'SYNTHETIC C.11B person',false)`, [id, email]);
    await sys(`INSERT INTO memberships (user_id, tenant_id, role, site_ids) VALUES ($1,$2,'energy_owner',$3)`, [id, tenant, sites]);
  }
  await sys(`INSERT INTO portfolios (id, tenant_id, name) VALUES ('epf_c11b',$1,'SYNTHETIC')`, [B]);
  await sys(`INSERT INTO energy_sites (id, tenant_id, portfolio_id, name, segment, parish, territory, timezone, lat, lng, dc_kwp, ref_yield_kwh_per_kwp_day, energy_management_mode, record_kind) SELECT 'esite_c11b_b',$1,'epf_c11b','SYNTHETIC secret roof of B',segment,parish,territory,timezone,lat,lng,10,ref_yield_kwh_per_kwp_day,energy_management_mode,'synthetic' FROM energy_sites WHERE id='${SITE}'`, [B]);
  await sys(`INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, generation_kwh, source, quality, provider) SELECT $1,'esite_c11b_b','2026-07-01T04:00:00Z'::timestamptz + n * interval '15 minutes', 0.25, 'reported','good','csv_import' FROM generate_series(0, 12000) n`, [B]);
});
afterAll(async () => { await h.close(); });

describe('the copy', () => {
  it('has every record of the organisation, each file as the manifest says, and the table of what is not in it', async () => {
    const doc = await upload(U.energyMgr, 'energy_site', SITE, 'SLD roof 1.pdf', 'sld');
    const rid = (await post(U.energyMgr, `/v1/energy/sites/${SITE}/reports`, { kind: 'performance', from: '2026-07-01', to: '2026-08-01' })).revisionId as string;
    const draft = (await copy(U.harbour, A)).manifest; expect(draft.lists.find((l: any) => l.name === 'reports').records).toBe(0);
    expect(draft.notIncluded.find((n: any) => /^Drafts/.test(n.what)).records).toBe(1); // said, not shown
    await post(U.energyMgr, `/v1/energy/report-revisions/${rid}/submit`, undefined); expect((await approveReport(h, rid, U.reviewer)).status).toBe(200); await post(U.energyMgr, `/v1/energy/report-revisions/${rid}/issue`, undefined);
    const c = await copy(U.harbour, A), m = c.manifest;
    expect(c.wrong).toEqual([]); expect(m.lists.map((l: any) => l.name)).toEqual(Object.keys(LISTS));
    for (const [table, list] of [['energy_sites', 'facilities'], ['energy_devices', 'equipment'], ['energy_intervals', 'energy'], ['inspections', 'inspections']]) expect(m.lists.find((l: any) => l.name === list).records, list).toBe(Number((await sys(`SELECT count(*) n FROM ${table} WHERE tenant_id=$1`, [A]))[0].n));
    // The document and the report are the ones that were stored and issued.
    const d = m.documents.find((x: any) => x.id === doc.id); expect(d).toMatchObject({ kind: 'sld', of: `energy_site/${SITE}`, sha256: createHash('sha256').update(doc.bytes).digest('hex') });
    expect(d.file).not.toMatch(/\.\.\/|"/); expect(c.files.get(d.file)!.equals(doc.bytes)).toBe(true);
    const issued = await sys(`SELECT format, sha256, content FROM energy_report_artifacts WHERE revision_id=$1 AND variant='full' ORDER BY format`, [rid]); expect(issued.length).toBeGreaterThan(1);
    expect(m.reports.map((r: any) => [r.format, r.sha256]).sort()).toEqual(issued.map((a) => [a.format, a.sha256])); expect(m.reports[0]).toMatchObject({ revision: 1, state: 'issued' });
    expect(m).toMatchObject({ schemaVersion: 1, organisation: { id: A }, source: { version: expect.any(String), database: expect.stringMatching(/^\d{4}_/) }, status: expect.stringMatching(/^DRAFT/) });
    expect(m.complete).toBe(m.problems.length === 0); expect(c.files.get('README.txt')!.toString()).toContain('Not in this copy:');
  });
  it('gives each value of energy with its origin; what is unknown is an empty cell, never 0', async () => {
    await sys(`INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, generation_kwh, consumption_kwh, source, quality, provider, channel_provenance) VALUES ($1,'esite_c11b_b','2026-01-05T12:00:00Z',NULL,0,'reported','good','csv_import','{"consumption":{"source":"calculated","quality":"good","provider":"csv_import"}}')`, [B]);
    const all = rows(await copy(B_OWNER, B), 'energy'); expect(all).toHaveLength(12_002); // three pages
    expect(all[0]).toMatchObject({ interval_start: '2026-01-05T12:00:00.000Z', generation_kwh: '', consumption_kwh: '0.0000', source: 'reported', in_service: 'false' }); expect(JSON.parse(all[0]!.channel_provenance!)).toEqual({ consumption: { source: 'calculated', quality: 'good', provider: 'csv_import' } });
    expect(new Set(all.map((r) => r.interval_start)).size).toBe(12_002);
  });
  it('names a document that is missing, damaged or locked, and is then not called complete', async () => {
    const [lost, broken, locked] = [await upload(U.energyMgr, 'energy_site', SITE, 'lost.pdf'), await upload(U.energyMgr, 'energy_site', SITE, 'broken.pdf'), await upload(U.energyMgr, 'energy_site', SITE, 'locked.pdf')];
    const key = async (id: string) => String((await sys('SELECT storage_ref FROM documents WHERE id=$1', [id]))[0].storage_ref).replace(/^\w+:\/\//, '');
    await h.deps.objects.delete(await key(lost.id)); await h.deps.objects.put(await key(broken.id), Buffer.from('something else'), 'application/pdf'); await sys(`UPDATE documents SET state='quarantined' WHERE id=$1`, [locked.id]);
    await forget(); const c = await copy(U.harbour, A), kinds = Object.fromEntries(c.manifest.problems.map((p: any) => [p.record, p.kind]));
    expect(kinds).toMatchObject({ [lost.id]: 'missing', [broken.id]: 'damaged', [locked.id]: 'locked' }); expect(c.manifest.complete).toBe(false); expect(c.wrong).toEqual([]);
    expect(c.files.get('README.txt')!.toString()).toContain('NOT COMPLETE'); expect([...c.files.values()].some((f) => f.includes('something else'))).toBe(false);
  });
});

describe('whose records', () => {
  it('nothing of another organisation is in it, in no file', async () => {
    await forget(); const [a, b] = [await copy(U.harbour, A), await copy(B_OWNER, B)];
    const has = (c: typeof a, word: string) => [...c.files].filter(([, f]) => f.includes(word)).map(([n]) => n);
    expect(has(a, 'c11b_b')).toEqual([]); expect(has(a, 'secret roof')).toEqual([]); expect(has(b, SITE)).toEqual([]); expect(has(b, 'secret roof').length).toBeGreaterThan(0);
  });
  it('no person is in it: no name, address or identifier of anybody', async () => {
    const c = await copy(U.harbour, A), people = await sys('SELECT id, email FROM users');
    for (const [name, f] of c.files) if (!name.startsWith('reports/') && !name.startsWith('documents/')) for (const p of people) { expect(f.includes(p.email), `${name} ${p.email}`).toBe(false); expect(f.includes(p.id), `${name} ${p.id}`).toBe(false); }
    expect(rows(c, 'observations').every((r) => !('lat' in r))).toBe(true); // where a technician stood
  });
  it('REAP\'s staff, administrators, a technician, somebody with one facility only and the other customer cannot have it', async () => {
    for (const as of [U.energyMgr, U.reviewer, U.tech, U.admin, U.orgAdmin, U.driver, PART, B_OWNER]) expect((await ask(as, A)).status, as).toBe(404);
    expect((await ask(U.harbour, B)).status).toBe(404); expect((await ask(U.harbour, 'ten_nobody')).status).toBe(404); expect((await h.req('POST', PATH, { body: { organisationId: A } })).status).toBe(401);
    for (const bad of ["ten_harbour' OR 1=1", '*', ['ten_harbour'], null]) expect((await h.req('POST', PATH, { as: U.harbour, body: { organisationId: bad } })).status).toBe(400);
    expect((await h.req('GET', PATH, { as: PART })).status).toBe(403);
  });
  // Until Stage 5 this case wrote the access by hand, into a column that does not exist, and swallowed the error: no access was ever there to open anything.
  it('support access does not open it, although it is in force and opens what was granted', async () => {
    const asked = await post(U.admin, '/v1/platform/approvals', { kind: 'support_access', tenantId: A, permissions: [...GRANTABLE_PERMISSIONS], durationMinutes: 30, reason: 'SYNTHETIC case' });
    await post(U.admin2, `/v1/platform/approvals/${asked.id}/decide`, { decision: 'approve', note: 'SYNTHETIC' });
    expect((await h.req('GET', `/v1/energy/sites/${SITE}/performance`, { as: U.admin })).status).toBe(200);
    expect((await ask(U.admin, A)).status).toBe(404); expect((await h.req('GET', PATH, { as: U.admin })).status).toBe(403);
    expect(await sys(`SELECT 1 FROM audit_events WHERE action LIKE 'organisation.export.%' AND actor_user_id='usr_admin'`)).toEqual([]);
  });
});

describe('a copy that does not come to its end', () => {
  it('cannot be opened, and is recorded as broken off', async () => {
    await forget(); const objects = h.deps.objects.get; h.deps.objects.get = async () => { throw new Error('SYNTHETIC: storage away'); };
    try {
      const r = await ask(U.harbour, A); expect(r.status).toBe(200); // the answer had begun
      const parts: Uint8Array[] = []; const reader = r.body!.getReader(); await expect((async () => { for (;;) { const { done, value } = await reader.read(); if (done) return; parts.push(value); } })()).rejects.toThrow();
      expect(parts.length).toBeGreaterThan(0); expect(() => readZip(Buffer.concat(parts))).toThrow(/broke off/);
    } finally { h.deps.objects.get = objects; }
    const last = (await sys(`SELECT action, detail FROM audit_events WHERE action LIKE 'organisation.export.%' ORDER BY id DESC LIMIT 1`))[0]; expect(last).toMatchObject({ action: 'organisation.export.failed', detail: { reason: 'error' } });
    expect((await copy(U.harbour, A)).wrong).toEqual([]); // the next one is not in its way
  });
  it('a reader who goes away frees the place', async () => {
    const r = await ask(B_OWNER, B), reader = r.body!.getReader(); await reader.read(); await reader.cancel();
    await expect.poll(async () => (await sys(`SELECT count(*)::int n FROM audit_events WHERE action='organisation.export.failed' AND detail->>'reason'='reader_gone'`))[0].n).toBe(1);
    expect((await copy(B_OWNER, B)).manifest.complete).toBe(true);
  });
});

describe('a large table and a slow reader', () => {
  it('nothing is left behind for each piece that has to wait', async () => {
    const said: string[] = [], hear = (w: Error) => said.push(w.message); process.on('warning', hear);
    try {
      const zip = new ZipWriter(async () => { await new Promise((ok) => setImmediate(ok)); }, new Date('2026-12-24T00:00:00Z'));
      const file = await zip.file('large.csv', (function* () { for (let i = 0; i < 60; i++) yield randomBytes(200_000); })()); await zip.end(); await new Promise((ok) => setImmediate(ok));
      expect(file.bytes).toBe(12_000_000); expect(said.filter((m) => /listeners/i.test(m))).toEqual([]);
    } finally { process.off('warning', hear); }
  });
});

describe('repeated requests', () => {
  it('two copies of the same state are the same; only a limited number a day', async () => {
    await forget(); const [x, y] = [await copy(B_OWNER, B), await copy(B_OWNER, B)];
    expect(x.manifest.lists).toEqual(y.manifest.lists); expect(x.manifest.exportId).not.toBe(y.manifest.exportId);
    for (let i = 2; i < COPIES_PER_DAY; i++) await copy(B_OWNER, B); expect((await ask(B_OWNER, B)).status).toBe(429);
    expect((await h.req('GET', PATH, { as: B_OWNER })).json.organisations[0]).toMatchObject({ id: B, copiesToday: COPIES_PER_DAY });
    expect(Number((await sys(`SELECT count(*) n FROM security_events WHERE kind='data.export' AND user_id='usr_c11b_b'`))[0].n)).toBeGreaterThanOrEqual(COPIES_PER_DAY);
  });
  it.skipIf(!process.env.TEST_DATABASE_URL)('what is written during a copy is not in it, and a second one at the same time is refused (PostgreSQL)', async () => {
    await forget(); const before = Number((await sys('SELECT count(*) n FROM energy_intervals WHERE tenant_id=$1', [B]))[0].n);
    const r = await ask(B_OWNER, B), reader = r.body!.getReader(), parts = [(await reader.read()).value!];
    expect((await ask(B_OWNER, B)).status).toBe(409);
    await sys(`INSERT INTO energy_intervals (tenant_id, energy_site_id, interval_start, generation_kwh, source, quality, provider) SELECT $1,'esite_c11b_b','2030-01-01T00:00:00Z'::timestamptz + n * interval '15 minutes', 1, 'reported','good','csv_import' FROM generate_series(1, 500) n`, [B]);
    await sys(`UPDATE energy_sites SET name='SYNTHETIC renamed meanwhile' WHERE id='esite_c11b_b'`);
    for (;;) { const { done, value } = await reader.read(); if (done) break; parts.push(value); }
    const c = checkCopy(Buffer.concat(parts)); expect(c.wrong).toEqual([]); expect(c.manifest.lists.find((l: any) => l.name === 'energy').records).toBe(before); expect(rows(c, 'facilities')[0]!.name).not.toContain('renamed');
    expect((await copy(B_OWNER, B)).manifest.lists.find((l: any) => l.name === 'energy').records).toBe(before + 500);
  });
});

describe('not available until REAP has decided', () => {
  it('is off by default, says why, and production refuses it', async () => {
    const off = await harness();
    try {
      expect((await off.req('POST', PATH, { as: U.harbour, body: { organisationId: A } }))).toMatchObject({ status: 409, json: { error: { details: { reason: 'not_approved' } } } });
      expect((await off.req('GET', PATH, { as: U.harbour })).json).toMatchObject({ available: false, reason: 'not_approved', organisations: [{ id: A, records: null }] });
    } finally { await off.close(); }
    expect(() => loadConfig({ TROPOS_ENV: 'production', DEPLOYMENT_PROFILE: 'energy_production', ORGANISATION_EXPORT: 'synthetic' } as never)).toThrow(/ORGANISATION_EXPORT/);
  }, 60_000);
});

describe('every table is thought of', () => {
  it('a table with energy or field records is in the copy, or in the list of what is not', async () => {
    const tables = (await sys(`SELECT c.table_name AS t FROM information_schema.columns c JOIN information_schema.tables x USING (table_schema, table_name) WHERE c.table_schema='public' AND x.table_type='BASE TABLE' AND c.column_name IN ('energy_site_id','visit_id','revision_id') GROUP BY 1 ORDER BY 1`)).map((r) => r.t as string);
    const used = Object.values(LISTS).map((l) => l.from).join(' '), notOn = ['edge_', 'field_sync_operations', 'field_time_entries', 'energy_report_events', 'energy_report_artifacts', 'energy_source_precedence', 'report_schedules', 'telemetry_raw', 'integration_connections', 'sites'];
    expect(tables.filter((t) => !new RegExp(`\\b${t}\\b`).test(used) && !notOn.some((n) => t.startsWith(n)))).toEqual([]);
  });
});
