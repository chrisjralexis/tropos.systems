// Phase 5.4 regression tests: navigation, fleet billing, persona links and accessibility of the Driver.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const API = 'http://127.0.0.1:4000';
const LIVE = 'http://127.0.0.1:8081/';

async function signIn(page: Page, url = LIVE, size = { width: 390, height: 844 }) {
  await page.setViewportSize(size);
  await page.goto(url);
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText(/^Continue/).click();
  await expect(page.getByText('SANDBOX', { exact: true })).toBeVisible();
}

async function endOpenSessions(request: APIRequestContext, email: string) {
  const { token } = await (await request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json();
  const auth = { authorization: `Bearer ${token}` };
  for (let i = 0; i < 20; i++) {
    const open = (await (await request.get(`${API}/v1/sessions?scope=mine&state=active`, { headers: auth })).json()).data as { id: string }[];
    if (!open.length) return;
    for (const s of open) await request.post(`${API}/v1/sessions/${s.id}/stop`, { headers: auth });
    await new Promise((r) => setTimeout(r, 500));
  }
}

// Each violation names its rule and the offending element(s), so a CI failure is diagnosable from the log alone.
const serious = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()).violations
  .filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id} [${v.nodes.slice(0, 3).map((n) => n.target.join(' ')).join(' | ')}]`);

test('tabs have recognisable names and announce the current screen', async ({ page }) => {
  await signIn(page);
  await expect(page.getByRole('button', { name: 'Home, current screen' })).toBeVisible();
  await page.getByRole('button', { name: 'Map', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Map, current screen' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Charge: scan a charger' })).toBeVisible();
  // C.11H: the drawing beside the word is not read out. On the web the native property for this was an unknown attribute.
  await expect(page.getByRole('button', { name: 'Home', exact: true }).locator('svg')).toHaveAttribute('aria-hidden', 'true');
});

test('Back returns to where the driver came from', async ({ page }) => {
  await signIn(page);
  await page.getByText('Account', { exact: true }).click();
  await page.getByText('Garage', { exact: true }).click();
  await page.getByText('Connect a vehicle', { exact: true }).click();
  await page.getByRole('button', { name: 'Back' }).first().click();
  await expect(page.getByText('Garage', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('+ Add a vehicle')).toBeVisible();
  await page.getByRole('button', { name: 'Back' }).first().click();
  await expect(page.getByText('Log out', { exact: true })).toBeVisible();
});

test.describe('fleet driver', () => {
  const FLEET = 'fleet.driver@example.invalid';
  test.beforeEach(async ({ request }) => { await endOpenSessions(request, FLEET); });
  test.afterEach(async ({ request }) => { await endOpenSessions(request, FLEET); });

  test('a persona link signs in as the fleet driver; the assigned vehicle charges on the fleet account', async ({ page }) => {
    await signIn(page, `${LIVE}?as=${FLEET}`);
    await page.getByText('Account', { exact: true }).click();
    await expect(page.getByText(FLEET)).toBeVisible();
    await page.getByText('Garage', { exact: true }).click();
    await expect(page.getByText(/FLEET/).first()).toBeVisible();
    await page.getByText('Charge', { exact: true }).last().click();
    await expect(page.getByText('Fleet account', { exact: true })).toBeVisible();
    await page.getByText('Start charging', { exact: true }).click();
    await expect(page.getByText('CHARGING', { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Stop charging' }).click();
    await expect(page.getByText('SESSION COMPLETE · BILLED TO FLEET ACCOUNT')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/wallet/i)).toHaveCount(0);
  });
});

test('no serious accessibility violations on the main Driver screens at 320 × 568', async ({ page }) => {
  await signIn(page, LIVE, { width: 320, height: 568 });
  const found: string[] = [];
  found.push(...(await serious(page)).map((v) => `home:${v}`));
  await page.getByText('Map', { exact: true }).last().click();
  // Audit the settled screen. The station pop-up fades in (Leaflet opacity transition); auditing mid-fade measured
  // partial-opacity text as low contrast (a CI run failed intermittently). Wait until it is fully opaque.
  await expect(page.getByText(/^\d+ CHARGERS · AVAILABILITY AS OF/)).toBeVisible();
  // Markers and clusters fade in the same way (Leaflet.markercluster): every overlay must be fully opaque first.
  const overlays = page.frameLocator('iframe').locator('.leaflet-popup, .leaflet-marker-icon');
  // The map can re-cluster shortly after loading (new icons fade in again), so require the same fully opaque
  // marker layer on two consecutive checks before auditing. axe itself runs once; nothing is retried until it passes.
  let last = '';
  await expect.poll(async () => {
    const snap = await overlays.evaluateAll((els) => (els.every((el) => getComputedStyle(el).opacity === '1') ? els.map((el) => el.outerHTML).join('') : 'animating'));
    const stable = snap !== 'animating' && snap === last;
    last = snap;
    return stable;
  }, { timeout: 10_000, intervals: [400] }).toBe(true);
  found.push(...(await serious(page)).map((v) => `map:${v}`));
  await page.getByText('Account', { exact: true }).click();
  found.push(...(await serious(page)).map((v) => `account:${v}`));
  await page.getByText('Garage', { exact: true }).click();
  found.push(...(await serious(page)).map((v) => `garage:${v}`));
  await page.getByText('+ Add a vehicle').click();
  found.push(...(await serious(page)).map((v) => `vehicle:${v}`));
  expect(found).toEqual([]);
});

test('favourites are saved to the account and survive a reload (and appear in the Favourites filter)', async ({ page, request }) => {
  const { token } = await (await request.post(`${API}/v1/auth/dev-login`, { data: { email: 'driver.demo@example.invalid' } })).json();
  await request.post(`${API}/v1/me/favourites`, { headers: { authorization: `Bearer ${token}` }, data: { siteId: 'reap-grand-anse', favourite: false } });
  await signIn(page);
  await page.getByText('Map', { exact: true }).last().click();
  await page.getByRole('button', { name: /REAP Charge · Grand Anse.*Camerhogne Park/ }).first().click();
  await page.getByRole('button', { name: 'Add to favourites' }).click();
  await expect(page.getByRole('button', { name: 'Remove from favourites' })).toBeVisible();
  await expect.poll(async () => (await (await request.get(`${API}/v1/me/favourites`, { headers: { authorization: `Bearer ${token}` } })).json()).siteIds).toContain('reap-grand-anse');
  await page.reload();
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText(/^Continue/).click();
  await page.getByText('Map', { exact: true }).last().click();
  await page.getByRole('switch', { name: '★ Favourites' }).click();
  await expect(page.getByText(/^1 CHARGER · /)).toBeVisible();
});

test.describe('notifications', () => {
  test.beforeEach(async ({ request }) => { await endOpenSessions(request, 'driver.demo@example.invalid'); });
  test('a charging notification opens that session\'s receipt', async ({ page }) => {
    await signIn(page);
    await page.getByText('Charge', { exact: true }).last().click();
    await page.getByText('Start charging', { exact: true }).click();
    await expect(page.getByText('CHARGING', { exact: true })).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(1500);
    await page.getByRole('button', { name: 'Stop charging' }).click();
    await expect(page.getByText(/SESSION COMPLETE/)).toBeVisible({ timeout: 15_000 });
    await page.getByText('Done', { exact: true }).click();
    await page.getByRole('button', { name: /^Notifications/ }).click();
    await page.getByRole('button', { name: /Charging complete.*Open receipt/ }).first().click();
    await expect(page.getByText(/Sandbox receipt: chargers and payments are simulated/)).toBeVisible();
  });
});
