import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { navFor } from '../../apps/operations/src/model/screens';
import { onboard, openCustomer } from './operations-c2-fixtures';

const OPS = 'http://127.0.0.1:3000';
const signedIn = (page: import('@playwright/test').Page) =>
  expect(page.getByTestId('data-notice')).toContainText('Sandbox · Tropos Core', { timeout: 20_000 });

test('C.2 new charging customer operates its own five-site ten-charger register', async ({ page, request }) => {
  const customer = await onboard(request, 'cpo', 'charge_operator');
  for (let i = 0; i < 5; i++) {
    const siteId = `c2-browser-network-${i}`;
    await customer.call('post', '/v1/sites', {
      tenantId: customer.tenantId, id: siteId, network: 'C2B', name: `SYNTHETIC browser charging site ${i}`,
      address: 'Fictional isolated QA location', parish: 'St. George', lat: 12.05, lng: -61.75,
      access: 'public', hours: 'Synthetic fixture only',
    });
    await customer.call('post', `/v1/sites/${siteId}/tariffs`, {
      energyPriceMinorPerKwh: 125 + i * 10, reason: 'Synthetic customer tariff fixture',
    });
    for (let j = 0; j < 2; j++) {
      const ch = await customer.call('post', `/v1/sites/${siteId}/chargers`, {
        ocppId: `C2B-${i}-${j}`, protocol: 'sim',
        connectors: [{ standard: j ? 'CCS2' : 'Type 2', powerKw: j ? 50 : 22, mode: j ? 'DC' : 'AC' }],
      });
      await customer.call('post', `/v1/chargers/${ch.id}/commission`, undefined, 200);
    }
  }
  const ch = await customer.call('get', '/v1/chargers');
  expect(ch.data).toHaveLength(10);
  await openCustomer(page, 'operator', customer.token);
  await signedIn(page);
  await page.getByRole('link', { name: /^Chargers/ }).first().click();
  await expect(page.getByText('SYNTHETIC browser charging site 0').first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText('REAP Charge · Grand Anse');
  await page.screenshot({ path: 'generated-artifacts/phase-c2-new-network.png', fullPage: true });
  await page.getByRole('link', { name: /^Revenue/ }).first().click();
  const settlement = page.getByText('SETTLEMENTS DUE', { exact: true }).locator('..');
  await expect(settlement).toContainText('—');
  await expect(settlement).not.toContainText('8,240');
  await page.screenshot({ path: 'generated-artifacts/phase-c2-new-network-finance.png', fullPage: true });
});

// C.2.2D closed the onboarding gap this test documented: the customer now has a real registration panel, still with
// no invented or seeded vehicles. (Previously it asserted that no Register button existed.)
test('C.2 new fleet customer has real department budgets, no invented vehicles, and real vehicle registration', async ({ page, request }) => {
  const customer = await onboard(request, 'fleet', 'fleet_manager');
  for (let i = 0; i < 3; i++) await customer.ownerCall('/v1/departments', {
    tenantId: customer.tenantId, name: `SYNTHETIC fleet department ${i}`, budgetMinor: 100000 + i * 10000,
  });
  await openCustomer(page, 'fleet', customer.token);
  await signedIn(page);
  await page.getByRole('link', { name: /^Vehicles/ }).first().click();
  await expect(page.locator('body')).not.toContainText('C2-TEST-0');
  await expect(page.getByRole('region', { name: 'Register a vehicle' }).getByRole('button', { name: 'Register vehicle' })).toBeVisible({ timeout: 20_000 });
  const ready = await customer.call('get', '/v1/fleet/readiness');
  expect(ready.data).toHaveLength(0);
  await page.screenshot({ path: 'generated-artifacts/phase-c2-new-fleet-onboarding.png', fullPage: true });
});

test('C.2 new institutional customer sees aggregates and no private fleet or payment records', async ({ page, request }) => {
  const customer = await onboard(request, 'government', 'gov_analyst');
  await openCustomer(page, 'ministry', customer.token);
  await signedIn(page);
  await expect(page.getByRole('link', { name: /^National overview/ }).first()).toBeVisible();
  await expect(page.locator('body')).not.toContainText('c2_browser_fleet');
  await expect(page.getByRole('link', { name: /^Revenue/ })).toHaveCount(0);
  await page.screenshot({ path: 'generated-artifacts/phase-c2-new-institution.png', fullPage: true });
});

test('C.2 customer switches organisations without retaining the previous departments or budgets', async ({ page, request }) => {
  const a = await onboard(request, 'fleet', 'fleet_manager', '_switch_a');
  const b = await onboard(request, 'fleet', 'fleet_manager', '_switch_b');
  await a.ownerCall('/v1/departments', { tenantId: a.tenantId, name: 'SYNTHETIC SWITCH A department', budgetMinor: 100000 });
  await b.ownerCall('/v1/departments', { tenantId: b.tenantId, name: 'SYNTHETIC SWITCH B department', budgetMinor: 200000 });
  await b.joinOwner(a.ownerEmail);
  await openCustomer(page, 'orgrole', await a.refreshOwnerToken());
  await signedIn(page);
  await page.getByRole('link', { name: /^Departments & budget/ }).first().click();
  await expect(page.getByText('SYNTHETIC SWITCH A department', { exact: true })).toBeVisible();
  await expect(page.getByText('SYNTHETIC SWITCH B department', { exact: true })).toHaveCount(0);
  const org = page.getByRole('combobox', { name: 'Organisation' });
  await org.selectOption((await org.locator('option').filter({ hasText: 'fleet_switch_b' }).getAttribute('value'))!);
  await expect(page.getByText('SYNTHETIC SWITCH B department', { exact: true })).toBeVisible();
  await expect(page.getByText('SYNTHETIC SWITCH A department', { exact: true })).toHaveCount(0);
  await page.screenshot({ path: 'generated-artifacts/phase-c2-org-switch.png', fullPage: true });
});

test('C.2 rejects a tariff with trailing text without publishing a price', async ({ page }) => {
  await page.goto(`${OPS}/?role=operator`);
  await signedIn(page);
  await page.getByRole('link', { name: /^Tariffs/ }).first().click();
  await page.getByRole('button', { name: /REAP Charge · Grand Anse/ }).first().click();
  const sent: number[] = [];
  page.on('response', response => {
    if (/\/sites\/[^/]+\/tariffs$/.test(response.url()) && response.request().method() === 'POST') sent.push(response.status());
  });
  await page.locator('#tariff-energy').fill('9.87invalid');
  await page.getByRole('button', { name: 'Publish new version' }).click();
  await expect(page.getByText(/Enter a price between/)).toBeVisible();
  expect(sent).toEqual([]);
});

test('C.2 every role can navigate all its major Operations screens without sample fallbacks', async ({ page }) => {
  test.setTimeout(120000);
  for (const role of ['operator', 'fleet', 'orgrole', 'host', 'admin', 'ministry', 'driver', 'energy']) {
    await page.goto(`${OPS}/?role=${role}`);
    await signedIn(page);
    for (const [id, label] of navFor(role)) {
      const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      await page.getByRole('link', { name: new RegExp(`^${escaped}`) }).first().click();
      await expect(page).toHaveURL(new RegExp(`[?&]view=${id}(?:&|$)`));
      await expect(page.getByTestId('data-notice')).not.toContainText('Design sample');
      await expect(page.getByRole('heading').first()).toBeVisible();
    }
  }
});

for (const width of [390, 768]) {
  test(`C.2 major Operations screens at ${width}px preserve access and page boundaries`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const [role, view] of [['operator', 'Revenue'], ['fleet', 'Cost analytics'], ['orgrole', 'Departments'], ['ministry', 'National overview']]) {
      await page.goto(`${OPS}/?role=${role}`);
      await signedIn(page);
      await page.getByRole('link', { name: new RegExp(`^${view}`) }).first().click();
      await expect(page.getByTestId('data-notice')).not.toContainText('Design sample');
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
      const audit = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(audit.violations.filter(v => v.impact === 'critical' || v.impact === 'serious').map(v => v.id)).toEqual([]);
      await page.screenshot({ path: `generated-artifacts/phase-c2-${role}-${width}.png`, fullPage: true });
    }
  });
}

