// C.10.8: what the first offering answers (import, reports, commissioning, equipment, connections, permission for a service partner, documents)
// and the administration of requests about personal data, held against docs/api/openapi.yaml. One walk through each; the rules themselves are
// tested where they belong. Synthetic data only.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/http/app';
import { COMMISSIONING_ITEMS } from '../src/modules/energy-commissioning';
import { ackReport, approveReport, harness, U } from './helpers';
import { describedAnswers, operationsOf, problemsOf } from './openapi';

let h: Awaited<ReturnType<typeof harness>>, seen: Set<string>;
const AREA = /^\/v1\/(energy\/(sites\/\{id\}\/(import|report\/acknowledgements|reports|commissioning|legacy-commissioning|commissioning-corrections|update|devices|onboarding)$|reports|report-revisions\/\{id\}\/(?!document)|commissioning|legacy-commissioning|devices\/\{id\}\/(update|asset-ref)|connect|source-precedence)|assets\/resolve|service-delegations|documents(\/\{id\}\/delete)?$|privacy)/;
const SITE = 'esite_harbour_cold', SVC = 'c108.service@example.invalid';
beforeAll(async () => {
  h = await harness(); seen = describedAnswers(h, AREA);
  await sys(`INSERT INTO users (id,email,display_name,mfa_enrolled) VALUES ('usr_c108_svc',$1,'SYNTHETIC service manager',false)`, [SVC]);
  await sys(`INSERT INTO memberships (user_id,tenant_id,role) VALUES ('usr_c108_svc','ten_reap','service_manager')`);
});
afterAll(async () => { await h.close(); });
const sys = (text: string, params: unknown[] = []) => h.deps.db.sys((q) => q.query<any>(text, params)).then((r) => r.rows);
const ok = async (method: 'GET' | 'POST', path: string, body?: object, as: string = U.energyMgr) => { const r = await h.req(method, path, { as, body }); expect(r.status, `${path} ${JSON.stringify(r.json)}`).toBeLessThan(300); return r.json; };
const get = (path: string, as?: string) => ok('GET', path, undefined, as), post = (path: string, body: object = {}, as?: string) => ok('POST', path, body, as);
const PDF = new TextEncoder().encode('%PDF-1.4\n% SYNTHETIC\n%%EOF\n');
const raw = async (path: string, type: string, body: string | Uint8Array<ArrayBuffer>, as: string = U.energyMgr) => {
  const r = await createApp(h.deps, h.svc).request(path, { method: 'POST', headers: { authorization: `Bearer ${await h.token(as)}`, 'content-type': type, 'x-filename': 'synthetic.pdf' }, body });
  const json = await r.json() as any; expect(problemsOf('POST', path, r.status, json), path).toEqual([]); return { status: r.status, json };
};
const site = (id: string, more: object = {}) => post('/v1/energy/sites', { tenantId: 'ten_harbour', id, portfolio: 'Harbour Foods', name: `SYNTHETIC ${id}`, parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 12, segment: 'commercial', ...more });

it('a file of readings: checked, refused, written and written again', async () => {
  await site('esite_c108_file'); const path = '/v1/energy/sites/esite_c108_file/import';
  const good = 'timestamp,generation_kwh,remark\n2026-11-18 12:00,1.5,a\n2026-11-18 12:15,,b\n';
  expect((await raw(`${path}?dryRun=1`, 'text/csv', good)).json).toMatchObject({ dryRun: true, written: 0, validationToken: expect.any(String), report: { warnings: [{ code: 'not_in_service' }], ignoredColumns: ['remark'] } });
  const bad = await raw(path, 'text/csv', 'timestamp,generation_kwh\n31/12/2026,1\n'); expect([bad.status, bad.json.report.errorCount, bad.json.validationToken]).toEqual([422, 1, null]);
  expect((await raw(path, 'text/csv', good)).json).toMatchObject({ written: 2, unchanged: 0 }); expect((await raw(path, 'text/csv', good)).json).toMatchObject({ written: 0, unchanged: 2 });
  seen.add('post /v1/energy/sites/{id}/import'); // `raw` checked the answers: the harness sends JSON only
});

