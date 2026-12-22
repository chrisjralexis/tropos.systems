// C.10.3C Driver: signed-in drivers see their own records, never the design's samples; a report says what it is about and
// its answer can be read; a finished action is never shown as failed; and the controls work and can be touched.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

const API = 'http://127.0.0.1:4000';
const LIVE = 'http://127.0.0.1:8081/';
const DRIVER = 'driver.demo@example.invalid';

async function signIn(page: Page, size = { width: 390, height: 844 }) {
  await page.setViewportSize(size);
  await page.goto(LIVE);
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText(/^Continue/).click();
  await expect(page.getByRole('button', { name: 'Home, current screen' })).toBeVisible();
}
const auth = async (request: APIRequestContext, email: string) =>
  ({ authorization: `Bearer ${(await (await request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json()).token}` });
const tab = (page: Page, name: string) => page.getByRole('button', { name: new RegExp(`^${name}`) }).last().click();
const account = async (page: Page, entry: string) => { await tab(page, 'Account'); await page.getByText(entry, { exact: true }).click(); };
const back = (page: Page) => page.getByRole('button', { name: 'Back' }).first().click();

test('no screen of a signed-in driver shows a value of the design demo', async ({ page }) => {
  test.setTimeout(120_000);
  // Sample session, receipt, dates, telephone numbers, charger, referral code, friends, card and car account.
  const SAMPLES = /TX-90412|12 Sep 2026|9 Sep · 38\.4|04 Aug 2026|\+1 473 000|REAP Home 7\.4|GND-HM-118|TROPOS-AC482|M\. Joseph|CS-4416|···· 4417|SITE PHOTO|Bluelink|SAMPLE|undefined|NaN/;
  await signIn(page);
  const clean = async (name: string) => { await page.waitForTimeout(400); expect(await page.evaluate(() => document.body.innerText), name).not.toMatch(SAMPLES); };
  await clean('home');
  await tab(page, 'Map'); await clean('list');
  await page.getByText('REAP Charge · Grand Anse', { exact: true }).first().click();
  await expect(page.getByText(/^CONNECTORS · \d+$/)).toBeVisible(); await clean('station');
  await tab(page, 'History'); await clean('history');
  for (const e of ['Wallet & payment', 'Home charging', 'Refer & earn', 'Notifications', 'Your reports', 'Privacy & data', 'Garage']) { await account(page, e); await clean(e); }
  await page.getByText('Open my EV', { exact: true }).click(); await clean('my EV');
  // The month tile and the last session are this driver's: the same figures as in Garage and History.
  await expect(page.getByText('Last charging session', { exact: true }).locator('xpath=..')).toContainText(/\d+ [A-Z][a-z]{2} · \d+\.\d kWh/);
  await page.getByText('Vehicle permissions', { exact: true }).click(); await clean('permissions');
  await expect(page.getByText('Battery level', { exact: true })).toBeVisible();
  await back(page); await page.getByText('Driving and charging analytics', { exact: true }).click(); await clean('analytics');
  await account(page, 'Report a charger problem'); await clean('report');
});

test('the home charging screen cannot start a session: the sample button that did is gone', async ({ page }) => {
  let starts = 0;
  page.on('request', (r) => { if (r.method() === 'POST' && /\/v1\/sessions$/.test(r.url())) starts += 1; });
  await signIn(page);
  await account(page, 'Home charging');
  await expect(page.getByText('MY HOME CHARGING')).toBeVisible();
  await expect(page.getByText(/Charge now instead|Preview/)).toHaveCount(0);
  await expect(page.getByText(/Tropos cannot connect to a home charger/)).toBeVisible();
  expect(starts).toBe(0);
});

