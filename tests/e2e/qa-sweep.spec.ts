// Phase 6.6: exploratory sweep of every screen in the four user-facing applications (plus the Experience Centre),
// at phone (390 px) and desktop (1440 px) width. For each screen it records:
//   - uncaught page errors and console errors;
//   - failed API requests (HTTP status >= 400 or network failure);
//   - horizontal overflow of the page (content wider than the viewport);
//   - content cut off at the right edge by a clipping container, which the page width does not show (C.10.1);
//   - whether a heading is visible (the screen rendered something);
//   - text smaller than 11 px, the smallest type role of the design system (web applications; C.10.1);
//   - axe-core WCAG 2.0/2.1/2.2 A and AA rules, at the widest width run (Chromium: at every width). Serious and critical
//     violations are findings; moderate and minor ones are kept in the report. Automated checks are not WCAG
//     conformance on their own (docs/qa/ux-audit.md lists the manual checks).
// The screen list is derived from the code (Operations navFor, Energy SITE_TABS, Transition sections, Driver tabs) and
// is the source of docs/qa/screen-coverage.md. Findings fail the test, so the sweep doubles as a regression gate.
// Set QA_SWEEP_OUT=/path/report.json to keep a machine-readable report (outside the repository).
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import { writeFileSync } from 'node:fs';
import { navFor } from '../../apps/operations/src/model/screens';

const OPS = 'http://127.0.0.1:3000';
const ENERGY = 'http://127.0.0.1:5174';
const TRANSITION = 'http://127.0.0.1:5176';
const DRIVER = 'http://127.0.0.1:8081/';
const FIELD = 'http://127.0.0.1:5177';
// Default: phone and desktop. The full responsive set (320 375 390 430 768 1024 1440 1920) is run with
// QA_SWEEP_WIDTHS=320,375,390,430,768,1024,1440,1920 (docs/qa/ux-audit.md).
const WIDTHS = (process.env.QA_SWEEP_WIDTHS ?? '390,1440').split(',').map(Number);

interface Finding { app: string; screen: string; width: number; kind: 'page-error' | 'console-error' | 'http' | 'overflow' | 'cut-off' | 'no-heading' | 'small-text' | 'target' | 'axe'; detail: string }
const axeMinor: { app: string; screen: string; rule: string; impact: string; nodes: number }[] = [];
const findings: Finding[] = [];
const visited: { app: string; screen: string; width: number }[] = [];

// Responses that are part of the design (an authenticated probe answering 401 before sign-in, optional endpoints a
// role may not use) are listed here with the reason; anything else is a finding.
const EXPECTED_HTTP = [
  { re: /\/bff\/(session|refresh)/, why: 'session probe before sign-in' },
  { re: /\/v1\/me$/, status: 401, why: 'session probe before sign-in' },
];

// C.9V VG-02: in-flight requests per page, for the navigation-failure diagnosis (CI-C9R-01). Diagnostic only.
const inflight = new WeakMap<Page, Map<object, { url: string; type: string; at: number }>>();
function trackRequests(page: Page) {
  const m = new Map<object, { url: string; type: string; at: number }>();
  inflight.set(page, m);
  page.on('request', (r) => m.set(r, { url: r.url().replace(/^https?:\/\/[^/]+/, ''), type: r.resourceType(), at: Date.now() }));
  page.on('requestfinished', (r) => m.delete(r));
  page.on('requestfailed', (r) => m.delete(r));
}
function pendingRequests(page: Page) {
  const now = Date.now();
  const list = [...(inflight.get(page)?.values() ?? [])].map((x) => `${x.type} ${x.url} (${Math.round((now - x.at) / 1000)} s)`);
  return list.length ? `pending requests: ${list.join(', ')}` : 'no request pending (the browser never sent or never committed the navigation)';
}

// C.9.6.1: a navigation that is never answered fails within a minute and says so, instead of consuming the test's
// ten-minute budget (Firefox CI, B42; first seen in Transition, then in Operations on 21 December 2026). The failure says
// whether the page had begun to load and names every request still pending. It is not retried here.
async function open(page: Page, url: string, what: string) {
  await page.goto(url, { timeout: 60_000 })
    .catch((e) => { throw new Error(`${what} did not answer the navigation within 60 s (page now at ${page.url()}): ${(e as Error).message.split('\n')[0]}; ${pendingRequests(page)}`); });
}

