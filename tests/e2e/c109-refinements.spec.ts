// C.10.9: the small findings that C.10.8A left open: rows and notes for the people who decide in Transition, a certificate that can be chosen again,
// and a facility whose source has no readings at night.
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';

// Requests that a page makes in the background may still be under way when a test has seen what it wanted (C.10.3).
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

/** What a person does: open the chooser and take a file, also the one that is chosen already. The browser alone decides whether the page hears of it (setInputFiles would always say so). */
async function choose(page: Page, input: Locator, path: string) {
  const opened = page.waitForEvent('filechooser'); await input.click(); await opened;
  await input.evaluate((e) => { (window as unknown as { chosen: Element }).chosen = e; });
  const cdp = await page.context().newCDPSession(page), { result } = await cdp.send('Runtime.evaluate', { expression: 'window.chosen' });
  await cdp.send('DOM.setFileInputFiles', { files: [path], objectId: result.objectId }); await cdp.detach();
}
const file = (name: string) => { const path = join(mkdtempSync(join(tmpdir(), 'tropos-files-')), name); return { path, write: (text: string | Buffer) => writeFileSync(path, text) }; };

test('Transition: the reviewer reads the rows of a dataset, with the note that the contributor wrote', async ({ page }) => {
  const note = `Meter changed on 12 June (${Date.now()})`, title = 'SYNTHETIC generation with a note, 2032', f = file('generation.csv');
  f.write(`system_id,period,metric,technology,value,data_status,note\nGD-MAIN,2032,generation_mwh,diesel,1234.5,simulated,"${note}"\nGD-MAIN,2032,generation_mwh,wind,0,simulated,\n`);
  await page.goto(`http://127.0.0.1:5176/?as=${encodeURIComponent('transition.contributor@example.invalid')}#/submissions/GD`);
  await page.getByLabel(/^Period/).fill('2032'); await choose(page, page.getByLabel('Upload a file'), f.path); await page.getByRole('button', { name: 'Check file' }).click(); await expect(page.getByText(/This would be version/)).toBeVisible();
  await page.getByLabel('Title').fill(title); await page.getByLabel(/^Source of the data/).fill('SYNTHETIC values of a browser test'); await page.getByRole('button', { name: 'Validate and submit' }).click();
  await expect(page.getByRole('cell', { name: title }).first()).toBeVisible();
  await page.goto('about:blank'); await page.goto(`http://127.0.0.1:5176/?as=${encodeURIComponent('transition.reviewer@example.invalid')}#/review/GD`);
  const open = page.getByRole('button', { name: new RegExp(`^Rows and history of ${title}`) }).first(); await open.click({ timeout: 20_000 });
  const rows = page.getByRole('region', { name: `Rows of ${title}` }), diesel = rows.getByRole('row').filter({ hasText: note });
  await expect(diesel).toBeVisible(); await expect(diesel.getByRole('cell', { name: '1,234.5' })).toBeVisible();
  const wind = rows.getByRole('row').nth(2); await expect(wind.getByRole('cell').nth(4)).toHaveText('0'); await expect(wind.getByRole('cell').last()).toHaveText('—');
  await expect(page.getByText('Decision history')).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze(); expect(violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
  await page.setViewportSize({ width: 320, height: 800 }); expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test('Energy: a certificate that was corrected under the same name can be chosen again', async ({ page }) => {
  const f = file('certificate.pdf'); f.write('%PDF-1.4 first'); const name = `SYNTHETIC meter ${Date.now()}`;
  await page.goto('http://127.0.0.1:5174/?as=field.supervisor%40example.invalid#/field'); await page.getByRole('tab', { name: 'Instruments' }).click({ timeout: 20_000 });
  await page.getByLabel(/^Name/).fill(name); await page.getByLabel('Serial number').fill('S-1'); await page.getByRole('button', { name: 'Register instrument' }).click(); await page.getByRole('button', { name: `New certificate for ${name}` }).click();
  const dialog = page.getByRole('dialog', { name: `Calibration of ${name}` }), input = dialog.getByLabel(/^Certificate/), record = dialog.getByRole('button', { name: 'Record calibration' });
  await dialog.getByLabel(/^Valid until/).fill('2031-01-01'); await expect(record).toBeDisabled();
  await choose(page, input, f.path); await expect(record).toBeEnabled();
  f.write('%PDF-1.4 corrected'); const heard = input.evaluate((e) => new Promise<number>((done) => e.addEventListener('change', () => done((e as HTMLInputElement).files![0]!.size), { once: true })));
  await choose(page, input, f.path); expect(await heard).toBe('%PDF-1.4 corrected'.length); await expect(record).toBeEnabled();
});

test('Energy: a source without readings at night is explained and is not a facility to look at', async ({ page }) => {
  const SITE = 'esite_harbour_cold', night = (s: object) => ({ ...s, dataCompleteness: 0.5, daylightCompleteness: 1, openAlarms: 0, telemetryFreshness: 'live', underperformance: { ratio: 1, severity: 'none', basis: 'expected-yield' } });
  await page.route(new RegExp(`/v1/energy/sites/${SITE}(\\?|$)`), async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, json: night(await x.json()) }); });
  await page.route(/\/v1\/energy\/sites(\?|$)/, async (r) => { const x = await r.fetch(), j = await x.json(); await r.fulfill({ response: x, json: { ...j, data: j.data.map((s: { id: string }) => (s.id === SITE ? night(s) : s)) } }); });
  await page.goto('http://127.0.0.1:5174/?as=energy.manager%40example.invalid');
  const row = page.getByRole('table', { name: /^Energy sites/ }).getByRole('row').filter({ hasText: 'cold store PV' }); await expect(row.getByText('none at night')).toBeVisible({ timeout: 20_000 }); await expect(row.getByText('50 %')).toBeVisible();
  await page.goto(`http://127.0.0.1:5174/?as=energy.manager%40example.invalid#/site/${SITE}/overview`);
  await expect(page.getByText(/all readings of the day \(06:00–18:00\), none at night: consumption at night is not known/)).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Every reading by day; the source has none at night')).toBeVisible(); await expect(page.getByText('Check the data connection')).toHaveCount(0);
});

