// C.10.1: presentation defects that are easy to miss by looking at one screen on one computer.
//  • Dates under the Energy chart belong to the bars above them, also when a phone scrolls the chart.
//  • Every web application is drawn in the fonts it ships, not in whatever the visitor's computer happens to have.
//  • Simulated figures on the operator's first screen say so.
import { test, expect, type Page } from '@playwright/test';

const ENERGY = 'http://127.0.0.1:5174', OPS = 'http://127.0.0.1:3000';

test('the date under a bar is the date of that bar on a phone, wherever the chart is scrolled', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${ENERGY}/?as=energy.manager%40example.invalid#/site/esite_harbour_cold/performance`);
  const strip = page.getByRole('group', { name: /^Days of the month/ });
  await expect(strip).toBeVisible({ timeout: 20_000 });
  expect(await strip.evaluate((e) => e.scrollWidth > e.clientWidth), 'the month does not fit on a phone, so the strip scrolls').toBe(true);
  for (const to of ['end', 'start'] as const) {
    const seen = await strip.evaluate((e, where) => {
      e.scrollLeft = where === 'start' ? 0 : e.scrollWidth;
      const box = e.getBoundingClientRect(), days = [...e.querySelectorAll('button')].map((b) => ({ name: b.getAttribute('aria-label')!.split(':')[0]!, r: b.getBoundingClientRect() }));
      // Every date written anywhere under the bars, with the day it stands under.
      return [...document.querySelectorAll('span')].filter((s) => /^\d{1,2} [A-Z][a-z]{2}$/.test(s.textContent!.trim()) && s.children.length === 0).map((s) => {
        const range = document.createRange(); range.selectNodeContents(s); const t = range.getBoundingClientRect(), mid = (t.left + t.right) / 2;
        return { text: s.textContent!.trim(), onScreen: mid > box.left && mid < box.right, under: days.reduce((a, d) => (Math.abs((d.r.left + d.r.right) / 2 - mid) < Math.abs((a.r.left + a.r.right) / 2 - mid) ? d : a)).name, inside: t.left >= box.left - 1 && t.right <= box.right + 1 };
      }).filter((x) => x.onScreen);
    }, to);
    expect(seen.length, `dates visible at the ${to}`).toBeGreaterThan(1);
    // The first and last dates are set to the edge of the strip so that they are not cut off: at most one day aside.
    const index = await strip.evaluate((e) => [...e.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')!.split(':')[0]!));
    for (const s of seen) expect(Math.abs(index.indexOf(s.text) - index.indexOf(s.under)), `${s.text} stands under ${s.under}`).toBeLessThanOrEqual(1);
  }
});

/** The font files the browser really used for this text, and whether they came from the application. */
async function drawnWith(page: Page, selector: string) {
  await page.locator(selector).first().waitFor({ timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
  const c = await page.context().newCDPSession(page);
  await c.send('DOM.enable'); await c.send('CSS.enable');
  const { root } = await c.send('DOM.getDocument', { depth: 0 });
  const { nodeId } = await c.send('DOM.querySelector', { nodeId: root.nodeId, selector });
  const { fonts } = await c.send('CSS.getPlatformFontsForNode', { nodeId });
  await c.detach();
  return fonts.sort((a, b) => b.glyphCount - a.glyphCount)[0]!;
}
for (const [app, url, selector] of [
  ['Energy', `${ENERGY}/`, 'h1'], ['Operations', `${OPS}/?role=operator&view=op-overview`, 'h1'], ['Transition', 'http://127.0.0.1:5176/', 'h1'], ['Field', 'http://127.0.0.1:5177/', 'h2'],
  ['Experience Centre', `${OPS}/start.html`, 'h1'], ['Design System page', `${OPS}/design-system.html`, 'h1'],
] as const) test(`${app} is drawn in its own Archivo`, async ({ page }) => {
  await page.goto(url);
  expect(await drawnWith(page, selector)).toMatchObject({ familyName: expect.stringMatching(/^Archivo/), isCustomFont: true });
});

test('the operator\'s first screen says that its figures are simulated, and cards never run into each other', async ({ page }) => {
  for (const [width, url] of [[1440, 'operator&view=op-overview'], [390, 'operator&view=op-overview'], [1440, 'host&view=host-site'], [390, 'fleet&view=fleet-overview']] as const) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(`${OPS}/?role=${url}`);
    const cards = page.locator('.tp-metric');
    await expect(cards.first()).toBeVisible({ timeout: 20_000 });
    if (url.startsWith('operator')) await expect(cards.filter({ hasText: 'CHARGERS ONLINE' })).toContainText(/simulated/i);
    // A label or source that is wider than its card would be drawn over the next one.
    expect(await cards.evaluateAll((all) => all.flatMap((c) => [...c.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > c.getBoundingClientRect().right + 0.5).map((e) => `${c.textContent!.slice(0, 30)}: ${e.className}`)))).toEqual([]);
    // Figures in one row stand level.
    const tops = await cards.evaluateAll((all) => all.map((c) => [Math.round(c.getBoundingClientRect().top), Math.round(c.querySelector('.tp-metric__value')!.getBoundingClientRect().top)] as const));
    const rows = new Map<number, Set<number>>();
    for (const [card, value] of tops) rows.set(card, (rows.get(card) ?? new Set()).add(value));
    if (width === 1440) for (const [, v] of rows) expect(v.size).toBe(1);
  }
});