function watch(page: Page, app: string, screen: () => string, width: number) {
  trackRequests(page);
  page.on('pageerror', (e) => findings.push({ app, screen: screen(), width, kind: 'page-error', detail: e.message.slice(0, 200) }));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const t = m.text();
    if (/Failed to load resource: the server responded with a status of (401|404)/.test(t)) return; // reported via the response listener
    findings.push({ app, screen: screen(), width, kind: 'console-error', detail: t.slice(0, 200) });
  });
  page.on('response', (r) => {
    if (r.status() < 400) return;
    const url = r.url();
    if (EXPECTED_HTTP.some((x) => x.re.test(url) && (!x.status || x.status === r.status()))) return;
    findings.push({ app, screen: screen(), width, kind: 'http', detail: `${r.status()} ${r.request().method()} ${url.replace(/^https?:\/\/[^/]+/, '')}` });
  });
  page.on('requestfailed', (r) => { if (!/favicon|tile|openstreetmap|fonts\./.test(r.url())) findings.push({ app, screen: screen(), width, kind: 'http', detail: `failed ${r.url().replace(/^https?:\/\/[^/]+/, '')}: ${r.failure()?.errorText}` }); });
}

async function inspect(page: Page, app: string, screen: string, width: number) {
  visited.push({ app, screen, width });
  await page.waitForTimeout(400);
  const o = await page.evaluate((app) => {
    const w = window.innerWidth;
    // Name the outermost element that sticks out while its parent still fits, so the cause can be fixed without
    // reproducing the engine locally (Phase 6.6: needed for a WebKit-only overflow).
    let culprit = '';
    for (const e of Array.from(document.querySelectorAll('body *'))) {
      const r = e.getBoundingClientRect(); const pr = e.parentElement?.getBoundingClientRect();
      if (r.right > w + 1 && pr && pr.right <= w + 1) {
        const id = e.getAttribute('data-testid') || e.id || (typeof e.className === 'string' ? e.className.split(' ')[0] : '');
        culprit = `${e.tagName.toLowerCase()}${id ? '.' + id : ''} (${Math.round(r.width)}px, "${(e.textContent || '').trim().slice(0, 40)}", style="${(e.getAttribute('style') || '').slice(0, 80)}")`;
        break;
      }
    }
    // Content can overflow a box that itself fits (a long unbroken word): report the innermost such box.
    if (!culprit) {
      for (const e of Array.from(document.querySelectorAll('body *')).reverse()) {
        const el = e as HTMLElement;
        if (el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible' && el.getBoundingClientRect().width > 0) {
          culprit = `${el.tagName.toLowerCase()} content overflows its box (${el.clientWidth}px box, ${el.scrollWidth}px content, "${(el.textContent || '').trim().slice(0, 60)}")`;
          break;
        }
      }
    }
    const small = new Set<string>();
    for (const e of Array.from(document.querySelectorAll('body *'))) {
      if (!Array.from(e.childNodes).some((n) => n.nodeType === 3 && n.textContent!.trim()) || e.closest('svg,[aria-hidden="true"]') || !e.getBoundingClientRect().width) continue;
      const px = parseFloat(getComputedStyle(e).fontSize);
      if (px < 11) small.add(`${px}px "${e.textContent!.trim().slice(0, 30)}"`);
    }
    // Cut off: past the right edge, and not inside a region of its own that scrolls sideways (a table). When the whole
    // screen's container (the one with the heading) is what scrolls or clips, the content is cut off for the reader.
    const cut: string[] = [];
    for (const e of Array.from(document.querySelectorAll('body *'))) {
      const r = e.getBoundingClientRect(); const pr = e.parentElement?.getBoundingClientRect();
      if (r.right <= w + 1 || r.left >= w || !r.height || !pr || pr.right > w + 1 || e.closest('svg,[aria-hidden="true"]') || !(e.textContent || '').trim()) continue;
      let scrolls = false;
      for (let a = e.parentElement; a; a = a.parentElement) if (/auto|scroll/.test(getComputedStyle(a).overflowX) && !a.matches('main') && !a.querySelector('h1')) { scrolls = true; break; }
      if (!scrolls) cut.push(`${e.tagName.toLowerCase()} ends at ${Math.round(r.right)}px "${(e.textContent || '').trim().slice(0, 40)}"`);
    }
    // Touch targets (C.10.3C): every control of the phone app is at least 44 px high and wide. Map pins and third-party
    // map controls are drawn by the map library and have the list as their equal.
    const targets: string[] = [];
    if (app === 'driver') for (const e of Array.from(document.querySelectorAll('[tabindex="0"],button,a[href],input,textarea,[role="button"],[role="switch"],[role="radio"],[role="link"]'))) {
      const r = e.getBoundingClientRect();
      if (!r.width || !r.height || e.closest('.leaflet-container')) continue;
      if (r.height < 43.5 || r.width < 43.5) targets.push(`${Math.round(r.width)} × ${Math.round(r.height)} px "${(e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 30)}"`);
    }
    return { sw: document.documentElement.scrollWidth, w, culprit, small: [...small].slice(0, 5), cut: cut.slice(0, 5), targets: targets.slice(0, 5) };
  }, app);
  if (o.sw > o.w + 1) findings.push({ app, screen, width, kind: 'overflow', detail: `content ${o.sw}px wide in a ${o.w}px viewport; widest: ${o.culprit}` });
  else if (o.cut.length) findings.push({ app, screen, width, kind: 'cut-off', detail: `${o.cut.join(', ')} in a ${o.w}px viewport` });
  if (o.targets.length) findings.push({ app, screen, width, kind: 'target', detail: o.targets.join(', ') });
  if (o.small.length) findings.push({ app, screen, width, kind: 'small-text', detail: o.small.join(', ') });
  if (!(await page.locator('h1, h2, [role="heading"]').first().isVisible().catch(() => false))) findings.push({ app, screen, width, kind: 'no-heading', detail: 'no visible heading' });
  // Chromium also checks phone width: some defects exist only there (a table that scrolls only on a narrow screen).
  if (width === Math.max(...WIDTHS) || test.info().project.name === 'chromium') {
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    for (const v of r.violations) {
      if (v.impact === 'serious' || v.impact === 'critical') findings.push({ app, screen, width, kind: 'axe', detail: `${v.id} (${v.impact}) ×${v.nodes.length}: ${v.nodes[0]?.target.join(' ')}`.slice(0, 220) });
      else axeMinor.push({ app, screen, rule: v.id, impact: String(v.impact), nodes: v.nodes.length });
    }
  }
}

