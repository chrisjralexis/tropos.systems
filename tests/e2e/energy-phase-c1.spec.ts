import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const energy = 'http://127.0.0.1:5174';
const suffix = randomUUID().replaceAll('-', '').slice(0, 8);
const tenantId = `ten_c1_browser_${suffix}`;
const siteId = `esite_c1_browser_${suffix}`;
const managerEmail = `c1.browser.manager.${suffix}@example.invalid`;

async function post(route: string, body: unknown, token?: string) {
  const response = await fetch(`http://127.0.0.1:4000${route}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  expect(response.ok, `Synthetic setup ${route}: HTTP ${response.status}`).toBeTruthy();
  return response.json();
}

test.beforeAll(async () => {
  const admin = await post('/v1/auth/dev-login', { email: 'admin@example.invalid' });
  const organisation = await post('/v1/tenants', {
    id: tenantId, name: 'C1 browser synthetic solar owner', kind: 'energy_client',
    planId: 'energy_per_site', products: ['energy'], adminEmail: `c1.browser.owner.${suffix}@example.invalid`,
  }, admin.token);
  const owner = await post('/v1/invitations/accept', { token: organisation.adminInvitation.token, displayName: 'C1 Synthetic Owner' });
  const invitation = await post('/v1/invitations', {
    tenantId, email: managerEmail, role: 'energy_manager',
  }, owner.token);
  const manager = await post('/v1/invitations/accept', { token: invitation.token, displayName: 'C1 Synthetic Manager' });
  await post('/v1/platform/subscriptions', {
    tenantId, planId: 'energy_per_site', billingPeriod: 'annual',
    limits: { site: 5, asset: 10, user: 5 }, reason: 'Synthetic browser regression verification, no purchase',
  }, admin.token);
  await post('/v1/energy/sites', {
    id: siteId, tenantId, name: 'C1 SYNTHETIC proposed facility, not commissioned',
    portfolio: 'C1 synthetic scenario', segment: 'commercial', parish: 'St. Andrew',
    lat: 12.13, lng: -61.62, dcKwp: 223.2, acKw: 200,
  }, manager.token);
  for (let i = 1; i <= 5; i++) {
    await post(`/v1/energy/sites/${siteId}/devices`, i <= 4
      ? { kind: 'inverter', manufacturer: 'Huawei', model: 'SUN2000-50KTL-M3', ratedKw: 50, serial: `PLANNED-C1-${suffix}-INV-${i}` }
      : { kind: 'gateway', manufacturer: 'Huawei', model: 'SmartLogger3000A', serial: `PLANNED-C1-${suffix}-LOGGER` }, manager.token);
  }
  // Separate fictional bench for battery UI checks. This is NOT the proposed
  // REAP facility and does not change that facility's planned status or design.
  await post('/v1/energy/sites', {
    id: `esite_c1_bench_${suffix}`, tenantId, name: 'C1 SYNTHETIC independent battery test bench',
    portfolio: 'C1 fictional bench', segment: 'commercial', parish: 'St. George',
    lat: 12.05, lng: -61.75, dcKwp: 10,
  }, manager.token);
  // C.9.5 F1: a commissioning date is never typed into the site form; the bench is recorded by an audited attestation.
  // C.9.6 §15.2: a second acceptor (the facility owner's representative) confirms it before any date is set.
  const attestation = await post(`/v1/energy/sites/esite_c1_bench_${suffix}/legacy-commissioning`, {
    inServiceOn: '2026-01-01', statement: 'C1 SYNTHETIC bench in service before onboarding (test fixture only).',
  }, manager.token);
  const ownerRepInvite = await post('/v1/invitations', { tenantId, email: `c1.browser.ownerrep.${suffix}@example.invalid`, role: 'energy_owner' }, owner.token);
  const ownerRep = await post('/v1/invitations/accept', { token: ownerRepInvite.token, displayName: 'C1 Synthetic Owner Representative' });
  await post(`/v1/energy/legacy-commissioning/${attestation.id}/decision`, { decision: 'confirmed' }, ownerRep.token);
});

test.beforeEach(async ({ page }) => {
  // Custom dev accounts are intentionally absent from the fixed demo-persona picker.
  // Exercise the real dev-login API and the app's existing dev session store.
  // This is a test fixture, not evidence of production/OIDC customer onboarding.
  await page.goto(energy);
  await page.evaluate(async (email) => {
    const response = await fetch('/api/v1/auth/dev-login', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    if (!response.ok) throw new Error(`Synthetic dev-login failed: HTTP ${response.status}`);
    const { token } = await response.json();
    sessionStorage.setItem('tropos.energy.token', token);
  }, managerEmail);
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
});

test('Phase C.1: site form preserves AC capacity and validates numeric inputs before submission', async ({ page }) => {
  await page.getByRole('button', { name: 'Register a client site', exact: true }).click();
  const form = page.locator('form', { has: page.getByRole('heading', { name: 'Register a client site' }) });
  await expect(form.getByLabel('AC capacity (kW)')).toBeVisible();
  await form.getByLabel('Portfolio name').fill('C1 synthetic browser portfolio');
  await form.getByLabel('Site id').fill('esite_c1_browser_registered');
  await form.getByLabel('Latitude').fill('12.13');
  await form.getByLabel('Longitude').fill('-61.62');
  await form.getByLabel('Site name').fill('C1 SYNTHETIC registered planned facility');
  await form.getByLabel('DC capacity (kWp)').fill('0');
  await form.getByLabel('AC capacity (kW)').fill('200');
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  expect(await form.getByLabel('DC capacity (kWp)').evaluate((node: HTMLInputElement) => node.validity.valid)).toBe(false);
  await form.getByLabel('DC capacity (kWp)').fill('223.2');
  const saved = page.waitForResponse(response => /\/v1\/energy\/sites$/.test(response.url()) && response.request().method() === 'POST');
  await form.getByRole('button', { name: 'Save', exact: true }).click();
  expect((await saved).status()).toBe(201);
  await expect(page.getByText('Site registered.')).toBeVisible();
  await expect(page.getByRole('heading', { name: /commissioning/i }).first()).toBeVisible(); // the next step opens by itself (C.11B)
  await page.goto(`${energy}/#/`);
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /C1 SYNTHETIC registered planned facility/ }).click();
  await expect(page.getByText(/223.2 kWp.*200 kW AC/).first()).toBeVisible();
  await expect(page.getByText(/planned, not yet commissioned/).first()).toBeVisible();
});

