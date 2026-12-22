// C.10.1: a signed-in person sees what Tropos holds, never what the design prototype was drawn with.
// Operations is drawn from the prototype's values with live values laid over them (live.ts), so a value nobody replaced
// stays on screen and looks real. These pages carried such values: a monthly energy chart, two "parishes below ratio",
// another site's address and events, response times nobody agreed, and data-retention periods Tropos does not apply.
import { test, expect, type Page } from '@playwright/test';

const OPS = 'http://127.0.0.1:3000', API = 'http://127.0.0.1:4000', ENERGY = 'http://127.0.0.1:5174';
const open = async (page: Page, role: string, view: string) => {
  await page.goto(`${OPS}/?role=${role}&view=${view}`);
  await expect(page.getByTestId('data-notice')).toContainText(/Tropos Core/, { timeout: 20_000 });
  return page.locator('main');
};
const as = async (page: Page, email: string, path: string) => {
  const { token } = await (await page.request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json();
  return (await page.request.get(`${API}${path}`, { headers: { authorization: `Bearer ${token}` } })).json();
};

test('national overview: no chart or target without a source, and the table names its real period', async ({ page }) => {
  const main = await open(page, 'ministry', 'national');
  await expect(main).toContainText('Charging energy by month. Tropos reports the year to date');
  for (const sample of ['38.4', 'St. George, St. Mark', 'This quarter', 'four licensed operators', 'MTD']) await expect(main).not.toContainText(sample);
  const ratio = main.locator('.tp-metric').filter({ hasText: 'PARISHES BELOW RATIO' });
  await expect(ratio.locator('.tp-metric__value')).toHaveText('—');
  await expect(main.getByRole('columnheader', { name: 'ENERGY YTD' })).toBeVisible();
});

test('site owner: their own site and agreement, and no event or term that Tropos does not hold', async ({ page }) => {
  const main = await open(page, 'host', 'host-site');
  const { sites } = await as(page, 'host@example.invalid', '/v1/reports/host-statement');
  await expect(main).toContainText(sites.length === 1 ? sites[0].name : `${sites.length} hosted sites`);
  await expect(main).toContainText(sites[0].agreementRef);
  for (const sample of ['Blue Horizon', 'Camerhogne', 'GA-03', 'HOST AGREEMENT ACTIVE', 'days notice', 'null']) await expect(main).not.toContainText(sample);
});

test('driver notice: the retention periods are the ones Tropos Core applies', async ({ page }) => {
  const main = await open(page, 'driver', 'notice');
  const me = await as(page, 'fleet.driver@example.invalid', '/v1/me/privacy');
  const days = me.retention.find((r: { dataClass: string }) => r.dataClass === 'vehicle_telemetry').retainDays;
  await expect(main).toContainText(`${days} DAYS`);
  await main.getByRole('button', { name: /full notice/i }).click();
  await expect(main).toContainText('also outside working hours');
  for (const sample of ['90 DAYS', '24 MONTHS', '7 YEARS', 'Van 07', 'anything outside working hours']) await expect(main).not.toContainText(sample);
});

test('support: no response time is shown as a commitment when none is set', async ({ page }) => {
  const main = await open(page, 'operator', 'support');
  await expect(main).toContainText('No response times are set for your organisation');
  for (const sample of ['15 MINUTES', '2 HOURS', 'pages someone']) await expect(main).not.toContainText(sample);
});

test('revenue: refunds are those of the month on screen, from the same report as the revenue', async ({ page }) => {
  const main = await open(page, 'operator', 'revenue');
  // The console asks for the period from the first of the month; the refunds of older payments must not be in it.
  const from = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Grenada' }).slice(0, 8) + '01';
  const { refunds } = await as(page, 'operator@example.invalid', `/v1/reports/operator?from=${from}`);
  const total = refunds.reduce((a: number, r: { amount: { amountMinor: number } }) => a + r.amount.amountMinor, 0) / 100;
  await expect(main).toContainText(new RegExp(`Decided this month, also for earlier sessions; their VAT share is not recorded per refund\\s*${total ? '−' : ''}${Math.round(total).toLocaleString('en-GB')}(?!\\d)`));
});

test('fleet costs: the list says which period and how many vehicles it covers', async ({ page }) => {
  const main = await open(page, 'fleet', 'costs');
  await expect(main).toContainText(/Cost by vehicle · last 30 days/);
  await expect(main).not.toContainText('this month');
});

test('fleet overview: what needs a person comes first, the board agrees with Core, and the cost chart is readable on a phone', async ({ page }) => {
  const main = await open(page, 'fleet', 'fleet-overview');
  const { data } = await as(page, 'fleet.manager@example.invalid', '/v1/fleet/readiness');
  const count = (f: (r: { readiness: string }) => boolean) => data.filter(f).length;
  const need = count((r) => r.readiness === 'ACTION REQUIRED' || r.readiness === 'DATA STALE');
  await expect(main.locator('.tp-card').first()).toContainText('Needs attention');
  await expect(main.locator('.tp-card').first()).toContainText(need ? `${need} item` : 'Nothing needs attention');
  const board = main.getByRole('list', { name: 'Vehicles by status' }).getByRole('listitem');
  await expect(board.filter({ hasText: 'ACTION REQUIRED' }).locator('.ops-board__count')).toHaveText(String(count((r) => r.readiness === 'ACTION REQUIRED')));
  // Colour only where there is something to say: an alarm-red "0" taught people to ignore red.
  if (!count((r) => r.readiness === 'ACTION REQUIRED')) await expect(board.first()).toHaveClass(/--none/);
  await page.setViewportSize({ width: 390, height: 844 });
  const chart = main.getByRole('img', { name: /^Charging cost per day in EC\$/ });
  await expect(chart).toBeVisible();
  await expect.poll(() => chart.evaluate((e) => Math.min(...[...e.querySelectorAll('text')].map((t) => parseFloat(getComputedStyle(t).fontSize) * (e.getBoundingClientRect().width / (e as unknown as SVGSVGElement).viewBox.baseVal.width))))).toBeGreaterThan(10.5);
  // Each date stands centred under the bar of that day (a last date set flush right stood under the day before).
  expect(await chart.evaluate((e) => [...e.querySelectorAll('g')].filter((g) => g.querySelector('rect') && g.querySelectorAll('text').length).map((g) => { const b = g.querySelector('rect')!.getBoundingClientRect(), t = g.querySelector('text')!.getBoundingClientRect(); return Math.abs((b.left + b.right) / 2 - (t.left + t.right) / 2); }).filter((d) => d > 1))).toEqual([]);
  expect(await chart.evaluate((e) => [...e.querySelectorAll('text')].filter((t) => t.getBoundingClientRect().right > e.getBoundingClientRect().right + 0.5).length), 'no date is cut off').toBe(0);
  await main.getByRole('button', { name: 'Show table' }).click();
  await expect(main.getByRole('table', { name: /Charging cost per day/ }).getByRole('row')).toHaveCount(15);
});

test('Energy portfolio: "Vs expected" compares generation with the expected yield, also where sunlight is measured', async ({ page }) => {
  await page.goto(`${ENERGY}/?as=energy.manager%40example.invalid`);
  const table = page.getByRole('table', { name: /Energy sites/ });
  await expect(table).toBeVisible({ timeout: 20_000 });
  const { data } = await as(page, 'energy.manager@example.invalid', '/v1/energy/sites');
  const withSensor = data.filter((s: { performanceRatio: number | null; generationKwh: number | null; lifecycle: string }) => s.performanceRatio != null && s.generationKwh != null && s.lifecycle !== 'planned');
  expect(withSensor.length, 'a demo site has a sunlight sensor').toBeGreaterThan(0);
  const heads = (await table.getByRole('columnheader').allInnerTexts()).map((t) => t.trim().toLowerCase());
  for (const s of withSensor) {
    const cells = table.getByRole('row').filter({ hasText: s.name }).getByRole('cell');
    await expect(cells.nth(heads.findIndex((h) => h.startsWith('vs expected')))).toHaveText(`${Math.round((s.generationKwh / s.expectedKwh) * 100)} %`);
    await expect(cells.nth(heads.findIndex((h) => /^pr\b/.test(h)))).toHaveText(`${Math.round(s.performanceRatio * 100)} %`);
  }
});