test('Energy: when one part of a page cannot be loaded, the page says which, and the next try brings it back', async ({ page }) => {
  const at = (tab: string) => `http://127.0.0.1:5174/?as=energy.manager%40example.invalid#/site/esite_harbour_cold/${tab}`; let down = true;
  const parts = /\/v1\/(energy\/devices|public-data\/solar-resource|documents\?|integrations\/raw)/;
  await page.route(parts, (r) => (down && r.request().method() === 'GET' ? r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 'unavailable', message: 'injected', correlationId: 'e2e-c109' } }) }) : r.fallback()));
  const open = async (tab: string) => { down = true; await page.goto('about:blank'); await page.goto(at(tab)); await expect(page.getByRole('heading', { name: /Harbour Foods/ })).toBeVisible({ timeout: 20_000 }); };
  // A list of equipment that is empty because of a failure looked like a facility without equipment, and the warranty claims were not there at all.
  for (const [tab, back] of [['equipment', page.getByRole('cell', { name: /SUN2000/ }).first()], ['documents', page.getByRole('heading', { name: 'Warranty claims' })]] as const) {
    await open(tab); const said = page.getByRole('alert').filter({ hasText: 'The equipment of this facility could not be loaded' }); await expect(said).toHaveCount(1); await expect(back).toHaveCount(0);
    down = false; await said.getByRole('button', { name: 'Try again' }).click(); await expect(back).toBeVisible(); await expect(said).toHaveCount(0);
  }
  for (const tab of ['maintenance', 'inspections']) { await open(tab); await expect(page.getByText('The equipment of this facility could not be loaded')).toBeVisible(); }
  // It said "Loading…" for ever.
  await open('resource'); await expect(page.getByText(/^Public resource data could not be loaded/)).toBeVisible(); await expect(page.getByText(/Loading/)).toHaveCount(0);
  down = false; await page.getByRole('button', { name: 'Retry public resource data' }).click(); await expect(page.getByText('MODELLED').first()).toBeVisible();
  // Evidence that has a name was called "no longer listed".
  await open('commissioning'); const docs = page.getByText('The documents of this facility could not be loaded.'); await expect(docs.first()).toBeVisible(); await expect(page.getByText('document no longer listed')).toHaveCount(0);
  await open('data'); await expect(page.getByText(/^The received payloads could not be loaded/)).toBeVisible(); await expect(page.getByText('No payloads received for this site yet.')).toHaveCount(0);
});

