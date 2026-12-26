// C.11E: names as long as they are on these islands, on a phone and with enlarged text: nothing leaves the page and no word is cut off.
import { test, expect, type Page } from '@playwright/test';

const LONG = 'Petite Martinique and Carriacou Community Renewable Energy Cooperative Society, warehouse roof number twelve (north)';
const as = (who: string, hash: string) => `http://127.0.0.1:5174/?as=${encodeURIComponent(`${who}@example.invalid`)}${hash}`;
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

/** Text wider or higher than a box that hides the rest, without a title that says it in full; and a page wider than the window. */
const faults = (page: Page) => page.evaluate(() => {
  const out: string[] = []; if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) out.push('the page is wider than the window');
  for (const e of document.querySelectorAll<HTMLElement>('body *')) {
    if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim())) continue;
    const s = getComputedStyle(e), r = e.getBoundingClientRect(); if (r.width <= 2 || s.visibility === 'hidden' || s.overflowX !== 'hidden') continue;
    if ((e.scrollWidth > e.clientWidth + 2 || e.scrollHeight > e.clientHeight + 4) && !e.closest('[title]')) out.push(`cut off: ${e.textContent!.trim().slice(0, 60)}`);
  }
  return out;
});

for (const [width, zoom] of [[320, 1], [768, 1], [1440, 1], [1280, 2]] as const) {
  test(`long names of facility and customer at ${width} px${zoom > 1 ? ', everything twice as large' : ''}`, async ({ page }) => {
    await page.route('**/api/v1/energy/**', async (route) => {
      if (route.request().method() !== 'GET') return route.continue();
      const r = await route.fetch(), text = await r.text(); return route.fulfill({ response: r, body: text.replaceAll('Harbour Foods — cold store PV', LONG).replaceAll('"Harbour Foods"', JSON.stringify(LONG)) });
    });
    await page.setViewportSize({ width, height: 900 });
    for (const hash of ['#/', '#/maintenance', '#/site/esite_harbour_cold/overview', '#/site/esite_harbour_cold/maintenance', '#/site/esite_harbour_cold/reports']) {
      await page.goto('about:blank'); await page.goto(as('energy.manager', hash)); await expect(page.getByText(LONG).first()).toBeAttached(); await expect(page.locator('.tp-skeleton')).toHaveCount(0);
      if (zoom > 1) await page.addStyleTag({ content: `html{zoom:${zoom}}` });
      expect(await faults(page), hash).toEqual([]);
    }
    // The check itself notices a cut word.
    await page.evaluate(() => { const e = document.createElement('p'); e.textContent = 'a word that does not fit here'; e.style.cssText = 'width:20px;overflow:hidden;white-space:nowrap'; document.querySelector('main')!.append(e); });
    expect(await faults(page)).toEqual(['cut off: a word that does not fit here']);
  });
}
