// Browser verification of the actual private-preview links. Starts no services
// and changes no data: the existing synthetic sign-in is the only POST action.
import { chromium, expect } from '@playwright/test';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const base = process.argv[2] ?? (process.env.REPLIT_DEV_DOMAIN ? `https://${process.env.REPLIT_DEV_DOMAIN}` : null);
if (!base) throw new Error('Provide the running development URL as the first argument.');
const origin = new URL(base);
if (!['localhost', '127.0.0.1'].includes(origin.hostname) && !origin.hostname.endsWith('.replit.dev')) {
  throw new Error('This check is limited to local or Replit development previews, never a published app.');
}
const portal = new URL('/start.html', origin).href;
const output = path.resolve('generated-artifacts/tropos-preview');
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({
  ...(existsSync('/repl/tools/bin/chromium') ? { executablePath: '/repl/tools/bin/chromium' } : {}),
  headless: true,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const report = { checkedAt: new Date().toISOString(), portal, privacy: 'Owner confirmed Private preview; this script does not inspect that workspace setting.', products: [] };
const viewports = [
  ['desktop', { width: 1440, height: 900 }],
  ['tablet', { width: 768, height: 1024 }],
  ['mobile', { width: 390, height: 844 }],
];
const ready = async (page, id) => {
  if (id === 'operations') {
    await expect(page.getByTestId('data-notice')).toContainText('signed in as REAP Charge Operator', { timeout: 20000 });
    await expect(page.getByRole('heading', { name: 'Operator overview', exact: true })).toBeVisible();
  } else if (id === 'energy') {
    await expect(page.getByRole('heading', { name: 'Portfolio', exact: true })).toBeVisible();
    await expect(page.locator('tbody tr').first()).toBeVisible({ timeout: 20000 });
  } else if (id === 'transition') {
    await page.waitForFunction(() => document.body.innerText.includes('Grenada') && !document.body.innerText.includes('Loading'), null, { timeout: 20000 });
    await expect(page.getByRole('heading').first()).toBeVisible();
  } else {
    // Driver's web preview intentionally holds tokens in memory. A refresh
    // returns to its welcome screen; use the existing sign-in journey again.
    await page.getByText('Sign in', { exact: true }).click();
    await page.getByText('Continue', { exact: true }).click();
    await expect(page.getByText('SANDBOX', { exact: true })).toBeVisible({ timeout: 20000 });
    await expect(page.getByText('Account', { exact: true })).toBeVisible();
  }
};
try {
  const portalPage = await browser.newPage();
  await portalPage.goto(portal, { waitUntil: 'domcontentloaded' });
  await expect(portalPage.locator('#api')).toHaveText('CORE API ONLINE', { timeout: 20000 });
  await expect(portalPage.locator('#build-info')).toContainText('Ecosystem');
  report.build = await portalPage.locator('#build-info').innerText();
  report.portalLayouts = [];
  for (const [size, viewport] of viewports) {
    await portalPage.setViewportSize(viewport);
    for (const id of ['operations', 'energy', 'driver', 'transition']) await expect(portalPage.locator(`#health-${id}`)).toHaveText('ONLINE');
    const overflow = await portalPage.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
    report.portalLayouts.push({ size, overflow });
    if (overflow) throw new Error(`Experience Centre overflows at ${size}`);
  }
  await portalPage.setViewportSize(viewports[0][1]);
  await portalPage.screenshot({ path: path.join(output, 'experience-centre.png'), fullPage: false });
  await portalPage.close();

  for (const [id, selector] of [
    ['operations', '.apps a[href="/?role=operator"]'],
    ['energy', '.apps a[data-as="energy.manager@example.invalid"]'],
    ['transition', '.apps a[data-as="transition.viewer@example.invalid"]'],
    ['driver', '.apps a[data-as="driver.demo@example.invalid"]'],
  ]) {
    const page = await browser.newPage({ viewport: viewports[0][1] });
    const result = { id, passed: false, errors: [], layouts: [] };
    report.products.push(result);
    page.on('pageerror', (error) => result.errors.push(error.message));
    page.on('response', (response) => {
      if (response.status() >= 400 && /\/api\//.test(response.url())) result.errors.push(`${response.status()} ${new URL(response.url()).pathname}`);
    });
    try {
      await page.goto(portal, { waitUntil: 'domcontentloaded' });
      const link = page.locator(selector).first();
      await expect(link).not.toHaveAttribute('href', '#');
      result.link = new URL(await link.getAttribute('href'), page.url()).href;
      if (new URL(result.link).hostname !== origin.hostname) throw new Error('Portal link points outside the expected development host.');
      await link.click();
      await ready(page, id);
      result.url = page.url();
      result.title = await page.title();
      await page.reload({ waitUntil: 'domcontentloaded' });
      await ready(page, id);
      result.refresh = id === 'driver' ? 'Existing Sign in → Continue restores access after reload' : 'Signed-in screen restored after reload';
      for (const [size, viewport] of viewports) {
        await page.setViewportSize(viewport);
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
        result.layouts.push({ size, overflow });
        await page.screenshot({ path: path.join(output, `${id}-${size}.png`), fullPage: false });
        if (overflow) throw new Error(`${id} overflows at ${size}`);
      }
      if (id === 'driver') await page.getByText('Account', { exact: true }).click();
      const back = page.getByRole('link', { name: /Back to the (Tropos )?Experience Centre/i }).first();
      if (id === 'driver') {
        const driverBack = page.getByRole('link', { name: 'Back to the Tropos Experience Centre', exact: true });
        const popup = page.waitForEvent('popup');
        await driverBack.click();
        const returned = await popup;
        await returned.waitForLoadState('domcontentloaded');
        await expect(returned).toHaveURL(portal);
        await returned.close();
      } else {
        await expect(back).toBeVisible();
        await back.click();
        await expect(page).toHaveURL(portal);
      }
      result.returnToCentre = true;
      if (result.errors.length) throw new Error('Browser or API errors were observed; see report.');
      result.passed = true;
    } catch (error) {
      result.failure = error.message;
      await page.screenshot({ path: path.join(output, `${id}-failure.png`) }).catch(() => {});
    } finally { await page.close(); }
    console.log(`${id}: ${result.passed ? 'PASS' : `FAIL — ${result.failure}`}`);
  }
} finally {
  await browser.close();
  writeFileSync(path.join(output, 'report.json'), JSON.stringify(report, null, 2));
}
if (report.products.length !== 4 || report.products.some((item) => !item.passed)) process.exitCode = 1;
console.log(`Evidence: ${path.relative(process.cwd(), output)}`);
