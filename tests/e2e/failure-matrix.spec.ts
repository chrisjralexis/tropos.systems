// Phase 6.6: failure-injection matrix. Each application's data requests (every API GET except the sign-in and
// account probes) are made to fail with each HTTP status the API can return, and with a malformed body. For each
// case the screen must:
//   - not crash (no uncaught page error);
//   - say, in plain words specific to the failure (shared failureText), that the data could not be loaded, never as
//     an empty result or a loading message, and never by showing raw markup from a proxy error page.
// A 401 (session expired) is covered by the operations/energy specs.
// Synthetic data only. Results are also logged for docs/qa/test-results.md.
import { test, expect, type Page, type Route } from '@playwright/test';

const OPS = 'http://127.0.0.1:3000';
const ENERGY = 'http://127.0.0.1:5174';
const TRANSITION = 'http://127.0.0.1:5176';

type Failure = { name: string; fulfil: (r: Route) => Promise<void>; says: RegExp };
const json = (status: number, code: string) => (r: Route) => r.fulfill({ status, contentType: 'application/json', body: JSON.stringify({ error: { code, message: `injected ${status}`, correlationId: 'e2e-matrix' } }), headers: status === 429 ? { 'retry-after': '30' } : {} });
const FAILURES: Failure[] = [
  { name: '400', fulfil: json(400, 'invalid_request'), says: /injected 400/ },
  { name: '403', fulfil: json(403, 'forbidden'), says: /does not have access|Your access has ended/ },
  { name: '404', fulfil: json(404, 'not_found'), says: /Not found, or not shared/ },
  { name: '409', fulfil: json(409, 'conflict'), says: /changed while you were working/ },
  { name: '429', fulfil: json(429, 'rate_limited'), says: /Too many requests\. Wait 30 seconds/ },
  { name: '500', fulfil: json(500, 'internal'), says: /temporarily unavailable/ },
  { name: '503', fulfil: json(503, 'upstream_unavailable'), says: /temporarily unavailable/ },
  { name: 'malformed JSON', fulfil: (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"data": [ {"id": ' }), says: /could not be read/ },
  { name: 'HTML error page', fulfil: (r) => r.fulfill({ status: 502, contentType: 'text/html', body: '<html><body>Bad gateway</body></html>' }), says: /temporarily unavailable/ },
  { name: 'network failure', fulfil: (r) => r.abort('connectionreset'), says: /could not be reached/ },
];
// 403 in Operations deliberately ends the role's access and clears its data (Phase 6.4); elsewhere it explains it.
// Sign-in, account and capability probes are left alone so the failure lands on the data, not on the session.
const DATA_GET = (url: URL) => /\/v1\//.test(url.pathname) && !/\/v1\/(me|auth|session)(\/|$)|\/bff\//.test(url.pathname);


async function failData(page: Page, f: Failure) {
  await page.route((u) => DATA_GET(u), async (r) => (r.request().method() === 'GET' ? f.fulfil(r) : r.continue()));
}
function crashWatch(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

// Each case signs in and loads normally first; the failure is injected afterwards and the person moves to another
// screen inside the application, so the failure lands on that screen's data and not on start-up or sign-in.
for (const f of FAILURES) {
  test(`failure matrix: Operations, switching to the fleet console, ${f.name}`, async ({ page }) => {
    const errors = crashWatch(page);
    await page.goto(`${OPS}/?role=operator&view=sessions`);
    await expect(page.getByTestId('data-notice')).toContainText(/Tropos Core/, { timeout: 20_000 });
    await failData(page, f);
    await page.evaluate(() => { history.pushState(null, '', '?role=fleet&view=fleet-overview'); dispatchEvent(new PopStateEvent('popstate')); });
    await expect(page.getByText(f.says).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/<html|<body/i)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test(`failure matrix: Energy, opening a site, ${f.name}`, async ({ page }) => {
    const errors = crashWatch(page);
    await page.goto(`${ENERGY}/?as=energy.manager%40example.invalid`);
    await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible({ timeout: 20_000 });
    await failData(page, f);
    await page.evaluate(() => { location.hash = '#/site/esite_coral_resort/performance'; });
    await expect(page.getByText(f.says).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/<html|<body/i)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test(`failure matrix: Transition, opening analytics, ${f.name}`, async ({ page }) => {
    const errors = crashWatch(page);
    await page.goto(`${TRANSITION}/?as=transition.viewer%40example.invalid#/dashboard/GD`);
    await expect(page.locator('h1, h2').first()).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1000);
    await failData(page, f);
    await page.evaluate(() => { location.hash = '#/analytics/GD'; });
    await expect(page.getByText(f.says).first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/<html|<body/i)).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}
