// B42, one-off measurement: the first navigation of a fresh Firefox tab, as the every-screen sweep does it, against the
// real servers and through the Playwright test runner. Counts pages that never open. Not a check; never merged.
import { test } from '@playwright/test';
const APPS: [string, string][] = [
  ['Operations', 'http://127.0.0.1:3000/?role=operator&view=op-overview'], ['Energy', 'http://127.0.0.1:5174/'], ['Transition', 'http://127.0.0.1:5176/'],
  ['Driver', 'http://127.0.0.1:8081/'], ['Field', 'http://127.0.0.1:5177/'], ['Experience', 'http://127.0.0.1:4000/v1/meta'],
];
for (const [name, url] of APPS) {
  test(`first page: ${name}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const t = Date.now();
    try { await page.goto(url, { timeout: 60_000 }); console.log(`OPENED ${name} ${Date.now() - t}`); }
    catch (e) { console.log(`HANG {"app":"${name}","at":"${page.url()}","afterMs":${Date.now() - t}}`); }
    await page.waitForTimeout(500);
    await ctx.close().catch(() => {});
  });
}
