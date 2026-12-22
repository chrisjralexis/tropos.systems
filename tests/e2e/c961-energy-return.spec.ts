// C.9.6.1 (C961-07): portfolio filters live in the URL hash. Opening a facility and returning with "← Portfolio" must
// restore them; it used to clear the hash. Covers both routes into a facility: a table link and the workspace's own
// open handler. Synthetic demo accounts only; nothing is mocked.
import { test, expect } from '@playwright/test';

const energy = 'http://127.0.0.1:5174';

test('C961-07 filters survive portfolio → facility → back', async ({ page }) => {
  await page.goto(`${energy}/?as=energy.manager@example.invalid`);
  const life = page.getByRole('group', { name: 'Lifecycle' });
  await expect(life).toBeVisible({ timeout: 30_000 });
  await life.getByRole('button', { name: 'Operating' }).click();
  await page.getByRole('group', { name: 'Attention' }).getByRole('button', { name: 'All' }).click();
  await page.getByLabel('Search sites').fill('a');
  await expect(page).toHaveURL(/life=operating/);
  const before = new URL(page.url()).hash;
  expect(before).toContain('q=a');

  // Into a facility through a plain link in the portfolio table.
  const link = page.getByRole('table', { name: /^Energy sites/ }).getByRole('link').first();
  const name = (await link.textContent())!.trim();
  await link.click();
  await expect(page).toHaveURL(/#\/site\//);
  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  // Moving between the facility's tabs does not lose the way back.
  await page.getByRole('link', { name: /Performance/ }).first().click();
  await expect(page).toHaveURL(/\/performance$/);

  await page.getByRole('button', { name: '← Portfolio' }).click();
  await expect(page).toHaveURL(/life=operating/);
  expect(new URL(page.url()).hash).toBe(before);
  await expect(page.getByRole('group', { name: 'Lifecycle' }).getByRole('button', { name: 'Operating' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByLabel('Search sites')).toHaveValue('a');

  // A facility opened from a deep link (no portfolio visited in this tab) returns to the unfiltered portfolio.
  // (A hash-only goto would be in-page navigation from the filtered portfolio, so a fresh document is loaded.)
  await page.evaluate(() => sessionStorage.removeItem('tropos.energy.portfolioReturn'));
  await page.goto('about:blank');
  await page.goto(`${energy}/#/site/esite_harbour_cold`);
  await expect(page.getByRole('button', { name: '← Portfolio' })).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: '← Portfolio' }).click();
  await expect(page.getByRole('group', { name: 'Lifecycle' }).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true');
});
