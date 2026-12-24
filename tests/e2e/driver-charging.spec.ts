// Phase 5.4 regression tests for the Driver charging journey (live build against the Core API).
// Failures are simulated with request interception: the app must show what Tropos actually reported,
// never assume success, and never open a second session.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

const API = 'http://127.0.0.1:4000';
const LIVE = 'http://127.0.0.1:8081/';

async function token(request: APIRequestContext, email = 'driver.demo@example.invalid') {
  return (await (await request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json()).token as string;
}

/** End whatever the test left open, so the next test starts without an active session. */
async function endOpenSessions(request: APIRequestContext) {
  const auth = { authorization: `Bearer ${await token(request)}` };
  for (let i = 0; i < 20; i++) {
    const open = (await (await request.get(`${API}/v1/sessions?scope=mine&state=active`, { headers: auth })).json()).data as { id: string; state: string }[];
    if (!open.length) return;
    for (const s of open) await request.post(`${API}/v1/sessions/${s.id}/stop`, { headers: auth });
    await new Promise((r) => setTimeout(r, 500));
  }
}

async function signIn(page: Page, size = { width: 390, height: 844 }) {
  await page.setViewportSize(size);
  await page.goto(LIVE);
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText('Continue', { exact: true }).click();
  await expect(page.getByText('SANDBOX', { exact: true })).toBeVisible();
}

async function startAtSelected(page: Page) {
  await page.getByText('Charge', { exact: true }).last().click();
  await page.getByText('Start charging', { exact: true }).click();
  await expect(page.getByText('CHARGING', { exact: true })).toBeVisible({ timeout: 15_000 });
}

test.beforeEach(async ({ request }) => { await endOpenSessions(request); });
// Remove interceptors BEFORE ending sessions: the app keeps polling, and a handler still awaiting route.fetch() when
// the page closes throws "response has been disposed" (the intermittent Phase 6 CI failure). Phase 6.4.
test.afterEach(async ({ page, request }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); await endOpenSessions(request); });

test('a timed-out stop keeps the driver on the session; nothing claims completion', async ({ page }) => {
  await signIn(page);
  await startAtSelected(page);
  await page.route('**/v1/sessions/*/stop', (r) => r.abort('timedout'));
  await page.getByText('Stop charging', { exact: true }).click();
  await expect(page.getByText('STOP NOT CONFIRMED')).toBeVisible();
  await expect(page.getByText(/may still be in progress/)).toBeVisible();
  await expect(page.getByText(/SESSION COMPLETE/)).toHaveCount(0);
  await expect(page.getByText('CHARGING', { exact: true })).toBeVisible();
  // The connection returns: the same button stops it, and only then does Complete open.
  await page.unroute('**/v1/sessions/*/stop');
  await page.getByText('Stop charging', { exact: true }).click();
  await expect(page.getByText('SESSION COMPLETE · PAID')).toBeVisible({ timeout: 15_000 });
});

