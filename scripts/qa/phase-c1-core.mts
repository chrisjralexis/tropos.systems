// Manual evidence runner, not a replacement for the existing security/tenant tests.
// Exit 2 means reproduced unmet commercial/security expectations; exit 1 is a harness failure.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { openCore } from './core-http-fixture.mts';

type Check = { id: string; expected: string; observed: string; status: 'pass' | 'issue' | 'review' };
const checks: Check[] = [];
const admin = 'admin@example.invalid';
const owner = 'c1.owner@example.invalid';
const manager = 'c1.manager@example.invalid';
const tenant = 'ten_c1_solar';
const siteId = 'esite_c1_proposed';
// The output folder is gitignored, so a fresh checkout does not have it (C.2.2 harness fix).
await mkdir(resolve('generated-artifacts'), { recursive: true });
const dir = await mkdtemp(resolve('generated-artifacts/c1-db-'));
let api: Awaited<ReturnType<typeof openCore>> | undefined;
let failure: string | undefined;

function check(id: string, expected: string, observed: string, passed: boolean, review = false) {
  checks.push({ id, expected, observed, status: passed ? 'pass' : review ? 'review' : 'issue' });
}
function status(id: string, expected: number, observed: number) {
  check(id, `HTTP ${expected}`, `HTTP ${observed}`, expected === observed);
}
const site = (id: string) => ({
  id, tenantId: tenant, portfolio: 'C1 synthetic planned-facility scenario',
  name: 'SYNTHETIC proposed REAP 200 kW AC / 223.2 kWp DC — not commissioned',
  segment: 'commercial', parish: 'St. Andrew', lat: 12.13, lng: -61.62,
  dcKwp: 223.2, acKw: 200, locationPrecision: 'approximate',
});

