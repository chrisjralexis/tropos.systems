// C.10.6 (audit A): what a person sees when Tropos Core is busy or away for a moment, and what happens when they try again.
// Each test failed on the code before the audit. Synthetic data only.
import { test, expect, type Page, type Route } from '@playwright/test';

const OPS = 'http://127.0.0.1:3000', ENERGY = 'http://127.0.0.1:5174', TRANSITION = 'http://127.0.0.1:5176', FIELD = 'http://127.0.0.1:5177', DRIVER = 'http://127.0.0.1:19006';
const as = (who: string) => `?as=${encodeURIComponent(`${who}@example.invalid`)}`;
const refuse = (status: number) => (r: Route) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: { code: status === 429 ? 'rate_limited' : status === 403 ? 'forbidden' : 'internal', message: 'injected' } }) });
const FAULTS: [string, (r: Route) => Promise<void>][] = [['busy (429)', refuse(429)], ['failing (503)', refuse(503)], ['out of reach', (r) => r.abort('connectionfailed')]];
/** Fail the matching requests until `heal()`. */
async function broken(page: Page, path: RegExp, f: (r: Route) => Promise<void>) {
  let on = true;
  await page.route((u) => path.test(u.pathname), (r) => (on ? f(r) : r.continue()));
  return () => { on = false; };
}

