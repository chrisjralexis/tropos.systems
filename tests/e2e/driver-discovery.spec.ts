// Phase 5.4 regression tests: finding a charger without the map, filters, freshness and offline behaviour.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const API = 'http://127.0.0.1:4000';
const LIVE = 'http://127.0.0.1:8081/';

async function signIn(page: Page, size = { width: 390, height: 844 }) {
  await page.setViewportSize(size);
  await page.goto(LIVE);
  await page.getByText('Sign in', { exact: true }).click();
  await page.getByText(/^Continue/).click();
  await expect(page.getByText('SANDBOX', { exact: true })).toBeVisible();
}

async function endOpenSessions(request: APIRequestContext) {
  const { token } = await (await request.post(`${API}/v1/auth/dev-login`, { data: { email: 'driver.demo@example.invalid' } })).json();
  const auth = { authorization: `Bearer ${token}` };
  for (let i = 0; i < 20; i++) {
    const open = (await (await request.get(`${API}/v1/sessions?scope=mine&state=active`, { headers: auth })).json()).data as { id: string }[];
    if (!open.length) return;
    for (const s of open) await request.post(`${API}/v1/sessions/${s.id}/stop`, { headers: auth });
    await new Promise((r) => setTimeout(r, 500));
  }
}

test('without a configured basemap the station list is the default, with prices, ports and honest distances', async ({ page }) => {
  await signIn(page);
  await page.getByText('Map', { exact: true }).last().click();
  await expect(page.getByText(/^\d+ CHARGERS( · \d+ FLEET ONLY)? · AVAILABILITY AS OF \d\d:\d\d$/)).toBeVisible();
  await expect(page.getByText(/\d+\.\d km from Grand Anse/).first()).toBeVisible();
  await expect(page.getByText(/EC\$ \d+\.\d\d\/kWh/).first()).toBeVisible();
  await expect(page.getByText(/km away/)).toHaveCount(0);
});

test('search finds stations by parish, and every result is in that parish', async ({ page, request }) => {
  const sites = (await (await request.get(`${API}/v1/sites`)).json()).data as { name: string; parish: string }[];
  const parish = sites.map((s) => s.parish).find((p) => p && p !== 'St. George')!;
  await signIn(page);
  await page.getByText('Map', { exact: true }).last().click();
  await page.getByLabel('Search chargers by name, town or parish').fill(parish);
  const expected = sites.filter((s) => `${s.name} ${s.parish}`.toLowerCase().includes(parish.toLowerCase())).length;
  await expect(page.getByText(new RegExp(`^${expected} CHARGERS`))).toBeVisible();
});

test('"Fits CCS2" keeps only stations the active vehicle can use', async ({ page, request }) => {
  const sites = (await (await request.get(`${API}/v1/sites`)).json()).data as any[];
  const fits = sites.filter((s) => s.chargers.some((c: any) => c.connectors.some((k: any) => k.status !== 'planned' && ['CCS2', 'Type 2'].includes(k.standard))));
  await signIn(page);
  await page.getByText('Map', { exact: true }).last().click();
  await page.getByRole('switch', { name: 'Fits CCS2' }).click();
  await expect(page.getByText(new RegExp(`^${fits.length} CHARGERS`))).toBeVisible();
  // A CHAdeMO-only station disappears from the list.
  const chademoOnly = sites.find((s) => s.chargers.every((c: any) => c.connectors.every((k: any) => k.standard === 'CHAdeMO')));
  if (chademoOnly) await expect(page.getByRole('button', { name: new RegExp(`^${chademoOnly.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')},`) })).toHaveCount(0);
});

test('a connector whose charger stopped reporting is never shown as available', async ({ page }) => {
  await page.route('**/v1/sites', async (r) => {
    const res = await r.fetch();
    const body = await res.json();
    for (const s of body.data) for (const c of s.chargers) for (const k of c.connectors) if (k.status === 'available') k.freshness = 'stale';
    await r.fulfill({ response: res, json: body });
  });
  await signIn(page);
  await page.getByText('Map', { exact: true }).last().click();
  await expect(page.getByText(/\d+ of \d+ free/)).toHaveCount(0);
  await expect(page.getByText('Status unknown').first()).toBeVisible();
});