try {
  api = await openCore(dir);
  const req = api.request;
  status('unauthenticated-energy', 401, (await req('GET', '/v1/energy/sites')).status);
  status('invalid-token', 401, (await req('GET', '/v1/me', { bearer: 'not-a-valid-token' })).status);
  status('unknown-route', 404, (await req('GET', '/v1/c1-not-a-route')).status);
  const malformed = await fetch(`${api.origin}/v1/auth/dev-login`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"email":',
  });
  status('malformed-json', 400, malformed.status);
  await malformed.text();
  status('non-admin-organisations', 403, (await req('GET', '/v1/tenants', { as: 'facilities@example.invalid' })).status);

  for (const tenantId of ['ten_coral', 'ten_harbour']) {
    const r = await req('GET', '/v1/subscription', { as: 'energy.manager@example.invalid', tenant: tenantId });
    check(`organisation-switch-${tenantId}`, 'Selected authorised tenant only', `HTTP ${r.status}, tenant ${r.json.tenantId}`,
      r.status === 200 && r.json.tenantId === tenantId);
  }
  const forged = await req('GET', '/v1/subscription', { as: 'facilities@example.invalid', tenant: 'ten_reap' });
  check('forged-organisation', 'HTTP 403 or 404', `HTTP ${forged.status}`, [403, 404].includes(forged.status));

  const performance = await req('GET', '/v1/energy/sites/esite_coral_resort/performance?from=2026-11-20&to=2026-12-06', {
    as: 'energy.manager@example.invalid',
  });
  const generation = performance.json.kpis?.find((k: { id: string }) => k.id === 'generation');
  check('synthetic-kpi-provenance', 'A synthetic generation value must not be labelled measured',
    `HTTP ${performance.status}; basis ${performance.json.dataBasis}; generation provenance ${generation?.provenance}`,
    performance.status === 200 && performance.json.dataBasis === 'synthetic' &&
      generation?.value != null && generation.provenance !== 'measured');

  const login = await req('POST', '/v1/auth/dev-login', { body: { email: 'operator@example.invalid' } });
  const session = await req('POST', '/v1/auth/session', { body: { idToken: login.json.token } });
  status('session-start', 201, session.status);
  status('session-access-valid', 200, (await req('GET', '/v1/me', { bearer: session.json.accessToken })).status);
  const refreshed = await req('POST', '/v1/auth/refresh', { body: { refreshToken: session.json.refreshToken } });
  status('session-refresh', 200, refreshed.status);
  status('rotated-access-valid', 200, (await req('GET', '/v1/me', { bearer: refreshed.json.accessToken })).status);
  status('refresh-reuse', 401, (await req('POST', '/v1/auth/refresh', { body: { refreshToken: session.json.refreshToken } })).status);
  status('reuse-revokes-session', 401, (await req('GET', '/v1/me', { bearer: refreshed.json.accessToken })).status);
  const second = await req('POST', '/v1/auth/session', { body: { idToken: login.json.token } });
  status('session-logout', 200, (await req('POST', '/v1/auth/logout', { bearer: second.json.accessToken })).status);
  status('logout-revokes-session', 401, (await req('GET', '/v1/me', { bearer: second.json.accessToken })).status);

  const organisation = await req('POST', '/v1/tenants', { as: admin, body: {
    id: tenant, name: 'C1 synthetic solar owner (fictional)', kind: 'energy_client',
    planId: 'energy_per_site', products: ['energy'], adminEmail: owner,
  } });
  status('create-organisation', 201, organisation.status);
  if (organisation.status !== 201) throw new Error('Organisation creation blocked the customer journey');
  const invitation = organisation.json.adminInvitation.token;
  status('owner-accepts-invitation', 201, (await req('POST', '/v1/invitations/accept', {
    body: { token: invitation, displayName: 'C1 Synthetic Owner' },
  })).status);
  status('invitation-cannot-be-reused', 422, (await req('POST', '/v1/invitations/accept', {
    body: { token: invitation, displayName: 'C1 Synthetic Owner' },
  })).status);
  // C.2.2B (COMM-02): seats need a subscription; only the onboarding administrator is exempt. Before REAP assigns
  // one, a second person cannot join. Then the subscription is assigned and the manager joins within the licence.
  const early = await req('POST', '/v1/invitations', { as: owner, body: { tenantId: tenant, email: 'c1.early@example.invalid', role: 'energy_manager' } });
  status('user-before-subscription-refused', 409, early.status === 201 ? (await req('POST', '/v1/invitations/accept', {
    body: { token: early.json.token, displayName: 'C1 Synthetic Early User' },
  })).status : early.status);
  const subscription = {
    tenantId: tenant, planId: 'energy_per_site', billingPeriod: 'annual',
    limits: { site: 1, asset: 5, user: 2 },
    agreementRef: 'SYNTHETIC-C1-NO-PURCHASE',
    reason: 'Synthetic Phase C.1 licence verification; no purchase or real agreement',
  };
  status('owner-cannot-self-assign-subscription', 403,
    (await req('POST', '/v1/platform/subscriptions', { as: owner, body: subscription })).status);
  status('admin-assigns-subscription', 201,
    (await req('POST', '/v1/platform/subscriptions', { as: admin, body: subscription })).status);
  const invite = await req('POST', '/v1/invitations', { as: owner, body: {
    tenantId: tenant, email: manager, role: 'energy_manager',
  } });
  status('owner-invites-energy-manager', 201, invite.status);
  const accepted = await req('POST', '/v1/invitations/accept', {
    body: { token: invite.json.token, displayName: 'C1 Synthetic Energy Manager' },
  });
  status('manager-accepts-invitation', 201, accepted.status);
  status('owner-cannot-administer-other-tenant', 403, (await req('POST', '/v1/invitations', {
    as: owner, body: { tenantId: 'ten_reap', email: 'c1.outside@example.invalid', role: 'energy_manager' },
  })).status);

  status('create-proposed-site', 201,
    (await req('POST', '/v1/energy/sites', { as: manager, body: site(siteId) })).status);
  status('licensed-site-limit', 409,
    (await req('POST', '/v1/energy/sites', { as: manager, body: site('esite_c1_over_limit') })).status);
  status('owner-site-readable', 200,
    (await req('GET', `/v1/energy/sites/${siteId}`, { as: manager })).status);
  status('cross-tenant-site-hidden', 404,
    (await req('GET', `/v1/energy/sites/${siteId}`, { as: 'facilities@example.invalid' })).status);

  for (let i = 1; i <= 5; i++) {
    status(`register-planned-device-${i}`, 201, (await req('POST', `/v1/energy/sites/${siteId}/devices`, {
      as: manager, body: i <= 4
        ? { kind: 'inverter', manufacturer: 'Huawei', model: 'SUN2000-50KTL-M3', serial: `PLANNED-SYNTHETIC-C1-INV-${i}`, ratedKw: 50 }
        : { kind: 'gateway', manufacturer: 'Huawei', model: 'SmartLogger3000A', serial: 'PLANNED-SYNTHETIC-C1-LOGGER' },
    })).status);
  }
  status('licensed-asset-limit', 409, (await req('POST', `/v1/energy/sites/${siteId}/devices`, {
    as: manager, body: { kind: 'battery', manufacturer: 'Synthetic', model: 'C1 test battery, not real equipment', serial: 'SYNTHETIC-C1-EXCESS-BATTERY', capacityKwh: 10 },
  })).status);
  const thirdInvite = await req('POST', '/v1/invitations', { as: owner, body: {
    tenantId: tenant, email: 'c1.extra@example.invalid', role: 'energy_manager',
  } });
  if (thirdInvite.status === 201) {
    status('licensed-user-limit', 409, (await req('POST', '/v1/invitations/accept', {
      body: { token: thirdInvite.json.token, displayName: 'C1 Synthetic Excess User' },
    })).status);
  } else {
    status('licensed-user-limit-at-invitation', 409, thirdInvite.status);
  }

  // Trace the SAME newly onboarded customer; never manufacture commissioning or
  // telemetry for its proposed facility. CSV checking is explicitly dry-run only.
  const onboarding = await req('GET', `/v1/energy/sites/${siteId}/onboarding`, { as: manager });
  status('customer-onboarding-checklist', 200, onboarding.status);
  const csv = 'timestamp,generation_kwh,consumption_kwh,grid_import_kwh,grid_export_kwh\n2026-12-01 12:00,10,8,0,2\n';
  const staged = await req('POST', `/v1/energy/sites/${siteId}/import?dryRun=1`, {
    as: manager, raw: csv, headers: { 'content-type': 'text/csv' },
  });
  check('customer-csv-staging', 'Validate synthetic CSV without writing telemetry to the planned facility',
    `HTTP ${staged.status}, written ${staged.json.written}`,
    staged.status === 200 && staged.json.written === 0);
  status('customer-maintenance-plan', 201, (await req('POST', '/v1/maintenance/plans', {
    as: manager, body: { energySiteId: siteId, kind: 'preventive', title: 'SYNTHETIC precommissioning inspection plan',
      everyDays: 90, firstDueOn: '2026-12-20' },
  })).status);
  const work = await req('POST', '/v1/work-orders', {
    as: manager, body: { energySiteId: siteId, kind: 'inspection', title: 'SYNTHETIC tabletop planning review, not actual field work' },
  });
  status('customer-work-order', 201, work.status);
  for (const state of ['scheduled', 'in_progress', 'done']) {
    status(`customer-work-order-${state}`, 200, (await req('POST', `/v1/work-orders/${work.json.id}/state`, {
      as: manager, body: { state, ...(state === 'done' ? { findings: 'SYNTHETIC tabletop exercise only. No actual equipment inspection, commissioning or field work occurred.' } : {}) },
    })).status);
  }
  const inspection = await req('POST', '/v1/inspections', { as: manager, body: {
    energySiteId: siteId, kind: 'electrical', title: 'SYNTHETIC planning inspection exercise, not actual field work', performedOn: '2026-12-06',
  } });
  status('customer-technical-inspection', 201, inspection.status);
  status('customer-inspection-finding', 201, (await req('POST', `/v1/inspections/${inspection.json.id}/findings`, {
    as: manager, body: { defectClass: 'soiling', severity: 'minor', observation: 'SYNTHETIC example finding only; no real plant condition is asserted.' },
  })).status);
  const pdf = '%PDF-1.4\n% SYNTHETIC planning note. No commissioning evidence.\n%%EOF\n';
  const uploaded = await req('POST', `/v1/documents/upload?ownerType=energy_site&ownerId=${siteId}&kind=datasheet`, {
    as: manager, raw: pdf, headers: { 'content-type': 'application/pdf', 'x-filename': 'SYNTHETIC-C1-planning-note.pdf' },
  });
  status('customer-document-upload', 201, uploaded.status);
  const downloaded = await req('GET', `/v1/documents/${uploaded.json.id}/content`, { as: manager });
  check('customer-document-download', 'Download the exact uploaded synthetic bytes',
    `HTTP ${downloaded.status}`, downloaded.status === 200 && new TextDecoder().decode(downloaded.json) === pdf);
  const report = await req('GET', `/v1/energy/sites/${siteId}/report?from=2026-12-01&to=2026-12-06`, { as: manager });
  check('customer-monthly-period-report', 'HTML client report, planned/uncommissioned status and no invented telemetry',
    `HTTP ${report.status}`, report.status === 200 && typeof report.json === 'string' && /planned|not commissioned|not yet commissioned/i.test(report.json));
  status('customer-monthly-report-schedule', 201, (await req('POST', '/v1/reports/schedules', {
    as: manager, body: { energySiteId: siteId, cadence: 'monthly' },
  })).status);

  await req('POST', '/v1/platform/subscriptions', { as: admin, body: {
    ...subscription, planId: 'fleet_per_vehicle', limits: { site: 2, asset: 10, user: 10 },
  } });
  const product = await req('POST', '/v1/energy/sites', { as: manager, body: site('esite_c1_wrong_product') });
  check('product-specific-entitlement', 'Refuse new Energy site under fleet-only plan',
    `HTTP ${product.status}`, [403, 409, 422].includes(product.status));

  await req('POST', '/v1/platform/subscriptions', { as: admin, body: {
    ...subscription, trialDays: 1, limits: { site: 10, asset: 10, user: 10 },
  } });
  api.advance(2);
  const trial = await req('POST', '/v1/energy/sites', { as: manager, body: site('esite_c1_expired_trial') });
  check('expired-trial-policy', 'Commercial owner approves policy for new assets after expiry',
    `HTTP ${trial.status} two days after a one-day trial began; test clock advanced, not database dates`,
    false, true);

  status('deactivate-user', 200, (await req('POST', `/v1/users/${accepted.json.userId}/deactivate`, {
    as: owner, body: { reason: 'Synthetic QA account lifecycle check' },
  })).status);
  const disabled = await req('GET', '/v1/me', { as: manager });
  check('deactivated-user-denied', 'HTTP 401 or 403', `HTTP ${disabled.status}`, [401, 403].includes(disabled.status));
  status('reactivate-user', 200, (await req('POST', `/v1/users/${accepted.json.userId}/reactivate`, { as: owner })).status);

  const restartTime = api.now();
  await api.close();
  api = undefined;
  api = await openCore(dir, false, restartTime);
  const persisted = await api.request('GET', `/v1/energy/sites/${siteId}`, { as: manager });
  check('database-reopen-persistence', 'Site survives closing/reopening API and file-backed PGlite without reseeding',
    `HTTP ${persisted.status}; fresh application/database instance in the same Node process`, persisted.status === 200);
} catch (error) {
  // Never include request/response objects, headers, invitation tokens or session tokens.
  failure = error instanceof Error ? error.message : 'Unknown harness failure';
  process.exitCode = 1;
} finally {
  if (api) await api.close();
  await rm(dir, { recursive: true, force: true });
  await rm(`${dir}-objects`, { recursive: true, force: true });
  const result = {
    checkedAt: new Date().toISOString(),
    commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
    dirty: !!execFileSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).trim(),
    transport: 'Actual HTTP on an ephemeral loopback port; no external database or services',
    persistenceScope: 'Fresh API/database instances, same Node process; not a hard-kill or host-recovery test',
    checks, ...(failure ? { failure } : {}),
  };
  await writeFile('generated-artifacts/phase-c1-http.json', JSON.stringify(result, null, 2));
  const totals = Object.fromEntries(['pass', 'issue', 'review'].map(s => [s, checks.filter(c => c.status === s).length]));
  console.log(JSON.stringify({ ...totals, ...(failure ? { failure } : {}) }));
  if (!failure && checks.some(c => c.status === 'issue')) process.exitCode = 2;
}
