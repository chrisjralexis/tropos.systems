// Stage 5: the prices behind every amount can be entered and confirmed on the page of a facility. Until then, and after each change, the amount says that they are placeholders.
import { test, expect, type Page } from '@playwright/test';

const ENERGY = 'http://127.0.0.1:5174', SITE = 'esite_harbour_cold';
const open = async (page: Page, tab: string, who = 'energy.manager') => { await page.goto('about:blank'); await page.goto(`${ENERGY}/?as=${who}%40example.invalid#/site/${SITE}/${tab}`); };

test('a manager confirms the two prices; a changed price has to be confirmed again', async ({ page }) => {
  await open(page, 'overview'); await expect(page.getByText(/tariffs that are placeholders until confirmed/).first()).toBeVisible();
  await open(page, 'commissioning'); await page.getByRole('button', { name: 'Edit site details' }).click();
  const grid = page.getByLabel(/Price of a kWh from the grid \(XCD\)/), both = page.getByRole('checkbox', { name: 'Both prices were compared with a recent electricity bill' });
  const was = await grid.inputValue(); expect(was).toMatch(/^\d+\.\d{2}$/);
  await expect(both).not.toBeChecked(); await both.check(); await page.getByRole('button', { name: 'Save', exact: true }).click(); await expect(page.getByText('Site updated.')).toBeVisible();
  await open(page, 'overview'); await expect(page.getByText(/from recorded tariffs; not invoiced/).first()).toBeVisible(); await expect(page.getByText(/placeholders until confirmed/)).toHaveCount(0);
  // Another price: the box is empty again, and what is saved without it is a placeholder.
  await open(page, 'commissioning'); await page.getByRole('button', { name: 'Edit site details' }).click(); await expect(both).toBeChecked();
  await grid.fill('1.23'); await expect(both).not.toBeChecked(); await page.getByRole('button', { name: 'Save', exact: true }).click(); await expect(page.getByText('Site updated.')).toBeVisible();
  await open(page, 'overview'); await expect(page.getByText(/tariffs that are placeholders until confirmed/).first()).toBeVisible();
  await open(page, 'commissioning'); await page.getByRole('button', { name: 'Edit site details' }).click(); await expect(grid).toHaveValue('1.23'); await grid.fill(was); await page.getByRole('button', { name: 'Save', exact: true }).click(); // as it was, for the tests that follow
  await expect(page.getByText('Site updated.')).toBeVisible();
});
