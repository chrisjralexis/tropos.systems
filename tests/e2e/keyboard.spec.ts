// Phase 6.6: keyboard access. For each web application, Tab through the first stops of a typical screen and require
// that every focused element is on screen, has an accessible name and shows a visible focus indicator (WCAG 2.4.7,
// 2.4.11). This is an automated approximation; the manual keyboard walkthrough is in docs/qa/owner-acceptance-testing.md (C.11).
import { test, expect, type Page } from '@playwright/test';

async function tabWalk(page: Page, stops = 30) {
  const problems: string[] = [];
  const seen: string[] = [];
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press('Tab');
    const f = await page.evaluate(() => {
      const e = document.activeElement as HTMLElement | null;
      if (!e || e === document.body) return null;
      const cs = getComputedStyle(e);
      const r = e.getBoundingClientRect();
      const name = (e.getAttribute('aria-label') || e.textContent || (e as HTMLInputElement).placeholder || e.getAttribute('title') || (e.id && document.querySelector(`label[for="${e.id}"]`)?.textContent) || e.closest('label')?.textContent || '').trim();
      const indicator = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || (cs.boxShadow && cs.boxShadow !== 'none');
      return { tag: e.tagName.toLowerCase(), name: name.slice(0, 40), indicator, visible: r.width > 0 && r.height > 0 };
    });
    if (!f) continue;
    seen.push(`${f.tag}:${f.name}`);
    if (!f.visible) problems.push(`hidden focus target ${f.tag} "${f.name}"`);
    if (!f.name) problems.push(`unnamed ${f.tag}`);
    if (!f.indicator) problems.push(`no focus indicator on ${f.tag} "${f.name}"`);
  }
  return { problems: [...new Set(problems)], seen };
}

const cases: [string, string, (p: Page) => Promise<void>][] = [
  ['Operations', 'http://127.0.0.1:3000/?role=operator&view=disputes', async (p) => { await expect(p.getByTestId('data-notice')).toContainText(/Tropos Core/, { timeout: 20_000 }); }],
  ['Energy', 'http://127.0.0.1:5174/?as=energy.manager%40example.invalid', async (p) => { await expect(p.getByRole('heading', { name: 'Portfolio' })).toBeVisible({ timeout: 20_000 }); }],
  ['Transition', 'http://127.0.0.1:5176/?as=transition.viewer%40example.invalid#/register/GD', async (p) => { await expect(p.locator('.table-scroll').first()).toBeVisible({ timeout: 20_000 }); }],
  ['Experience Centre', 'http://127.0.0.1:3000/start.html', async (p) => { await expect(p.locator('h1')).toBeVisible(); }],
];

for (const [name, url, ready] of cases) {
  test(`keyboard: ${name}: every Tab stop is visible, named and shows focus`, async ({ page }) => {
    await page.goto(url);
    await ready(page);
    const { problems, seen } = await tabWalk(page);
    expect(seen.length, 'Tab reached interactive elements').toBeGreaterThan(5);
    expect(problems, seen.join(' | ')).toEqual([]);
  });
}

test('keyboard: a wide Transition table can be reached and scrolled without a mouse', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:5176/?as=transition.viewer%40example.invalid#/register/GD');
  await expect(page.locator('.table-scroll').first()).toBeVisible({ timeout: 20_000 });
  const i = await page.locator('.table-scroll').evaluateAll((els) => els.findIndex((e) => e.scrollWidth > e.clientWidth + 20));
  expect(i, 'a table wider than the phone screen').toBeGreaterThanOrEqual(0);
  const region = page.locator('.table-scroll').nth(i);
  await region.focus();
  await expect(region).toBeFocused();
  const before = await region.evaluate((e) => e.scrollLeft);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight');
  await expect.poll(() => region.evaluate((e) => e.scrollLeft)).toBeGreaterThan(before);
});
