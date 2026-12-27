// C.9.0.14, C.10.6: the corporate website (static, unpublished) is accessible, fits phone to desktop widths, and its menus and
// movement work without a script. Pages come from the built files through the same small server as the preview.
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';

const PRODUCTS = ['Tropos Energy', 'Tropos Field', 'Tropos Edge', 'Tropos Operations', 'Tropos Driver', 'Tropos Transition', 'Tropos Intelligence'];
const paths = ['/', ...['products', 'energy', 'field', 'edge', 'operations', 'driver', 'transition', 'intelligence', 'solutions', 'about', 'pilot', 'partners', 'contact', 'privacy'].map((p) => `/${p}/`), '/no/such/page'];
let server: ChildProcess, base = '';
test.beforeAll(async () => {
  execFileSync('node', ['apps/website/build.mjs'], { stdio: 'pipe' });
  server = spawn('node', ['apps/website/scripts/serve.mjs', '0'], { stdio: ['ignore', 'pipe', 'inherit'] }); // 0: any free port
  base = await new Promise<string>((ok, no) => { server.stdout!.on('data', (d) => { const m = /http:\/\/127\.0\.0\.1:\d+/.exec(String(d)); if (m) ok(m[0]); }); server.on('exit', () => no(new Error('the preview server stopped'))); });
});
test.afterAll(() => { server.kill(); });
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);

for (const width of [320, 640, 1024, 1440]) { // 640: a window of 1280 px at 200 %
  test(`website pages at ${width} px: no serious accessibility violations, no horizontal overflow`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height: 900 });
    for (const p of paths) {
      await page.goto(base + p);
      await expect(page.locator('h1')).toHaveCount(1);
      expect(await fits(page), `${p} overflows`).toBe(true);
      const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
      expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${p}: ${v.id} ${v.nodes[0]?.html.slice(0, 120)}`)).toEqual([]);
    }
  });
}

test('website pages: nothing runs off the page at the widths between', async ({ page }) => {
  for (const width of [390, 430, 768, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const p of paths) { await page.goto(base + p); expect(await fits(page), `${p} at ${width} px`).toBe(true); }
  }
});

test('a person\'s own larger text size is used, and nothing runs off the page', async ({ page }) => {
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    for (const p of ['/', '/products/', '/field/', '/solutions/']) {
      await page.goto(base + p);
      const size = () => page.locator('main p').first().evaluate((e) => parseFloat(getComputedStyle(e).fontSize));
      const before = await size();
      await page.evaluate(() => { document.documentElement.style.fontSize = '150%'; });
      expect(await size()).toBeCloseTo(before * 1.5, 0);
      expect(await fits(page), `${p} at ${width} px`).toBe(true);
    }
  }
});

test('the menus open and close without a script: with the keyboard, by Escape, and by pressing outside', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(`${base}/`);
  const open = page.getByRole('button', { name: 'Show the seven products' }), menu = page.locator('#menu-products');
  await expect(menu).toBeHidden();
  await open.focus(); await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  for (const name of PRODUCTS) await expect(menu.getByRole('link', { name })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(open).toBeFocused();
  await open.click(); await expect(menu).toBeVisible();
  await page.mouse.click(640, 860); await expect(menu).toBeHidden(); await expect(page).toHaveURL(`${base}/`); await expect(page.locator('main')).toBeVisible(); // and nothing under the pointer was opened (C.11F)
  await open.click(); await menu.getByRole('link', { name: 'Tropos Edge' }).click();
  await expect(page).toHaveURL(`${base}/edge/`);
  await expect(page.getByRole('heading', { level: 1, name: 'Tropos Edge' })).toBeVisible();
  await expect(page.locator('#menu-products')).toBeHidden();
  // The way back, by the trail and by the browser.
  await page.getByRole('navigation', { name: 'Breadcrumb' }).getByRole('link', { name: 'Products' }).click();
  await expect(page).toHaveURL(`${base}/products/`);
  await page.goBack(); await expect(page).toHaveURL(`${base}/edge/`);
});

test('on a phone one menu holds everything, and the skip link leads past it', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${base}/`);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => location.hash)).toBe('#main');
  const menu = page.locator('#menu-site');
  await page.getByRole('button', { name: 'Menu' }).click();
  await expect(menu).toBeVisible();
  expect(await fits(page)).toBe(true);
  await menu.getByRole('link', { name: 'Pilots' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'See how your solar site is performing' })).toBeVisible();
});

test('movement: what is scrolled to is fully visible, and nobody who prefers less of it gets any', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto(`${base}/`);
  const moving = () => page.evaluate(() => document.getAnimations().length + [...document.querySelectorAll('.reveal, .rise, .menu, .eco-pulse, .panel')].filter((e) => { const s = getComputedStyle(e); return s.animationName !== 'none' || Number(s.opacity) < 1; }).length);
  expect(await moving()).toBe(0);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior)).toBe('auto');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto(`${base}/`);
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  for (let i = 0, n = await page.locator('.reveal').count(); i < n; i++) {
    const e = page.locator('.reveal').nth(i);
    await e.evaluate((x) => x.scrollIntoView({ block: 'center', behavior: 'instant' }));
    await expect.poll(() => e.evaluate((x) => Number(getComputedStyle(x).opacity))).toBe(1);
  }
});

// C.11A: with the movement that most visitors have, text that came in was too pale to read, and stayed so where scrolling stopped half-way.
for (const width of [320, 390, 768, 1440]) {
  test(`with movement, text has enough contrast from the first moment and wherever scrolling stops, at ${width} px`, async ({ browser }) => {
    const page = await (await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'no-preference', bypassCSP: true })).newPage(), pale: string[] = [];
    for (const p of paths) {
      await page.goto(base + p);
      const height = await page.evaluate(() => document.documentElement.scrollHeight);
      for (let y = 0; y < height; y += 800) {
        await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y);
        const r = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
        pale.push(...r.violations.flatMap((v) => v.nodes.map((n) => `${p} at ${y}: ${n.target}`)));
      }
    }
    expect(pale).toEqual([]);
  });
}

test('a script that a host writes into the page does not run: the policy refuses it, and nothing is asked for (C.11D)', async ({ page }) => {
  const answered: string[] = [], stopped: string[] = [], refused: string[] = [];
  // Chromium reports a request that the policy stopped as failed with "csp"; it never left the browser.
  page.on('response', (r) => answered.push(new URL(r.url()).pathname)); page.on('requestfailed', (r) => stopped.push(`${new URL(r.url()).pathname} ${r.failure()?.errorText}`)); page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) refused.push(m.text()); });
  await page.route(`${base}/`, async (route) => {
    const r = await route.fetch(); // as Netlify's free plan does it
    await route.fulfill({ response: r, body: (await r.text()).replace('</body>', '<script async src="/.netlify/scripts/hud"></script><script>document.title = "it ran"</script></body>') });
  });
  await page.goto(`${base}/`); await page.waitForLoadState('networkidle');
  expect(await page.title()).not.toBe('it ran'); expect(answered.filter((p) => p.startsWith('/.netlify'))).toEqual([]);
  expect(stopped).toEqual(['/.netlify/scripts/hud csp']); expect(refused.length).toBeGreaterThan(0);
});
