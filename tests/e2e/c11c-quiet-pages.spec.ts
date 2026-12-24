// C.11C: the first pages of every application ask for nothing that is refused or missing. A refused request on an ordinary page
// (a missing icon, a list that the person may not read) hides the one that matters in the console and in the logs.
import { test, expect, type Page } from '@playwright/test';

async function quiet(page: Page, url: string, ready: string | RegExp) {
  const bad: string[] = [];
  page.on('response', (r) => { if (r.status() >= 400) bad.push(`${r.status()} ${r.url()}`); });
  page.on('pageerror', (e) => bad.push(e.message));
  await page.goto(url);
  await expect(page.getByRole('heading', { name: ready }).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  expect(bad).toEqual([]);
}
const icon = async (page: Page) => page.locator('link[rel="icon"]').first().getAttribute('href');

// Each account in a tab of its own: the demonstration's account link would otherwise ask once more as the previous person.
test('Energy: the first page of an owner', async ({ page }) => {
  await quiet(page, 'http://127.0.0.1:5175/?as=host@example.invalid#/site/esite_coral_resort/overview', /Coral Cove/);
  expect(await icon(page)).toBe('/icon.svg');
});
test('Energy: the data page of the asset manager', async ({ page }) => {
  await quiet(page, 'http://127.0.0.1:5175/?as=energy.manager@example.invalid#/site/esite_harbour_cold/data', /Harbour Foods/);
});
test('Operations, Transition and Field', async ({ page, request }) => {
  await quiet(page, 'http://127.0.0.1:3000/?as=ops.manager@example.invalid', /.+/);
  await quiet(page, 'http://127.0.0.1:5176/?as=transition.admin@example.invalid', /.+/);
  await quiet(page, 'http://127.0.0.1:5177/?as=field.technician@example.invalid', /My visits/);
  for (const port of [3000, 5175, 5176, 5177]) { const r = await request.get(`http://127.0.0.1:${port}/icon.svg`); expect(r.headers()['content-type'], String(port)).toMatch(/svg/); }
});