describe('a report', () => {
  it('is prepared, returned, approved, issued, answered, replaced and withdrawn', async () => {
    const r = await post(`/v1/energy/sites/${SITE}/reports`, { kind: 'performance', from: '2026-11-01', to: '2026-11-15' }), of = (id: string, what: string) => `/v1/energy/report-revisions/${id}/${what}`;
    await post(of(r.revisionId, 'submit')); await post(of(r.revisionId, 'comments'), { note: 'SYNTHETIC: which tariff was used?' });
    expect(await post(of(r.revisionId, 'decision'), { decision: 'changes_requested', note: 'SYNTHETIC: explain the gap' }, U.reviewer)).toMatchObject({ action: 'changes_requested', state: 'changes_requested' });
    await post(of(r.revisionId, 'regenerate')); await post(of(r.revisionId, 'submit'));
    expect((await approveReport(h, r.revisionId, U.reviewer)).status).toBe(200); expect(await post(of(r.revisionId, 'issue'))).toMatchObject({ action: 'issued', state: 'issued' });
    expect((await ackReport(h, r.revisionId, U.harbour, 'disputed', 'SYNTHETIC: our meter says less')).status).toBe(201);
    const second = await post(`/v1/energy/reports/${r.id}/revisions`, { reason: 'SYNTHETIC: the tariff was corrected' }); await post(of(second.id, 'submit')); await approveReport(h, second.id, U.reviewer); await post(of(second.id, 'issue'));
    for (const as of [U.energyMgr, U.harbour, U.tech]) { // the people who work on it, the customer, and somebody who sees no money
      await get(`/v1/energy/sites/${SITE}/reports`, as); const d = await get(`/v1/energy/reports/${r.id}`, as);
      expect(d.revisions.map((v: any) => [v.revision, v.state])).toEqual([[1, 'superseded'], [2, 'issued']]); expect(d.revisions[0].events.length > 0).toBe(as === U.energyMgr);
      await get(`/v1/energy/sites/${SITE}/report/acknowledgements`, as);
    }
    expect(await get(of(r.revisionId, 'status'), U.harbour)).toMatchObject({ state: 'superseded', reliable: false, currentIssuedRevision: 2 });
    expect(await post(of(second.id, 'withdraw'), { reason: 'SYNTHETIC: issued for the wrong month', customerNotice: 'SYNTHETIC: please do not use this report.' })).toMatchObject({ action: 'withdrawn', state: 'withdrawn' });
    expect((await get(`/v1/energy/reports/${r.id}`, U.harbour)).revisions[1].customerNotices).toMatchObject([{ kind: 'withdrawal' }]);
  });
});

describe('the start of operation of a facility', () => {
  it('a checklist, refused and accepted, and a correction', async () => {
    const s = 'esite_c108_new', items = (over: object = {}) => ({ items: COMMISSIONING_ITEMS.map((x) => ({ key: x.key, result: 'pass', ...over })) });
    await site(s, { targetCommissioningOn: '2026-12-01' }); await get(`/v1/energy/sites/${s}/onboarding`);
    const one = await post(`/v1/energy/sites/${s}/commissioning`, items()); await post(`/v1/energy/commissioning/${one.id}/submit`); await post(`/v1/energy/commissioning/${one.id}/decision`, { decision: 'rejected', note: 'SYNTHETIC: repeat the insulation test' }, U.harbour);
    const two = await post(`/v1/energy/sites/${s}/commissioning`, items({ note: 'SYNTHETIC: repeated' })); await post(`/v1/energy/commissioning/${two.id}/submit`);
    expect(await post(`/v1/energy/commissioning/${two.id}/decision`, { decision: 'accepted', operationalAcceptanceDate: '2026-11-19' }, U.harbour)).toMatchObject({ status: 'accepted', commissioningDateSet: true });
    const k = await post(`/v1/energy/sites/${s}/commissioning-corrections`, { reason: 'SYNTHETIC: accepted for the wrong facility' }); await post(`/v1/energy/commissioning-corrections/${k.id}/decision`, { decision: 'rejected', note: 'SYNTHETIC: it was the right one' }, U.harbour);
    for (const as of [U.energyMgr, U.harbour]) await get(`/v1/energy/sites/${s}/commissioning`, as);
  });
  it('a facility that was running before Tropos: one person says so, another confirms', async () => {
    await site('esite_c108_old'); await get('/v1/energy/sites/esite_c108_old/commissioning');
    const a = await post('/v1/energy/sites/esite_c108_old/legacy-commissioning', { inServiceOn: '2021-06-30', statement: 'SYNTHETIC: in operation before Tropos, records at the installer' });
    expect((await get('/v1/energy/sites/esite_c108_old/commissioning')).legacy.status).toBe('pending');
    expect(await post(`/v1/energy/legacy-commissioning/${a.id}/decision`, { decision: 'confirmed' }, U.harbour)).toMatchObject({ status: 'confirmed', siteId: 'esite_c108_old' });
    await raw('/v1/energy/sites/esite_c108_old/import', 'text/csv', 'timestamp,generation_kwh\n2026-11-18 12:00,1.5\n');
    expect(await get('/v1/energy/sites/esite_c108_old')).toMatchObject({ dataByFile: true, latestIntervalAt: '2026-11-18T16:00:00.000Z' }); expect(await get(`/v1/energy/sites/${SITE}`)).toMatchObject({ dataByFile: false });
  });
});

