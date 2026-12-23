// C.10.3B: Energy says the same thing in every place, and says when it has nothing to say. Synthetic data only.
import { test, expect, type Page } from '@playwright/test';

const ENERGY = 'http://127.0.0.1:5174', SITE = 'esite_harbour_cold';
const at = (who: string, hash: string) => `${ENERGY}/?as=${encodeURIComponent(`${who}@example.invalid`)}${hash}`;
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });
type Point = { t: string; generationKwh: number | null; consumptionKwh: number | null; complete: boolean };
/** The site as Tropos Core returns it, with a changed series. */
const withSeries = (page: Page, change: (s: Point[]) => Point[]) => page.route((u) => u.pathname === `/api/v1/energy/sites/${SITE}`, async (route) => {
  const r = await route.fetch(), body = await r.json();
  await route.fulfill({ response: r, json: { ...body, series: change(body.series) } });
});

test('chart: a day without data keeps its place and says so, in the chart and in the table', async ({ page }) => {
  let gone: string[] = [];
  await withSeries(page, (s) => { const cut = s.slice(-8, -5); gone = cut.map((x) => x.t.slice(0, 10)); return s.filter((x) => !cut.includes(x)); });
  await page.goto(at('energy.manager', `#/site/${SITE}/performance`));
  const days = page.getByRole('group', { name: /^Days/ }).getByRole('button');
  await expect(days).toHaveCount(30); // the period has 30 days, whatever arrived
  expect(gone).toHaveLength(3);
  await days.filter({ hasNot: page.locator('nothing') }).nth(30 - 8).click();
  await expect(page.getByRole('status').filter({ hasText: 'Generation' })).toContainText(/Generation —.*Consumption —.*no data received/s);
  await page.getByRole('button', { name: 'Show table' }).click();
  const row = page.getByRole('row').filter({ hasText: gone[0]! });
  await expect(row).toContainText('no data'); await expect(row).not.toContainText('0.0');
});

test('chart: a day with consumption and no generation is shown, not a broken page', async ({ page }) => {
  await withSeries(page, (s) => s.map((x, i) => (i === s.length - 1 ? { ...x, generationKwh: null, consumptionKwh: 12.5, complete: false } : x)));
  await page.goto(at('energy.manager', `#/site/${SITE}/performance`));
  await expect(page.getByRole('status').filter({ hasText: 'Generation' })).toContainText(/Generation —.*Consumption 12\.5 kWh/s);
});

const listed = (page: Page) => page.getByRole('list', { name: 'Facilities needing attention' }).getByRole('listitem');
const rowsOf = async (page: Page) => (await listed(page).allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim());
test('attention: the portfolio and Maintenance name the same facilities, for the same reasons, in the same order', async ({ page }) => {
  await page.route((u) => u.pathname === '/api/v1/energy/sites', async (route) => { // one facility with a data gap
    const r = await route.fetch(), body = await r.json();
    await route.fulfill({ response: r, json: { ...body, data: body.data.map((s: { id: string }) => (s.id === SITE ? { ...s, dataCompleteness: 0.4, daylightCompleteness: 0.4 } : s)) } });
  });
  await page.goto(at('energy.manager', '#/'));
  await expect(listed(page).filter({ hasText: 'overdue' }).first()).toBeVisible(); // overdue work was missing here
  const portfolio = await rowsOf(page);
  await page.getByRole('navigation', { name: 'Portfolio views' }).getByRole('link', { name: 'Maintenance' }).click();
  await expect(page.getByRole('heading', { name: 'Maintenance', level: 1 })).toBeVisible();
  await expect(listed(page).filter({ hasText: 'data completeness' }).first()).toBeVisible(); // data gaps were missing here
  expect(await rowsOf(page)).toEqual(portfolio);
});

test('attention: a list that could not read the work orders says so, and never says "Nothing needs attention"', async ({ page }) => {
  await page.route((u) => u.pathname === '/api/v1/energy/maintenance/portfolio', (r) => r.fulfill({ status: 503, json: { error: { code: 'unavailable', message: 'SYNTHETIC outage' } } }));
  await page.route((u) => u.pathname === '/api/v1/energy/sites', async (route) => {
    const r = await route.fetch(), body = await r.json();
    await route.fulfill({ response: r, json: { ...body, data: body.data.map((s: object) => ({ ...s, openAlarms: 0, dataCompleteness: 1, generationKwh: 1000, underperformance: null })) } });
  });
  await page.goto(at('energy.manager', '#/'));
  await expect(page.getByText('Work orders and inspection findings could not be loaded, so this list may be incomplete.')).toBeVisible();
  await expect(page.getByText('Nothing needs attention')).toHaveCount(0);
});

test('phone: the ten site sections are one menu, by keyboard as well, and Back returns to the one before', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(at('energy.manager', `#/site/${SITE}/overview`));
  const menu = page.getByRole('combobox', { name: 'Section' });
  await expect(menu).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Site sections' })).toBeHidden();
  expect(await menu.locator('option').count()).toBe(10);
  expect((await menu.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  await menu.selectOption({ label: 'Equipment' });
  await expect(page).toHaveURL(new RegExp(`#/site/${SITE}/equipment$`));
  await expect(menu).toHaveValue('equipment');
  await page.goBack();
  await expect(menu).toHaveValue('overview');
  // The facilities that need somebody: the reason is on the screen, not beyond its edge.
  await page.goto(at('energy.manager', '#/'));
  const row = listed(page).filter({ hasText: 'overdue' }).first(); await expect(row).toBeVisible();
  for (const part of [row.getByText(/overdue/), row.getByText(/^(Investigate|Watch)$/)]) { const b = (await part.boundingBox())!; expect(b.x + b.width).toBeLessThanOrEqual(390); }
  await page.goto(at('energy.manager', `#/site/${SITE}/overview`));
  await page.setViewportSize({ width: 1024, height: 800 });
  await expect(page.getByRole('navigation', { name: 'Site sections' }).getByRole('link')).toHaveCount(10); await expect(menu).toBeHidden();
});