test('Energy and Operations: a page shows its whole table, and the parts of a page share its width', async ({ page }) => {
  const energy = async (hash: string) => { await page.goto('about:blank'); await page.goto(`http://127.0.0.1:5174/?as=${encodeURIComponent('energy.manager@example.invalid')}${hash}`); };
  await page.setViewportSize({ width: 1280, height: 900 }); await energy('#/');
  const sites = page.getByRole('table', { name: /^Energy sites/ }); await expect(sites).toBeVisible({ timeout: 20_000 });
  expect(await sites.evaluate((t) => t.scrollWidth - t.parentElement!.clientWidth), 'no column of the facilities is hidden at 1280 px').toBeLessThanOrEqual(1);
  // With room to spare: longer figures or another font must not push the last column out again (it fitted to the pixel at first, and not in CI).
  expect(await sites.evaluate((t) => { t.style.width = 'min-content'; const w = t.scrollWidth, room = t.parentElement!.clientWidth; t.style.width = ''; return room - w; }), 'room for longer figures').toBeGreaterThanOrEqual(32);
  // Commissioning: the form with its twelve checks has more room than the cards beside it; on a phone they follow each other.
  await energy('#/site/esite_harbour_cold/commissioning');
  const card = (name: string | RegExp) => page.getByRole('heading', { name }).locator('xpath=ancestor::section[1]'), form = card('Commissioning and acceptance'), list = card(/^Onboarding/);
  await expect(list).toBeVisible({ timeout: 20_000 }); const [f, l] = [(await form.boundingBox())!, (await list.boundingBox())!];
  expect(f.width).toBeGreaterThan(l.width * 1.5); expect(l.x).toBeGreaterThan(f.x + f.width);
  await expect(list).toContainText(/\d+ of 11 steps complete, 1 not needed yet/); await expect(list.getByRole('listitem').filter({ hasText: 'Data is current' })).toContainText(/^Later.*asked only of a live connection; latest interval .* site time/);
  await page.setViewportSize({ width: 320, height: 800 }); expect((await list.boundingBox())!.width).toBeLessThanOrEqual(320); expect((await list.boundingBox())!.x).toBe((await form.boundingBox())!.x);
  // Operations: two lists on one page are as wide as each other, stay apart, and end inside a phone.
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 900 }); await page.goto('http://127.0.0.1:3000/?role=admin&view=incidents');
    const parts = page.getByTestId('console'); await expect(parts).toHaveCount(2, { timeout: 20_000 }); await expect(page.getByRole('table', { name: 'Accounts' })).toBeVisible();
    const [a, b] = [(await parts.first().boundingBox())!, (await parts.last().boundingBox())!];
    expect(b.width).toBe(a.width); expect(b.y - (a.y + a.height)).toBeGreaterThanOrEqual(12); expect(a.x + a.width, `at ${width} px`).toBeLessThanOrEqual(width);
  }
});

test('Operations: departments and integrations that cannot be loaded are named, with a way to ask again', async ({ page }) => {
  let failing = 'departments'; await page.route(/\/v1\/(departments|integrations\/register)$/, (r) => (failing && r.request().url().endsWith(failing) ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"unavailable","message":"Service unavailable"}}' }) : r.fallback()));
  await page.goto('http://127.0.0.1:3000/?role=fleet&view=vehicles');
  const add = page.getByRole('region', { name: 'Register a vehicle' }), gone = add.getByText(/Your departments could not be loaded/); await expect(gone).toBeVisible({ timeout: 20_000 });
  failing = 'integrations/register'; await page.goto('http://127.0.0.1:3000/?role=orgrole&view=access'); await expect(page.getByText('The list of integrations is missing here.')).toBeVisible({ timeout: 20_000 });
  failing = ''; await page.getByText('The list of integrations is missing here.').getByRole('button', { name: 'Try again' }).click(); await expect(page.getByText('Which integrations are available')).toBeVisible();
  await page.goto('http://127.0.0.1:3000/?role=fleet&view=vehicles'); await expect(add.getByLabel('Department').getByRole('option')).not.toHaveCount(1, { timeout: 20_000 }); await expect(gone).toHaveCount(0);
});

