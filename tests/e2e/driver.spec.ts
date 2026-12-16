import { test, expect, type Page } from '@playwright/test';

const toMinor = (s: string) => Math.round(parseFloat(s.replace(/[^0-9.]/g, '')) * 100);

async function signIn(page: Page, url: string) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(url);
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText('Continue', { exact: true }).click();
}

async function receiptLine(page: Page, label: string) {
  const row = page.getByText(label, { exact: true }).locator('xpath=..');
  return (await row.innerText()).replace(label, '').trim();
}

test('demo build is labelled and never shows a battery % for a manual vehicle', async ({ page }) => {
  await signIn(page, 'http://127.0.0.1:19006/');
  await expect(page.getByText('DEMO DATA')).toBeVisible();
  await page.getByText('Account', { exact: true }).click();
  await page.getByText(/My vehicles|Garage|Vehicles/).first().click();
  await expect(page.getByText('Leaf ZE1')).toBeVisible();
  await expect(page.getByText('ADDED MANUALLY · NO LIVE DATA')).toBeVisible();
});

test('demo charging receipt reconciles net + VAT = total', async ({ page }) => {
  await signIn(page, 'http://127.0.0.1:19006/');
  await page.getByText('Charge', { exact: true }).last().click();
  await page.getByText('Start charging').click();
  await page.waitForTimeout(3000);
  await page.getByText('Stop charging').click();
  const net = toMinor(await receiptLine(page, 'Subtotal'));
  const vat = toMinor(await receiptLine(page, 'VAT 15%'));
  const total = toMinor(await receiptLine(page, 'Total · EC$'));
  expect(net + vat).toBe(total);
});

