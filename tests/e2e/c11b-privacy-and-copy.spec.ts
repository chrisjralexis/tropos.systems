// C.11B: the draft privacy notice of Energy and Field (B65), and the copy of an organisation's records (B61).
import { execFileSync } from 'node:child_process';
import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const ENERGY = 'http://127.0.0.1:5174', BUILT = 'http://127.0.0.1:5175', FIELD = 'http://127.0.0.1:5177';
const signedIn = async (page: Page, app: string, who: string, hash: string) => { await page.goto(`${app}/?as=${encodeURIComponent(`${who}@example.invalid`)}${hash}`); };
// Requests in the background may still be under way when a test has seen what it wanted (C.10.3).
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });
const wide = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

for (const width of [320, 768, 1440]) test(`the notice says that it is a draft, and what is not decided, at ${width} px`, async ({ page }) => {
  await page.setViewportSize({ width, height: 900 }); await signedIn(page, ENERGY, 'facilities', '#/'); await page.getByRole('link', { name: 'Privacy', exact: true }).click();
  await expect(page.getByText('Draft, not approved')).toBeVisible({ timeout: 20_000 }); await expect(page.getByText("it is not REAP's privacy policy")).toBeVisible(); expect(await page.getByText('Not decided yet:').count()).toBeGreaterThan(4);
  await expect(page).toHaveTitle(/Privacy and your data/); expect(await wide(page)).toBeLessThanOrEqual(0);
  expect((await new AxeBuilder({ page }).include('main').analyze()).violations.filter((v) => ['serious', 'critical'].includes(v.impact ?? '')).map((v) => v.id)).toEqual([]);
});

test('reading a draft is recorded for this version of this notice only, and Tropos Driver\'s notice stays unread', async ({ page }) => {
  await signedIn(page, ENERGY, 'energy.manager', '#/privacy'); const button = page.getByRole('button', { name: 'I have read this draft' });
  await button.focus(); await page.keyboard.press('Enter'); await expect(page.getByText(/You marked this version as read on/)).toBeVisible(); await expect(button).toHaveCount(0);
  await page.reload(); await expect(page.getByText(/You marked this version as read on/)).toBeVisible();
  // A newer version of the notice has to be read again.
  await page.route('**/v1/me/privacy', async (r) => { const a = await r.fetch(), b = await a.json(); await r.fulfill({ response: a, json: { ...b, notices: b.notices.map((n: any) => (n.key === 'work' ? { ...n, version: 'tropos-work-privacy-2027-01', acknowledgedAt: null, earlier: [{ version: n.version, acknowledgedAt: n.acknowledgedAt }] } : { ...n, title: `${n.title}|${n.acknowledgedAt}` })) } }); });
  const answer = page.waitForResponse((r) => r.url().endsWith('/v1/me/privacy')); await page.reload(); expect((await (await answer).json()).notices.find((n: any) => n.key === 'driver').acknowledgedAt).toBeNull();
  await expect(page.getByText(/You read an earlier version/)).toBeVisible(); await expect(button).toBeVisible();
});

test('Field shows the notice on a phone, and offline says that it needs a connection', async ({ page, context }) => {
  await page.setViewportSize({ width: 320, height: 700 }); await signedIn(page, FIELD, 'field.technician', '#/'); await page.getByRole('link', { name: 'Privacy', exact: true }).click();
  await expect(page.getByText('Draft, not approved')).toBeVisible({ timeout: 20_000 }); await expect(page.getByText('Tropos Field does not follow where you are.')).toBeVisible(); expect(await wide(page)).toBeLessThanOrEqual(0);
  await context.setOffline(true); await expect(page.getByText('Connect and sign in to read this page')).toBeVisible(); await context.setOffline(false);
  await page.getByRole('link', { name: 'Back to my visits' }).click(); await expect(page.getByRole('heading', { name: 'My visits' })).toBeVisible();
});

// Through the built application: its web server passes the file on piece by piece.
test('a customer saves the copy of their organisation, and a check without Tropos finds it whole', async ({ page }) => {
  await signedIn(page, BUILT, 'facilities', '#/privacy'); const card = page.getByRole('region', { name: 'The records of your organisation' }); await expect(card.getByText(/records now/)).toBeVisible({ timeout: 20_000 });
  const saved = page.waitForEvent('download'); await card.getByRole('button', { name: 'Download the copy' }).click(); const file = await saved;
  expect(file.suggestedFilename()).toMatch(/^tropos-harbour-\d{4}-\d{2}-\d{2}\.zip$/); await expect(card.getByText('The copy is complete on your computer')).toBeVisible();
  const said = execFileSync('node', ['scripts/check-organisation-copy.mjs', await file.path()], { encoding: 'utf8' }); expect(said).toMatch(/^Harbour Foods.*: \d{4,} records/); expect(said).toContain('Complete: every file is the one that the manifest describes.');
});

test('a copy that breaks off is not saved; staff of REAP are not offered one', async ({ page }) => {
  await page.route('**/v1/organisation/export', (r) => (r.request().method() === 'POST' ? r.fulfill({ status: 200, contentType: 'application/zip', body: 'PK half of a file, and then nothing' }) : r.fallback()));
  let files = 0; page.on('download', () => { files++; }); await signedIn(page, ENERGY, 'facilities', '#/privacy'); await page.getByRole('button', { name: 'Download the copy' }).click({ timeout: 20_000 });
  await expect(page.getByText('No copy was saved')).toBeVisible(); await expect(page.getByText(/broke off/)).toBeVisible(); expect(files).toBe(0);
  await page.goto('about:blank'); await signedIn(page, ENERGY, 'energy.manager', '#/privacy'); await expect(page.getByText('Draft, not approved')).toBeVisible({ timeout: 20_000 }); await expect(page.getByText('The records of your organisation')).toHaveCount(0);
});
