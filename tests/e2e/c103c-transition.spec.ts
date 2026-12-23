// C.10.3C: four synthetic countries, their dashboards and the comparison, through the production-style server.
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const BASE = 'http://127.0.0.1:5176';
const FOUR = 'transition.fourcountries@example.invalid';
const as = async (page: Page, email: string, hash = '') => {
  await page.goto(`${BASE}/?as=${encodeURIComponent(email)}${hash}`);
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible({ timeout: 20_000 });
};
const measure = (page: Page, name: string) => page.getByRole('region', { name, exact: true });
const countries = (page: Page) => page.getByRole('group', { name: 'Countries to compare' });
const noViolations = async (page: Page) => {
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
  expect(r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)).toEqual([]);
};

test('each of the four countries has its own dashboard; Grenada opens first', async ({ page }) => {
  await as(page, FOUR);
  await expect(page.getByRole('heading', { name: /^Grenada/ })).toContainText('GD · GRD');
  for (const [name, codes, share] of [['Barbados', 'BB · BRB', '20.8'], ['Saint Lucia', 'LC · LCA', '5.5'], ['Jamaica', 'JM · JAM', '18.1']] as const) {
    await page.getByLabel('Country').selectOption({ label: name });
    await expect(page.getByRole('heading', { name: new RegExp(`^${name}`) })).toContainText(codes);
    await expect(page.getByRole('group', { name: 'Headline indicators' })).toContainText(`${share}%`);
    await expect(page.getByText('Not an official statistic.').first()).toBeVisible();
    await expect(page.getByText(/no institution there has adopted or endorsed Tropos/)).toBeVisible();
    await expect(page.getByRole('region', { name: 'Progress towards declared targets' })).toContainText('Tropos never declares a target met');
    await expect(page.getByRole('region', { name: 'Renewable energy projects' })).toContainText('In operation', { ignoreCase: true });
  }
});

test('Jamaica: CO₂ without an emission factor is unavailable with the reason, on the tile and in the summary, and never complete', async ({ page }) => {
  await as(page, FOUR, '#/dashboard/JM');
  const tile = page.getByRole('group', { name: 'Headline indicators' }).locator('.tp-metric').filter({ hasText: 'Power-sector CO₂' });
  await expect(tile).toContainText('Heavy fuel oil is burned for electricity');
  await expect(tile.locator('.tp-metric__value')).toHaveText('—');
  await expect(tile).not.toContainText('COMPLETE');
  await expect(page.getByText(/power-sector CO₂ is not available\./)).toBeVisible();
});

test('the comparison: a value or a reason for each country, differences in percentage points, one fixed order', async ({ page }) => {
  await as(page, FOUR, '#/regional');
  await expect(page.getByLabel('Period')).toHaveValue('2025');
  await expect(page.getByLabel('Show differences from')).toHaveValue('GD');
  const share = measure(page, 'Renewable share of generation');
  await expect(share.getByRole('listitem')).toHaveText([/^Grenada/, /^Barbados/, /^Jamaica/, /^Saint Lucia/]);
  await expect(share.getByRole('listitem').nth(1)).toContainText(/20\.8 %.*percentage points/);
  await expect(measure(page, 'CO₂ per unit of electricity').getByRole('listitem').nth(2)).toContainText('— Heavy fuel oil is burned');
  await expect(measure(page, 'Electric vehicles registered').getByRole('listitem').nth(3)).toContainText('— No vehicle data published for 2025.');
  await expect(measure(page, 'Electricity supplied')).toContainText('It does not say who performs better');
  await expect(page.getByRole('note', { name: 'Comparability' })).toContainText('4 of 6 indicators can be compared across all 4 countries.');
  await expect(page.getByText(/per person or per unit of GDP/)).toBeVisible();
  // Nothing that awaits review is on the page: 266,000 MWh and 26.8 % would be Barbados's unpublished revision.
  await expect(measure(page, 'Renewable share of generation')).not.toContainText('27.5');
  await noViolations(page);
});