test('a station report goes to that station\'s operator, and its answer can be read', async ({ page, request }) => {
  const note = `Cable sheath split ${Date.now()}`;
  await signIn(page);
  await tab(page, 'Map');
  await page.getByText('REAP Charge · True Blue', { exact: true }).first().click();
  await page.getByRole('button', { name: 'Report a problem with this station' }).click();
  await expect(page.getByText('REAP Charge · True Blue', { exact: true })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'The charger is damaged or unsafe' })).toBeChecked();
  await expect(page.getByText(/No charging session is attached/)).toBeVisible();
  await page.getByRole('textbox').fill(note);
  await page.getByRole('button', { name: 'Send report' }).click();
  await expect(page.getByText(/CASE CS-[A-Z0-9_]+ OPENED/)).toBeVisible();

  // The operator gets the station and the words, and answers.
  const op = await auth(request, 'operator@example.invalid');
  const mine = (await (await request.get(`${API}/v1/support/cases`, { headers: op })).json()).data.find((c: any) => c.description.includes(note));
  expect(mine).toMatchObject({ siteId: 'reap-true-blue', sessionId: null, category: 'charger_fault' });
  expect((await request.post(`${API}/v1/support/cases/${mine.id}/reply`, { headers: op, data: { body: 'The connector is locked until the cable is replaced.' } })).status()).toBeLessThan(300);

  await signIn(page);
  await account(page, 'Your reports');
  await expect(page.getByText('ANSWERED', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: `Show messages for CS-${mine.id.replace(/^sup_/, '').toUpperCase()}` }).click();
  await expect(page.getByText('The connector is locked until the cable is replaced.')).toBeVisible();
});

test('without a session or station the driver must name the charger; choosing a session fills in its real record', async ({ page, request }) => {
  const last = (await (await request.get(`${API}/v1/sessions?scope=mine&limit=50`, { headers: await auth(request, DRIVER) })).json()).data.find((s: any) => s.state === 'completed' && s.receiptNumber);
  await signIn(page);
  await account(page, 'Report a charger problem');
  await expect(page.getByText('No session or station chosen')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Send report' })).toBeDisabled();
  await page.getByRole('textbox').fill('GND-REAP-GRANDA-01: the screen is dark');
  await expect(page.getByRole('button', { name: 'Send report' })).toBeEnabled();
  await page.getByText('Choose a charging session', { exact: true }).click();
  await page.getByRole('radio', { name: new RegExp(last.receiptNumber) }).click();
  await expect(page.getByText(new RegExp(`${last.receiptNumber} · \\d+\\.\\d kWh · EC\\$ ${(last.gross.amountMinor / 100).toFixed(2)}`))).toBeVisible();
});

test('two quick taps on Send open one case', async ({ page }) => {
  let posts = 0;
  await page.route('**/v1/support/cases', async (r) => { if (r.request().method() === 'POST') { posts += 1; await new Promise((f) => setTimeout(f, 600)); } await r.continue(); });
  await signIn(page);
  await account(page, 'Report a charger problem');
  await page.getByRole('textbox').fill('Synthetic double tap check');
  await page.getByRole('button', { name: 'Send report' }).dblclick();
  await expect(page.getByText(/CASE CS-[A-Z0-9_]+ OPENED/)).toBeVisible();
  expect(posts).toBe(1);
});

test('a top-up that went through is never shown as failed when the balance cannot be reloaded', async ({ page, request }) => {
  const headers = await auth(request, DRIVER);
  const balance = async () => (await (await request.get(`${API}/v1/wallet`, { headers })).json()).balance.amountMinor as number;
  const before = await balance();
  await signIn(page);
  await account(page, 'Wallet & payment');
  await expect(page.getByText('WALLET ACTIVITY')).toBeVisible();
  await page.getByText('Top up', { exact: true }).click();
  // The payment succeeds; only the reload afterwards fails.
  await page.route('**/v1/wallet', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"unavailable","message":"test"}}' }));
  await page.getByText(/^Add EC\$ 50\.00|^Add EC\$ 100\.00/).click();
  await expect(page.getByText(/Top-up successful/)).toBeVisible();
  await page.unroute('**/v1/wallet');
  expect(await balance()).toBe(before + 10_000);
});

test('sessions that cannot be loaded are not called "none"', async ({ page }) => {
  await page.route(/\/v1\/sessions\?.*limit=50/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"unavailable","message":"test"}}' }));
  await signIn(page);
  await expect(page.getByText('Your last session could not be loaded')).toBeVisible();
  await tab(page, 'History');
  await expect(page.getByText('Your sessions could not be loaded. Try again when you have a connection.')).toBeVisible();
  await expect(page.getByText(/No charging sessions yet/)).toHaveCount(0);
});

