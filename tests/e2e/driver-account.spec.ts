// Phase 5.4 regression tests: vehicles, consent wording and account switching in the live Driver build.
import { test, expect, type Page } from '@playwright/test';

const LIVE = 'http://127.0.0.1:8081/';
const NEW_DRIVER = 'driver2@example.invalid'; // synthetic seed account with a wallet and no vehicles

/** Sign in to the sandbox build, optionally as another synthetic account (the dev sign-in request is rewritten). */
async function signIn(page: Page, email?: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  if (email) await page.route('**/v1/auth/dev-login', (r) => r.continue({ postData: JSON.stringify({ email }) }));
  await page.goto(LIVE);
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText(/^Continue/).click();
  await expect(page.getByText('SANDBOX', { exact: true })).toBeVisible();
}

test('an account with no vehicles never shows the design cars, and is invited to add one', async ({ page }) => {
  await signIn(page, NEW_DRIVER);
  await expect(page.getByText('+ Add your vehicle')).toBeVisible();
  await expect(page.getByText('Kona Electric')).toHaveCount(0);
  await expect(page.getByText('Leaf ZE1')).toHaveCount(0);
  await page.getByText('Account', { exact: true }).click();
  await expect(page.getByText('No vehicles ›')).toBeVisible();
  await page.getByText('Garage', { exact: true }).click();
  await expect(page.getByText('No vehicles yet')).toBeVisible();
});

test('a driver registers a vehicle, it becomes active with no invented battery data, and can be removed', async ({ page }) => {
  await signIn(page, NEW_DRIVER);
  await page.getByText('+ Add your vehicle').click();
  await page.getByRole('button', { name: 'Save vehicle' }).click();
  await expect(page.getByText(/Please check: make, model, registration, battery size/)).toBeVisible();
  await page.getByLabel('Make', { exact: true }).fill('BYD');
  await page.getByLabel('Model', { exact: true }).fill('Atto 3');
  await page.getByLabel('Registration', { exact: true }).fill('PE 2024');
  await page.getByLabel('Battery size (kWh)', { exact: true }).fill('60.5');
  await page.getByRole('radio', { name: /^CCS2/ }).click();
  await page.getByRole('button', { name: 'Save vehicle' }).click();
  // Back on Home with the new vehicle active; no battery level for a vehicle without a data link.
  await expect(page.getByText('Atto 3').first()).toBeVisible();
  await expect(page.getByText('PE 2024 · 60.5 kWh')).toBeVisible();
  await expect(page.getByText('BATTERY LEVEL NOT REPORTED')).toBeVisible();
  await page.getByText('Account', { exact: true }).click();
  await page.getByText('Garage', { exact: true }).click();
  await expect(page.getByText('ADDED MANUALLY · NO LIVE DATA')).toBeVisible();
  await page.getByRole('button', { name: 'Remove vehicle: Atto 3 PE 2024' }).click();
  await page.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(page.getByText('No vehicles yet')).toBeVisible();
});

test('switching accounts leaves nothing of the previous person on screen', async ({ page }) => {
  await signIn(page);
  await expect(page.getByText('Kona Electric').first()).toBeVisible();
  await page.getByText('Account', { exact: true }).click();
  await expect(page.getByText('driver.demo@example.invalid')).toBeVisible();
  await page.getByText('Log out', { exact: true }).click();
  // The next person signs in on the same device.
  await page.route('**/v1/auth/dev-login', (r) => r.continue({ postData: JSON.stringify({ email: NEW_DRIVER }) }));
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText(/^Continue/).click();
  await expect(page.getByText('+ Add your vehicle')).toBeVisible();
  await expect(page.getByText('Kona Electric')).toHaveCount(0);
  await page.getByText('Account', { exact: true }).click();
  await expect(page.getByText(NEW_DRIVER)).toBeVisible();
  await expect(page.getByText('driver.demo@example.invalid')).toHaveCount(0);
  await page.getByText('History', { exact: true }).last().click();
  await expect(page.getByText(/R-REAP-\d{4}-\d{6}/)).toHaveCount(0);
});

test('vehicle-data consent is read-only and labelled simulated; no control scope, no carmaker sign-in', async ({ page }) => {
  await signIn(page);
  await page.getByText('Account', { exact: true }).click();
  await page.getByText('Garage', { exact: true }).click();
  await expect(page.getByText(/SIMULATED DATA/).first()).toBeVisible();
  await page.getByText('Connect a vehicle', { exact: true }).click();
  await expect(page.getByText('Simulated vehicle data')).toBeVisible();
  await expect(page.getByText('LIVE DATA', { exact: true })).toHaveCount(0);
  await page.getByText('Simulated vehicle data').click();
  await expect(page.getByText('Remote charging controls')).toHaveCount(0);
  await expect(page.getByText(/BYD/)).toHaveCount(0);
  await expect(page.getByText(/cannot start, stop, unlock or otherwise control your vehicle/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Share simulated data for this vehicle' })).toBeVisible();
});

test('devices and sign-ins lists the account\'s real sessions', async ({ page }) => {
  await signIn(page);
  await page.getByText('Account', { exact: true }).click();
  await page.getByText('Privacy & data', { exact: true }).click();
  await page.getByText(/Devices|Sign-ins|sign-ins/).first().click();
  await expect(page.getByText('THIS DEVICE')).toBeVisible();
  await expect(page.getByText('NOT AVAILABLE IN THE BETA')).toHaveCount(0);
});

test('C.4: one failed account request (vehicles, or the charger list) does not leave Home waiting; the account loads after a retry', async ({ page }) => {
  let failed = 0;
  // The first vehicle list request fails (as a transient 503 or a request racing a sign-out would); later ones pass.
  await page.route(/\/v1\/vehicles\?scope=mine/, (r) => (failed++ === 0 ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"unavailable","message":"test"}}' }) : r.continue()));
  await page.route('**/v1/sites**', (r) => r.abort('failed'), { times: 1 });
  await signIn(page, NEW_DRIVER);
  await expect(page.getByText('+ Add your vehicle')).toBeVisible({ timeout: 10_000 });
  expect(failed).toBeGreaterThanOrEqual(2);
});
