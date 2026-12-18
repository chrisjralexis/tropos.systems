// Tropos Field Mobile (C.9F.1) acceptance journey through the production-style server (built PWA + same-origin /api):
// a REAP technician works on a customer installation under the customer's approved delegation, records offline,
// reconnects, and the records arrive once; a supervisor verifies. All people, organisations and equipment are synthetic.
import { test, expect, devices, type APIRequestContext } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const BASE = 'http://127.0.0.1:5177';
const API = 'http://127.0.0.1:4000';
test.use({ ...devices['Pixel 7'] });
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

async function tokenFor(request: APIRequestContext, email: string) {
  const r = await request.post(`${API}/v1/auth/dev-login`, { data: { email } });
  expect(r.status()).toBe(200);
  return (await r.json()).token as string;
}
async function call(request: APIRequestContext, token: string, method: 'GET' | 'POST', path: string, data?: unknown) {
  const r = method === 'GET' ? await request.get(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } })
    : await request.post(`${API}${path}`, { headers: { authorization: `Bearer ${token}` }, data });
  const body = await r.json().catch(() => null);
  expect(r.ok(), `${method} ${path}: ${r.status()} ${JSON.stringify(body)}`).toBe(true);
  return body;
}

test('a technician works offline under a customer delegation; records arrive once; a supervisor verifies', async ({ page, context, request }) => {
  const svc = await tokenFor(request, 'service.manager@example.invalid');
  const customer = await tokenFor(request, 'facilities@example.invalid');
  const manager = await tokenFor(request, 'energy.manager@example.invalid');
  const supervisor = await tokenFor(request, 'field.supervisor@example.invalid');
  const now = Date.now();
  // The customer approves REAP's delegation; REAP dispatches its technician to the customer's work order.
  const d = await call(request, svc, 'POST', '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: ['esite_harbour_cold'],
    activities: ['preventive_maintenance'], effectiveFrom: new Date(now - 3_600_000).toISOString(), expiresAt: new Date(now + 30 * 86_400_000).toISOString(), reference: 'SYNTHETIC E2E' });
  await call(request, customer, 'POST', `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' });
  const title = `SYNTHETIC e2e preventive visit ${now}`;
  const wo = await call(request, manager, 'POST', '/v1/work-orders', { energySiteId: 'esite_harbour_cold', kind: 'preventive', title });
  const v = await call(request, svc, 'POST', '/v1/field/visits', { workOrderId: wo.id, activity: 'preventive_maintenance', providerTenantId: 'ten_reap', assigneeUserId: 'usr_field_tech', formKey: 'pv_preventive_maintenance' });

  // Sign in on the phone and open the assigned visit.
  await page.goto(BASE);
  await page.getByRole('button', { name: 'REAP field technician (synthetic)' }).click();
  await expect(page.getByRole('heading', { name: 'My visits' })).toBeVisible();
  await page.getByRole('link', { name: new RegExp(title) }).click();
  await expect(page.getByRole('heading', { name: title })).toBeVisible();
  await expect(page.getByText('Working under the customer\'s service delegation')).toBeVisible();
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByText(/^Offline copy until/)).toBeVisible(); // accepting downloads the offline copy
  await expect(page.getByText(/^TA-[0-9A-F]{16}$/).first()).toBeVisible(); // equipment with label references

  // Lose the connection: start, record an observation and a measurement on the device.
  await context.setOffline(true);
  await expect(page.getByText('Offline', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Start visit' }).click();
  await expect(page.getByText(/Saved on this device/)).toBeVisible();
  await page.getByLabel('Type').selectOption('defect');
  await page.getByLabel('Severity').selectOption('low');
  await page.getByLabel('What you observed').fill('SYNTHETIC soiling along the lower module row');
  await page.getByRole('button', { name: 'Record observation' }).click();
  await page.getByLabel('Parameter').fill('irradiance_poa');
  await page.getByLabel('Value').fill('812');
  await page.getByLabel('Unit').fill('W/m2');
  await page.getByRole('button', { name: 'Record measurement' }).click();
  await expect(page.getByText('3 waiting to send')).toBeVisible();
  // Nothing has reached Tropos Core yet.
  expect((await call(request, customer, 'GET', `/v1/field/visits/${v.id}`)).observations).toHaveLength(0);

  // Reconnect: the queue is sent in order, automatically.
  await context.setOffline(false);
  await expect(page.getByText('All changes sent.')).toBeVisible({ timeout: 15_000 });
  const after = await call(request, customer, 'GET', `/v1/field/visits/${v.id}`);
  expect(after.visit.state).toBe('in_progress');
  expect(after.observations.map((o: any) => o.text)).toEqual(['SYNTHETIC soiling along the lower module row']);
  expect(after.measurements.map((m: any) => [m.parameter, m.value, m.unit, m.provenance])).toEqual([['irradiance_poa', 812, 'W/m2', 'manual']]);
  expect(after.events.find((e: any) => e.action === 'start').offline).toBe(true);

  // Complete the form and submit online.
  for (const label of [/Array visual inspection/, /Mounting and fixings/, /Visible DC and AC cabling/, /Inverter status and event log/]) await page.getByLabel(label).selectOption('done');
  await page.getByLabel(/Summary of findings/).fill('SYNTHETIC routine visit; soiling noted');
  await page.getByRole('button', { name: 'Save form' }).click();
  await expect(page.getByText('All changes sent.')).toBeVisible();
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical').map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await expect(page.getByText('All changes sent.')).toBeVisible();
  await expect.poll(async () => (await call(request, customer, 'GET', `/v1/field/visits/${v.id}`)).visit.state).toBe('submitted');

  // A supervisor verifies the recorded activity (not commissioning acceptance); the work order stays open.
  await call(request, supervisor, 'POST', `/v1/field/visits/${v.id}/transition`, { action: 'verify', note: 'SYNTHETIC checked' });
  const done = await call(request, customer, 'GET', `/v1/field/visits/${v.id}`);
  expect(done.visit.state).toBe('verified');
  expect(done.visit.verificationMeaning).toMatch(/not commissioning acceptance/);
  const wos = await call(request, manager, 'GET', `/v1/energy/maintenance/portfolio?siteId=esite_harbour_cold`);
  expect(JSON.stringify(wos)).toContain(wo.id);
  await page.reload();
  await expect(page.getByText('verified', { exact: true })).toBeVisible();
});

test('the sync page shows nothing needing attention; signing out with nothing queued works offline', async ({ page, context }) => {
  await page.goto(BASE);
  await page.getByRole('button', { name: 'REAP field technician (synthetic)' }).click();
  await expect(page.getByRole('heading', { name: 'My visits' })).toBeVisible();
  await page.getByRole('link', { name: 'Sync' }).click();
  await expect(page.getByRole('heading', { name: 'Sync' })).toBeVisible();
  await expect(page.getByText('Nothing needs attention.')).toBeVisible();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Sign out' }).click(); // nothing queued: signs out directly
  await expect(page.getByRole('heading', { name: 'Sign in to Tropos Field' })).toBeVisible();
  await context.setOffline(false);
});

test('Energy · Field work: the customer approves a provider\'s delegation; access starts only then', async ({ page, request }) => {
  const svc = await tokenFor(request, 'service.manager@example.invalid');
  const now = Date.now();
  const ref = `SYNTHETIC E2E approval ${now}`;
  const d = await call(request, svc, 'POST', '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: ['esite_harbour_cold'],
    activities: ['inspection'], effectiveFrom: new Date(now - 60_000).toISOString(), expiresAt: new Date(now + 7 * 86_400_000).toISOString(), reference: ref });
  await page.goto(`http://127.0.0.1:5174/?as=${encodeURIComponent('facilities@example.invalid')}#/field`);
  await page.getByRole('tab', { name: 'Service delegations' }).click();
  const row = page.locator('div').filter({ hasText: ref }).filter({ has: page.getByRole('button', { name: 'Approve' }) }).last();
  await expect(row).toContainText('proposed');
  await row.getByRole('button', { name: 'Approve' }).click();
  await expect(page.getByText('Delegation approved.')).toBeVisible();
  const list = await call(request, svc, 'GET', '/v1/service-delegations');
  expect(list.data.find((x: any) => x.id === d.id)).toMatchObject({ status: 'active', state: 'active' });
  const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.filter((x) => x.impact === 'serious' || x.impact === 'critical').map((x) => `${x.id}: ${x.nodes.map((n) => n.target.join(' ')).join(', ')}`)).toEqual([]);
});