// C.9.0 (C9-OPS-01): a site with no tariff yet can be priced from Operations. Previously the screen said "no tariff"
// and pointed at the API, a dead end for a new charging customer. Idle and connection fees start at none.
test('C.9 a new customer publishes the first tariff of a site from the Tariffs screen', async ({ page, request }) => {
  const customer = await onboard(request, 'cpo', 'charge_operator', '_c9_tariff'); // own tenant: the C.2 test above uses 'cpo'
  const siteId = 'c9-first-tariff-site';
  await customer.call('post', '/v1/sites', {
    tenantId: customer.tenantId, id: siteId, network: 'C9F', name: 'SYNTHETIC first-tariff site',
    address: 'Fictional isolated QA location', parish: 'St. George', lat: 12.05, lng: -61.75,
    access: 'public', hours: 'Synthetic fixture only',
  });
  await openCustomer(page, 'operator', customer.token);
  await signedIn(page);
  await page.getByRole('link', { name: /^Tariffs/ }).first().click();
  await page.getByRole('button', { name: /SYNTHETIC first-tariff site/ }).first().click();
  await expect(page.getByText(/No tariff yet\. Enter the energy price/).first()).toBeVisible();
  await page.locator('#tariff-energy').fill('1.23');
  await page.getByRole('button', { name: 'Publish new version' }).click();
  await expect(page.getByText(/First tariff version published for SYNTHETIC first-tariff site/)).toBeVisible();
  const tariffs = await customer.call('get', '/v1/tariffs');
  const t = (tariffs.data).filter((x: any) => x.siteId === siteId);
  expect(t).toHaveLength(1);
  expect(t[0]).toMatchObject({ energyPriceMinorPerKwh: 123, idleFeeMinorPerMin: 0, sessionFeeMinor: 0 });
});
