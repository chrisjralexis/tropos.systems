// C.11D: the public demonstration (docs/115) as it will be served: static files with their headers and no API. It shows the real Energy application,
// says on every page what it is, answers every question from its recording, and refuses every change without claiming that something happened.
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { ADDRESS } from '../../apps/website/src/contact.mjs';
import { demoSecurity } from '../../tools/public-demo/headers.mjs';

const SAYS = 'Interactive demonstration — synthetic data. Not a live customer installation.';
const previews = ['field', 'edge', 'operations', 'driver', 'transition', 'intelligence'];
const sites = ['nutmeg_bay', 'old_mill', 'cinnamon_hill', 'fort_view', 'breadfruit_ridge'].map((x) => `esite_${x}`);
const tabs = ['overview', 'performance', 'resource', 'equipment', 'commissioning', 'maintenance', 'inspections', 'documents', 'reports', 'data'];
let server: ChildProcess, base = '';
test.beforeAll(async () => {
  if (!existsSync('public-demo/energy/index.html')) throw new Error('build it first: npm run build:public-demo (npm run e2e:prepare does)');
  server = spawn('node', ['tools/public-demo/serve.mjs', '0'], { stdio: ['ignore', 'pipe', 'inherit'] });
  base = await new Promise<string>((ok, no) => { server.stdout!.on('data', (d) => { const m = /http:\/\/127\.0\.0\.1:\d+/.exec(String(d)); if (m) ok(m[0]); }); server.on('exit', () => no(new Error('the preview server stopped'))); });
});
test.afterAll(() => { server.kill(); });

