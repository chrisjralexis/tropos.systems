// C.10.7, Driver: recovery after a declined top-up, and answers that arrive late or twice. Requests are intercepted; synthetic accounts only.
import { test, expect, type Page } from '@playwright/test';

const LIVE = 'http://127.0.0.1:8081/';
async function signIn(page: Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(LIVE);
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText('Continue', { exact: true }).click();
  await expect(page.getByText('SANDBOX', { exact: true })).toBeVisible();
}
async function openTopup(page: Page) {
  await page.getByText('Account', { exact: true }).last().click(); await page.getByText('Wallet & payment', { exact: true }).click();
  await page.getByText('Top up', { exact: true }).click();
  await expect(page.getByRole('button', { name: /^Add / })).toBeVisible();
}
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

test('after a declined card the same amount can be paid; after a lost answer it is never paid twice', async ({ page }) => {
  await signIn(page); await openTopup(page);
  const keys: string[] = [];
  let answer: 'declined' | 'lost' | 'real' = 'declined';
  await page.route('**/v1/wallet/topups', async (r) => {
    keys.push(r.request().postDataJSON().idempotencyKey);
    if (answer === 'declined') return r.fulfill({ status: 422, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unprocessable', message: 'payment_declined: SYNTHETIC', correlationId: 'c107', details: { reason: 'card_declined' } } }) });
    if (answer === 'lost') { await r.fetch(); return r.abort('connectionreset'); } // Tropos Core did it; the answer is lost
    return r.continue();
  });
  const add = page.getByRole('button', { name: /^Add / }), balance = async () => Number((await (await page.request.get('http://127.0.0.1:4000/v1/wallet', { headers: { authorization: `Bearer ${(await (await page.request.post('http://127.0.0.1:4000/v1/auth/dev-login', { data: { email: 'driver.demo@example.invalid' } })).json()).token}` } })).json()).balance.amountMinor);
  const before = await balance(), amount = Math.round(Number((await add.innerText()).replace(/[^\d.]/g, '')) * 100);
  await add.click();
  await expect(page.getByText(/The card was declined. Nothing was added and nothing was charged/)).toBeVisible();
  answer = 'lost'; await add.click();
  await expect(page.getByText(/Tropos did not confirm the top-up/)).toBeVisible();
  expect(keys[1]).not.toBe(keys[0]); // a new payment, not the old refusal again
  answer = 'real'; await add.click();
  await expect(page.getByText(/Top-up successful/)).toBeVisible();
  expect(keys[2]).toBe(keys[1]); // the same payment
  expect(await balance()).toBe(before + amount);
});

test('a slow answer from before the top-up does not put the old balance back', async ({ page }) => {
  let hold = true;
  await page.route('**/v1/wallet', async (r) => { if (!hold) return r.continue(); hold = false; const old = await r.fetch(); await new Promise((ok) => setTimeout(ok, 5000)); await r.fulfill({ response: old }).catch(() => { /* the page went on */ }); });
  await signIn(page); await openTopup(page); // the first answer about the wallet is still on its way
  await page.getByRole('button', { name: /^Add / }).click(); await expect(page.getByText(/Top-up successful/)).toBeVisible();
  const shown = await page.getByText(/New balance/).innerText();
  await page.waitForTimeout(5500);
  await expect(page.getByText(/New balance/)).toHaveText(shown);
});

test('"Show earlier sessions" pressed twice adds the page once', async ({ page }) => {
  const row = (n: number) => ({ id: `ses_c107_${n}`, siteId: 'reap-grand-anse', siteName: `SYNTHETIC stop ${n}`, state: 'completed', vehicleId: null, requestedAt: '2026-11-01T12:00:00Z', startedAt: '2026-11-01T12:00:00Z', endedAt: '2026-11-01T13:00:00Z', energyKwh: 5, gross: n === 3 ? null : { amountMinor: 900, currency: 'XCD' }, receiptNumber: n === 3 ? null : `R-C107-${n}`, paymentStatus: 'captured', simulated: true });
  await page.route(/\/v1\/sessions\?.*limit=50/, async (r) => { const more = r.request().url().includes('before='); if (more) await new Promise((ok) => setTimeout(ok, 700));
    await r.fulfill({ contentType: 'application/json', body: JSON.stringify(more ? { data: [row(2), row(3)], nextBefore: null } : { data: [row(1)], nextBefore: 'c107' }) }); });
  await signIn(page);
  await page.getByText('History', { exact: true }).last().click();
  const more = page.getByRole('button', { name: 'Show earlier sessions' });
  await more.click(); await more.click({ force: true, timeout: 500 }).catch(() => { /* already gone */ });
  await expect(page.getByText('SYNTHETIC stop 2')).toHaveCount(1); await page.waitForTimeout(900); await expect(page.getByText('SYNTHETIC stop 2')).toHaveCount(1);
  // A session without a price has no total of 0.00 on its receipt.
  await page.getByText('SYNTHETIC stop 3').click();
  await expect(page.getByText('Not priced', { exact: true }).last()).toBeVisible(); await expect(page.getByText('0.00', { exact: true })).toHaveCount(0);
});

test('a vehicle that is full draws nothing more: the screen says 60 kWh and no power, and charging can be ended', async ({ page }) => {
  await signIn(page);
  await page.route(/\/v1\/sessions\/ses_[^/]+$/, async (r) => {
    const res = await r.fetch(), body = await res.json();
    await r.fulfill({ response: res, json: body.state === 'charging' ? { ...body, energyKwh: { ...body.energyKwh, value: 60 }, powerKw: { ...body.powerKw, value: 0 } } : body });
  });
  await page.getByText('Charge', { exact: true }).last().click(); await page.getByText('Start charging', { exact: true }).click();
  await expect(page.getByText('60.0 kWh')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByLabel(/60(\.0)? kilowatt hours delivered/)).toBeVisible(); await expect(page.getByText(/^0(\.0)? kW$/)).toBeVisible();
  await page.getByRole('button', { name: 'Stop charging' }).click();
  await expect(page.getByText(/SESSION COMPLETE/)).toBeVisible({ timeout: 15_000 });
});