test.describe.configure({ mode: 'serial' });
test.setTimeout(600_000);

for (const width of WIDTHS) {
  test(`QA sweep: Operations, every role and screen at ${width}px`, async ({ page }) => {
    let cur = '';
    watch(page, 'operations', () => cur, width);
    await page.setViewportSize({ width, height: 900 });
    for (const role of ['operator', 'fleet', 'orgrole', 'ministry', 'host', 'admin', 'driver', 'energy']) {
      for (const [view] of navFor(role)) {
        cur = `${role}/${view}`;
        await open(page, `${OPS}/?role=${role}&view=${view}`, `Operations (${cur})`);
        await expect(page.getByTestId('data-notice')).toContainText(/Tropos Core|Sandbox/, { timeout: 20_000 }).catch(() => {});
        await inspect(page, 'operations', cur, width);
      }
    }
    cur = 'experience-centre';
    await open(page, `${OPS}/start.html`, 'Experience Centre');
    await inspect(page, 'experience-centre', cur, width);
  });

  test(`QA sweep: Energy, portfolio and every site section at ${width}px`, async ({ page }) => {
    let cur = 'sign-in';
    watch(page, 'energy', () => cur, width);
    await page.setViewportSize({ width, height: 900 });
    await open(page, `${ENERGY}/?as=energy.manager%40example.invalid`, 'Energy');
    await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible({ timeout: 20_000 });
    cur = 'portfolio'; await inspect(page, 'energy', cur, width);
    // C.10.1: the portfolio's other views were never visited (a phone overflow there went unnoticed).
    for (const view of ['maintenance', 'field', 'edge']) {
      cur = view;
      await page.evaluate((h) => { location.hash = h; }, `#/${view}`);
      await page.waitForTimeout(500);
      await inspect(page, 'energy', cur, width);
    }
    for (const site of ['esite_coral_resort', 'esite_harbour_cold', 'esite_reap_200kwac']) {
      for (const tab of ['overview', 'performance', 'resource', 'equipment', 'commissioning', 'maintenance', 'inspections', 'documents', 'reports', 'data']) {
        cur = `${site}/${tab}`;
        await page.evaluate((h) => { location.hash = h; }, `#/site/${site}/${tab}`);
        await page.waitForTimeout(300);
        await inspect(page, 'energy', cur, width);
      }
    }
  });

  // C.10.1: Tropos Field has its own journeys (field*.spec.ts); here only what every width must satisfy.
  test(`QA sweep: Field, sign-in, visits and sync at ${width}px`, async ({ page }) => {
    let cur = 'sign-in';
    watch(page, 'field', () => cur, width);
    await page.setViewportSize({ width, height: 844 });
    await open(page, FIELD, 'Field');
    await expect(page.getByRole('heading', { name: 'Sign in to Tropos Field' })).toBeVisible({ timeout: 20_000 });
    await inspect(page, 'field', cur, width);
    cur = 'visits';
    await open(page, `${FIELD}/?as=field.technician%40example.invalid`, 'Field (visits)');
    await expect(page.getByRole('heading', { name: 'My visits' })).toBeVisible({ timeout: 20_000 });
    await inspect(page, 'field', cur, width);
    cur = 'sync';
    await page.evaluate(() => { location.hash = '#/sync'; });
    await inspect(page, 'field', cur, width);
  });

  test(`QA sweep: Transition, every section at ${width}px`, async ({ page }) => {
    let cur = 'sign-in';
    watch(page, 'transition', () => cur, width);
    await page.setViewportSize({ width, height: 900 });
    for (const [as, sections] of [
      ['transition.viewer', ['dashboard/GD', 'public/GD', 'analytics/GD', 'quality/GD', 'register/GD', 'ndc/GD', 'submissions/GD', 'methodology/GD', 'reports/GD']],
      ['transition.reviewer', ['review/GD']],
      // C.4.5: the contributor's submission workspace and the publisher's approval queue (different controls per role).
      ['transition.contributor', ['submissions/GD']],
      ['transition.publisher', ['review/GD', 'methodology/GD']],
      ['transition.regional', ['regional']],
      // C.10.3C: the four-country viewer; a dashboard with missing data (JM), one without vehicles (LC), and comparisons.
      ['transition.fourcountries', ['dashboard/BB', 'dashboard/LC', 'dashboard/JM', 'regional', 'regional?c=BB,JM&p=2023']],
    ] as const) {
      await open(page, `${TRANSITION}/?as=${as}%40example.invalid#/${sections[0]}`, `Transition (${as})`);
      await page.waitForTimeout(800);
      for (const s of sections) {
        cur = `${as}:${s}`;
        await page.evaluate((h) => { location.hash = h; }, `#/${s}`);
        await page.waitForTimeout(500);
        await inspect(page, 'transition', cur, width);
      }
    }
  });

  test(`QA sweep: Driver, main screens at ${width}px`, async ({ page }) => {
    let cur = 'sign-in';
    watch(page, 'driver', () => cur, width);
    await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
    await open(page, DRIVER, 'Driver');
    await page.getByText('Sign in', { exact: true }).click();
    await page.getByText(/^Continue/).click();
    await expect(page.getByText('SANDBOX', { exact: true })).toBeVisible({ timeout: 20_000 });
    for (const [name, open] of [
      ['home', 'Home'], ['map', 'Map'], ['history', 'History'], ['account', 'Account'],
      ['garage', 'Garage'], ['account-2', 'Account'], ['wallet', 'Wallet & payment'], ['account-3', 'Account'], ['privacy', 'Privacy & data'],
      // Phase C.3: the remaining Account entries (deferred features included: they must still render cleanly).
      ['account-4', 'Account'], ['home-charging', 'Home charging'], ['account-5', 'Account'], ['rewards', 'Refer & earn'],
      ['account-6', 'Account'], ['notifications', 'Notifications'],
      // C.10.3C: the screens behind them, which no sweep had opened.
      ['account-7', 'Account'], ['reports', 'Your reports'], ['account-8', 'Account'], ['garage-2', 'Garage'], ['my-ev', 'Open my EV'], ['permissions', 'Vehicle permissions'],
      ['account-9', 'Account'], ['garage-3', 'Garage'], ['my-ev-2', 'Open my EV'], ['analytics', 'Driving and charging analytics'], ['map-2', 'Map'], ['station', 'REAP Charge · True Blue'],
      // Last: the report form has no tab bar.
      ['account-10', 'Account'], ['report-problem', 'Report a charger problem'],
    ] as const) {
      cur = name;
      const t = page.getByText(open, { exact: true }).last();
      if (await t.isVisible().catch(() => false)) await t.click();
      else findings.push({ app: 'driver', screen: name, width, kind: 'no-heading', detail: `navigation entry "${open}" not found` });
      await page.waitForTimeout(500);
      await inspect(page, 'driver', cur, width);
    }
  });
}

test.afterAll(() => {
  if (process.env.QA_SWEEP_OUT) writeFileSync(process.env.QA_SWEEP_OUT, JSON.stringify({ visited, findings, axeMinor }, null, 2));
  // Summary in the test log (synthetic data only; no secrets).
  console.log(`QA sweep: ${visited.length} screen visits, ${findings.length} findings`);
  for (const f of findings) console.log(`  [${f.kind}] ${f.app} ${f.screen} @${f.width}: ${f.detail}`);
});

// The gate: runs last (serial mode) and fails if any screen produced a finding.
test('QA sweep: no findings on any screen', () => {
  expect(visited.length).toBeGreaterThanOrEqual(80 * WIDTHS.length);
  expect(findings, findings.map((f) => `[${f.kind}] ${f.app} ${f.screen} @${f.width}: ${f.detail}`).join('\n')).toEqual([]);
});