test('choosing: two to four countries, another reference and period, all indicators; the address keeps the choice', async ({ page }) => {
  await as(page, FOUR, '#/regional');
  const c = countries(page);
  await expect(c.getByRole('button', { name: /Synthetic Island A/ })).toHaveAttribute('aria-disabled', 'true'); // four are chosen
  await c.getByRole('button', { name: 'Grenada' }).click();
  await c.getByRole('button', { name: 'Saint Lucia' }).click();
  await expect(c.getByRole('button', { name: 'Jamaica' })).toHaveAttribute('aria-disabled', 'true'); // two remain
  await c.getByRole('button', { name: 'Jamaica' }).press('Enter');
  await expect(c.getByRole('button', { name: 'Jamaica' })).toHaveAttribute('aria-pressed', 'true');
  await expect(measure(page, 'Renewable share of generation').getByRole('listitem')).toHaveText([/^Barbados/, /^Jamaica/]);
  await page.getByLabel('Show differences from').selectOption({ label: 'Jamaica' });
  await expect(measure(page, 'Renewable share of generation').getByRole('listitem').first()).toContainText('+2.7 percentage points');
  await page.getByText(/^Indicators: 6 of 10 shown/).click();
  await page.getByRole('button', { name: 'Show all' }).click();
  await expect(measure(page, 'Fuel used per MWh from diesel')).toContainText('litres/MWh');
  await page.getByLabel('Period').selectOption('2024');
  await expect(page.getByRole('heading', { name: '2024: Barbados and Jamaica' })).toBeVisible();
  const url = page.url();
  expect(url).toContain('c=BB,JM'); expect(url).toContain('p=2024'); expect(url).toContain('r=JM');
  await page.goto('about:blank'); await page.goto(url);
  await expect(page.getByRole('heading', { name: '2024: Barbados and Jamaica' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByLabel('Show differences from')).toHaveValue('JM');
});

test('every choice of two, three and four countries: exactly those countries, in every indicator and in the heading (C.10.6)', async ({ page }) => {
  const names: Record<string, string> = { GD: 'Grenada', BB: 'Barbados', JM: 'Jamaica', LC: 'Saint Lucia' }, codes = Object.keys(names);
  const choices = [...Array(16).keys()].map((n) => codes.filter((_, i) => n & (1 << i))).filter((c) => c.length >= 2);
  expect(choices).toHaveLength(11);
  await as(page, FOUR, '#/regional');
  await expect(measure(page, 'Renewable share of generation')).toBeVisible({ timeout: 20_000 });
  for (const c of choices) {
    await page.evaluate((h) => { location.hash = h; }, `#/regional?c=${c.join(',')}&p=2025`);
    const shown = countries(page).getByRole('button', { pressed: true });
    await expect(shown).toHaveText(c.map((x) => new RegExp(names[x]!)));
    for (const indicator of ['Renewable share of generation', 'Electric vehicles registered', 'CO₂ per unit of electricity'])
      await expect(measure(page, indicator).getByRole('listitem'), `${indicator}: ${c}`).toHaveText(c.map((x) => new RegExp(`^${names[x]}`)));
    await expect(page.getByRole('heading', { name: /^2025: / })).toHaveText(`2025: ${c.slice(0, -1).map((x) => names[x]).join(', ')} and ${names[c.at(-1)!]}`);
  }
});

test('bars tell the truth: a share fills its part of 0 to 100 %, other scales are named, zero has no bar, "verified" is an example (C.10.5)', async ({ page }) => {
  await as(page, FOUR, '#/regional');
  await page.getByText(/^Indicators: /).click(); await page.getByRole('button', { name: 'Show all' }).click();
  /** Length of each country's bar as a part of its track; null when there is no bar. */
  const parts = (name: string) => measure(page, name).getByRole('listitem').evaluateAll((li) => li.map((x) => { const t = x.querySelector('.tt-bars__track'), b = t?.firstElementChild; return !t ? 'no track' : b ? Math.round((b.getBoundingClientRect().width / t.getBoundingClientRect().width) * 1000) / 10 : 0; }));
  const near = (a: (number | string)[], b: (number | string)[]) => { expect(a).toHaveLength(b.length); a.forEach((x, i) => (typeof b[i] === 'number' ? expect(Math.abs((x as number) - (b[i] as number)), `${x} is not ${b[i]}`).toBeLessThan(0.6) : expect(x).toBe(b[i]))); };
  for (const [size, chosen] of [[1280, 4], [820, 4], [390, 4], [390, 3], [1280, 2]] as const) {
    await page.setViewportSize({ width: size, height: 900 });
    if (chosen === 3) await countries(page).getByRole('button', { name: 'Saint Lucia' }).click();
    if (chosen === 2) await countries(page).getByRole('button', { name: 'Jamaica' }).click();
    const of = <T,>(x: T[]) => (chosen === 4 ? x : x.slice(0, chosen)); // the order is fixed: Grenada, Barbados, Jamaica, Saint Lucia
    await expect(measure(page, 'Renewable share of generation').getByRole('listitem')).toHaveCount(chosen);
    near(await parts('Renewable share of generation'), of([8.4, 20.8, 18.1, 5.5]));
    near(await parts('Renewable share of installed capacity'), of([21.6, 33.1, 26.8, 19.3]));
    await expect(measure(page, 'Renewable share of generation')).toContainText('Bars run from 0 to 100 %.');
    await expect(measure(page, 'Electricity supplied')).toContainText(chosen === 2 ? 'Bars run from 0 to 963,000 MWh, the highest value shown.' : 'Bars run from 0 to 3,797,000 MWh, the highest value shown.');
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
    if (chosen !== 4) continue;
    near(await parts('Battery storage'), [12.5, 75, 100, 0]); // Saint Lucia declared none: 0.0 MW and no bar
    near((await parts('Electric vehicles registered')).slice(2), [50.5, 'no track']); // Saint Lucia published nothing: a reason, no track
    const capacity = measure(page, 'Renewable share of installed capacity').getByRole('listitem').nth(1);
    await expect(capacity).toContainText('example: verified inputs');
    await expect(page.getByText('Tropos has not checked that verification')).toBeVisible();
  }
  await noViolations(page);
});

test('a year that one of two countries did not publish: nothing is compared, no difference and no bar is drawn', async ({ page }) => {
  await as(page, FOUR, '#/regional?c=BB,JM&p=2023');
  await expect(page.getByLabel('Period')).toContainText('2023 (year) · 1 of 2 countries');
  await expect(page.getByRole('note', { name: 'Comparability' })).toContainText('None of these indicators can be compared across both countries.');
  const share = measure(page, 'Renewable share of generation');
  await expect(share).toContainText('13.9 %');
  await expect(share.getByRole('listitem').nth(1)).toContainText('— No published data for 2023.');
  await expect(share).not.toContainText('percentage points');
  await expect(share.locator('.tt-bars__track')).toHaveCount(0);
});

test('the table view has the same figures with input quality and method; completeness links to the dashboards the account may open', async ({ page }) => {
  await as(page, FOUR, '#/regional?c=GD,BB');
  await page.getByRole('group', { name: 'View' }).getByRole('button', { name: 'Table' }).click();
  const row = page.getByRole('region', { name: /^Indicators by country, 2025/ }).getByRole('row').filter({ hasText: 'Renewable installed capacity' });
  await expect(row).toContainText('117.0'); await expect(row).toContainText('example: verified inputs'); // invented data, so not a plain "verified"
  await expect(row).toContainText('re_capacity_share@1.0');
  await noViolations(page);
  await page.getByRole('link', { name: 'Open Barbados' }).click();
  await expect(page).toHaveURL(/#\/dashboard\/BB\?period=2025/);
  await expect(page.getByRole('heading', { name: /^Barbados/ })).toBeVisible();
  await expect(page.locator('.tp-metric').filter({ hasText: 'Renewable capacity share' }).getByText('VERIFIED', { exact: true })).toHaveCount(1);
  await page.getByRole('link', { name: 'Compare countries' }).click();
  await expect(page.getByRole('heading', { name: 'Regional comparison' })).toBeVisible();
});

test('a regional analyst compares countries and is given no way into their dashboards; a national account reaches only its own', async ({ page }) => {
  await as(page, 'transition.regional@example.invalid', '#/dashboard/BB');
  await expect(page.getByRole('heading', { name: 'Regional comparison' })).toBeVisible(); // the dashboard is not theirs to open
  const table = page.getByRole('region', { name: /^Published data by country/ });
  await expect(table.getByRole('link')).toHaveCount(0);
  await expect(table.getByText('Not available to this account')).toHaveCount(4);
  await as(page, 'transition.barbados@example.invalid', '#/dashboard/GD');
  await expect(page.getByRole('heading', { name: /^Barbados/ })).toBeVisible();
  await expect(page.getByLabel('Country').locator('option')).toHaveText(['Barbados']);
  await page.goto(`${BASE}/#/regional`);
  await expect(table.getByRole('link')).toHaveText(['Open Barbados']);
});

test('a failed answer for a new choice says so and never leaves the earlier figures on screen', async ({ page }) => {
  await as(page, FOUR, '#/regional');
  await expect(measure(page, 'Renewable share of generation')).toBeVisible();
  await page.route('**/regional?period=2024**', (r) => r.abort());
  await page.getByLabel('Period').selectOption('2024');
  await expect(page.getByRole('alert')).toContainText('Could not load 2024 for Grenada, Barbados, Jamaica and Saint Lucia');
  await expect(measure(page, 'Renewable share of generation')).toHaveCount(0);
  await page.unroute('**/regional?period=2024**');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('heading', { name: /^2024:/ })).toBeVisible();
});

test('the earlier figures go at the same moment as the earlier choice, not a moment later (C.10.5)', async ({ page }) => {
  await as(page, FOUR, '#/regional');
  await expect(measure(page, 'Renewable share of generation').getByRole('listitem')).toHaveCount(4);
  // Read in the page itself, before the browser can draw again: from outside, the moment is too short to be seen every time.
  const shown = await countries(page).getByRole('button', { name: 'Saint Lucia' }).evaluate(async (b) => {
    (b as HTMLButtonElement).click(); for (let i = 0; i < 20; i++) await Promise.resolve();
    return { figures: document.querySelectorAll('.tt-compare li').length, says: document.querySelector('[role=status]')?.textContent ?? '' };
  });
  expect(shown).toEqual({ figures: 0, says: expect.stringMatching(/^Loading .* for Grenada, Barbados and Jamaica/) });
  await expect(measure(page, 'Renewable share of generation').getByRole('listitem')).toHaveCount(3);
});

for (const width of [320, 390, 768]) test(`nothing is cut off and the page does not scroll sideways at ${width}px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 844 });
  await as(page, FOUR, '#/regional');
  await expect(measure(page, 'Renewable share of generation')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  // On a phone the sections are one row; the open one is in view.
  const on = await page.locator('.tt-nav a[aria-current="page"]').boundingBox();
  expect(on!.x).toBeGreaterThanOrEqual(0); expect(on!.x + on!.width).toBeLessThanOrEqual(width + 1);
  await as(page, FOUR, '#/dashboard/JM');
  await expect(page.getByRole('heading', { name: /^Jamaica/ })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
});

test('monthly analytics: only published periods can be chosen; a country with annual data says so and offers the years', async ({ page }) => {
  await as(page, FOUR, '#/analytics/GD');
  await page.getByLabel('To', { exact: true }).selectOption('2025-06');
  await page.getByLabel('From', { exact: true }).selectOption('2025-03');
  await expect(page.getByText(/^2025-03 to 2025-06 · /)).toBeVisible();
  await page.getByLabel('From', { exact: true }).selectOption('2025-09'); // after the end: the end follows, to the latest month
  await expect(page.getByText(/^2025-09 to 2026-10 · /)).toBeVisible();
  await page.getByLabel('Country').selectOption({ label: 'Barbados' });
  await expect(page.getByText('No monthly data is published')).toBeVisible();
  await page.getByRole('button', { name: 'Show annual figures' }).click();
  await expect(page.getByLabel('From', { exact: true })).toHaveValue('2023');
  await expect(page.getByRole('row').filter({ hasText: /^2025/ })).toContainText('Complete year');
  await noViolations(page);
});

test('the Experience Centre leads to the comparison of four countries', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000/start.html');
  const link = page.getByRole('link', { name: /^Compare four countries/ });
  await expect(link).toHaveAttribute('href', /5176.*fourcountries.*#\/regional/);
  const to = (await link.getAttribute('href'))!;
  await page.goto(to);
  await expect(page.getByRole('note', { name: 'Comparability' })).toBeVisible({ timeout: 20_000 });
});
