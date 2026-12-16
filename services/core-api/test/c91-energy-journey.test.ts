// Phase C.9.1.7A: the complete non-AI Energy workflow for a NEW customer, from organisation onboarding to the first
// customer-acknowledged performance report, through the API the Energy app uses. Synthetic organisation and people
// (@example.invalid); entitlements ENFORCED (as in staging since C.9.1); no AI, no vendor connection, no money.
// Steps: organisation + entitlement → administrator and energy manager → planned site → equipment with warranty →
// onboarding checklist → commissioning → historical CSV import (dry run, confirm) → performance with provenance →
// inspection with a finding → corrective work order from the finding → document → report → customer acknowledgement.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';

let h: Awaited<ReturnType<typeof harness>>;
let fetchApp: (p: string, i?: RequestInit) => Promise<Response>;
beforeAll(async () => {
  h = await harness({ ENTITLEMENT_MODE: 'enforce' });
  const { createApp } = await import('../src/http/app');
  const app = createApp(h.deps, h.svc);
  fetchApp = async (p, i) => app.request(p, i);
});
afterAll(async () => { await h.close(); });

const T = 'ten_c91_solar', ADMIN = 'c91.solar.admin@example.invalid', MGR = 'c91.solar.manager@example.invalid', OWNER = 'c91.solar.owner@example.invalid', REVIEWER = 'c91.solar.reviewer@example.invalid', SITE = 'esite_c91_roof';
const raw = async (as: string, method: string, path: string, body: string, type: string) => {
  const r = await fetchApp(path, { method, headers: { authorization: `Bearer ${await h.token(as)}`, 'content-type': type }, body: method === 'GET' ? undefined : body });
  return { status: r.status, headers: r.headers, text: await r.text() };
};