test.describe('offline during a session', () => {
  test.beforeEach(async ({ request }) => { await endOpenSessions(request); });
  test.afterEach(async ({ page, request }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); await endOpenSessions(request); });   // see driver-charging.spec.ts

  test('the session shows "reconnecting" with the last update, keeps Stop uncovered, and recovers', async ({ page, context }) => {
    await signIn(page);
    await page.getByText('Charge', { exact: true }).last().click();
    await page.getByText('Start charging', { exact: true }).click();
    await expect(page.getByText('CHARGING', { exact: true })).toBeVisible({ timeout: 15_000 });
    await context.setOffline(true);
    await expect(page.getByText('RECONNECTING TO TROPOS')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/SESSION COMPLETE/)).toHaveCount(0);
    // Nothing is drawn over the Stop button.
    const stop = page.getByRole('button', { name: 'Stop charging' });
    await stop.scrollIntoViewIfNeeded();
    const box = (await stop.boundingBox())!;
    const hit = await page.evaluate(([x, y]) => document.elementFromPoint(x, y)?.closest('[role="button"]')?.getAttribute('aria-label') ?? document.elementFromPoint(x, y)?.textContent, [box.x + box.width / 2, box.y + box.height / 2]);
    expect(hit).toMatch(/Stop charging/);
    await context.setOffline(false);
    await page.getByRole('button', { name: 'Retry now' }).click();
    await expect(page.getByText('RECONNECTING TO TROPOS')).toHaveCount(0, { timeout: 10_000 });
    await expect(page.getByText('CHARGING', { exact: true })).toBeVisible();
  });
});

// ── Phase 6.7.3: third-party public listings (Open Charge Map through Core) ──
const synthListing = (id: number, o: Record<string, unknown> = {}) => ({
  id: `OCM-${id}`, kind: 'public_third_party', controllable: false, bookable: false, payable: false, name: `Synthetic listing ${id}`, town: "St George's", latitude: 12.05, longitude: -61.75,
  connectors: [{ type: 'CCS (Type 2)', family: 'CCS', powerKw: 50, current: 'DC', quantity: 1 }], access: { publicAccess: true }, operator: 'Synthetic operator',
  dataProvider: { title: 'Synthetic provider', licence: 'Synthetic licence', url: null }, reportedStatus: 'reported_operational', lastVerified: '2099-01-01T00:00:00.000Z', freshness: 'fresh', ...o,
});

test('Phase 6.7.3: third-party listings sit apart from Tropos chargers; with nothing cleared, the list says why', async ({ page }) => {
  await signIn(page);
  await page.getByText('Map', { exact: true }).last().click();
  await expect(page.getByText('OTHER PUBLIC CHARGERS · THIRD-PARTY LISTINGS')).toBeVisible();
  await expect(page.getByText(/You cannot start, pay for or reserve these in Tropos\. Status is as last reported, not live\./)).toBeVisible();
  await expect(page.getByText(/No third-party listings to show\./)).toBeVisible({ timeout: 15_000 }); // the real register: AMBER, nothing stored
});

