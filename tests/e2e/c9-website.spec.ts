// Phase C.9.0.14: the corporate website (static, unpublished) is accessible and fits phone to desktop widths.
// Pages are opened from the built files (apps/website/dist); nothing is served publicly.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';

const dist = path.resolve('apps/website/dist');
test.beforeAll(() => { execFileSync('node', ['apps/website/build.mjs'], { stdio: 'pipe' }); });

for (const width of [320, 1440]) {
  test(`website pages at ${width} px: no serious accessibility violations, no horizontal overflow`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const f of readdirSync(dist).filter((x) => x.endsWith('.html'))) {
      await page.goto(`file://${path.join(dist, f)}`);
      await expect(page.locator('h1')).toHaveCount(1);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${f} overflows`).toBe(true);
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${f}: ${v.id}`)).toEqual([]);
    }
  });
}