test('the history filters filter', async ({ page }) => {
  await signIn(page);
  await tab(page, 'History');
  const rows = page.locator('[role="button"]').filter({ hasText: /\d+\.\d kWh/ });
  await expect(rows.first()).toBeVisible();
  const all = await rows.count();
  await page.getByRole('radio', { name: 'Last 30 days' }).click();
  await expect.poll(() => rows.count()).toBeLessThan(all);
  // The second car was never charged at a Tropos charger.
  await page.getByRole('radio', { name: 'Leaf ZE1' }).click();
  await expect(rows).toHaveCount(0);
  await expect(page.getByText(/No sessions match these filters|None of the sessions loaded so far/)).toBeVisible();
});

test('a filter on the map does not change the closest station on Home', async ({ page }) => {
  await signIn(page);
  const near = page.getByText('CLOSEST TO GRAND ANSE').locator('xpath=..');
  await expect(near).toContainText('REAP Charge · Grand Anse');
  await tab(page, 'Map');
  await page.getByRole('switch', { name: 'Government' }).click();
  await expect(page.getByText('REAP Charge · Grand Anse', { exact: true })).toHaveCount(0);
  await tab(page, 'Home');
  await expect(near).toContainText('REAP Charge · Grand Anse');
});

test('stopping vehicle data asks first, and then really withdraws the consent', async ({ page }) => {
  const revoked: string[] = [];
  // Answered here, so the shared demo account keeps its link for the other journeys.
  await page.route(/\/v1\/consents\/[^/]+\/revoke$/, (r) => { revoked.push(r.request().url()); return r.fulfill({ json: { id: 'cns', revokedAt: new Date().toISOString(), telemetryRowsErased: 0 } }); });
  await signIn(page);
  await account(page, 'Garage');
  await page.getByText('Open my EV', { exact: true }).click();
  await page.getByText('Vehicle permissions', { exact: true }).click();
  await expect(page.getByText('Shared since', { exact: true }).locator('xpath=..')).toContainText(/\d{1,2} [A-Z][a-z]{2} \d{4}/);
  await page.getByRole('button', { name: "Stop sharing and erase this vehicle's data" }).click();
  expect(revoked).toHaveLength(0);
  await page.getByRole('button', { name: 'Stop sharing and erase', exact: true }).click();
  await expect.poll(() => revoked.length).toBe(1);
});

for (const size of [{ width: 390, height: 844 }, { width: 320, height: 568 }]) {
  test(`the map can always be left for the list at ${size.width} × ${size.height}`, async ({ page }) => {
    await signIn(page, size);
    await tab(page, 'Map');
    await page.getByRole('button', { name: 'MAP: show the map' }).click();
    // A real click: it fails when the station card covers the button, as it did.
    await page.getByRole('button', { name: 'LIST: show the list' }).click({ timeout: 5_000 });
    await expect(page.getByText(/^\d+ CHARGERS/)).toBeVisible();
  });
}

test('at 320 px no figure breaks over two lines and nothing is clipped on Home and My EV', async ({ page }) => {
  await signIn(page, { width: 320, height: 568 });
  // One line: the text of a figure is as tall as one line of its own font.
  const lines = (label: string) => page.getByText(label, { exact: true }).first().locator('xpath=preceding-sibling::*[1]').evaluate((e) => Math.round(e.getBoundingClientRect().height / (parseFloat(getComputedStyle(e).fontSize) * 1.2)));
  await expect(page.getByText('EC$ spend', { exact: true })).toBeVisible();
  expect(await lines('EC$ spend')).toBe(1);
  await account(page, 'Garage');
  await page.getByText('Open my EV', { exact: true }).click();
  await expect(page.getByText('EC$ this month', { exact: true })).toBeVisible();
  expect(await lines('EC$ this month')).toBe(1);
  // The card hides what sticks out of it, so the sweep cannot see it: measure against the card.
  const plug = page.getByText('Not reported by the vehicle', { exact: true });
  const card = page.getByText(/^VIA /).locator('xpath=../..');
  const [p, c] = [(await plug.boundingBox())!, (await card.boundingBox())!];
  expect(p.x + p.width).toBeLessThanOrEqual(c.x + c.width);
});
