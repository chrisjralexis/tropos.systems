// The Experience Centre as a visitor uses it: products first, one journey at a time, labels explained, and badges that
// admit when they could not be checked.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const URL = 'http://127.0.0.1:3000/start.html';
const PRODUCTS = ['Tropos Driver', 'Tropos Operations', 'Tropos Energy', 'Tropos Transition', 'Tropos Field', 'Tropos Edge', 'Tropos Intelligence'];

for (const width of [390, 1280]) {
  test(`products come first and nothing spills out of its card at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(URL);
    for (const name of PRODUCTS) await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
    const parts = await page.locator('h2').allTextContents();
    expect(parts).toEqual(['Applications', 'Guided journeys', 'What the labels mean', 'More journeys', 'Testing and release history']);
    // On a phone, the first application can be opened within one and a half screens (it was nearly three screens down).
    const top = await page.getByRole('link', { name: 'Open Tropos Driver', exact: true }).evaluate((e) => e.getBoundingClientRect().top + scrollY);
    expect(top).toBeLessThan(844 * 1.5);
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    const spill = await page.evaluate(() => [...document.querySelectorAll('.card, .flow, .note')].flatMap((c) => { const r = c.getBoundingClientRect(); return [...c.querySelectorAll('*')].filter((e) => e.getBoundingClientRect().right > r.right + 1).map((e) => `${e.tagName} "${(e.textContent ?? '').trim().slice(0, 40)}"`); }));
    expect(spill).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });
}

test('every product has a guided journey, and the counts shown are the journeys listed', async ({ page }) => {
  await page.goto(URL);
  const journeys = page.locator('details[id^="journey-"]');
  await expect(journeys).toHaveCount(6);
  const named = (await journeys.locator('summary small').allTextContents()).join(', ');
  for (const p of PRODUCTS) expect(named).toContain(p.replace('Tropos ', ''));
  expect(await journeys.evaluateAll((els) => els.filter((e) => (e as HTMLDetailsElement).open).map((e) => e.id))).toEqual(['journey-a']);
  for (const j of await journeys.all()) { expect(await j.locator('li a[href]:not([href="#"])').count()).toBeGreaterThan(0); await expect(j.locator('.not')).toHaveCount(1); }
  for (const g of await page.locator('details.group').filter({ has: page.locator('.flows') }).all()) {
    const said = Number(/(\d+) journeys/.exec((await g.locator('summary small').first().textContent()) ?? '')?.[1]);
    expect(await g.locator('.flow').count()).toBe(said);
  }
});

test('the page has no accessibility violation with every section open', async ({ page }) => {
  await page.goto(URL);
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`)).toEqual([]);
});

test('a link to something inside a closed section opens it', async ({ page }) => {
  await page.goto(`${URL}#journey-f`);
  await expect(page.getByText('choose a suggested question', { exact: false })).toBeVisible();
  await page.goto(URL);
  await expect(page.locator('#new-in-c96')).not.toBeVisible();
  await page.evaluate(() => { location.hash = '#new-in-c96'; });
  await expect(page.locator('#new-in-c96')).toBeVisible();
});

test('when the applications cannot be checked, their state is unknown and the last answer is dated', async ({ page }) => {
  await page.clock.install();
  await page.goto(URL);
  await expect(page.locator('#health-energy')).toHaveText('ONLINE');
  await expect(page.locator('#checked')).toContainText('answered at');
  await page.route('**/demo/status', (r) => r.abort());
  await page.clock.runFor(16_000);
  await expect(page.locator('#health-energy')).toHaveText('UNKNOWN');
  await expect(page.locator('#checked')).toContainText(/could not be checked at .* unknown\. The last answer was at/);
});