test('live build charges through the Core API: authorising → charging → priced receipt', async ({ page }) => {
  await signIn(page, 'http://127.0.0.1:8081/');
  await expect(page.getByText('SANDBOX', { exact: true })).toBeVisible();
  await page.getByText('Charge', { exact: true }).last().click();
  await page.getByText('Start charging').click();
  await expect(page.getByText(/AUTHORISING|CONNECTING TO VEHICLE|CHARGING/).first()).toBeVisible();
  await expect(page.getByText('BATTERY LEVEL NOT REPORTED')).toBeVisible();
  await expect(page.getByText('CHARGING', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(2000);
  await page.getByText('Stop charging').click();
  await expect(page.getByText(/Sandbox receipt (R-[A-Z]+-\d{4}-\d{6}|ses_)/)).toBeVisible();
  await expect(page.getByText('Paid from Tropos wallet (sandbox)')).toBeVisible();
  const net = toMinor(await receiptLine(page, 'Subtotal'));
  const vat = toMinor(await receiptLine(page, 'VAT 15%'));
  const total = toMinor(await receiptLine(page, 'Total · EC$'));
  expect(net + vat).toBe(total);
  expect(total).toBeGreaterThan(0);
});

test('live build: a billing complaint on the receipt opens a refund case routed to the operator', async ({ page, request }) => {
  await signIn(page, 'http://127.0.0.1:8081/');
  await page.getByText('Charge', { exact: true }).last().click();
  await page.getByText('Start charging').click();
  await expect(page.getByText('CHARGING', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(2000);
  await page.getByText('Stop charging').click();
  await expect(page.getByText(/Sandbox receipt/)).toBeVisible();
  await page.getByText('Report issue').click();
  await page.getByText('The amount looks wrong').click();
  await page.getByText('Send to REAP operations').click();
  await expect(page.getByText(/CASE CS-[A-Z0-9_]+ OPENED/)).toBeVisible();
  // The operator sees it in the disputes queue with the session's meter evidence.
  const { token } = await (await request.post('http://127.0.0.1:4000/v1/auth/dev-login', { data: { email: 'operator@example.invalid' } })).json();
  const cases = await (await request.get('http://127.0.0.1:4000/v1/support/cases?kind=disputes', { headers: { authorization: `Bearer ${token}` } })).json();
  expect(cases.data.some((c: any) => /amount looks wrong/.test(c.description) && c.evidence)).toBe(true);
});

test('live build: wallet top-up goes through the sandbox payment provider', async ({ page, request }) => {
  const { token } = await (await request.post('http://127.0.0.1:4000/v1/auth/dev-login', { data: { email: 'driver.demo@example.invalid' } })).json();
  const balance = async () => (await (await request.get('http://127.0.0.1:4000/v1/wallet', { headers: { authorization: `Bearer ${token}` } })).json()).balance.amountMinor as number;
  const before = await balance();
  await signIn(page, 'http://127.0.0.1:8081/');
  await page.getByText('Account', { exact: true }).click();
  await page.getByText('Wallet & payment').click();
  await page.getByText(/^Top up/).first().click();
  await page.getByText(/^Add 100\.00/).click();
  await expect(page.getByText(/Top-up successful/)).toBeVisible();
  expect(await balance()).toBe(before + 10_000);
});

test('live build: typed charger code resolves the exact charger, charging notifies the driver, and the receipt downloads', async ({ page, request }) => {
  const sites = (await (await request.get('http://127.0.0.1:4000/v1/sites')).json()).data as any[];
  const site = sites.find((s) => s.lifecycle !== 'planned' && s.access === 'public' && s.chargers?.some((c: any) => c.connectors.some((k: any) => k.status === 'available')));
  const charger = site.chargers.find((c: any) => c.connectors.some((k: any) => k.status === 'available'));
  const connectorNo = charger.connectors.find((k: any) => k.status === 'available').connectorNo;
  await signIn(page, 'http://127.0.0.1:8081/');
  await page.getByText('Charge', { exact: true }).last().click();
  // On web the camera is replaced by code entry.
  await page.getByLabel('Charger code').fill(`tropos:${charger.ocppId}:${connectorNo}`);
  await page.getByText('Find charger', { exact: true }).click();
  await expect(page.getByText(`${site.name} · ${charger.ocppId} · connector ${connectorNo}`)).toBeVisible();
  await page.getByText('Start charging', { exact: true }).click();
  await expect(page.getByText('CHARGING', { exact: true })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(1500);
  await page.getByText('Stop charging').click();
  await expect(page.getByText(/Sandbox receipt/)).toBeVisible();
  // The completion notification is in the driver's inbox (written after the session commits).
  const { token } = await (await request.post('http://127.0.0.1:4000/v1/auth/dev-login', { data: { email: 'driver.demo@example.invalid' } })).json();
  const inbox = await (await request.get('http://127.0.0.1:4000/v1/notifications', { headers: { authorization: `Bearer ${token}` } })).json();
  expect(inbox.data.some((n: any) => n.kind === 'session' && /Charging complete/.test(n.title))).toBe(true);
  await page.goto('http://127.0.0.1:8081/');
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText('Continue', { exact: true }).click();
  await page.getByText('History', { exact: true }).last().click();
  await page.getByText(site.name).first().click();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByText('Download receipt', { exact: true }).click()]);
  expect(dl.suggestedFilename()).toMatch(/^tropos-receipt-.*\.html$/);
});

test('live build: privacy export and notice acknowledgement go through Core', async ({ page, request }) => {
  const { token } = await (await request.post('http://127.0.0.1:4000/v1/auth/dev-login', { data: { email: 'driver.demo@example.invalid' } })).json();
  const auth = { authorization: `Bearer ${token}` };
  await signIn(page, 'http://127.0.0.1:8081/');
  await page.getByText('Account', { exact: true }).click();
  await page.getByText(/Privacy/).first().click();
  await expect(page.getByText('Your data', { exact: true })).toBeVisible();
  // Live mode shows the person's real connections and the configured retention, never design samples.
  await expect(page.getByText('Hyundai Bluelink')).toHaveCount(0);
  await expect(page.getByText('Payments (beta sandbox)')).toBeVisible();
  await expect(page.getByText('395 DAYS')).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download my data' }).first().click()]);
  expect(dl.suggestedFilename()).toMatch(/^tropos-export-\d{4}-\d{2}-\d{2}\.json$/);
  const ack = page.getByText('I have read the privacy notice', { exact: true });
  if (await ack.isVisible()) {
    await ack.click();
    await expect(page.getByText(/You acknowledged it/)).toBeVisible();
  }
  const pv = await (await request.get('http://127.0.0.1:4000/v1/me/privacy', { headers: auth })).json();
  expect(pv.preferences.noticeVersion).toBe(pv.currentNoticeVersion);
});

test('live build: home, account and wallet show the signed-in person and no design persona or sample card', async ({ page }) => {
  await signIn(page, 'http://127.0.0.1:8081/');
  await expect(page.getByText('Demo', { exact: true })).toBeVisible();
  await expect(page.getByText('Anderson')).toHaveCount(0);
  await expect(page.getByText('SEPTEMBER')).toHaveCount(0);
  await page.getByText('Account', { exact: true }).click();
  await expect(page.getByText('driver.demo@example.invalid')).toBeVisible();
  await expect(page.getByText('a.charles@example.invalid')).toHaveCount(0);
  await page.getByText('Wallet & payment').click();
  await expect(page.getByText('Beta sandbox payments')).toBeVisible();
  await expect(page.getByText('···· 4417')).toHaveCount(0);
});

test('live build: deferred features are labelled as not available in the beta', async ({ page }) => {
  await signIn(page, 'http://127.0.0.1:8081/');
  await page.getByText('Account', { exact: true }).click();
  await page.getByText('Refer & earn', { exact: true }).click();
  await expect(page.getByText('NOT AVAILABLE IN THE BETA')).toBeVisible();
});

test('live build: analytics sample figures are tagged SAMPLE, never MEASURED or ESTIMATED (C.3 DRV-02)', async ({ page }) => {
  await signIn(page, 'http://127.0.0.1:8081/');
  await page.getByText('Account', { exact: true }).click();
  await page.getByText('Garage', { exact: true }).click();
  await page.getByText('Open my EV', { exact: true }).click();
  await page.getByText('Driving and charging analytics', { exact: true }).click();
  // C.9.6.1: the design samples are a collapsed "future" section; the screen opens on the person's own records.
  await expect(page.getByText('Coming later: driving analytics', { exact: true })).toBeVisible();
  await expect(page.getByText('SAMPLE', { exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show design preview (sample figures)' }).click();
  await expect(page.getByText('NOT AVAILABLE IN THE BETA', { exact: true })).toBeVisible();
  await expect(page.getByText('SAMPLE', { exact: true }).first()).toBeVisible();
  // C.9.3 / C.9.4.6: the only provenance tag allowed outside SAMPLE is on the server-computed charging summary panel,
  // and it follows the server's provenance: the seeded sandbox sessions are SIMULATED, so nothing reads MEASURED.
  const panel = page.locator('[aria-label^="Your charging, last 12 calendar months"]');
  await expect(panel).toHaveCount(1);
  await expect(panel.getByText('SIMULATED', { exact: true })).toHaveCount(1);
  await expect(page.getByText('MEASURED', { exact: true })).toHaveCount(0);
  await expect(panel.getByText(/sandbox charging network/)).toBeVisible();
  await expect(page.getByText('ESTIMATED', { exact: true })).toHaveCount(0);
  // C.9.6 (B28): the reporting period is selectable; the panel follows the chosen period.
  await page.getByRole('radio', { name: '3 months' }).click();
  await expect(page.locator('[aria-label^="Your charging, last 3 calendar months"]')).toHaveCount(1);
});

test('live build offline: the saved charger list shows its age and never current availability', async ({ page }) => {
  await signIn(page, 'http://127.0.0.1:8081/');
  await expect(page.getByText('SANDBOX', { exact: true })).toBeVisible();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('tropos.driver.sites.v1')?.length ?? 0)).toBeGreaterThan(100);
  // Tropos becomes unreachable for the charger registry.
  await page.route('**/v1/sites**', (r) => r.abort('internetdisconnected'));
  await page.reload();
  await page.getByText('Sign in', { exact: true }).click().catch(() => {});
  await page.getByText('Continue', { exact: true }).click().catch(() => {});
  await page.getByText('Map', { exact: true }).last().click();
  await expect(page.getByText(/Showing chargers saved \d+ min ago\. Availability is not current\./)).toBeVisible();
  await expect(page.getByText(/\d+ of \d+ free/)).toHaveCount(0);
  await expect(page.getByText('Status unknown').first()).toBeVisible();
});

test('live build on the web: the map renders bundled Leaflet pins (no WebView error)', async ({ page }) => {
  await signIn(page, 'http://127.0.0.1:8081/');
  await page.getByText('Map', { exact: true }).last().click();
  await expect(page.getByText(/WebView does not support/)).toHaveCount(0);
  const map = page.frameLocator('iframe[title="Charger map"]');
  await expect(map.locator('.tpin, .tcluster').first()).toBeVisible();
  await expect(map.getByText('Base map not configured')).toBeVisible();
});

test('live build: a manual home-charging entry is saved to the account, tagged MANUAL, edited and deleted after confirmation (C.9.4.6, C.9.5)', async ({ page }) => {
  await signIn(page, 'http://127.0.0.1:8081/');
  await page.getByText('Account', { exact: true }).click();
  await page.getByText('Home charging', { exact: true }).click();
  const log = page.locator('[aria-label="Your home charging log, entered by you"]');
  await expect(log.getByText('MANUAL · ENTERED BY YOU', { exact: true })).toBeVisible();
  await log.getByRole('button', { name: 'Log a home charge' }).click();
  await page.getByLabel('Energy (kWh)').fill('12.5');
  await page.getByLabel('Cost (optional)').fill('11.25');
  await page.getByLabel('Currency').fill('XCD');
  await page.getByLabel('Note (optional)').fill('e2e overnight');
  await log.getByText('Save entry', { exact: true }).click();
  await expect(log.getByText(/12\.5 kWh/).first()).toBeVisible();
  await expect(log.getByText(/EC\$ 11\.25/).first()).toBeVisible();
  await expect(log.getByText('e2e overnight', { exact: true })).toBeVisible();
  // Saved on the account, not only on screen: it is still there after a reload.
  await page.reload();
  await page.getByText('Sign in', { exact: true }).click().catch(() => {});
  await page.getByText('Continue', { exact: true }).click().catch(() => {});
  await page.getByText('Account', { exact: true }).click();
  await page.getByText('Home charging', { exact: true }).click();
  await expect(log.getByText(/e2e overnight/)).toBeVisible();
  // C.9.5: correct the entry, then delete it behind a confirmation that states the consequence.
  await log.getByRole('button', { name: /^Edit the entry of/ }).first().click();
  await page.getByLabel('Energy (kWh)').fill('13');
  await log.getByRole('button', { name: 'Save changes' }).click();
  await expect(log.getByText(/13 kWh/).first()).toBeVisible();
  await log.getByRole('button', { name: /^Delete the entry of/ }).first().click();
  await expect(page.getByText('Delete this home charge?')).toBeVisible();
  await page.getByRole('button', { name: 'Delete entry' }).click();
  await expect(log.getByText(/e2e overnight/)).toHaveCount(0);
});
