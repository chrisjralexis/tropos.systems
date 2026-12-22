// C.10.3C: live Operations screens under slow, failed and empty answers, and the workflows that used to say something
// that had not happened. Synthetic data only.
import { test, expect, type Page } from '@playwright/test';

const OPS = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:4000';
/** Words and figures of the design prototype. None may appear while live data is loading, missing or empty. */
const SAMPLES = /EV-00\d|Van 0\d|Marcia Joseph|CS-44\d\d|TX-90\d|GND-GA-0|True Blue depot|18 442|Blue Horizon|EVSE overtemperature/;
const goto = (page: Page, role: string, view: string) => page.goto(`${OPS}/?role=${role}&view=${view}`);
const ready = (page: Page) => expect(page.getByTestId('data-notice')).toContainText('Tropos Core', { timeout: 20_000 });

test('a slow answer: the screen says it is connecting and shows no figure until Tropos Core has answered', async ({ page }) => {
  let release = () => {}; const gate = new Promise<void>((r) => { release = r; });
  await page.route('**/v1/fleet/readiness*', async (r) => { await gate; await r.continue(); });
  await goto(page, 'fleet', 'fleet-overview');
  await expect(page.getByText(/Connecting to Tropos Core/)).toBeVisible();
  await expect(page.locator('body')).not.toContainText(SAMPLES);
  await expect(page.getByText('ENERGY · MONTH')).toHaveCount(0);
  release();
  await ready(page);
  await expect(page.getByRole('heading', { name: 'Fleet overview' })).toBeVisible();
});

