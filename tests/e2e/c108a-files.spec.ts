// C.10.8A: "Fix the file and check it again" is what the pages of the three imports say. It has to work, without a reload of the page.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';

/** What a person does: open the chooser and take a file, also the one that is chosen already. The browser alone decides whether the page hears of it (setInputFiles would always say so). */
async function choose(page: Page, input: Locator, path: string) {
  const opened = page.waitForEvent('filechooser'); await input.click(); await opened;
  await input.evaluate((e) => { (window as unknown as { chosen: Element }).chosen = e; });
  const cdp = await page.context().newCDPSession(page), { result } = await cdp.send('Runtime.evaluate', { expression: 'window.chosen' });
  await cdp.send('DOM.setFileInputFiles', { files: [path], objectId: result.objectId }); await cdp.detach();
}
const file = (name: string) => { const path = join(mkdtempSync(join(tmpdir(), 'tropos-files-')), name); return { path, write: (text: string | Buffer) => writeFileSync(path, text) }; };

test('Energy: a corrected file is read again; one that changed under the page is named, not called a problem of permissions', async ({ page }) => {
  const f = file('portal.csv'); f.write('timestamp,generation_kwh\n2026-11-10 08:00,1,5\n');
  await page.goto('http://127.0.0.1:5174/?as=energy.manager%40example.invalid#/site/esite_harbour_cold/data');
  const card = page.getByRole('region', { name: 'Energy data' }), input = card.getByLabel(/^CSV file/), check = card.getByRole('button', { name: 'Check file' });
  await choose(page, input, f.path); await check.click();
  await expect(card.getByText(/Line 2: expected 2 CSV columns, found 3: is there a comma inside a number/)).toBeVisible();
  f.write('timestamp,generation_kwh\n2026-11-10 08:00,1.25\n'); await check.click();
  await expect(card.getByRole('alert')).toHaveText('“portal.csv” was changed or moved after you chose it. Choose it again.');
  await choose(page, input, f.path); await check.click();
  await expect(card.getByText(/Ready to import into/)).toBeVisible(); await expect(card.getByRole('alert')).toHaveCount(0);
});

test('Operations: a corrected list of vehicles is read again, and a letter that was lost in the file is not registered', async ({ page }) => {
  const f = file('vehicles.csv'), row = (make: string) => Buffer.from(`plate,make,model,battery_kwh,inlet\nGD 8801,${make},Berlingo,50,CCS2\n`, 'latin1');
  f.write(row('Citro\u00EBn')); // plain "CSV" of a spreadsheet: not UTF-8
  await page.goto('http://127.0.0.1:3000/?role=fleet'); await page.getByRole('link', { name: /^Vehicles/ }).first().click({ timeout: 20_000 });
  const card = page.getByRole('region', { name: 'Import vehicles from CSV' }), input = card.getByLabel('CSV file'), check = card.getByRole('button', { name: 'Check file' });
  await choose(page, input, f.path); await check.click();
  await expect(card.getByText(/a letter in this row could not be read: save the file as "CSV UTF-8/)).toBeVisible();
  f.write(Buffer.from(row('Citro\u00EBn').toString('latin1'), 'utf8')); await choose(page, input, f.path); await check.click();
  await expect(card.getByText('1 of 1 rows are valid and ready to import.')).toBeVisible(); await expect(card.getByLabel('Or paste')).toHaveValue(/Citroën/);
});

test('Transition: a corrected submission is read again', async ({ page }) => {
  const f = file('generation.csv'), head = 'system_id,period,metric,technology,value,data_status,note\n'; f.write(`${head}GD-MAIN,2031,generation_mwh,diesel,100,simulated,"late\nGD-MAIN,2031,generation_mwh,wind,5,simulated,\n`);
  await page.goto(`http://127.0.0.1:5176/?as=${encodeURIComponent('transition.contributor@example.invalid')}#/submissions/GD`);
  const input = page.getByLabel('Upload a file'), check = page.getByRole('button', { name: 'Check file' }); await page.getByLabel(/^Period/).fill('2031');
  await choose(page, input, f.path); await check.click(); await expect(page.getByText(/unclosed CSV quote/)).toBeVisible();
  f.write(`${head}GD-MAIN,2031,generation_mwh,diesel,100,simulated,"late"\nGD-MAIN,2031,generation_mwh,wind,5,simulated,\n`);
  await choose(page, input, f.path); await check.click(); await expect(page.getByText(/unclosed CSV quote/)).toHaveCount(0); await expect(page.getByText(/This would be version/)).toBeVisible();
});

test('Energy: "the last 30 days" are those of the facility, today included, at any hour', async ({ page }) => {
  const asked: string[] = []; await page.route(/intervals\.csv/, (r) => { asked.push(new URL(r.request().url()).search); return r.fulfill({ body: 'interval_start_utc\r\n', contentType: 'text/csv' }); });
  for (const now of ['2026-12-23T15:00:00Z', '2026-12-24T01:30:00Z']) { // eleven in the morning and half past nine in the evening of 23 December in Grenada
    await page.clock.setFixedTime(new Date(now)); await page.goto('about:blank'); await page.goto('http://127.0.0.1:5174/?as=energy.manager%40example.invalid#/site/esite_harbour_cold/data');
    await page.getByRole('button', { name: /^Export last 30 days/ }).click(); await expect.poll(() => asked.length).toBeGreaterThan(0);
    expect(asked.pop(), now).toBe('?from=2026-11-24&to=2026-12-24'); // the end is not part of the period
  }
});

test('Operations: a number that cannot be read is named beside the form of a new vehicle', async ({ page }) => {
  await page.goto('http://127.0.0.1:3000/?role=fleet'); await page.getByRole('link', { name: /^Vehicles/ }).first().click({ timeout: 20_000 });
  const form = page.getByRole('region', { name: 'Register a vehicle' }), go = form.getByRole('button', { name: 'Register vehicle' });
  await form.getByLabel('Plate').fill('E2E C108A'); await form.getByLabel('Make').fill('Synthetic'); await form.getByLabel('Model').fill('Van'); await form.getByLabel('Battery (kWh)').fill('60,5');
  await expect(form.getByRole('alert')).toHaveText('Battery: a number from 5 to 250, with a point for decimals.'); await expect(go).toBeDisabled();
  await form.getByLabel('Battery (kWh)').fill('60.5'); await expect(form.getByRole('alert')).toHaveCount(0); await expect(go).toBeEnabled();
  await form.getByLabel(/^Efficiency/).fill('5,5'); await expect(form.getByRole('alert')).toHaveText('Efficiency: a number from 2 to 12, with a point for decimals.'); await expect(go).toBeDisabled();
});