const problems: string[] = [];
test.beforeEach(({ page }) => {
  problems.length = 0;
  page.on('pageerror', (e) => problems.push(`error: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(`console: ${m.text()}`); });
  // No request leaves the site, and none asks for an API: there is none.
  page.on('request', (r) => { const u = new URL(r.url()); if (!['blob:', 'data:'].includes(u.protocol) && (u.origin !== base || /^\/(api|bff|v1)/.test(u.pathname) || r.method() !== 'GET')) problems.push(`request: ${r.method()} ${r.url()}`); });
});
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); expect(problems).toEqual([]); });
const unanswered = (page: Page) => page.evaluate(() => (window as unknown as { troposDemoUnanswered: string[] }).troposDemoUnanswered);
const fits = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
const settled = async (page: Page) => { await expect(page.locator('h1').first()).toBeVisible(); await expect(page.locator('.tp-skeleton, [aria-busy="true"]')).toHaveCount(0); };
const serious = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')).map((v) => `${v.id} ${v.nodes[0]?.html.slice(0, 120)}`);

test('every page of the Energy demonstration has its answers, and says what it is', async ({ page }) => {
  await page.goto(`${base}/energy/`); await settled(page);
  for (const hash of ['#/', '#/maintenance', ...sites.flatMap((s) => tabs.map((t) => `#/site/${s}/${t}`))]) {
    await page.goto(`${base}/energy/${hash}`); await settled(page);
    await expect(page.getByText(SAYS), hash).toBeVisible();
    await expect(page.locator('main'), hash).not.toContainText(/could not be|not included in the demonstration|Tropos Core/);
  }
  expect(await unanswered(page)).toEqual([]);
});

test('the filters and periods that a visitor can choose are answered too', async ({ page }) => {
  await page.goto(`${base}/energy/#/site/esite_nutmeg_bay/performance`); await settled(page);
  for (const [name, title] of [['48 h', 'Hourly'], ['12 months', 'Monthly'], ['Years', 'Annual'], ['30 days', 'Daily']]) { await page.getByRole('button', { name, exact: true }).click(); await expect(page.getByRole('heading', { name: `${title} generation and consumption` })).toBeVisible(); }
  await page.goto(`${base}/energy/#/maintenance`); await settled(page);
  const filters = page.getByRole('group', { name: 'Filter work' });
  for (const label of ['Status', 'Facility', 'Sort', 'Type', 'Due', 'Severity', 'Assigned', 'Organisation']) {
    const box = filters.locator('label', { hasText: new RegExp(`^${label}`) }).locator('select');
    for (const v of await box.locator('option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))) {
      await box.selectOption({ index: 0 }); // one facility offers only itself afterwards
      await box.selectOption(v); await expect(page.getByText(/\d+ matching/), `${label} ${v}`).toBeVisible();
    }
    await box.selectOption({ index: 0 });
  }
  await filters.locator('label', { hasText: /^Status/ }).locator('select').selectOption('done'); await expect(page.getByText('1 matching')).toBeVisible();
  expect(await unanswered(page)).toEqual([]);
});

test('the three journeys lead through their steps, also with the keyboard, and survive a reload', async ({ page }) => {
  await page.goto(`${base}/`);
  for (const [name, steps] of [['My facilities at a glance', 6], ['From low output to recovery', 6], ['The monthly report', 3]] as const) {
    await page.goto(`${base}/`); await page.getByRole('link', { name, exact: true }).click(); await settled(page);
    const guide = page.getByRole('region', { name: `Guided journey: ${name}` });
    for (let i = 1; i < steps; i++) { await expect(guide).toContainText(`step ${i} of ${steps}`); await guide.getByRole('button', { name: 'Next' }).focus(); await page.keyboard.press('Enter'); await settled(page); }
    await expect(guide).toContainText(`step ${steps} of ${steps}`);
    await page.reload(); await settled(page); await expect(guide).toContainText(`step ${steps} of ${steps}`);
    await guide.getByRole('button', { name: 'Finish' }).click(); await expect(guide).toHaveCount(0);
    // The end offers a way to REAP, outside of the application, and nothing of the demonstration goes with it (C.11F).
    const end = page.getByRole('region', { name: 'End of the journey' });
    await expect(end.getByRole('link', { name: 'Discuss your installation' })).toHaveAttribute('href', 'mailto:enquiries@tropos.systems?subject=Tropos%20Energy%20%7C%20Solar%20Asset%20Performance');
    await expect(end.getByRole('link', { name: 'Express interest in a pilot' })).toHaveAttribute('href', /^mailto:pilots@tropos\.systems\?subject=Tropos%20Energy%20%7C%20Pilot%20Expression%20of%20Interest&body=/);
    for (const href of await end.locator('a[href^="mailto:"]').evaluateAll((l) => l.map((a) => decodeURIComponent((a as HTMLAnchorElement).href)))) expect(href).not.toMatch(/Old Mill|Nutmeg|Cinnamon|Spice|TRP-|invented/i);
    await page.reload(); await settled(page); await expect(end).toBeVisible();
    await end.getByRole('button', { name: 'Restart this journey' }).click(); await expect(guide).toContainText(`step 1 of ${steps}`);
    await guide.getByRole('button', { name: 'Exit the guide' }).click(); await expect(guide).toHaveCount(0); await expect(end).toHaveCount(0);
  }
  expect(await unanswered(page)).toEqual([]);
});

test('somebody at a keyboard keeps their place in the guide: the page that a step opens does not take the focus (Stage 5)', async ({ page }) => {
  await page.goto(`${base}/energy/?journey=owner`); await settled(page);
  const guide = page.getByRole('region', { name: /^Guided journey/ }), next = guide.getByRole('button', { name: 'Next' }), previous = guide.getByRole('button', { name: 'Previous' });
  // Each heading is that of the page which the step opens. When it stands there, the application has taken the focus, and the guide has it back.
  const opens = async (step: number, heading: string) => { await expect(guide).toContainText(`step ${step} of 6`); await expect(page.locator('main h1').first()).toContainText(heading); await settled(page); };
  await next.focus();
  for (const [step, heading] of [[2, 'Nutmeg Bay Hotel'], [3, 'Nutmeg Bay Hotel'], [4, 'Cinnamon Hill Market'], [5, 'Fort View Offices'], [6, 'Breadfruit Ridge']] as const) { await page.keyboard.press('Enter'); await opens(step, heading); if (step < 6) await expect(next).toBeFocused(); }
  await expect(guide.getByRole('button', { name: 'Finish' })).toBeFocused();
  await previous.focus(); for (const [step, heading] of [[5, 'Fort View Offices'], [4, 'Cinnamon Hill Market'], [3, 'Nutmeg Bay Hotel'], [2, 'Nutmeg Bay Hotel']] as const) { await page.keyboard.press('Enter'); await opens(step, heading); await expect(previous).toBeFocused(); }
  await page.keyboard.press('Enter'); await opens(1, 'Portfolio'); await expect(next).toBeFocused(); // there is nothing before the first step
  // The end takes the focus as a whole: one more Enter opens no mail program.
  for (let i = 1; i < 6; i++) { await page.keyboard.press('Enter'); await expect(guide).toContainText(`step ${i + 1} of 6`); await settled(page); }
  await page.keyboard.press('Enter'); await expect(page.getByRole('region', { name: 'End of the journey' })).toBeFocused();
  await page.getByRole('button', { name: 'Explore without a guide' }).focus(); await page.keyboard.press('Enter'); await expect(page.getByRole('button', { name: 'Guided journeys' })).toBeFocused();
  // A link of the application itself still gives the focus to the heading of its page.
  await page.goto(`${base}/energy/#/`); await settled(page); await page.getByRole('link', { name: 'Cinnamon Hill Market' }).first().focus(); await page.keyboard.press('Enter');
  await expect(page.locator('main h1').first()).toContainText('Cinnamon Hill Market'); await expect(page.locator('main h1').first()).toBeFocused();
  expect(await unanswered(page)).toEqual([]);
});

test('the guide marks the part it speaks of, keeps it in view on a large screen, and leaves the page as it was (C.11F)', async ({ page }) => {
  for (const [width, height] of [[1280, 860], [390, 844]] as const) {
    await page.setViewportSize({ width, height }); await page.goto('about:blank'); await page.goto(`${base}/energy/?journey=fault`); await settled(page);
    const guide = page.getByRole('region', { name: /^Guided journey/ }), marked = page.locator('[data-demo-look]');
    for (const [facility, heading] of [['Old Mill Cold Store', 'Daily generation and consumption'], ['Old Mill Cold Store', 'Output check'], ['Old Mill Cold Store', 'Work orders'], ['Old Mill Cold Store', 'Visits by technicians'], ['Old Mill Cold Store', 'Output check'], ['Old Mill Cold Store', 'Engineering reports']] as const) {
      await expect(page.getByRole('heading', { level: 1, name: facility })).toBeVisible(); // one story, one facility
      await expect(marked).toHaveCount(1); await expect(marked.locator('h2, h3').first()).toContainText(heading);
      if (width < 1000) await guide.getByRole('button', { name: 'Show the marked section' }).click();
      await expect.poll(() => marked.evaluate((e) => { const r = e.getBoundingClientRect(), over = innerWidth >= 1024 ? document.getElementById('notice')!.getBoundingClientRect().bottom : 0; return r.top >= over - 1 && r.top < innerHeight - 60; }), { message: `${heading} at ${width} px` }).toBe(true);
      expect(await fits(page)).toBe(true); await guide.getByRole('button', { name: /^(Next|Finish)$/ }).click();
    }
    await expect(marked).toHaveCount(0);
    // A step that speaks of no part marks nothing.
    await page.goto('about:blank'); await page.goto(`${base}/energy/?journey=owner`); await settled(page);
    for (let i = 1; i < 6; i++) await guide.getByRole('button', { name: 'Next' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Breadfruit Ridge' })).toBeVisible(); await expect(marked).toHaveCount(0);
  }
});

test('the repair journey shows what Tropos calculated: the finding, its limits, the work and the recovery apart (Stage 5)', async ({ page }) => {
  await page.goto(`${base}/energy/#/site/esite_old_mill/performance`); await settled(page);
  const card = page.locator('#output-check'), job = card.getByRole('listitem').filter({ hasText: 'Inverter 2 stopped' }).first();
  await expect(job).toContainText('From 6 Nov 2026 to 12 Nov 2026 the performance ratio was 0.63'); await expect(job).toContainText('Tropos marks a facility below 0.75');
  await expect(job).toContainText('Closing an order says nothing about the output.'); await expect(job).toContainText('A supervisor checked the record on 20 Nov 2026; that is no professional approval.');
  await expect(job).toContainText('From 21 Nov 2026 to 27 Nov 2026 the performance ratio was 0.80'); await expect(job).toContainText('This does not show that the work was the cause.');
  await expect(card).toContainText('The cause. The readings show how much was generated, not why.');
  await expect(job.getByText('Output since', { exact: true })).toBeVisible(); // the guide sends the visitor to this line for the recovery (Stage 6A)
  await job.getByRole('button', { name: 'Has the output recovered since the work?' }).click(); await expect(job.getByText(/The work order was closed on 20 Nov 2026/)).toHaveCount(2);
  // The job that is still open: nothing is claimed for it, and the visitor cannot order another.
  await page.goto(`${base}/energy/#/site/esite_cinnamon_hill/performance`); await settled(page);
  await expect(card.getByText('Below the mark', { exact: true })).toBeVisible(); await expect(card.getByText('It is not known whether the output has recovered: the work order is not closed.')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Order a check on site' })).toHaveCount(0);
  expect(await unanswered(page)).toEqual([]); expect(await fits(page)).toBe(true);
});

test('the report opens as it was issued, and nothing can be changed or pretended', async ({ page, context }) => {
  await page.goto(`${base}/energy/#/site/esite_old_mill/reports`); await settled(page);
  await page.getByText(/^TRP-PERF-/).first().click();
  const [report] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'View issued document' }).click()]);
  await expect(report.locator('body')).toContainText('Old Mill Cold Store'); await expect(report.locator('body')).toContainText(/synthetic/i); await report.close();
  // It was accepted when the demonstration was made: said once, and not asked again (C.11E).
  await expect(page.getByText(/^You accepted revision 1 on 4 Dec 2026/)).toBeVisible(); await expect(page.getByRole('button', { name: /^(Accept revision|Dispute)/ })).toHaveCount(0);
  await expect(page.getByText(/simulated readings up to date/)).toBeVisible(); await expect(page.locator('main')).not.toContainText(/telemetry live/);
  await page.goto(`${base}/energy/#/site/esite_nutmeg_bay/performance`); await settled(page);
  await page.getByRole('button', { name: 'How did this site perform over the last 30 days?' }).click(); await expect(page.getByRole('heading', { name: /What the figures say/ })).toBeVisible();
  await page.getByLabel('Your question').fill('Switch the inverter off'); await page.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(page.getByText('This demonstration answers the suggested questions only. Nothing was sent.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Sign out|Download my data/ })).toHaveCount(0);
});

test('back, forward, reload and an unknown address leave a page that says where one is (C.11E)', async ({ page }) => {
  await page.goto(`${base}/energy/#/`); await settled(page);
  await page.getByRole('link', { name: 'Cinnamon Hill Market' }).first().click(); await expect(page.getByRole('heading', { name: 'Cinnamon Hill Market' })).toBeVisible();
  await page.getByRole('link', { name: 'Reports', exact: true }).click(); await expect(page).toHaveURL(/cinnamon_hill\/reports$/);
  await page.goBack(); await expect(page).toHaveURL(/cinnamon_hill/); await page.goBack(); await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
  await page.goForward(); await expect(page.getByRole('heading', { name: 'Cinnamon Hill Market' })).toBeVisible(); await page.reload(); await expect(page.getByRole('heading', { name: 'Cinnamon Hill Market' })).toBeVisible();
  await page.goto(`${base}/energy/#/site/esite_unknown/overview`); await expect(page.getByText('This part is not included in the demonstration.').first()).toBeVisible(); await expect(page.getByRole('link', { name: 'Assets' })).toBeVisible();
  await page.goto(`${base}/energy/#/nothing/here`); await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
});

test('addresses and requests made by hand find nothing', async ({ page, request }) => {
  await page.goto(`${base}/energy/?as=energy.manager@example.invalid#/`); await settled(page);
  await expect(page.locator('header').first()).toContainText('Facility owner (invented)');
  const ask = (path: string, init?: RequestInit) => page.evaluate(async ([p, i]) => { const r = await fetch(p as string, i as RequestInit); return [r.status, ((await r.json()) as { error?: { code: string } }).error?.code]; }, [path, init] as const);
  for (const p of ['/api/v1/admin/users', '/api/v1/energy/sites/esite_other', '/api/v1/organisation/export', '/api/v1/me/export']) expect(await ask(p), p).toEqual([422, 'demonstration']);
  for (const p of ['/api/v1/auth/dev-login', '/api/v1/work-orders', '/bff/refresh']) expect(await ask(p, { method: 'POST', body: '{}' }), p).toEqual([422, 'demonstration']);
  expect(await page.evaluate(() => fetch('/version.json').then(() => 'sent', (e) => (e as Error).message))).toBe('The demonstration sends nothing.');
  await page.goto(`${base}/energy/#/privacy`); await expect(page.getByText(/not included in the demonstration/).first()).toBeVisible();
  // The host itself: no API, no notes for the host, no files that were not meant to be there.
  for (const p of ['/api/v1/me', '/v1/meta', '/_headers', '/energy/demo/recorded/answers.json', '/energy/assets/none.js', '/.git/config', '/start.html']) expect((await request.get(base + p)).status(), p).toBe(404);
});

test('headers: its own policy, long caching only for files that exist', async ({ request }) => {
  const r = await request.get(`${base}/energy/`), csp = r.headers()['content-security-policy']!;
  expect(csp).toContain("default-src 'none'"); expect(csp).toContain("connect-src 'self'"); expect(csp).toContain("frame-ancestors 'none'"); expect(csp).not.toMatch(/script-src[^;]*unsafe/);
  expect(r.headers()['cache-control']).toContain('max-age=300'); expect(r.headers()['set-cookie']).toBeUndefined();
  const js = /src="\.\/(assets\/[^"]+\.js)"/.exec(await r.text())![1];
  expect((await request.get(`${base}/energy/${js}`)).headers()['cache-control']).toContain('immutable');
  expect((await request.get(`${base}/energy/assets/none.js`)).headers()['cache-control']).toBe('no-cache');
});

for (const width of [320, 390, 768, 1024, 1440, 1920]) {
  test(`${width} px: Experience Centre and demonstration fit and have no serious accessibility violation`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    for (const p of ['/', ...previews.map((x) => `/${x}/`)]) {
      await page.goto(base + p); await expect(page.locator('h1')).toHaveCount(1); await expect(page.getByText(p === '/' ? SAYS : SAYS.replace('Interactive demonstration', 'Guided preview'))).toBeVisible();
      expect(await fits(page), p).toBe(true); expect(await serious(page), p).toEqual([]);
    }
    for (const p of ['', '?journey=fault', '#/maintenance', '#/site/esite_cinnamon_hill/overview', '#/site/esite_fort_view/performance', '#/site/esite_old_mill/reports']) {
      await page.goto('about:blank'); await page.goto(`${base}/energy/${p}`); await settled(page);
      expect(await fits(page), p).toBe(true); expect(await serious(page), p).toEqual([]);
    }
  });
}

