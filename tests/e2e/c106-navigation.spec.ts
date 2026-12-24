// C.10.6 B: moving between screens. The same rules in every application: the tab names the screen, a new screen starts at its top with
// the keyboard at its heading, Back returns to where the person was, the frame of the page stays, and nothing of the organisation, site,
// country or period before is ever shown under the new one. Synthetic data only.
import { test, expect, type Page, type Route } from '@playwright/test';

// Requests that a page makes in the background may still be under way when a test has seen what it wanted (C.10.3).
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

test.use({ contextOptions: { reducedMotion: 'no-preference' } }); // with movement, unlike the rest of the suite

const OPS = 'http://127.0.0.1:3000', ENERGY = 'http://127.0.0.1:5174', TRANSITION = 'http://127.0.0.1:5176', FIELD = 'http://127.0.0.1:5177', DRIVER = 'http://127.0.0.1:8081/';
const as = (who: string) => `?as=${encodeURIComponent(`${who}@example.invalid`)}`;
const focused = (page: Page) => page.evaluate(() => `${document.activeElement?.tagName} ${document.activeElement?.textContent?.trim()}`);
const scrolled = (page: Page) => page.evaluate(() => Math.round(scrollY));
/** Mark an element: a replaced one has lost the mark. */
const mark = (page: Page, selector: string) => page.evaluate((s) => { document.querySelector(s)!.setAttribute('data-same', '1'); }, selector);
/** Hold the requests to these addresses until released. */
async function hold(page: Page, path: RegExp, then: (r: Route) => Promise<void> = (r) => r.continue()) {
  let release = () => { /* set below */ };
  const wait = new Promise<void>((r) => { release = r; });
  await page.route((u) => path.test(u.pathname + u.search), async (r) => { await wait; await then(r).catch(() => { /* the page has moved on */ }); });
  return () => release();
}

const JOURNEYS: { app: string; url: string; ready: (p: Page) => Promise<void>; first: string; go: (p: Page) => Promise<void>; second: string; heading: string }[] = [
  { app: 'Operations', url: `${OPS}/?role=operator`, ready: (p) => expect(p.getByTestId('data-notice')).toContainText('Tropos Core', { timeout: 20_000 }), first: 'Operator overview · Tropos Operations',
    go: (p) => p.getByRole('navigation').getByRole('link', { name: 'Chargers' }).click(), second: 'Chargers · Tropos Operations', heading: 'H1 Chargers' },
  { app: 'Energy', url: `${ENERGY}/${as('energy.manager')}#/`, ready: (p) => expect(p.getByText('1 job overdue')).toBeVisible({ timeout: 20_000 }), first: 'Portfolio · Tropos Energy',
    go: (p) => p.getByRole('link', { name: 'Maintenance', exact: true }).click(), second: 'Maintenance · Tropos Energy', heading: 'H1 Maintenance' },
  { app: 'Transition', url: `${TRANSITION}/${as('transition.viewer')}#/dashboard/GD`, ready: (p) => expect(p.getByText('Renewable generation share').first()).toBeVisible({ timeout: 20_000 }), first: 'Country dashboard, Grenada · Tropos Transition',
    go: (p) => p.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Project register' }).click(), second: 'Project register, Grenada · Tropos Transition', heading: 'H2' },
];
for (const j of JOURNEYS) {
  test(`${j.app}: a new screen starts at its top and its heading, and Back returns to the same place`, async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 600 });
    await page.goto(j.url); await j.ready(page);
    await expect(page).toHaveTitle(j.first);
    expect(await focused(page), 'the first screen leaves the focus to the browser').toContain('BODY');
    await page.evaluate(() => scrollTo(0, 400));
    await expect.poll(() => scrolled(page)).toBe(400);
    await j.go(page);
    await expect(page).toHaveTitle(j.second);
    expect(await scrolled(page)).toBe(0);
    if (j.app === 'Transition') await expect(page.locator('[aria-current="page"]')).toHaveText('Project register'); // its headings arrive with the data
    else expect(await focused(page)).toContain(j.heading);
    await page.goBack();
    await expect(page).toHaveTitle(j.first);
    await expect.poll(() => scrolled(page)).toBe(400);
    await page.goForward();
    await expect(page).toHaveTitle(j.second);
    await expect.poll(() => scrolled(page)).toBe(0);
  });
}

