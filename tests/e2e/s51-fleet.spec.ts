// Stage 5.1: the fleet manager tells a complete cost from a partial one and from one that is not known, on the screens and in the download; a vehicle
// whose driver was deactivated asks for another one, and the console can give it. SYNTHETIC data only.
import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';

test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });
const OPS = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:4000';
const open = async (page: Page, view: string, role = 'fleet') => { await page.goto(`${OPS}/?role=${role}&view=${view}`); await expect(page.getByTestId('data-notice')).toContainText('Tropos Core', { timeout: 20_000 }); return page.locator('main'); };
const as = async (page: Page, email: string) => { const { token } = await (await page.request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json(); return { authorization: `Bearer ${token}` }; };
const XCD = (amountMinor: number) => ({ amountMinor, currency: 'XCD' });
/** The answer of Core with the figures of two vehicles replaced: one without any price, one with a price for a part. */
const gaps = (page: Page) => page.route('**/v1/fleet/costs*', async (r) => {
  const res = await r.fetch(), b = await res.json(), base = { freeSessions: 0, sessionsWithoutEnergy: 0, mixedCurrency: false, cost: null, costPerKm: null };
  b.data = b.data.slice(0, 2); Object.assign(b.data[0], base, { sessions: 20, pricedSessions: 0, unpricedSessions: 20, energyKwh: 438.2, knownEnergyKwh: 438.2, knownCost: null, amounts: [], costState: 'unavailable' });
  Object.assign(b.data[1], base, { sessions: 3, pricedSessions: 2, unpricedSessions: 1, energyKwh: 30, knownEnergyKwh: 30, knownCost: XCD(80975), amounts: [{ sessions: 2, gross: XCD(80975) }], costState: 'partial' });
  Object.assign(b.totals, base, { sessions: 23, pricedSessions: 2, unpricedSessions: 21, energyKwh: 468.2, knownEnergyKwh: 468.2, knownCost: XCD(80975), amounts: [{ sessions: 2, gross: XCD(80975) }], costState: 'partial' });
  await r.fulfill({ response: res, json: b });
});

test('missing prices: no zero, the known part under its own name, on the overview, the cost screen and in the download', async ({ page }) => {
  await gaps(page);
  const over = await open(page, 'fleet-overview');
  await expect(over).toContainText(/KNOWN COST · MONTH/); await expect(over).toContainText('EC$ 810'); await expect(over).toContainText('incomplete: 21 of 23 sessions have no price'); await expect(over).not.toContainText(/EC\$ 0(?![.\d])/);
  await page.setViewportSize({ width: 320, height: 800 });
  const main = await open(page, 'costs');
  await expect(main).toContainText('not known: none of 20 sessions has a price'); await expect(main).toContainText('known: EC$ 810'); await expect(main).toContainText('not calculated: 21 of 23 sessions have no price'); await expect(main).not.toContainText(/EC\$ 0(?![.\d])/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1280, height: 900 });
  const [file] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: /CSV/ }).first().click()]), text = readFileSync((await file.path())!, 'utf8');
  expect(text).toMatch(/Sessions without a price/); expect(text).toMatch(/not known: none of 20 sessions has a price/); expect(text).toMatch(/incomplete: 1 of 3 sessions has no price/); expect(text).not.toMatch(/EC\$ 0\b/);
});

test('without missing prices the same screens say so', async ({ page }) => {
  const over = await open(page, 'fleet-overview'); await expect(over).not.toContainText('KNOWN COST'); await expect(over).toContainText(/month to date · (every session has a price|no charging in this period)/);
});

test('a deactivated driver: the vehicle asks for another one, the list offers active drivers only, and the change is made', async ({ page }) => {
  test.setTimeout(90_000);
  const admin = await as(page, 'admin@example.invalid'), mgr = await as(page, 'fleet.manager@example.invalid'), driver = 'usr_fleetdriver', vehicle = 'veh_gog_005';
  const post = (path: string, headers: object, data: object) => page.request.post(`${API}${path}`, { headers: headers as Record<string, string>, data });
  const plate = (await (await page.request.get(`${API}/v1/fleet/readiness`, { headers: mgr })).json()).data.find((v: any) => v.id === vehicle).plate;
  expect((await post('/v1/fleet/assignments', mgr, { vehicleId: vehicle, userId: driver, requiredSocPct: 80 })).status()).toBe(201);
  expect((await post(`/v1/users/${driver}/deactivate`, admin, { reason: 'SYNTHETIC test' })).status()).toBe(200);
  try {
    expect((await post('/v1/fleet/assignments', mgr, { vehicleId: vehicle, userId: driver })).status()).toBe(422);
    await expect(await open(page, 'fleet-overview')).toContainText(`${plate} needs another driver`);
    const main = await open(page, 'readiness'); await main.getByRole('button', { name: plate }).click();
    await expect(main).toContainText('can no longer drive'); await expect(main).toContainText('Assign another driver.');
    await main.getByRole('button', { name: 'Change driver' }).click();
    await expect(main).toContainText(/No active fleet driver|NEW DRIVER FOR/); await expect(main.getByRole('button', { name: /^Fleet Driver \(GoG sample\)$/ })).toHaveCount(0);
  } finally { expect((await post(`/v1/users/${driver}/reactivate`, admin, {})).status()).toBe(200); }
  const main = await open(page, 'readiness'); await main.getByRole('button', { name: plate }).click(); await expect(main).not.toContainText('can no longer drive');
  await main.getByRole('button', { name: 'Change driver' }).click(); await main.getByRole('button', { name: /Fleet Driver \(GoG sample\)/ }).click(); await expect(page.locator('body')).toContainText(`${plate} is already assigned to`);
  expect((await post(`/v1/fleet/assignments/${vehicle}/end`, mgr, {})).status()).toBe(200);
});
