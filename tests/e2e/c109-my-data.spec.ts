// C.10.9: the people of a pilot use Energy and Field. Until now only Tropos Driver gave a person the copy of their own data.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

// Requests that a page makes in the background may still be under way when a test has seen what it wanted (C.10.3).
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

async function copyOf(page: Page) {
  const saved = page.waitForEvent('download'); await page.getByRole('button', { name: 'Download my data' }).click(); const file = await saved;
  expect(file.suggestedFilename()).toMatch(/^tropos-export-\d{4}-\d{2}-\d{2}\.json$/); await expect(page.getByText('A copy of what Tropos holds about you was saved as a file.')).toBeVisible();
  return readFileSync(await file.path(), 'utf8');
}

test('Energy: a customer saves a copy of their own data, and an open form keeps its text', async ({ page }) => {
  await page.goto('http://127.0.0.1:5174/?as=facilities%40example.invalid#/'); const text = await copyOf(page), data = JSON.parse(text);
  expect(data).toMatchObject({ format: 'tropos.export.v1', user: { email: 'facilities@example.invalid' } }); expect(text.match(/[a-z.]+@example\.invalid/g)!.every((x) => x === 'facilities@example.invalid')).toBe(true); // nobody else's address
  await page.goto('about:blank'); await page.goto('http://127.0.0.1:5174/?as=energy.manager%40example.invalid#/site/esite_harbour_cold/maintenance');
  await page.getByRole('button', { name: /work order/i }).first().click({ timeout: 20_000 }); const title = page.getByRole('textbox', { name: /^Title/ }).first(); await title.fill('SYNTHETIC: half written');
  await copyOf(page); await expect(title).toHaveValue('SYNTHETIC: half written');
});

test('Energy: a copy that cannot be made is said, and nothing is saved', async ({ page }) => {
  await page.route('**/v1/me/export', (r) => r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unavailable', message: 'injected', correlationId: 'e2e-c109' } }) }));
  let files = 0; page.on('download', () => { files++; }); await page.goto('http://127.0.0.1:5174/?as=facilities%40example.invalid#/');
  await page.getByRole('button', { name: 'Download my data' }).click(); await expect(page.getByRole('status').filter({ hasText: /injected|not available|try again/i })).toBeVisible(); expect(files).toBe(0);
});

test('Field: a technician saves a copy of their own data, on a phone of 320 pixels', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 }); await page.goto('http://127.0.0.1:5177/?as=field.technician%40example.invalid#/'); await expect(page.getByRole('heading', { name: 'My visits' })).toBeVisible({ timeout: 20_000 });
  const data = JSON.parse(await copyOf(page)); expect(data).toMatchObject({ user: { email: 'field.technician@example.invalid' } }); for (const part of ['fieldVisits', 'fieldTime', 'fieldNotes', 'uploads']) expect(Array.isArray(data[part]), part).toBe(true);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('a large copy comes in parts: one file with all of them, or no file (C.11A)', async ({ page }) => {
  let part2: 'ok' | 'down' = 'down'; const asked: unknown[] = [], files: string[] = []; page.on('download', (d) => { files.push(d.suggestedFilename()); });
  await page.route('**/v1/me/export', async (r) => { const a = await r.fetch(), b = await a.json(); await r.fulfill({ response: a, json: { ...b, completeness: { ...b.completeness, complete: false, next: 'the-rest', stored: { ...b.completeness.stored, notifications: b.notifications.length + 1 } } } }); });
  await page.route('**/v1/me/export/*/parts', (r) => { asked.push(r.request().postDataJSON()); return part2 === 'ok' ? r.fulfill({ json: { requestId: 'x', next: null, records: { notifications: [{ title: 'SYNTHETIC last one' }] } } }) : r.fulfill({ status: 503, json: { error: { code: 'unavailable', message: 'injected', correlationId: 'e2e-c11a' } } }); });
  await page.goto('http://127.0.0.1:5174/?as=facilities%40example.invalid#/'); await page.getByRole('button', { name: 'Download my data' }).click();
  await expect(page.getByRole('status').filter({ hasText: /injected|not available|try again/i })).toBeVisible(); expect(files).toEqual([]);
  part2 = 'ok'; const data = JSON.parse(await copyOf(page)); expect(asked).toEqual([{ after: 'the-rest' }, { after: 'the-rest' }]);
  expect(data.notifications.at(-1)).toEqual({ title: 'SYNTHETIC last one' }); expect(data.completeness).toMatchObject({ complete: true, next: null, received: { notifications: data.notifications.length } }); expect(data.completeness.notIncluded.length).toBeGreaterThan(0);
});