test('Back on a slow connection: the place returns when the content does, and never against the person', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.goto(`${TRANSITION}/${as('transition.viewer')}#/dashboard/GD`);
  await expect(page.getByText('Renewable generation share').first()).toBeVisible({ timeout: 20_000 });
  const visitAndReturn = async () => {
    await page.evaluate(() => scrollTo(0, 700)); await expect.poll(() => scrolled(page)).toBe(700);
    await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'NDC tracker' }).click();
    await expect(page).toHaveTitle(/^NDC tracker/);
    const release = await hold(page, /\/v1\/transition\/.*dashboard/);
    await page.goBack();
    await expect(page).toHaveTitle(/^Country dashboard/);
    return release;
  };
  let release = await visitAndReturn();
  await page.waitForTimeout(1600); // longer than the second it used to wait
  expect(await scrolled(page), 'the page is still short').toBeLessThan(700);
  release();
  await expect.poll(() => scrolled(page)).toBe(700);
  await page.unrouteAll({ behavior: 'ignoreErrors' });
  release = await visitAndReturn();
  await page.keyboard.press('Home'); // the person has taken over
  release();
  await expect(page.getByText('Renewable generation share').first()).toBeVisible();
  await page.waitForTimeout(500);
  expect(await scrolled(page)).toBeLessThan(100);
});

test('Back: a scroll of the browser before the screen is drawn does not count as the place of the person', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.goto(`${ENERGY}/${as('energy.manager')}#/`);
  await expect(page.getByText('1 job overdue')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => scrollTo(0, 400)); await expect.poll(() => scrolled(page)).toBe(400);
  await page.getByRole('link', { name: 'Maintenance', exact: true }).click();
  await expect(page).toHaveTitle('Maintenance · Tropos Energy');
  // What Firefox did in CI: on the way back it scrolled as far as the page being left allowed, and said so at once.
  await page.evaluate(() => addEventListener('popstate', () => { scrollTo(0, 5); dispatchEvent(new Event('scroll')); }, { capture: true, once: true }));
  await page.goBack();
  await expect(page).toHaveTitle('Portfolio · Tropos Energy');
  await expect.poll(() => scrolled(page)).toBe(400);
});

// 80 px (C.11A): more than 40 were taken for a person who drags the scroll bar, and the place was given up. It happened when work arrived late on the portfolio.
for (const px of [30, 80]) test(`Back: ${px} px above that settle later do not move the reader, and the reader can still move`, async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await page.goto(`${ENERGY}/${as('energy.manager')}#/`);
  await expect(page.getByText('1 job overdue')).toBeVisible({ timeout: 20_000 });
  await page.evaluate(() => scrollTo(0, 400)); await expect.poll(() => scrolled(page)).toBe(400);
  await page.getByRole('link', { name: 'Maintenance', exact: true }).click();
  await expect(page).toHaveTitle('Maintenance · Tropos Energy');
  // The page is longer above the reader when it is drawn, and settles a moment later (in Firefox it was 3 px).
  await page.evaluate((h) => addEventListener('popstate', () => { const e = document.createElement('div'); e.id = 'late'; e.style.height = `${h}px`; document.body.prepend(e); }, { once: true }), px);
  await page.goBack();
  await expect(page).toHaveTitle('Portfolio · Tropos Energy');
  await page.waitForTimeout(400);
  await page.evaluate(() => { document.querySelector('#late')!.remove(); void document.body.offsetHeight; }); // laid out at once: the scroll is told before the new size
  await expect.poll(() => scrolled(page)).toBe(400);
  await page.waitForTimeout(300);
  expect(await scrolled(page)).toBe(400);
  await page.evaluate(() => scrollTo(0, 600)); // as with the scroll bar: no key, no wheel
  await page.waitForTimeout(200);
  await page.evaluate(() => { document.body.style.paddingBottom = '20px'; });
  await page.waitForTimeout(200);
  expect(await scrolled(page)).toBe(600);
});