test('every link of the Experience Centre leads somewhere', async ({ request }) => {
  const seen = new Set<string>();
  for (const p of ['/', ...previews.map((x) => `/${x}/`), '/no/such/page']) {
    const r = await request.get(base + p); expect(r.status(), p).toBe(p === '/no/such/page' ? 404 : 200);
    for (const [, h] of (await r.text()).matchAll(/ (?:href|src)="([^"]+)"/g) as Iterable<[string, string]>) {
      const u = new URL(h, base + p); if (h.startsWith('#')) continue; if (u.protocol === 'mailto:') { expect(Object.values(ADDRESS)).toContain(u.pathname); expect(u.searchParams.get('subject')).toMatch(/^Tropos \w+ \| /); continue; } if (u.origin === base) seen.add(u.origin + u.pathname); else expect(u.origin).toBe('https://tropos.systems');
    }
  }
  for (const u of seen) expect((await request.get(u)).status(), u).toBe(200);
});

test('as published: scripts run from the folder of the application only, so nothing that a host adds runs', async ({ page }) => {
  const host = 'https://demo.example.invalid', type: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
  let asked = 0;
  await page.route(`${host}/**`, async (route) => {
    const p = new URL(route.request().url()).pathname, f = path.join('public-demo', p.endsWith('/') ? `${p}index.html` : p);
    if (p.startsWith('/.netlify/')) { asked++; return route.fulfill({ contentType: 'text/javascript', body: 'window.added = true' }); }
    const body = readFileSync(f), html = f.endsWith('.html');
    return route.fulfill({ headers: demoSecurity([host]), contentType: type[path.extname(f)] ?? 'application/octet-stream', body: html ? body.toString().replace('</body>', '<script src="/.netlify/scripts/hud"></script></body>') : body });
  });
  await page.goto(`${host}/energy/`); await settled(page);
  await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { added?: boolean }).added)).toBeUndefined(); expect(asked).toBe(0);
  expect(problems.some((x) => /netlify.*violates.*script-src|script-src.*netlify/is.test(x))).toBe(true);
  problems.length = 0; // the refusal, and the address of this test
});

