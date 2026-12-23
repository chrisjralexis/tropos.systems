// C.10.7, Tropos Energy: a failure is said in words, a lost answer is not called "nothing happened", and an alarm shows what was done about it.
import { test, expect, type Page } from '@playwright/test';

const ENERGY = 'http://127.0.0.1:5174', SITE = 'esite_harbour_cold';
const open = async (page: Page, tab: string, who = 'energy.manager') => { await page.goto('about:blank'); await page.goto(`${ENERGY}/?as=${who}%40example.invalid#/site/${SITE}/${tab}`); };
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

test('a preview that cannot be prepared says so; a report whose answer was lost says that it may have been recorded', async ({ page }) => {
  await page.route(/\/report\?kind=annual/, (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unavailable', message: 'SYNTHETIC' } }) }));
  await page.route(/\/v1\/energy\/sites\/[^/]+\/reports$/, (r) => (r.request().method() === 'POST' ? r.abort('connectionreset') : r.continue()));
  await open(page, 'reports');
  await page.getByRole('button', { name: 'Preview: Annual review' }).click();
  await expect(page.getByText(/The preview could not be prepared\./)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Preview: Annual review' })).toBeEnabled();
  await page.getByRole('button', { name: 'Prepare a report' }).click(); await page.getByRole('button', { name: /^Prepare/ }).last().click();
  await expect(page.getByText(/Tropos Core did not answer\. Look at this page again before you repeat it/)).toBeVisible();
});

test('an alarm that was seen and has a job says so and is not offered again; one that nobody answered is', async ({ page }) => {
  const alarm = (id: string, message: string, x: object) => ({ id, deviceId: null, severity: 'major', message, source: 'reported', raisedAt: '2026-12-20T12:00:00Z', clearedAt: null, acknowledgedAt: null, workOrder: null, ...x });
  await page.route(new RegExp(`/v1/energy/sites/${SITE}(\\?|$)`), async (r) => { const a = await r.fetch(), j = await a.json();
    await r.fulfill({ response: a, json: { ...j, openAlarms: 2, alarms: [alarm('alm_new', 'SYNTHETIC string current low', {}), alarm('alm_seen', 'SYNTHETIC fan fault', { acknowledgedAt: '2026-12-21T12:00:00Z', workOrder: { id: 'wo_x', title: 'Replace the fan' } })] } }); });
  await open(page, 'maintenance');
  const list = page.getByRole('region', { name: 'Alarms', exact: true }), row = (m: string) => list.getByRole('listitem').filter({ hasText: m });
  await expect(row('string current low').getByRole('button')).toHaveCount(2);
  await expect(row('fan fault')).toContainText('seen 21 Dec 2026'); await expect(row('fan fault')).toContainText('job: Replace the fan'); await expect(row('fan fault').getByRole('button')).toHaveCount(0);
  // The customer reads them and has nothing to press.
  await open(page, 'maintenance', 'facilities'); await expect(row('string current low')).toBeVisible(); await expect(list.getByRole('button')).toHaveCount(0);
  // On the overview they are read, not worked on.
  await open(page, 'overview'); await expect(row('string current low')).toBeVisible(); await expect(list.getByRole('button')).toHaveCount(0);
});