test('Field: the tab, the heading and Back follow the visit that is open', async ({ page }) => {
  await page.goto(`${FIELD}/${as('field.technician')}#/`);
  await expect(page).toHaveTitle('My visits · Tropos Field', { timeout: 20_000 });
  await page.getByRole('link', { name: 'Sync', exact: true }).click();
  await expect(page).toHaveTitle('Sync · Tropos Field');
  expect(await focused(page)).toBe('H1 Sync');
  await expect(page.getByRole('link', { name: 'Sync', exact: true })).toHaveAttribute('aria-current', 'page');
  await page.goBack();
  await expect(page).toHaveTitle('My visits · Tropos Field');
  await expect.poll(() => focused(page)).toBe('H1 My visits');
});

test('Driver in a browser: Back goes back one screen, never into a finished one, and leaves only from Home', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(DRIVER);
  await expect(page).toHaveTitle('Welcome · Tropos Driver');
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText(/^Continue/).click();
  await expect(page).toHaveTitle('Home · Tropos Driver');
  const tab = (name: string) => page.getByRole('button', { name: new RegExp(`^${name}`) }).last().click();
  await tab('Account'); await expect(page).toHaveTitle('Account · Tropos Driver');
  await page.getByText('Wallet & payment', { exact: true }).click(); await expect(page).toHaveTitle('Wallet · Tropos Driver');
  await page.goBack(); await expect(page).toHaveTitle('Account · Tropos Driver');
  await page.goBack(); await expect(page).toHaveTitle('Home · Tropos Driver');
  // Home by its own tab: the entry that Back would have used is gone, so Back leaves Tropos Driver at once.
  await tab('History'); await expect(page).toHaveTitle('History · Tropos Driver');
  await tab('Home'); await expect(page).toHaveTitle('Home · Tropos Driver');
  await expect.poll(() => page.evaluate(() => (history.state as { tpDriver?: string } | null)?.tpDriver ?? '')).toBe('');
});

