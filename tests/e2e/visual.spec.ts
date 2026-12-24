// Phase 6.6: visual regression snapshots for four stable screens at phone width (390 px). Opt-in (VISUAL=1) because
// rendering differs by font stack and OS; baselines are for Linux Chromium (this repository's CI image).
//   Check:   VISUAL=1 npx playwright test tests/e2e/visual.spec.ts
//   Update:  VISUAL=1 npx playwright test tests/e2e/visual.spec.ts --update-snapshots   (only after reviewing the diff)
// Baselines are never written automatically: playwright.config.ts sets updateSnapshots 'none' unless asked, so a
// missing or different snapshot fails. Times, ages and live figures are masked; data is synthetic.
import { test, expect } from '@playwright/test';

// Requests that a page makes in the background may still be under way when a test has seen what it wanted (C.10.3).
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

test.skip(!process.env.VISUAL, 'visual snapshots are opt-in: set VISUAL=1');
test.use({ viewport: { width: 390, height: 844 } });
const opts = { fullPage: false, maxDiffPixelRatio: 0.01, animations: 'disabled' as const };

test('visual: Experience Centre', async ({ page }) => {
  // The page shows the commit it was built from; a fixed one keeps the baseline valid from commit to commit.
  await page.route('**/demo/status', async (r) => { const a = await r.fetch(); await r.fulfill({ response: a, json: { ...await a.json(), commit: '000000000000', dirty: false } }); });
  await page.goto('http://127.0.0.1:3000/start.html');
  await expect(page.locator('#build-info')).toContainText('000000000000');
  await expect(page).toHaveScreenshot('experience-centre-390.png', { ...opts, mask: [page.locator('.pill'), page.locator('#checked')] });
});

test('visual: Transition sign-in', async ({ page }) => {
  await page.goto('http://127.0.0.1:5176/');
  await expect(page.getByRole('heading', { name: 'Tropos Transition' })).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveScreenshot('transition-signin-390.png', opts);
});

test('visual: Energy sign-in', async ({ page }) => {
  await page.goto('http://127.0.0.1:5174/');
  await expect(page.locator('#en-login-h')).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveScreenshot('energy-signin-390.png', opts);
});

test('visual: Operations unavailable state (no sample figures)', async ({ page }) => {
  await page.route(/\/api\/v1\//, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'upstream_unavailable', message: 'down', correlationId: 'visual00' } }) }));
  await page.goto('http://127.0.0.1:3000/?role=operator&view=op-overview');
  await expect(page.getByText(/temporarily unavailable/).first()).toBeVisible({ timeout: 20_000 });
  await expect(page).toHaveScreenshot('operations-unavailable-390.png', opts);
});