describe('equipment and where its readings come from', () => {
  it('a device, its label and the facility', async () => {
    const d = await post(`/v1/energy/sites/${SITE}/devices`, { kind: 'inverter', manufacturer: 'SYNTH', model: 'INV-20', serial: 'C108-SN-1', ratedKw: 20 }); await post(`/v1/energy/devices/${d.id}/update`, { status: 'maintenance', warrantyUntil: '2030-01-01' });
    const label = await post(`/v1/energy/devices/${d.id}/asset-ref/reissue`); expect(await get(`/v1/assets/resolve?ref=${label.assetRef}`, U.harbour)).toMatchObject({ deviceId: d.id, status: 'maintenance', access: 'organisation' });
    expect(await post(`/v1/energy/sites/${SITE}/update`, { importTariffMinorPerKwh: 95 })).toEqual({ id: SITE, updated: ['importTariffMinorPerKwh'] });
  });
  it('the order of sources, and a connection that is switched on, asked for the past, and never asked here', async () => {
    await get(`/v1/energy/source-precedence?tenantId=ten_harbour&energySiteId=${SITE}`); await post('/v1/energy/source-precedence', { tenantId: 'ten_harbour', energySiteId: SITE, parameter: 'export_energy', sources: ['edge', 'revenue_meter'] });
    expect((await get(`/v1/energy/source-precedence?tenantId=ten_harbour&energySiteId=${SITE}`)).data.find((x: any) => x.parameter === 'export_energy').origin).toBe('installation');
    await get('/v1/energy/connectors'); const k = await post('/v1/energy/connections', { energySiteId: SITE, adapter: 'solaredge.monitoring', sourceRef: '10800', secretRef: 'env://SYNTHETIC_C108' });
    await post(`/v1/energy/connections/${k.id}/enable`, { enabled: true, reason: 'SYNTHETIC' }); await post(`/v1/energy/connections/${k.id}/backfill`, { from: '2026-10-01', reason: 'SYNTHETIC' });
    expect((await h.req('POST', `/v1/energy/connections/${k.id}/poll`, { as: U.energyMgr })).status).toBe(409); // connectors are off
    expect((await get(`/v1/energy/connections?energySiteId=${SITE}`)).data.at(-1).secretRef).toBe('env://SYNTHETIC_C108'); expect((await get(`/v1/energy/connections?energySiteId=${SITE}`, U.harbour)).data.at(-1).secretRef).toBe('configured');
  });
});

it('a service partner: asked for, declined, allowed and ended', async () => {
  const ask = () => post('/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: [SITE], activities: ['inspection'], reference: 'SYNTHETIC SLA', effectiveFrom: '2026-11-19T15:00:00Z', expiresAt: '2026-12-19T15:00:00Z' }, SVC);
  await post(`/v1/service-delegations/${(await ask()).id}/decision`, { decision: 'decline', note: 'SYNTHETIC: not now' }, U.harbour);
  const d = await ask(); expect((await get('/v1/service-delegations', SVC)).data.find((x: any) => x.id === d.id)).toMatchObject({ state: 'proposed', installations: null });
  await post(`/v1/service-delegations/${d.id}/decision`, { decision: 'approve' }, U.harbour); expect((await get('/v1/service-delegations', SVC)).data.find((x: any) => x.id === d.id)).toMatchObject({ state: 'active', installations: [{ id: SITE }] });
  await post(`/v1/service-delegations/${d.id}/revoke`, { reason: 'SYNTHETIC: the contract ended' }, U.harbour); await get('/v1/service-delegations', U.harbour);
});

it('a document: uploaded, listed, taken out of the list; and an entry without a file', async () => {
  const at = `ownerType=energy_site&ownerId=${SITE}`, up = await raw(`/v1/documents/upload?${at}&kind=warranty`, 'application/pdf', PDF); expect(up.status).toBe(201);
  expect((await get(`/v1/documents?${at}`)).data.map((x: any) => x.id)).toContain(up.json.id); await post(`/v1/documents/${up.json.id}/delete`);
  await post('/v1/documents', { ownerType: 'energy_site', ownerId: SITE, kind: 'warranty', filename: 'synthetic.pdf', sizeBytes: 24, sha256: 'c'.repeat(64) });
});

it('requests about personal data and how long data is kept', async () => {
  const e = await h.req('POST', '/v1/me/erasure', { as: U.synth1, body: { confirm: 'ERASE MY ACCOUNT' } }); await get('/v1/privacy/requests', U.admin); await get(`/v1/privacy/requests/${e.json.id}`, U.admin);
  await post(`/v1/privacy/requests/${e.json.id}/decide`, { decision: 'reject', note: 'SYNTHETIC: withdrawn' }, U.admin); await get('/v1/privacy/retention', U.admin); await post('/v1/privacy/retention/notifications', { retainDays: 400, reason: 'SYNTHETIC: longer' }, U.admin);
});

it('every operation of these areas answered and was held against the document', () => {
  // Without an answer here: asking a manufacturer, which needs a connection that is switched on (integrations.test.ts).
  expect(operationsOf(AREA).filter((o) => !seen.has(o))).toEqual(['post /v1/energy/connections/{id}/poll', 'post /v1/energy/sites/{id}/report/acknowledgements']);
});

it('a deployment says what it simulates, and no more: a real reading is never announced as a simulated one', async () => {
  const says = async (caps: object) => (await (await createApp({ ...h.deps, cfg: { ...h.deps.cfg, CAPS: { ...h.deps.cfg.CAPS, ...caps } } }, h.svc).request('/v1/meta')).json() as any).simulation;
  expect(await says({})).toMatchObject({ energyTelemetry: true, vehicleTelemetry: true }); expect(await says({ energy_monitoring: 'live', telematics: 'off' })).toMatchObject({ energyTelemetry: false, vehicleTelemetry: false });
});
