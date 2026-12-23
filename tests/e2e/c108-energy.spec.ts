// C.10.8, Energy: what the page says about a customer whose readings are real and come by file. Every answer is Core's own, changed on the way.
import { expect, test, type Page, type Route } from '@playwright/test';

const EN = 'http://127.0.0.1:5174', SITE = 'esite_harbour_cold';
const change = async (r: Route, f: (j: any) => unknown) => { const a = await r.fetch(); await r.fulfill({ response: a, json: f(await a.json()) }); };
const live = (page: Page) => page.route('**/v1/capabilities', (r) => change(r, (j) => ({ ...j, capabilities: { ...j.capabilities, energy_monitoring: { ...j.capabilities.energy_monitoring, mode: 'live' } } })));
const open = async (page: Page, tab: string) => { await page.goto(`${EN}/?as=energy.manager%40example.invalid#/site/${SITE}/${tab}`); await expect(page.getByRole('heading', { name: /Harbour Foods/ })).toBeVisible({ timeout: 20_000 }); };
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

test('real readings are never called synthetic, and nothing is offered that only a simulation can do', async ({ page }) => {
  await live(page); await open(page, 'data');
  await expect(page.getByText('MONITOR ONLY', { exact: true })).toBeVisible(); await expect(page.getByText(/SYNTHETIC DATA/)).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Check file' })).toBeVisible(); await expect(page.getByRole('button', { name: 'Simulate payload' })).toHaveCount(0);
  await open(page, 'reports'); await expect(page.getByRole('button', { name: 'Prepare a report' })).toBeVisible(); await expect(page.getByText(/synthetic in this build/)).toHaveCount(0);
});

test('a deployment that cannot be asked is not called synthetic either', async ({ page }) => {
  await page.route('**/v1/capabilities', (r) => r.abort()); await open(page, 'overview');
  await expect(page.getByText('MONITOR ONLY', { exact: true })).toBeVisible(); await expect(page.getByText(/SYNTHETIC DATA/)).toHaveCount(0);
});

test('readings by file: up to when, and the next file instead of a connection that does not exist', async ({ page }) => {
  const last = new Date(Date.now() - 6 * 86_400_000).toISOString();
  await page.route(new RegExp(`/v1/energy/sites/${SITE}(\\?|$)`), (r) => change(r, (j) => ({ ...j, dataByFile: true, telemetryFreshness: 'stale', latestIntervalAt: last, dataCompleteness: 0.8, openAlarms: 0, underperformance: { ...(j.underperformance ?? { ratio: 1, basis: 'expected-yield' }), severity: 'none' }, workOrders: [] })));
  await open(page, 'overview');
  await expect(page.getByText(/readings by file, up to/)).toBeVisible(); await expect(page.getByText(/telemetry stale/)).toHaveCount(0);
  await expect(page.getByText('Import the next file')).toBeVisible(); await expect(page.getByText('Not known from a file')).toBeVisible(); await expect(page.getByText('Check the data connection')).toHaveCount(0);
});