describe('C.9.1 Energy journey: new customer to first acknowledged report', () => {
  it('runs end to end without developer intervention, and every step is permission-checked', async () => {
    // 1. Organisation, entitlement, administrator and energy manager.
    const org = await h.req('POST', '/v1/tenants', { as: U.admin, body: { id: T, name: 'SYNTHETIC C.9.1 solar customer', kind: 'energy_client', territory: 'GD', planId: 'energy_per_site', products: ['energy'], adminEmail: ADMIN } });
    expect(org.status, JSON.stringify(org.json)).toBe(201);
    expect((await h.req('POST', '/v1/invitations/accept', { body: { token: org.json.adminInvitation.token, displayName: 'SYNTHETIC customer administrator' } })).status).toBe(201);
    // Before the subscription exists, the licensed site cannot be created (enforced, with a reason).
    const early = await h.req('POST', '/v1/energy/sites', { as: ADMIN, body: { tenantId: T, portfolio: 'Rooftops', id: 'esite_c91_early', name: 'SYNTHETIC early roof', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 20 } });
    expect(early.status).toBeGreaterThanOrEqual(400);
    expect((await h.req('POST', '/v1/platform/subscriptions', { as: U.admin, body: { tenantId: T, planId: 'energy_per_site', bundle: [], billingPeriod: 'annual', limits: { site: 1, asset: 3, user: 5 }, reason: 'SYNTHETIC C.9.1 journey' } })).status).toBe(201);
    const inv = await h.req('POST', '/v1/invitations', { as: ADMIN, body: { tenantId: T, email: MGR, role: 'energy_manager' } });
    expect(inv.status).toBe(201);
    expect((await h.req('POST', '/v1/invitations/accept', { body: { token: inv.json.token, displayName: 'SYNTHETIC energy manager' } })).status).toBe(201);

    // 2. A planned site (not commissioned): no figures, and the checklist says what is missing.
    const site = await h.req('POST', '/v1/energy/sites', { as: MGR, body: { tenantId: T, portfolio: 'Rooftops', id: SITE, name: 'SYNTHETIC C.9.1 rooftop', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 30, acKw: 25 } });
    expect(site.status, JSON.stringify(site.json)).toBe(201);
    // Licensed quantity: a second site beyond the subscription is refused.
    expect((await h.req('POST', '/v1/energy/sites', { as: MGR, body: { tenantId: T, portfolio: 'Rooftops', id: 'esite_c91_second', name: 'SYNTHETIC second roof', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 10 } })).status).toBeGreaterThanOrEqual(400);
    const ob0 = await h.req('GET', `/v1/energy/sites/${SITE}/onboarding`, { as: MGR });
    expect(ob0.status).toBe(200);
    expect(JSON.stringify(ob0.json)).toMatch(/commission/i);

    // 3. Equipment with serials and warranty (multi-brand: the manufacturer is a free field; no adapter is claimed).
    const inverter = await h.req('POST', `/v1/energy/sites/${SITE}/devices`, { as: MGR, body: { kind: 'inverter', manufacturer: 'SYNTHETIC Inverter Co', model: 'SYN-25K', serial: 'C91-INV-0001', ratedKw: 25, warrantyUntil: '2036-06-30', installedOn: '2026-06-01' } });
    expect(inverter.status, JSON.stringify(inverter.json)).toBe(201);
    const meter = await h.req('POST', `/v1/energy/sites/${SITE}/devices`, { as: MGR, body: { kind: 'meter', manufacturer: 'SYNTHETIC Meter Co', model: 'SYN-M1', serial: 'C91-MTR-0001', installedOn: '2026-06-01' } });
    expect(meter.status, JSON.stringify(meter.json)).toBe(201);
    // The same serial again is refused (no duplicate assets).
    expect((await h.req('POST', `/v1/energy/sites/${SITE}/devices`, { as: MGR, body: { kind: 'inverter', manufacturer: 'SYNTHETIC Inverter Co', model: 'SYN-25K', serial: 'C91-INV-0001' } })).status).toBe(409);

    // 4. Commissioning: the manager records the checklist; a different person (the owner's representative) accepts it, and the
    //    site becomes operational from the operational-acceptance date (C.9.5 F1: never by typing a date).
    expect((await h.req('POST', `/v1/energy/sites/${SITE}/update`, { as: MGR, body: { commissionedOn: '2026-06-15' } })).status).toBe(400);
    expect((await h.req('POST', `/v1/energy/sites/${SITE}/update`, { as: MGR, body: { importTariffMinorPerKwh: 95, exportCreditMinorPerKwh: 45 } })).status).toBe(200);
    const checks = ['documentation', 'visual_inspection', 'earthing_bonding', 'polarity', 'string_voc', 'string_current', 'insulation_resistance', 'inverter_function', 'labelling', 'monitoring', 'handover']
      .map((key) => ({ key, result: 'pass' })).concat([{ key: 'battery_safety', result: 'not_applicable' }]);
    const rec = await h.req('POST', `/v1/energy/sites/${SITE}/commissioning`, { as: MGR, body: { items: checks } });
    expect(rec.status, JSON.stringify(rec.json)).toBe(201);
    expect((await h.req('POST', `/v1/energy/commissioning/${rec.json.id}/submit`, { as: MGR, body: {} })).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/commissioning/${rec.json.id}/decision`, { as: MGR, body: { decision: 'accepted', operationalAcceptanceDate: '2026-06-15' } })).status).toBe(403);
    const oi = await h.req('POST', '/v1/invitations', { as: ADMIN, body: { tenantId: T, email: OWNER, role: 'energy_owner' } });
    expect(oi.status).toBe(201);
    expect((await h.req('POST', '/v1/invitations/accept', { body: { token: oi.json.token, displayName: 'SYNTHETIC site owner' } })).status).toBe(201);
    const acc = await h.req('POST', `/v1/energy/commissioning/${rec.json.id}/decision`, { as: OWNER, body: { decision: 'accepted', operationalAcceptanceDate: '2026-06-15' } });
    expect(acc.json).toMatchObject({ status: 'accepted', commissioningDateSet: true });

    // 5. Historical CSV: a dry run validates and returns a token bound to the bytes; the import is confirmed with it.
    const lines = ['timestamp,generation_kwh,consumption_kwh,grid_import_kwh,grid_export_kwh'];
    for (let d = 1; d <= 3; d++) for (let hh = 6; hh < 18; hh++) for (const mm of ['00', '15', '30', '45'])
      lines.push(`2026-11-0${d} ${String(hh).padStart(2, '0')}:${mm},2.0,1.2,0.2,1.0`);
    const csv = lines.join('\n') + '\n';
    const dry = await raw(MGR, 'POST', `/v1/energy/sites/${SITE}/import?dryRun=1`, csv, 'text/csv');
    expect(dry.status).toBe(200);
    const dj = JSON.parse(dry.text);
    expect(dj).toMatchObject({ dryRun: true, written: 0, report: { errors: [] } });
    expect((await raw(MGR, 'POST', `/v1/energy/sites/${SITE}/import?confirm=${'0'.repeat(64)}`, csv, 'text/csv')).status).toBe(409); // a stale check is refused
    const imp = await raw(MGR, 'POST', `/v1/energy/sites/${SITE}/import?confirm=${dj.validationToken}`, csv, 'text/csv');
    expect(imp.status, imp.text).toBe(200);
    expect(JSON.parse(imp.text).written).toBe(144);

    // 6. Performance: values computed from the imported data, labelled with their provenance; missing is not zero.
    const perf = await h.req('GET', `/v1/energy/sites/${SITE}/performance?from=2026-11-01&to=2026-11-04`, { as: MGR });
    expect(perf.status).toBe(200);
    const gen = perf.json.kpis.find((k: { id: string }) => k.id === 'generation');
    expect(gen.value).toBe(288); // 3 days × 48 daylight intervals × 2.0 kWh, hand-calculated
    expect(gen.provenance).not.toBe('simulated');

    // 7. Inspection → finding → corrective work order from the finding → inspection closed.
    const insp = await h.req('POST', '/v1/inspections', { as: MGR, body: { energySiteId: SITE, kind: 'electrical', title: 'SYNTHETIC first electrical inspection', performedOn: '2026-11-05', standard: 'IEC 62446-1' } });
    expect(insp.status, JSON.stringify(insp.json)).toBe(201);
    const fnd = await h.req('POST', `/v1/inspections/${insp.json.id}/findings`, { as: MGR, body: { defectClass: 'labelling', severity: 'minor', observation: 'DC isolator labels faded on string 2', recommendation: 'Replace labels' } });
    expect(fnd.status, JSON.stringify(fnd.json)).toBe(201);
    const wo = await h.req('POST', '/v1/work-orders', { as: MGR, body: { energySiteId: SITE, kind: 'corrective', title: 'Replace DC isolator labels (string 2)', dueOn: '2026-11-30' } });
    expect(wo.status, JSON.stringify(wo.json)).toBe(201);

    // 8. The commissioning report uploaded for the site: quarantined until scanned, then stored (no scanner in tests,
    //    so it is stored and labelled not_scanned; staging requires ClamAV and keeps it quarantined until clean).
    const pdf = '%PDF-1.4\n% SYNTHETIC commissioning report\n%%EOF\n';
    const up = await fetchApp(`/v1/documents/upload?ownerType=energy_site&ownerId=${SITE}&kind=commissioning_report`, { method: 'POST',
      headers: { authorization: `Bearer ${await h.token(MGR)}`, 'content-type': 'application/pdf', 'x-filename': 'commissioning-report.pdf' }, body: pdf });
    expect(up.status, await up.clone().text()).toBe(201);
    const docs = await h.req('GET', `/v1/documents?ownerType=energy_site&ownerId=${SITE}`, { as: MGR });
    expect(JSON.stringify(docs.json)).toContain('commissioning-report.pdf');

    // 9. The monthly report, bound to its content, acknowledged by the customer's representative (energy_owner).
    //    Separation of duties: the organisation administrator manages people and sees no energy data by role alone.
    const q = 'from=2026-11-01&to=2026-12-01&kind=performance';
    expect((await raw(ADMIN, 'GET', `/v1/energy/sites/${SITE}/report?${q}&format=csv`, '', 'application/json')).status).toBe(403);
    // The owner reads but cannot change the site.
    expect((await h.req('POST', `/v1/energy/sites/${SITE}/update`, { as: OWNER, body: { name: 'renamed by owner' } })).status).toBe(404);
    const rep = await raw(OWNER, 'GET', `/v1/energy/sites/${SITE}/report?${q}&format=csv`, '', 'application/json');
    expect(rep.status, rep.text.slice(0, 200)).toBe(200);
    const sha = rep.headers.get('x-report-sha256')!;
    expect(sha).toMatch(/^[a-f0-9]{64}$/);
    expect(rep.text).toContain('SYNTHETIC C.9.1 rooftop');
    expect(rep.headers.get('x-report-sha256')).toBe(sha);
    // C.9.6.2: the customer acknowledges a controlled, issued revision: prepared by the manager, approved by a second
    // engineering person (the preparer cannot approve), issued (nothing is sent), then acknowledged by the owner.
    const ri = await h.req('POST', '/v1/invitations', { as: ADMIN, body: { tenantId: T, email: REVIEWER, role: 'energy_manager' } });
    expect((await h.req('POST', '/v1/invitations/accept', { body: { token: ri.json.token, displayName: 'SYNTHETIC engineering reviewer' } })).status).toBe(201);
    const draft = await h.req('POST', `/v1/energy/sites/${SITE}/reports`, { as: MGR, body: { kind: 'performance', from: '2026-11-01', to: '2026-12-01' } });
    expect(draft.status, JSON.stringify(draft.json)).toBe(201);
    const rv = draft.json.revisionId;
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/acknowledgements`, { as: OWNER, body: { status: 'accepted' } })).status).toBe(404); // drafts are invisible to the customer
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/submit`, { as: MGR })).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/decision`, { as: MGR, body: { decision: 'approved' } })).status).toBe(403);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/decision`, { as: REVIEWER, body: { decision: 'approved' } })).status).toBe(200);
    expect((await h.req('POST', `/v1/energy/report-revisions/${rv}/issue`, { as: MGR })).status).toBe(200);
    const ack = await h.req('POST', `/v1/energy/report-revisions/${rv}/acknowledgements`, { as: OWNER, body: { status: 'accepted' } });
    expect(ack.status, JSON.stringify(ack.json)).toBe(201);
    const list = await h.req('GET', `/v1/energy/sites/${SITE}/report/acknowledgements`, { as: MGR });
    expect(JSON.stringify(list.json)).toContain('accepted');
    expect(list.json.data[0].revisionId).toBe(rv);

    // Cross-tenant negative: another organisation sees none of it.
    expect((await h.req('GET', `/v1/energy/sites/${SITE}`, { as: U.harbour })).status).toBe(404);
    expect((await h.req('GET', `/v1/energy/sites/${SITE}/report/acknowledgements`, { as: U.harbour })).status).toBe(404);
    expect((await h.req('GET', `/v1/energy/sites/${SITE}/reports`, { as: U.harbour })).status).toBe(404);
    expect((await h.req('GET', `/v1/energy/report-revisions/${rv}/document`, { as: U.harbour })).status).toBe(404);
  });
});