test('a failed answer: unavailable, with a way to try again; the figures appear once it works', async ({ page }) => {
  let fail = true;
  await page.route('**/v1/fleet/readiness*', (r) => (fail ? r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":{"code":"internal","message":"x"}}' }) : r.continue()));
  await goto(page, 'fleet', 'readiness');
  await expect(page.getByText('Tropos Core is unavailable')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(SAMPLES);
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await ready(page);
  await expect(page.locator('main')).toContainText(/\d+ vehicles/);
});

test('an organisation without vehicles, sessions or depots sees none on any fleet screen', async ({ page }) => {
  const empty = (glob: string, body: unknown) => page.route(glob, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(body) }));
  await empty('**/v1/fleet/readiness*', { data: [] });
  await empty('**/v1/fleet/depots*', { data: [] });
  await empty('**/v1/fleet/schedule*', { data: [], peakWindowLocal: '17:00–21:00' });
  await empty('**/v1/fleet/costs*', { data: [], totals: { sessions: 0, energyKwh: 0, cost: null, mixedCurrency: false } });
  await empty('**/v1/sessions?*', { data: [] });
  await goto(page, 'fleet', 'fleet-overview');
  await ready(page);
  for (const name of ['Overview', 'Vehicles', 'Vehicle readiness', 'Charging schedule', 'Depot', 'Cost analytics']) {
    await page.getByRole('navigation').getByRole('button', { name: new RegExp(`^${name}`) }).first().click();
    await expect(page.locator('body')).not.toContainText(SAMPLES);
  }
});

test('support: the operator writes a reply, and the driver receives exactly that text', async ({ page }) => {
  const token = async (email: string) => (await (await page.request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json()).token as string;
  const driver = { authorization: `Bearer ${await token('driver.demo@example.invalid')}` };
  const what = `Reply journey ${Date.now()}`, text = `Please press the red button, then unplug. ${Date.now()}`;
  const { id } = await (await page.request.post(`${API}/v1/support/cases`, { headers: driver, data: { category: 'other', description: what } })).json();
  await goto(page, 'operator', 'support');
  await ready(page);
  await page.getByRole('row', { name: new RegExp(what) }).getByRole('button').click();
  const reply = page.getByLabel(/^Reply to /);
  await expect(page.getByRole('button', { name: 'Send reply' })).toBeDisabled();
  await page.getByRole('button', { name: 'Idle fee' }).click();
  await expect(reply).toHaveValue(/grace period/); // a beginning to complete, not a message already sent
  await reply.fill(text);
  await page.getByRole('button', { name: 'Send reply' }).click();
  await expect(page.getByRole('table', { name: /^History of/ })).toContainText(text);
  await expect(reply).toHaveValue('');
  const mine = (await (await page.request.get(`${API}/v1/notifications`, { headers: driver })).json()).data.filter((n: { refId: string }) => n.refId === id);
  expect(mine.map((n: { title: string; body: string }) => [n.title, n.body])).toEqual([['Reply to your report', text]]);
});

test('charger dialog: only reported facts, one command, and an unknown outcome stays unknown', async ({ page }) => {
  await goto(page, 'operator', 'chargers');
  await ready(page);
  await page.getByRole('button', { name: 'Manage', exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).not.toContainText(/firmware|18 442/);
  await expect(dialog.getByRole('button', { name: /Remote st/ })).toHaveCount(0);
  await page.route('**/v1/chargers/*/commands', (r) => r.abort());
  await dialog.getByRole('button', { name: 'Hard reset' }).click();
  await dialog.getByRole('button', { name: /^Yes, send/ }).click();
  await expect(dialog.getByRole('status')).toContainText('OUTCOME UNKNOWN');
  await expect(dialog.getByRole('status')).toContainText('may or may not have reached');
  await expect(dialog.getByRole('status')).not.toContainText(/ACCEPTED|Nothing has changed/);
});

test('amounts are in the recorded currency and cannot be switched to a converted one', async ({ page }) => {
  await goto(page, 'operator', 'revenue');
  await ready(page);
  await expect(page.getByTitle('Amounts are shown in the currency they were recorded in')).toHaveText('EC$');
  await expect(page.getByRole('button', { name: /^(EC\$|USD)$/ })).toHaveCount(0);
});

test('disputes: the oldest undecided case is on top, and no case is measured against a response time nobody set', async ({ page }) => {
  await goto(page, 'operator', 'disputes');
  await ready(page);
  const main = page.locator('main');
  await expect(main).not.toContainText(/BREACH|ON TRACK/);
  const cases = main.getByRole('button', { name: /CS-/ });
  const ages = (await cases.allInnerTexts()).filter((t) => !/REFUNDED|DECLINED/.test(t)).map((t) => { const m = /open (\d+)([hd])/.exec(t)!; return Number(m[1]) * (m[2] === 'd' ? 24 : 1); });
  expect(ages.length).toBeGreaterThan(1);
  expect(ages).toEqual([...ages].sort((a, b) => b - a));
  await expect(cases.first()).toHaveAttribute('aria-pressed', 'true');
});

test('depot: every depot can be opened, and shows the energy and cost of its own vehicles', async ({ page }) => {
  await goto(page, 'fleet', 'depot');
  await ready(page);
  const tabs = page.getByRole('group', { name: 'Depot' }).getByRole('button');
  const n = await tabs.count(); expect(n).toBeGreaterThan(1);
  const { token } = await (await page.request.post(`${API}/v1/auth/dev-login`, { data: { email: 'fleet.manager@example.invalid' } })).json();
  const from = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Grenada' }).slice(0, 8) + '01';
  const fleet = (await (await page.request.get(`${API}/v1/fleet/costs?from=${from}`, { headers: { authorization: `Bearer ${token}` } })).json()).totals.energyKwh as number;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    await tabs.nth(i).click();
    await expect(tabs.nth(i)).toHaveAttribute('aria-pressed', 'true');
    sum += Number(/ENERGY MTD\s+([\d,]+) kWh/.exec(await page.locator('main').innerText())![1]!.replace(/,/g, ''));
  }
  expect(Math.abs(sum - fleet)).toBeLessThanOrEqual(n); // each figure is rounded to 1 kWh
});

test('the attention list can be opened in full', async ({ page }) => {
  await goto(page, 'operator', 'op-overview');
  await ready(page);
  const all = page.getByRole('button', { name: /^Show all \d+$/ });
  test.skip(!(await all.count()), 'fewer items than the list shows at once');
  const n = Number((await all.innerText()).match(/\d+/)![0]);
  await all.click();
  await expect(page.locator('.ops-attn')).toHaveCount(n);
});

test('vehicles without a battery reading show "—", not a figure', async ({ page }) => {
  await goto(page, 'fleet', 'vehicles');
  await ready(page);
  const { token } = await (await page.request.post(`${API}/v1/auth/dev-login`, { data: { email: 'fleet.manager@example.invalid' } })).json();
  const without = (await (await page.request.get(`${API}/v1/fleet/readiness`, { headers: { authorization: `Bearer ${token}` } })).json()).data.filter((v: { soc: { value: number | null } }) => v.soc.value == null);
  expect(without.length).toBeGreaterThan(0);
  await expect(page.locator('main')).not.toContainText('-1%');
  await expect(page.getByRole('row', { name: new RegExp(without[0].plate) }).getByRole('cell').nth(2)).toHaveText('—');
});

test('on a phone the chosen screen is in view in the menu, wherever it is in the row', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [role, view] of [['operator', 'revenue'], ['operator', 'public-chargers'], ['fleet', 'costs']] as const) {
    await goto(page, role, view);
    await ready(page);
    const box = await page.getByRole('navigation').locator('[aria-current="page"]').boundingBox();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
  }
});
