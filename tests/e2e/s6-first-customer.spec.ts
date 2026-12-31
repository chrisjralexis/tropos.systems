// Stage 6A: what the first customer meets that a unit test cannot see. A month that looks good with a bad last week, a report on a telephone, and a technician who
// finds the next step without scrolling past the explanation. Chromium with a small window is no telephone. Synthetic data only.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

const FIELD = 'http://127.0.0.1:5177', ENERGY = 'http://127.0.0.1:5174', API = 'http://127.0.0.1:4000', ZONE_HOURS = 4, DAY = 86_400_000, WIDTHS = [320, 375, 390, 768, 1024, 1440, 1920];
const tokens = new Map<string, string>();
async function call(request: APIRequestContext, who: string, method: 'GET' | 'POST', p: string, body?: unknown) {
  if (!tokens.has(who)) tokens.set(who, (await (await request.post(`${API}/v1/auth/dev-login`, { data: { email: `${who}@example.invalid` } })).json()).token);
  const headers = { authorization: `Bearer ${tokens.get(who)}`, ...(typeof body === 'string' ? { 'content-type': 'text/csv' } : {}) };
  const r = method === 'GET' ? await request.get(`${API}${p}`, { headers }) : await request.post(`${API}${p}`, { headers, data: (body ?? {}) as string }), text = await r.text();
  expect(r.status(), `${method} ${p}: ${text.slice(0, 300)}`).toBeLessThan(300); try { return JSON.parse(text); } catch { return text; }
}
const today = () => Math.floor((Date.now() - ZONE_HOURS * 3_600_000) / DAY) * DAY + ZONE_HOURS * 3_600_000;
/** 28 whole days of 50 kWp up to yesterday: 220 kWh a day, and 66 % of it in the last seven. */
const file = () => ['timestamp,Generation (kWh)', ...Array.from({ length: 28 * 96 }, (_, k) => { const light = k % 96 >= 24 && k % 96 < 72, share = k >= 21 * 96 ? 0.66 : 1; return `${new Date(today() - 28 * DAY + k * 900_000 - ZONE_HOURS * 3_600_000).toISOString().slice(0, 16).replace('T', ' ')},${light ? ((220 * share) / 48).toFixed(4) : 0}`; })].join('\n');
async function facility(request: APIRequestContext) {
  const id = `esite_s6_${Date.now().toString(36)}`;
  await call(request, 'energy.manager', 'POST', '/v1/energy/sites', { tenantId: 'ten_harbour', portfolio: 'Stage 6', id, name: `SYNTHETIC first customer ${id.slice(9)}`, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 50, refYieldPerDay: 4.4 });
  const l = await call(request, 'energy.manager', 'POST', `/v1/energy/sites/${id}/legacy-commissioning`, { inServiceOn: '2026-01-01', statement: 'SYNTHETIC: in operation before Tropos, shown by the connection letter.' });
  await call(request, 'engineering.reviewer', 'POST', `/v1/energy/legacy-commissioning/${l.id}/decision`, { decision: 'confirmed' });
  await call(request, 'energy.manager', 'POST', `/v1/energy/sites/${id}/import`, file());
  return { id, name: `SYNTHETIC first customer ${id.slice(9)}` };
}
const fits = async (page: Page, what: string) => expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), `${what}: sideways scroll`).toBeLessThanOrEqual(0);

test('the owner sees on the first page that the last week was low, and is led to why', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { id, name } = await facility(request);
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto(`${ENERGY}/?as=facilities@example.invalid`);
  const item = page.getByRole('list', { name: 'Facilities needing attention' }).getByRole('listitem').filter({ hasText: name });
  await expect(item).toContainText(/generation 66 % of expected, \d+ \w+ \d{4} to \d+ \w+ \d{4}/);
  await item.getByRole('link', { name }).click(); await expect(page).toHaveURL(new RegExp(`/site/${id}/performance`)); await expect(page.locator('#output-check')).toContainText('66 % of the 1,540 kWh expected');
  await page.goto(`${ENERGY}/#/site/${id}/overview`);
  const glance = page.locator('.tp-card', { hasText: 'Site at a glance' }); await expect(glance).toContainText('Last 7 days: 66 % of expected'); await expect(glance).toContainText('See why the output is low'); await expect(glance).not.toContainText('No action needed');
  for (const width of WIDTHS) { await page.setViewportSize({ width, height: 900 }); await expect(glance).toBeVisible(); await fits(page, `Overview at ${width}`); }
});