for (const [name, f] of FAULTS) {
  test(`Transition does not call a Core that is ${name} "no access", and opens when tried again`, async ({ page }) => {
    const heal = await broken(page, /\/v1\/transition\/me$/, f);
    await page.goto(`${TRANSITION}/${as('transition.viewer')}#/dashboard/GD`);
    await expect(page.getByRole('heading', { name: 'Tropos Transition could not be opened' })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('No Tropos Transition access')).toHaveCount(0);
    heal();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible({ timeout: 20_000 });
  });

  test(`Energy does not take away a person's roles because Core is ${name}`, async ({ page }) => {
    const heal = await broken(page, /\/v1\/me$/, f);
    await page.goto(`${ENERGY}/${as('service.manager')}#/field`);
    await expect(page.getByRole('alert')).toContainText('Your account could not be read', { timeout: 20_000 });
    await expect(page.getByText('No field work permissions')).toHaveCount(0);
    heal();
    await page.getByRole('button', { name: 'Retry' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Field work' })).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('link', { name: 'Field work' })).toBeVisible();
  });

  test(`Field says why it cannot open while Core is ${name}, and does not ask to sign in again`, async ({ page }) => {
    const heal = await broken(page, /\/v1\/me$/, f);
    await page.goto(`${FIELD}/${as('field.technician')}#/`);
    await expect(page.getByText('Tropos Field could not be opened')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Sign in to Tropos Field')).toHaveCount(0);
    heal();
    await page.getByRole('button', { name: 'Try again' }).click();
    await expect(page.getByRole('heading', { name: 'My visits' })).toBeVisible({ timeout: 20_000 });
  });
}

test('Transition: a refusal still says "no access", and offers no useless "Try again"', async ({ page }) => {
  await broken(page, /\/v1\/transition\/me$/, refuse(403));
  await page.goto(`${TRANSITION}/${as('transition.viewer')}#/dashboard/GD`);
  await expect(page.getByRole('heading', { name: 'No Tropos Transition access' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Try again' })).toHaveCount(0);
});

test('Energy: a portfolio that has not arrived is not a portfolio of zero, neither while it loads nor when it fails', async ({ page }) => {
  let release = () => { /* set below */ };
  const wait = new Promise<void>((r) => { release = r; });
  let on = true;
  await page.route((u) => /\/v1\/energy\/sites$/.test(u.pathname), async (r) => { if (!on) return r.continue(); await wait; return refuse(503)(r); });
  await page.goto(`${ENERGY}/${as('energy.manager')}`);
  await expect(page.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeVisible({ timeout: 20_000 });
  const honest = async () => { for (const t of [/0\.0\s*kWp/, /0 operating sites/, /Nothing (else )?needs attention/, /0 of 0 shown/]) await expect(page.locator('main')).not.toContainText(t); };
  await expect(page.getByRole('status').filter({ hasText: 'Loading' })).toBeAttached();
  await honest();
  release();
  await expect(page.getByRole('alert')).toContainText('The portfolio could not be loaded', { timeout: 20_000 });
  await honest();
  on = false;
  await page.getByRole('button', { name: 'Retry' }).click();
  await expect(page.getByText(/4 operating sites/).first()).toBeVisible({ timeout: 20_000 });
});

test('Energy: "Try again" in Maintenance asks Tropos Core again', async ({ page }) => {
  const heal = await broken(page, /\/v1\/energy\/maintenance\/portfolio$/, refuse(503));
  await page.goto(`${ENERGY}/${as('energy.manager')}#/maintenance`);
  await expect(page.getByText('This could not be loaded')).toBeVisible({ timeout: 20_000 });
  await expect(page.locator('main')).toContainText('temporarily unavailable'); // words, not "(503)"
  heal();
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByLabel('Maintenance indicators')).toBeVisible({ timeout: 20_000 });
});

test('Energy: opening a persona link never shows the previous account while the new one signs in', async ({ page }) => {
  await page.goto(`${ENERGY}/${as('host')}`);
  await expect(page.getByText(/Coral Cove Site Owner/)).toBeVisible({ timeout: 20_000 });
  // Hold the new sign-in: whatever the page shows now, it is not the account before.
  let release = () => { /* set below */ };
  const wait = new Promise<void>((r) => { release = r; });
  await page.route('**/v1/auth/dev-login', async (r) => { await wait; await r.continue(); });
  await page.goto('about:blank');
  await page.goto(`${ENERGY}/${as('facilities')}`);
  await expect.poll(() => page.evaluate(() => location.search)).toBe(''); // the link has been read
  await expect(page.getByText(/Coral Cove/).filter({ hasNotText: 'fictional' })).toHaveCount(0);
  release();
  await expect(page.getByText(/Harbour Foods Facilities/)).toBeVisible({ timeout: 20_000 });
});

test('Operations: another settlement day never shows the comparison of the day before', async ({ page }) => {
  await page.goto(`${OPS}/?role=operator&view=reconciliation`);
  const card = page.getByTestId('console').locator('div').filter({ hasText: /^Payment reconciliation/ }).first();
  await expect(card.getByText(/matched ·/)).toBeVisible({ timeout: 20_000 });
  const heal = await broken(page, /\/v1\/payments\/reconciliation$/, refuse(503));
  await page.getByLabel('Settlement day').fill('2026-01-05');
  await expect(card.getByRole('alert')).toContainText('Could not load', { timeout: 20_000 });
  await expect(card.getByText(/matched ·/)).toHaveCount(0);
  heal();
  await card.getByRole('button', { name: 'Try again' }).click();
  await expect(card.getByText(/matched ·/)).toBeVisible({ timeout: 20_000 });
});

test('Operations: the access list names its last column for what it holds, and the chosen reporting period is announced', async ({ page }) => {
  await page.goto(`${OPS}/?role=orgrole&view=access`);
  await expect(page.getByRole('columnheader', { name: 'TWO-STEP SIGN-IN' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('columnheader', { name: 'LAST ACTIVE' })).toHaveCount(0);
  await page.goto(`${OPS}/?role=ministry&view=emissions`);
  await expect(page.getByRole('button', { name: 'Quarter' })).toHaveAttribute('aria-pressed', 'true', { timeout: 20_000 });
  await page.getByRole('button', { name: 'Year', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Year', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Quarter' })).toHaveAttribute('aria-pressed', 'false');
});

test('Driver: the map shows a chosen charger also when it opens before it has a size', async ({ page }) => {
  await page.goto(DRIVER);
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText('Continue as visitor').click();
  await page.getByText('Map', { exact: true }).last().click();
  const html = await page.locator('iframe[title="Charger map"]').getAttribute('srcdoc', { timeout: 20_000 });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('about:blank');
  await page.evaluate((srcdoc) => { const f = document.createElement('iframe'); f.id = 'm'; f.style.cssText = 'width:0;height:0;border:0'; f.srcdoc = srcdoc!; document.body.append(f); return new Promise((r) => { f.onload = r; }); }, html);
  const frame = page.frames().find((x) => x !== page.mainFrame())!;
  const ids = await frame.evaluate('SITES.slice(0, 3).map(function (s) { return s.id; })') as string[];
  expect(ids.length).toBeGreaterThan(1);
  const apply = (selectedId: string) => page.evaluate((o) => (document.getElementById('m') as HTMLIFrameElement).contentWindow!.postMessage(JSON.stringify({ tropos: 'apply', opts: o }), '*'), { ids, selectedId, routeId: '' });
  await apply(''); await apply(ids[1]!);
  await page.waitForTimeout(900); // longer than the flight to the charger
  expect(errors).toEqual([]);
  const at = await frame.evaluate('(function () { var c = map.getCenter(); return [c.lat, c.lng]; })()') as number[];
  expect(at.every(Number.isFinite)).toBe(true);
});