test('a session still finalising is shown as finalising, never as complete', async ({ page }) => {
  await signIn(page);
  await startAtSelected(page);
  // Tropos keeps reporting "finishing" (pricing / payment not done yet).
  await page.route(/\/v1\/sessions\/ses_[^/]+(\/stop)?$/, async (r) => {
    const res = await r.fetch();
    const body = await res.json();
    await r.fulfill({ response: res, json: { ...body, state: 'finishing', price: null, paymentStatus: null } });
  });
  await page.getByText('Stop charging', { exact: true }).click();
  await expect(page.getByText('FINALISING').first()).toBeVisible();
  await expect(page.getByText(/SESSION COMPLETE/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Finalising…' })).toBeDisabled();
});

test('completed charging whose payment was not taken is shown as unpaid, with a way to fix it', async ({ page }) => {
  await signIn(page);
  await startAtSelected(page);
  await page.route(/\/v1\/sessions\/ses_[^/]+(\/stop)?$/, async (r) => {
    const res = await r.fetch();
    const body = await res.json();
    await r.fulfill({ response: res, json: body.state === 'completed' ? { ...body, paymentStatus: 'failed', receiptNumber: null } : body });
  });
  await page.getByText('Stop charging', { exact: true }).click();
  await expect(page.getByText('SESSION COMPLETE · PAYMENT NOT TAKEN')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText('UNPAID', { exact: true })).toBeVisible();
  await expect(page.getByText('SESSION COMPLETE · PAID')).toHaveCount(0);
  await expect(page.getByText('Top up wallet', { exact: true })).toBeVisible();
  await expect(page.getByText(/No receipt yet/)).toBeVisible();
});

test('a scanned charger at a different station shows that station and its own tariff', async ({ page, request }) => {
  const sites = (await (await request.get(`${API}/v1/sites`)).json()).data as any[];
  const other = sites.find((s) => s.lifecycle === 'live' && s.access === 'public' && s.id !== 'reap-grand-anse' && s.tariff && s.chargers.some((c: any) => c.connectors.some((k: any) => k.status === 'available')));
  const ch = other.chargers.find((c: any) => c.connectors.some((k: any) => k.status === 'available'));
  const k = ch.connectors.find((x: any) => x.status === 'available');
  await signIn(page);
  await page.getByText('Charge', { exact: true }).last().click();
  await page.getByLabel('Charger code').fill(`tropos:${ch.ocppId}:${k.connectorNo}`);
  await page.getByText('Find charger', { exact: true }).click();
  await expect(page.getByText(`${other.name} · ${ch.ocppId} · connector ${k.connectorNo}`)).toBeVisible();
  await expect(page.getByText(new RegExp(`This charger is at ${other.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))).toBeVisible();
  await expect(page.getByText(`EC$ ${(other.tariff.energyPriceMinorPerKwh / 100).toFixed(2)}/kWh`)).toBeVisible();
});

test('an incompatible connector cannot be started, and says why', async ({ page }) => {
  await page.route('**/v1/chargers/resolve**', async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, json: { ...(await res.json()), standard: 'CHAdeMO' } });
  });
  await signIn(page);
  await page.getByText('Charge', { exact: true }).last().click();
  await page.getByLabel('Charger code').fill('tropos:GND-REAP-GRANDA-01:1');
  await page.getByText('Find charger', { exact: true }).click();
  await expect(page.getByText(/cannot use this CHAdeMO connector/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cannot start here' })).toBeDisabled();
});

test('insufficient balance explains the minimum and offers a top-up; no card is mentioned', async ({ page }) => {
  await page.route('**/v1/sessions', (r) => (r.request().method() === 'POST'
    ? r.fulfill({ status: 422, json: { error: { code: 'unprocessable', message: 'payment_declined: wallet balance below EC$20.00', correlationId: 'e2e', details: { reason: 'insufficient_balance', minimumMinor: 2000 } } } })
    : r.continue()));
  await signIn(page);
  await page.getByText('Charge', { exact: true }).last().click();
  await page.getByText('Start charging', { exact: true }).click();
  await expect(page.getByText('Your wallet balance is too low to start')).toBeVisible();
  await expect(page.getByText(/at least 20\.00 EC\$/)).toBeVisible();
  await expect(page.getByText(/Visa|4417/)).toHaveCount(0);
  await page.getByText('Top up wallet', { exact: true }).click();
  await expect(page.getByText('Top up', { exact: true }).first()).toBeVisible();
});

test('repeated taps on Start send one request and open one session', async ({ page, request }) => {
  let posts = 0;
  page.on('request', (r) => { if (r.method() === 'POST' && /\/v1\/sessions$/.test(r.url())) posts += 1; });
  await signIn(page);
  await page.getByText('Charge', { exact: true }).last().click();
  const btn = page.getByText('Start charging', { exact: true });
  await btn.click();
  await btn.click({ timeout: 500 }).catch(() => { /* already disabled or gone */ });
  await expect(page.getByText(/AUTHORISING|CONNECTING TO VEHICLE|CHARGING/).first()).toBeVisible();
  expect(posts).toBe(1);
  const auth = { authorization: `Bearer ${await token(request)}` };
  const open = (await (await request.get(`${API}/v1/sessions?scope=mine&state=active`, { headers: auth })).json()).data;
  expect(open).toHaveLength(1);
});

test('an active session is recovered after reload, and can be left and reopened from Home', async ({ page }) => {
  await signIn(page);
  await startAtSelected(page);
  await page.reload();
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText('Continue', { exact: true }).click();
  await expect(page.getByText(/Reconnected to your charging session/)).toBeVisible();
  await expect(page.getByText('CHARGING', { exact: true })).toBeVisible();
  // Leaving the screen does not stop charging.
  await page.getByRole('button', { name: /Back to Home/ }).click();
  await expect(page.getByRole('button', { name: 'Open your charging session' }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Open your charging session' }).first().click();
  await expect(page.getByText('Stop charging', { exact: true })).toBeVisible();
});

test('signing out clears the account and the offline copy keeps only public stations', async ({ page }) => {
  await signIn(page);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('tropos.driver.sites.v1')?.length ?? 0)).toBeGreaterThan(100);
  const cached = await page.evaluate(() => JSON.parse(localStorage.getItem('tropos.driver.sites.v1') ?? '{"sites":[]}').sites as { access: string }[]);
  expect(cached.every((s) => s.access === 'public')).toBe(true);
  const saved = () => page.evaluate(() => JSON.parse(localStorage.getItem('tropos.driver.sites.v1') ?? 'null') as { savedAt: string; sites: { access: string }[] } | null), before = (await saved())!.savedAt;
  await page.getByText('Account', { exact: true }).click();
  await page.getByText('Log out', { exact: true }).click();
  // The copy of the person goes at once. The app then loads the stations again as nobody, and keeps those: a test that expected no copy at all
  // failed whenever that answer was quick (C.11A).
  await expect.poll(async () => (await saved())?.savedAt ?? 'none').not.toBe(before);
  await page.getByText('Sign in', { exact: true }).click();
  await expect(page.getByText('driver.demo@example.invalid')).toHaveCount(0);
  await expect.poll(async () => (await saved())?.sites.length ?? 0).toBeGreaterThan(0); expect((await saved())!.sites.every((s) => s.access === 'public')).toBe(true);
});

test('prices are shown in the station currency, never converted', async ({ page }) => {
  await page.route('**/v1/sites', async (r) => {
    const res = await r.fetch();
    const body = await res.json();
    for (const s of body.data) if (s.tariff) { s.tariff.currency = 'BBD'; if (s.priceDisplay) s.priceDisplay.currency = 'BBD'; }
    await r.fulfill({ response: res, json: body });
  });
  await signIn(page);
  await page.getByText('Charge', { exact: true }).last().click();
  await expect(page.getByText(/Bds\$ \d+\.\d\d\/kWh/)).toBeVisible();
  await expect(page.getByText(/US\$|USD/)).toHaveCount(0);
});

test('on a 320 × 568 phone the session actions stay reachable', async ({ page }) => {
  await signIn(page, { width: 320, height: 568 });
  await startAtSelected(page);
  const stop = page.getByRole('button', { name: 'Stop charging' });
  await stop.scrollIntoViewIfNeeded();
  await expect(stop).toBeInViewport();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)).toBe(true);
});