test('Energy and Operations: a refused save keeps the form and its text, two clicks save once, and the next form starts empty', async ({ page }) => {
  let refuse = true; const sent: string[] = [];
  await page.route(/\/v1\/(inspections|warranty-claims|maintenance\/plans|platform\/incidents)(\/[^/]+\/findings)?$/, async (r) => {
    if (r.request().method() !== 'POST') return r.fallback();
    sent.push(new URL(r.request().url()).pathname); if (refuse) return r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"unavailable","message":"Refused by the test"}}' });
    await new Promise((d) => setTimeout(d, 400)); return r.fallback();
  });
  const open = async (tab: string) => { await page.goto('about:blank'); await page.goto(`http://127.0.0.1:5174/?as=${encodeURIComponent('energy.manager@example.invalid')}#/site/esite_harbour_cold/${tab}`); };
  /** Refused: everything stays. Accepted, with a double click: one request, and the form is gone. */
  const save = async (button: string, field: Locator, text: string) => {
    const submit = page.getByRole('button', { name: button, exact: true }); refuse = true; sent.length = 0;
    await submit.click(); await expect(page.getByText('Refused by the test').first()).toBeVisible(); await expect(field).toHaveValue(text);
    refuse = false; sent.length = 0; await submit.dblclick(); await expect(field).toHaveCount(0); expect(sent, `${button}: two clicks`).toHaveLength(1);
  };
  const id = Date.now().toString(36);
  await open('inspections'); await page.getByRole('button', { name: 'Record inspection' }).click();
  const title = page.getByLabel('Title'); await title.fill(`SYNTHETIC walk-through ${id}`); await save('Save inspection', title, `SYNTHETIC walk-through ${id}`);
  await page.getByText(`SYNTHETIC walk-through ${id}`).locator('xpath=ancestor::*[.//button][1]').getByRole('button', { name: 'Findings' }).click(); await page.getByRole('button', { name: 'Add finding' }).click();
  const seen = page.getByRole('textbox', { name: 'Observation' }); await seen.fill('SYNTHETIC cracked module glass'); await save('Save finding', seen, 'SYNTHETIC cracked module glass');
  await page.getByRole('button', { name: 'Add finding' }).click(); await expect(seen).toHaveValue('');
  await open('documents'); await page.getByRole('button', { name: 'Open warranty claim' }).click();
  const fault = page.getByLabel('Fault'); await fault.fill(`SYNTHETIC insulation fault ${id}`); await save('Open claim', fault, `SYNTHETIC insulation fault ${id}`);
  await open('maintenance'); await page.getByRole('button', { name: 'New maintenance plan' }).click();
  const plan = page.getByLabel('Title'); await plan.fill(`SYNTHETIC cleaning ${id}`); await save('Create plan', plan, `SYNTHETIC cleaning ${id}`);
  await page.goto('http://127.0.0.1:3000/?role=admin&view=incidents'); const what = page.getByLabel('Title'), open2 = page.getByRole('button', { name: 'Open incident' });
  await what.fill(`SYNTHETIC outage ${id}`); await page.getByLabel(/^What is happening/).fill('SYNTHETIC: nobody is affected'); refuse = true; await open2.click();
  await expect(page.getByText('Refused by the test').first()).toBeVisible(); await expect(what).toHaveValue(`SYNTHETIC outage ${id}`);
  refuse = false; sent.length = 0; await open2.dblclick(); await expect(what).toHaveValue(''); expect(sent).toHaveLength(1);
});