test('Operations: another role keeps the frame of the page, and shows no figure until Tropos Core answers', async ({ page }) => {
  await page.goto(`${OPS}/?role=operator&view=chargers`);
  await expect(page.getByText('GND-REAP-AIRPOR-01').first()).toBeVisible({ timeout: 20_000 });
  await mark(page, 'nav.ops-side');
  const release = await hold(page, /\/v1\/fleet\/readiness/);
  await page.getByRole('button', { name: 'Fleet manager' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Fleet overview' })).toBeVisible();
  await expect(page.getByText(/Connecting to Tropos Core/)).toBeVisible();
  await expect(page.locator('nav.ops-side[data-same]')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/GND-|\d+(\.\d+)?\s?(kWh|%)/);
  await expect(page.getByRole('button', { name: 'Export CSV' })).toBeHidden();
  release();
  await expect(page.getByTestId('data-notice')).toContainText('Fleet Manager', { timeout: 20_000 });
  await expect(page.locator('nav.ops-side[data-same]')).toBeVisible();
});

test('Operations: organisations are chosen from a list, and nothing of the one before stays under the new name', async ({ page }) => {
  // The synthetic operator belongs to one organisation. A second membership is added to the answer; Core refuses its header, so the test
  // answers for it with an empty list of chargers.
  await page.route('**/v1/me', async (r) => {
    const a = await r.fetch({ headers: Object.fromEntries(Object.entries(r.request().headers()).filter(([, v]) => v !== 'ten_second_example')) }), body = await a.json();
    if (!a.ok()) return r.fulfill({ response: a });
    body.memberships.push({ ...body.memberships[0], tenantId: 'ten_second_example', tenantName: 'Second Example Ltd. (synthetic)' });
    await r.fulfill({ response: a, json: body });
  });
  let asked = 0, release = () => { /* set below */ };
  const wait = new Promise<void>((r) => { release = r; });
  await page.route(/\/api\/v1\/(?!me$|auth|meta)/, async (r) => {
    const h = r.request().headers(); const other = Object.entries(h).find(([, v]) => v === 'ten_second_example');
    if (!other) return r.continue();
    asked += 1; await wait;
    if (/\/v1\/chargers$/.test(new URL(r.request().url()).pathname)) return r.fulfill({ json: { data: [] } }).catch(() => { /* gone */ });
    const { [other[0]]: _, ...rest } = h;
    return r.continue({ headers: rest }).catch(() => { /* gone */ });
  });
  await page.goto(`${OPS}/?role=operator&view=chargers`);
  await expect(page.getByText('GND-REAP-AIRPOR-01').first()).toBeVisible({ timeout: 20_000 });
  const org = page.getByRole('combobox', { name: 'Organisation' });
  await expect(org.locator('option')).toHaveCount(2);
  await org.selectOption({ label: 'Second Example Ltd. (synthetic)' });
  await expect(page.getByText(/Connecting to Tropos Core/)).toBeVisible();
  await expect(org).toHaveValue('ten_second_example');
  await expect(page.locator('main')).not.toContainText('GND-REAP');
  release();
  await expect(page.getByTestId('data-notice')).toBeVisible({ timeout: 20_000 });
  expect(asked).toBeGreaterThan(0);
  await expect(page.locator('main')).not.toContainText('GND-REAP-AIRPOR-01');
  await expect(org).toHaveValue('ten_second_example');
});

test('Operations: Core out of reach is said inside the page, with the sections still there', async ({ page }) => {
  await page.route(/\/api\/v1\/chargers$/, (r) => r.abort('connectionfailed'));
  await page.goto(`${OPS}/?role=operator`);
  await expect(page.getByRole('heading', { name: 'Tropos Core is unavailable' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('navigation').getByRole('link', { name: 'Sessions' })).toBeVisible();
  await page.unroute(/\/api\/v1\/chargers$/);
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByTestId('data-notice')).toContainText('Tropos Core', { timeout: 20_000 });
});

test('Operations: quick steps through every section end on the last one, and Back walks through them', async ({ page }) => {
  const errors: string[] = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${OPS}/?role=operator`);
  await expect(page.getByTestId('data-notice')).toBeVisible({ timeout: 20_000 });
  const links = page.locator('nav.ops-side a'), names = (await links.locator('span:first-child').allInnerTexts()).map((t) => t.trim());
  for (let i = 0; i < names.length; i++) await links.nth(i).click({ noWaitAfter: true });
  await expect(page.locator('nav.ops-side [aria-current="page"]')).toContainText(names.at(-1)!);
  await page.goBack(); await page.goBack();
  await expect(page.locator('nav.ops-side [aria-current="page"]')).toContainText(names.at(-3)!);
  expect(errors).toEqual([]);
});

test('Energy: another period keeps the page, and never shows the figures of the period before under the new one', async ({ page }) => {
  await page.goto(`${ENERGY}/${as('energy.manager')}#/site/esite_coral_resort/performance`);
  const tile = page.getByText(/^GENERATION \(30 D\)$/).locator('xpath=ancestor::div[2]');
  await expect(tile).toContainText(/\d+(\.\d+)? MWh/, { timeout: 20_000 });
  const before = (await tile.innerText()).match(/\d+(\.\d+)? MWh/)![0];
  await mark(page, 'nav[aria-label="Site sections"]');
  await page.evaluate(() => scrollTo(0, 120));
  const release = await hold(page, /\/v1\/energy\/sites\/esite_coral_resort\?.*month/);
  await page.getByRole('button', { name: '12 months' }).click();
  await expect(page.getByText('GENERATION (12 M)')).toBeVisible();
  await expect(page.getByRole('heading', { level: 1, name: /Coral Cove Resort/ })).toBeVisible();
  await expect(page.locator('nav[data-same]')).toBeVisible();
  await expect(page.locator('main')).not.toContainText(before);
  await expect(page.getByRole('group', { name: /generation and consumption/ })).toHaveCount(0); // no chart of the period before
  release();
  await expect(page.getByText('GENERATION (12 M)').locator('xpath=ancestor::div[2]')).toContainText(/MWh/, { timeout: 20_000 });
  expect(await scrolled(page)).toBeGreaterThan(0);
});

test('Energy: a facility opens at once under its name, without a figure, and the four parts stay beside it', async ({ page }) => {
  await page.goto(`${ENERGY}/${as('energy.manager')}#/`);
  await expect(page.getByRole('heading', { name: 'Needs attention' })).toBeVisible({ timeout: 20_000 });
  const release = await hold(page, /\/v1\/energy\/sites\/esite_/);
  await page.getByRole('link', { name: /Coral Cove Resort/ }).first().click();
  await expect(page.getByRole('heading', { level: 1, name: /Coral Cove Resort/ })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Site sections' }).getByRole('link')).toHaveCount(10);
  await expect(page.locator('.en-part')).not.toContainText(/\d/);
  release();
  await expect(page.locator('.en-part')).toContainText(/alarm/i, { timeout: 20_000 });
  const parts = page.getByRole('navigation', { name: 'Portfolio views' });
  await expect(parts.getByRole('link', { name: 'Assets' })).toHaveAttribute('aria-current', 'true');
  await parts.getByRole('link', { name: 'Edge & connectivity' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Edge & connectivity' })).toBeVisible();
});

test('Energy: each part of field work has an address', async ({ page }) => {
  await page.goto(`${ENERGY}/${as('service.manager')}#/field/delegations`);
  await expect(page.getByRole('tab', { name: 'Service delegations' })).toHaveAttribute('aria-selected', 'true', { timeout: 20_000 });
  await page.getByRole('tab', { name: 'Dispatch' }).click();
  await expect(page).toHaveURL(/#\/field$/);
  await page.goBack();
  await expect(page.getByRole('tab', { name: 'Service delegations' })).toHaveAttribute('aria-selected', 'true');
});

test('Energy: the tabs of field work stay where they are while the facilities load (C.11A)', async ({ page }) => {
  let release!: () => void; const held = new Promise<void>((ok) => { release = ok; });
  await page.route(/\/v1\/energy\/sites(\?.*)?$/, async (r) => { await held; await r.continue(); });
  await page.goto(`${ENERGY}/${as('service.manager')}#/field/delegations`);
  const tab = page.getByRole('tab', { name: 'Dispatch' }), top = async () => Math.round((await tab.boundingBox())!.y);
  await expect(tab).toBeVisible({ timeout: 20_000 }); await page.evaluate(() => document.fonts.ready); const before = await top(), answered = page.waitForResponse(/\/v1\/energy\/sites/);
  release(); await answered; await page.waitForTimeout(300); expect(await top()).toBe(before); // it was 39 px, and a click on its way was lost
});

test('Transition: what was opened for one country is closed for the next, and the chosen period can be shared', async ({ page }) => {
  await page.goto(`${TRANSITION}/${as('transition.fourcountries')}#/submissions/GD`);
  await page.getByRole('button', { name: 'History' }).first().click();
  await expect(page.getByText('Decision history')).toBeVisible({ timeout: 20_000 });
  await page.getByLabel('Country').selectOption('BB');
  await expect(page).toHaveTitle('Data submissions, Barbados · Tropos Transition');
  await expect(page.getByRole('button', { name: 'History' }).first()).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Decision history')).toHaveCount(0);
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'Country dashboard' }).click();
  await page.getByLabel('Period').selectOption('2024');
  await expect(page).toHaveURL(/#\/dashboard\/BB\?period=2024$/);
  await expect(page.getByText(/National energy dashboard · 2024/)).toBeVisible();
  await page.getByRole('navigation', { name: 'Sections' }).getByRole('link', { name: 'NDC tracker' }).click();
  await page.goBack();
  await expect(page.getByLabel('Period')).toHaveValue('2024', { timeout: 20_000 });
});

test('on a phone the row of sections shows the chosen one, and the page itself does not move sideways', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const seen = async (row: string) => page.locator(row).evaluate((el) => { const a = el.querySelector('[aria-current]')!.getBoundingClientRect(), r = el.getBoundingClientRect(); return a.left >= r.left - 1 && a.right <= r.right + 1 && document.documentElement.scrollWidth <= innerWidth + 1; });
  await page.goto(`${TRANSITION}/${as('transition.fourcountries')}#/regional`);
  await expect(page.getByRole('navigation', { name: 'Sections' })).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => seen('.tt-nav')).toBe(true);
  await page.goto(`${ENERGY}/${as('energy.manager')}#/edge`);
  await expect(page.getByRole('link', { name: 'Edge & connectivity' })).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => seen('.tp-sections__row')).toBe(true);
  await page.goto(`${OPS}/?role=admin&view=audit`);
  await expect(page.getByTestId('data-notice')).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => seen('.ops-side')).toBe(true);
});

test('a question stands in the page: Escape answers no, a reason that is too short is refused, and the focus returns', async ({ page }) => {
  await page.goto(`${OPS}/?role=admin&view=incidents`);
  const suspend = page.getByRole('button', { name: /^Suspend / }).first();
  await expect(suspend).toBeVisible({ timeout: 20_000 });
  let sent = 0; await page.route(/\/v1\/platform\/users\/[^/]+\/suspend$/, (r) => { sent += 1; return r.abort(); });
  await suspend.click();
  const ask = page.getByRole('dialog');
  await expect(ask.getByLabel('Reason')).toBeFocused();
  await ask.getByLabel('Reason').fill('short');
  await ask.getByRole('button', { name: 'Suspend account' }).click();
  await expect(ask.getByText('Write at least 10 characters.')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(ask).toBeHidden();
  await expect(suspend).toBeFocused();
  expect(sent).toBe(0);
});

for (const motion of ['reduce', 'no-preference'] as const) {
  test(`movement with "${motion}": ${motion === 'reduce' ? 'none' : 'short, and only of the new content'}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: motion });
    await page.goto(`${ENERGY}/${as('energy.manager')}#/`);
    await expect(page.getByRole('heading', { name: 'Needs attention' })).toBeVisible({ timeout: 20_000 });
    await page.evaluate(() => {
      const w = window as unknown as { moves: number[] }; w.moves = [];
      const own = Element.prototype.animate;
      Element.prototype.animate = function (k, o) { w.moves.push(typeof o === 'number' ? o : Number(o?.duration)); return own.call(this, k, o); };
    });
    await page.getByRole('link', { name: 'Maintenance', exact: true }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Maintenance' })).toBeVisible();
    const moves = await page.evaluate(() => (window as unknown as { moves: number[] }).moves);
    expect(moves).toEqual(motion === 'reduce' ? [] : [180]);
    const longest = await page.evaluate(() => { const s = getComputedStyle(document.querySelector('.tp-sections a')!); return Math.max(...s.transitionDuration.split(',').map(parseFloat)); });
    expect(longest).toBeLessThanOrEqual(motion === 'reduce' ? 0.001 : 0.26);
  });
}

// "Less motion" used to mean 0.01 ms for every element. That gives a transition to elements that have none: for one frame a chart had its
// new dates under its old bars (found in CI, where the test measured in that frame).
test('with "less motion" a change is there at once, in every application', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  for (const url of [`${OPS}/?role=operator`, `${ENERGY}/${as('energy.manager')}`, `${TRANSITION}/${as('transition.viewer')}`, `${FIELD}/${as('field.technician')}`]) {
    await page.goto(url);
    await expect(page.locator('main h1, main h2').first()).toBeVisible({ timeout: 20_000 });
    const width = await page.evaluate(() => {
      const e = document.createElement('div'); e.style.width = '10px'; document.body.append(e); e.getBoundingClientRect();
      e.style.width = '200px'; const now = e.getBoundingClientRect().width; e.remove(); return now;
    });
    expect(width, url).toBe(200);
  }
});
