// Phase C.9.1.8: keyboard-only TASK journeys. These go beyond the Tab-stop walk in keyboard.spec.ts by completing a real
// task with Tab, Shift+Tab and Enter only (no mouse, no element.click()). Where a view changes, focus must not be lost to
// the page body (WCAG 2.4.3 focus order): a keyboard user would otherwise restart from the top of the page.
// Automated journeys are not a conformance claim; the manual screen-reader package is docs/qa/c9.1-accessibility-test-package.md.
import { test, expect, type Page } from '@playwright/test';

/** Press Tab (or Shift+Tab) until the focused element matches, and return its accessible text. */
async function tabTo(page: Page, match: RegExp, opts: { back?: boolean; max?: number; within?: string } = {}) {
  for (let i = 0; i < (opts.max ?? 80); i++) {
    await page.keyboard.press(opts.back ? 'Shift+Tab' : 'Tab');
    const hit = await page.evaluate(({ src, within }) => {
      const e = document.activeElement as HTMLElement | null;
      if (!e || e === document.body) return null;
      if (within && !e.closest(within)) return null;
      const name = (e.getAttribute('aria-label') || e.textContent || '').trim();
      return new RegExp(src).test(name) ? name : null;
    }, { src: match.source, within: opts.within ?? '' });
    if (hit) return hit;
  }
  throw new Error(`keyboard: no focusable element matching ${match} within ${opts.max ?? 80} Tab presses`);
}
const focusOnBody = (page: Page) => page.evaluate(() => document.activeElement === document.body || document.activeElement === null);

test('keyboard journey: Energy: open a site from the portfolio and return, using Tab and Enter only', async ({ page }) => {
  await page.goto('http://127.0.0.1:5174/?as=energy.manager%40example.invalid');
  await expect(page.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeVisible({ timeout: 20_000 });
  // The heading is shown while the table is still loading; there is no row to Tab to until it has.
  await expect(page.locator('table tbody').first().locator('a, button').first()).toBeVisible({ timeout: 20_000 });
  const site = await tabTo(page, /\S/, { within: 'table tbody' });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toContainText(site, { timeout: 15_000 });
  expect(await focusOnBody(page), 'focus is not dropped to the page body when the site opens').toBe(false);
  // After the view changes, the next Tab must continue inside the page, and the way back is reachable by keyboard.
  await tabTo(page, /Portfolio/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: 'Portfolio' })).toBeFocused();
});

test('keyboard journey: Operations: switch screens from the navigation with Tab and Enter only', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000/?role=operator');
  await expect(page.getByTestId('data-notice')).toContainText(/Tropos Core/, { timeout: 20_000 });
  await tabTo(page, /^Refunds & disputes$/, { within: 'nav' });
  await page.keyboard.press('Enter');
  await expect(page.getByRole('navigation').getByRole('button', { name: 'Refunds & disputes' })).toHaveAttribute('aria-current', /page|true/, { timeout: 10_000 });
  expect(await focusOnBody(page), 'focus stays on a control after switching screens').toBe(false);
});

test('keyboard journey: Transition: reach and follow a register link without a mouse', async ({ page }) => {
  await page.goto('http://127.0.0.1:5176/?as=transition.viewer%40example.invalid');
  // Signed in (the sign-in screen has a heading of its own, so a heading alone does not show that).
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('heading', { level: 1, name: 'Tropos Transition' })).toBeVisible();
  await tabTo(page, /register/i);
  await page.keyboard.press('Enter');
  await expect(page.locator('.table-scroll').first()).toBeVisible({ timeout: 15_000 });
  expect(await focusOnBody(page), 'focus is not lost after following the link').toBe(false);
});