test('Phase 6.7.3: listings show provider, licence, reported (not live) status and staleness; connector filter; failure is recoverable', async ({ page }) => {
  let fail = true;
  await page.route(/\/v1\/public-data\/charging-sites\?/, (r) => {
    if (fail) { fail = false; return r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"unavailable","message":"x"}}' }); }
    const ccs = new URL(r.request().url()).searchParams.get('connector') === 'CHAdeMO';
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ territory: 'GD', items: ccs ? [] : [synthListing(1), synthListing(2, { freshness: 'stale', reportedStatus: 'unknown', lastVerified: '2090-01-01T00:00:00.000Z' })], withheld: ccs ? 3 : 1, attribution: 'SYNTHETIC attribution.', note: 'x', source: { licenceStatus: 'green' } }) });
  });
  await signIn(page);
  await page.getByText('Map', { exact: true }).last().click();
  await expect(page.getByText('Third-party listings could not be loaded.')).toBeVisible({ timeout: 15_000 });
  await page.getByText('Try again', { exact: true }).click();
  await expect(page.getByText('Synthetic listing 1')).toBeVisible();
  await expect(page.getByText('Reported working (not live)').first()).toBeVisible();
  await expect(page.getByText(/STALE · not verified for over a year/)).toBeVisible();
  await expect(page.getByText('Status unknown')).toBeVisible();
  await expect(page.getByText(/listed by Synthetic provider \(Synthetic licence\)/).first()).toBeVisible();
  await expect(page.getByText(/1 more held back pending licence review/)).toBeVisible();
  // No charging, payment or reservation action exists on a third-party listing.
  const card = page.getByLabel(/Synthetic listing 1, .*Third-party listing\./);
  await expect(card.getByText(/Start|Pay|Reserve|Directions/)).toHaveCount(0);
  await page.getByRole('button', { name: 'CHAdeMO', exact: true }).click();
  await expect(page.getByRole('button', { name: 'CHAdeMO', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('No third-party listings to show for CHAdeMO.')).toBeVisible();
  await expect(page.getByText(/3 listings are held back until their data provider's licence is confirmed/)).toBeVisible();
});

// C.10.6: with Hillsborough chosen, its pin and the one next to it covered each other down to 19 px. Every station is chosen once, as the
// list does it, and no pin may leave less of another than the 24 px of WCAG 2.2 (2.5.8).
test('no pin on the map covers another, whichever station is chosen', async ({ page, request }) => {
  await endOpenSessions(request);
  await signIn(page);
  await page.getByText('Map', { exact: true }).last().click();
  const pins = page.frameLocator('iframe').locator('.leaflet-marker-icon');
  await expect(pins.first()).toBeVisible();
  const frame = page.frames().find((f) => f !== page.mainFrame())!;
  type MapFrame = { SITES: { id: string; name: string }[]; __apply: (o: { ids: string[]; selectedId: string }) => void };
  const sites = await frame.evaluate(() => (window as unknown as MapFrame).SITES.map((s) => ({ id: s.id, name: s.name })));
  expect(sites.length).toBeGreaterThan(10);
  const covered: string[] = [];
  for (const { id, name } of sites) {
    await frame.evaluate((selectedId) => (window as unknown as MapFrame).__apply({ ids: [], selectedId }), id);
    await expect(page.frameLocator('iframe').locator('.pop-name')).toHaveText(name); // the view and its card are there at once: this suite asks for less motion
    const { violations } = await new AxeBuilder({ page }).include('iframe').withRules(['target-size']).analyze();
    covered.push(...violations.flatMap((v) => v.nodes.map((n) => `${name}: ${n.target.join(' ')}`)));
  }
  expect(covered).toEqual([]);
});

// C.10.7: two or more stations can stand in one place (one car park, two operators). They were one count that did nothing when tapped, and
// the first of them that was chosen showed no card. And what an operator types is text: an address with "</script>" left no map at all.
test('stations in one place come apart when tapped, and what their operators typed is shown as text', async ({ page }) => {
  const typed = '<b>Bakery</b> & "Café"', address = '1 Main St </script><script>window.owned = 1</script>';
  let three: string[] = [];
  await page.route('**/v1/sites', async (r) => {
    const body = await (await r.fetch()).json();
    three = body.data.slice(0, 3).map((s: { id: string }) => s.id);
    body.data = body.data.slice(0, 3).map((s: object, i: number) => ({ ...s, lat: 12.05, lng: -61.75, name: `${typed} ${i}`, address }));
    await r.fulfill({ json: body });
  });
  await signIn(page);
  await page.getByText('Map', { exact: true }).last().click();
  await page.getByText('MAP', { exact: true }).click(); // from the list to the map
  const map = page.frameLocator('iframe');
  await map.locator('.tcluster').click();
  await expect(map.locator('.tpin')).toHaveCount(3);
  for (let i = 0; i < 3; i++) {
    await map.locator(`.leaflet-marker-icon[title$="Café\\" ${i}"]`).click();
    // The application answers the tap: it chooses this station, and the map is drawn again with it. Only then does the next step begin.
    await expect(map.locator('.leaflet-marker-icon').filter({ has: page.locator('.tpin.sel') })).toHaveAttribute('title', `${typed} ${i}`);
    await expect(map.locator('.pop-name')).toHaveText(`${typed} ${i}`);
    await expect(map.locator('.pop-sub')).toContainText(address);
    await map.locator('.leaflet-popup-close-button').click();
  }
  const frame = page.frames().find((f) => f !== page.mainFrame())!;
  expect(await frame.evaluate(() => (window as unknown as { owned?: number }).owned)).toBeUndefined();
  // Chosen from outside the map (the list, a search), the first time as well.
  await frame.evaluate((id) => { const w = window as unknown as { __apply(o: object): void }; w.__apply({ ids: [], selectedId: '' }); w.__apply({ ids: [], selectedId: id }); }, three[1]);
  await expect(map.locator('.pop-name')).toHaveText(`${typed} 1`);
  // The chosen one stands on top, so that its card covers none of the others by half (WCAG 2.2, 2.5.8); the count is away while its pins are out.
  for (const id of three) {
    await frame.evaluate((x) => (window as unknown as { __apply(o: object): void }).__apply({ ids: [], selectedId: x }), id);
    await expect(map.locator('.pop-name')).toHaveText(`${typed} ${three.indexOf(id)}`); await expect(map.locator('.tcluster')).toBeHidden();
    expect((await new AxeBuilder({ page }).include('iframe').withRules(['target-size']).analyze()).violations).toEqual([]);
  }
});