test('Experience Centre: a card opens as a whole, previews lead on and back, pictures enlarge (C.11F)', async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  for (const [list, n] of [['.journeys > li', 5], ['.cards > li', 7]] as const) for (let i = 0; i < n; i++) {
    await page.goto(`${base}/`); const card = page.locator(list).nth(i); expect(await page.locator(list).count()).toBe(n); await card.scrollIntoViewIfNeeded();
    const to = new URL(await card.locator('a').evaluate((a) => (a as HTMLAnchorElement).href)).pathname, b = (await card.boundingBox())!; await page.mouse.click(b.x + b.width - 14, b.y + 14); await expect.poll(() => new URL(page.url()).pathname).toBe(to);
  }
  await page.goto(`${base}/field/`);
  await page.getByRole('link', { name: 'Waiting to synchronise' }).click(); await expect(page.getByRole('heading', { name: 'Waiting to synchronise' })).toBeInViewport();
  await page.getByRole('button', { name: /Enlarge image/ }).first().click(); await expect(page.locator('#view-field')).toBeVisible(); await page.keyboard.press('Escape'); await expect(page.locator('#view-field')).toBeHidden();
  for (const next of previews.slice(1)) { await page.locator('.pager li').last().getByRole('link').click(); await expect(page).toHaveURL(`${base}/${next}/`); }
  await page.getByRole('link', { name: 'Return to the Experience Centre' }).click(); await expect(page).toHaveURL(`${base}/`);
});

test('Experience Centre: larger text does not push the page sideways on a phone (C.11G)', async ({ page }) => {
  for (const width of [360, 390]) for (const p of ['/', '/operations/']) { await page.setViewportSize({ width, height: 800 }); await page.goto(base + p); await page.evaluate(() => { document.documentElement.style.fontSize = '150%'; }); expect(await page.evaluate(() => document.documentElement.scrollWidth), `${p} ${width}`).toBeLessThanOrEqual(width); }
});
