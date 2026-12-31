// Stage 5: what the review of the screens as nine kinds of person found, kept so (docs/qa/stage5-end-user-review.md).
import { expect, test } from '@playwright/test';

const ENERGY = 'http://127.0.0.1:5174', FIELD = 'http://127.0.0.1:5177', SITE = '#/site/esite_harbour_cold';
const as = (who: string) => `/?as=${who}%40example.invalid`;
const BRAND = 'rgb(23, 76, 79)'; // --tp-color-brand

test('a phone shows the state and the buttons of each piece of equipment, and it is still a table to a screen reader', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.goto(`${ENERGY}${as('energy.manager')}${SITE}/equipment`);
  const table = page.getByRole('table').filter({ has: page.getByRole('columnheader', { name: 'DEVICE' }) }), rows = table.getByRole('row');
  await expect(rows.nth(1).getByRole('cell')).toHaveCount(3);
  const inside = (await rows.nth(1).getByRole('button', { name: 'Raise work order' }).boundingBox())!;
  expect(inside.x).toBeGreaterThanOrEqual(0); expect(inside.x + inside.width).toBeLessThanOrEqual(320); expect(inside.height).toBeGreaterThanOrEqual(44);
  expect(await table.evaluate((t) => { const box = t.parentElement!; return box.scrollWidth - box.clientWidth; })).toBeLessThanOrEqual(1);
  await expect(table).not.toContainText(/cloud_api|local_modbus|local_mqtt/); // codes of the integration register
});

test('one word has one colour, digits are grouped, and the import that people use stands before the simulator', async ({ page }) => {
  await page.goto(`${ENERGY}${as('energy.manager')}${SITE}/performance`);
  const mark = page.locator('main').getByText('SIMULATED', { exact: true }).first();
  await expect(mark).toBeVisible();
  const design = await page.evaluate(() => { const x = document.createElement('span'); x.className = 'tp-badge tp-badge--brand'; document.body.append(x); const c = getComputedStyle(x), r = [c.backgroundColor, c.color]; x.remove(); return r; });
  expect(await mark.evaluate((x) => { const c = getComputedStyle(x); return [c.backgroundColor, c.color]; })).toEqual(design);
  const spoken = (await page.locator('button.en-day').evaluateAll((all) => all.map((x) => `${x.getAttribute('aria-label')} ${x.textContent}`))).join(' ');
  expect(spoken).toMatch(/\d kWh/); expect(spoken).not.toMatch(/\d{4}\.\d kWh/);
  await page.goto(`${ENERGY}${as('energy.manager')}${SITE}/data`);
  const own = (await page.getByRole('heading', { name: 'Energy data', exact: true }).boundingBox())!, simulator = (await page.getByRole('heading', { name: 'Simulated delivery of readings' }).boundingBox())!;
  expect(own.y).toBeLessThan(simulator.y);
});

test('Field: a page without a problem does not speak of one, and its links have the colour of the product', async ({ page }) => {
  await page.goto(`${FIELD}${as('field.technician')}#/sync`);
  await expect(page.getByText('Nothing needs attention.')).toBeVisible();
  await expect(page.getByText('These were not applied.')).toHaveCount(0);
  expect(await page.getByRole('link', { name: 'Privacy' }).evaluate((x) => getComputedStyle(x).color)).toBe(BRAND);
});