test('Phase C.1: independent synthetic battery registration stores capacity without connecting telemetry', async ({ page }) => {
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /C1 SYNTHETIC independent battery test bench/ }).click();
  await page.getByRole('navigation', { name: 'Site sections' }).getByRole('link', { name: /^Equipment/ }).click();
  await page.getByRole('button', { name: 'Add equipment', exact: true }).click();
  const form = page;
  await form.getByRole('combobox', { name: 'Kind', exact: true }).selectOption('battery');
  await form.getByLabel('Manufacturer').fill('Synthetic QA');
  await form.getByLabel('Model', { exact: true }).fill('Hypothetical test battery, not part of the proposed plant');
  await form.getByLabel('Serial number').fill(`PLANNED-C1-TEST-BATTERY-${suffix}`);
  await form.getByLabel('Battery capacity (kWh)').fill('10');
  await expect(form.getByLabel('Telemetry adapter')).toHaveValue('none');
  const saved = page.waitForRequest(request => /\/devices$/.test(request.url()) && request.method() === 'POST');
  await form.getByRole('button', { name: 'Save to register' }).click();
  expect((await saved).postDataJSON()).toMatchObject({ capacityKwh: 10, adapter: 'none' });
  const row = page.getByRole('row').filter({ hasText: 'Hypothetical test battery, not part of the proposed plant' });
  await expect(row).toContainText('10 kWh');
  await expect(row).toContainText('NO TELEMETRY');
});

for (const [resource, route, section, empty] of [
  ['Documents', /\/v1\/documents\?/, 'Documents & warranty', 'No documents yet.'],
  ['Warranty claims', /\/v1\/warranty-claims\?/, 'Documents & warranty', 'No claims.'],
  ['Preventive maintenance', /\/v1\/maintenance\/plans\?/, 'Alarms & maintenance', 'No plans.'],
] as const) {
  test(`Phase C.1: ${resource} distinguishes a failed request from an empty list and retries`, async ({ page }) => {
    await page.route(route, intercepted => intercepted.fulfill({
      status: 503, contentType: 'application/json',
      body: '{"error":{"code":"unavailable","message":"Synthetic temporary outage"}}',
    }));
    await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /C1 SYNTHETIC proposed facility/ }).click();
    await page.getByRole('navigation', { name: 'Site sections' }).getByRole('link', { name: new RegExp(`^${section}`) }).click();
    await expect(page.getByRole('alert').filter({ hasText: `${resource} could not be loaded.` })).toBeVisible();
    await expect(page.getByText(empty, { exact: true })).not.toBeVisible();
    await page.unroute(route);
    await page.getByRole('button', { name: `Retry ${resource.toLowerCase()}`, exact: true }).click();
    await expect(page.getByText(empty, { exact: true })).toBeVisible();
  });
}

test('Phase C.1: planned-site forms and documents remain usable at phone and tablet widths', async ({ page }) => {
  for (const [name, width, height] of [['phone', 390, 844], ['tablet', 768, 1024]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto(energy);
    await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
    await page.getByRole('button', { name: 'Register a client site', exact: true }).click();
    await expect(page.getByLabel('AC capacity (kW)')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /C1 SYNTHETIC proposed facility/ }).click();
    // C.10.3B: a phone has one menu for the sections; a tablet has the links.
    const section = (label: string) => (name === 'phone' ? page.getByRole('combobox', { name: 'Section' }).selectOption({ label }) : page.getByRole('navigation', { name: 'Site sections' }).getByRole('link', { name: label }).click());
    await section('Documents & warranty');
    await expect(page.getByRole('heading', { name: 'Documents', exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.getByRole('button', { name: /Portfolio/ }).click();
    await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /C1 SYNTHETIC independent battery test bench/ }).click();
    await section('Equipment');
    await page.getByRole('button', { name: 'Add equipment', exact: true }).click();
    await page.getByRole('combobox', { name: 'Kind', exact: true }).selectOption('battery');
    await expect(page.getByLabel('Battery capacity (kWh)')).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await page.screenshot({ path: `generated-artifacts/phase-c1-energy-${name}.png`, fullPage: true });
  }
});
