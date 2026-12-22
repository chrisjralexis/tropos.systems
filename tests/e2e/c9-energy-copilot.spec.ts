// Phase C.9.0.10C: the Energy Copilot card in Tropos Energy. The e2e API runs with AI OFF (the default), so this checks
// what every deployment shows today: the calculated indicators as evidence, no AI answer, a clear reason, nothing
// broken. The answering path is covered by the API tests (mock provider). Synthetic data only.
import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const ENERGY = 'http://127.0.0.1:5174';

test('Energy Copilot with AI off: evidence shown, no answer, reason given, accessible, no overflow at 375 px', async ({ page }) => {
  await page.goto(`${ENERGY}/?as=energy.manager%40example.invalid`);
  await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
  await page.goto(`${ENERGY}/#/site/esite_coral_resort/performance`);
  const card = page.locator('section[aria-labelledby="copilot-h"]');
  await expect(card.getByRole('heading', { name: /Energy Copilot/ })).toBeVisible();
  await card.getByRole('button', { name: 'Ask' }).click();
  await expect(card.getByRole('alert')).toHaveText(/at least three characters/);
  await card.getByRole('button', { name: 'How did this site perform over the last 30 days?' }).click();
  await expect(card.getByText('No AI explanation.')).toBeVisible();
  await expect(card.getByText('AI is switched off in this environment.')).toBeVisible();
  await expect(card.getByRole('cell', { name: 'Generation', exact: true })).toBeVisible();
  await expect(card.getByText(/not zero/)).toBeVisible();
  await expect(card).not.toContainText('currency');
  // C.10: what Tropos itself says about the figures does not depend on AI: simulated data, unconfirmed tariffs, each
  // indicator's own basis, and how current the readings are.
  await expect(card.getByRole('heading', { name: 'Before you rely on these figures' })).toBeVisible();
  await expect(card.getByText('These figures come from simulated readings, not from equipment.')).toBeVisible();
  await expect(card.getByRole('row', { name: /^Expected generation Estimated / })).toBeVisible();
  await expect(card.getByText(/Latest reading: \d{1,2} \w+ \d{4}/)).toBeVisible();
  // The rest of the Energy site page keeps working alongside it.
  await expect(page.getByText(/Daily generation and consumption|Hourly generation and consumption/)).toBeVisible();
  const axe = await new AxeBuilder({ page }).include('section[aria-labelledby="copilot-h"]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

test('Energy Copilot is not offered on a planned facility (no indicators until commissioning)', async ({ page }) => {
  await page.goto(`${ENERGY}/?as=energy.manager%40example.invalid`);
  await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
  await page.goto(`${ENERGY}/#/site/esite_reap_200kwac/performance`);
  await expect(page.getByRole('heading', { name: /REAP Conference/ })).toBeVisible();
  await expect(page.locator('section[aria-labelledby="copilot-h"]')).toHaveCount(0);
});