test('a report fits every width, begins with a summary, and keeps words whole', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { id } = await facility(request), day = (d: number) => new Date(today() + d * DAY - ZONE_HOURS * 3_600_000).toISOString().slice(0, 10);
  for (const kind of ['performance', 'annual', 'maintenance', 'inspection']) {
    const html = String(await call(request, 'energy.manager', 'GET', `/v1/energy/sites/${id}/report?format=html&kind=${kind}&from=${day(-28)}&to=${day(0)}`)); await page.setContent(html);
    expect(await page.locator('h2').first().innerText()).toMatch(/^summary$/i); expect(await page.locator('h2').last().innerText()).toMatch(/^document control$/i);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 900 }); await fits(page, `${kind} report at ${width}`);
      // "Calculated" on two lines, one of them with a single letter, is what a column that is too narrow looks like.
      if (kind === 'performance') expect(await page.locator('table.ind td:nth-child(3)', { hasText: /^(Calculated|Estimated|Reported)$/ }).evaluateAll((cells) => cells.filter((c) => { const r = document.createRange(); r.selectNodeContents(c); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1; }).length), `words cut at ${width}`).toBe(0);
    }
  }
});

test('on site the next step stands above the explanation', async ({ page, request }) => {
  test.setTimeout(120_000);
  const { id } = await facility(request), at = (d: number) => new Date(Date.now() + d * DAY).toISOString();
  const d = await call(request, 'service.manager', 'POST', '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: [id], activities: ['inspection'], effectiveFrom: at(-1), expiresAt: at(30) }); await call(request, 'facilities', 'POST', `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' });
  const check = await call(request, 'energy.manager', 'GET', `/v1/energy/sites/${id}/output-check`), w = await call(request, 'energy.manager', 'POST', '/v1/work-orders', { energySiteId: id, kind: 'corrective', title: 'SYNTHETIC: low output', outputFinding: { lastDay: check.lastDay, shareWith: 'ten_reap' } });
  const v = await call(request, 'service.manager', 'POST', '/v1/field/visits', { workOrderId: w.id, activity: 'inspection', providerTenantId: 'ten_reap', assigneeUserId: 'usr_field_tech' });
  await page.setViewportSize({ width: 390, height: 844 }); await page.goto(`${FIELD}/?as=field.technician@example.invalid#/visit/${v.id}`);
  const why = page.getByText('Why this visit, and what to look at');
  // Both places at the same moment: the page still scrolls after a button was pressed, and two measurements one after the other are of two different pages.
  const above = async (first: ReturnType<Page['locator']>, second: ReturnType<Page['locator']>) => first.evaluate((a, b) => a.getBoundingClientRect().top < b!.getBoundingClientRect().top, await second.elementHandle());
  await expect(why).toBeVisible(); expect(await above(why, page.getByRole('button', { name: 'Accept' }))).toBe(true); // the reason, before somebody says yes
  await page.getByRole('button', { name: 'Accept' }).click(); await page.getByRole('button', { name: 'Start visit' }).click();
  const submit = page.getByRole('button', { name: 'Submit for review' }); await expect(submit).toBeVisible(); await expect(why).toBeVisible(); expect(await above(submit, why)).toBe(true);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await expect(submit).toBeInViewport();
});

test('both sides read on the first page that the access of a service company ends soon', async ({ page, request }) => {
  const HOUR = 3_600_000, now = Date.now();
  const d = await call(request, 'service.manager', 'POST', '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_harbour', energySiteIds: ['esite_harbour_cold'], activities: ['uav_inspection'], effectiveFrom: new Date(now - 7 * HOUR).toISOString(), expiresAt: new Date(now + HOUR).toISOString() });
  await call(request, 'facilities', 'POST', `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' });
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [who, where] of [['facilities', /cold/i], ['service.manager', /Harbour Foods/]] as const) {
    await page.goto(`${ENERGY}/?as=${who}@example.invalid`);
    const item = page.getByRole('listitem').filter({ hasText: /The access of .*REAP.* ends on / }).last();
    await expect(item).toContainText(where); await expect(item).toContainText('After that visits are refused'); await fits(page, who);
    if (process.env.SHOT) await item.screenshot({ path: `${process.env.SHOT}-${who}.png` });
    await item.getByRole('link', { name: /See the access/ }).click(); await expect(page).toHaveURL(/#\/field\/delegations/);
  }
});
