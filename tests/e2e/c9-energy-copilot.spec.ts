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
  const typed = card.getByLabel('Your question');
  await expect(typed).toBeFocused(); // C.10.6: the field says what is wrong, and has the keyboard
  await expect(typed).toHaveAccessibleDescription(/at least three characters/);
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

// C.10.6: an answer stood under the next question until that one was answered, and named its evidence without the figures.
test('Energy Copilot: an answer belongs to its question, shows its evidence, and says what is missing; a failure can be asked again', async ({ page }) => {
  const E = (ref: string, label: string, value: number | null, unit: string, more = {}) => ({ ref, label, value, unit, quality: 'simulated', ...more });
  const answer = { dataBasis: 'synthetic', period: { from: '2026-11-23', to: '2026-12-22' }, timezone: 'America/Grenada', latestReading: '2026-12-22T20:00:00.000Z', notice: 'SYNTHETIC notice.', cautions: [{ kind: 'synthetic', text: 'These figures come from simulated readings, not from equipment.' }],
    evidence: [E('context:period', 'Period', null, ''), E('kpi:generation', 'Generation', 23373.4, 'kWh'), E('kpi:expected', 'Expected generation', 24700, 'kWh', { estimate: true }), E('kpi:irradiation', 'Measured irradiation', null, 'kWh/m²')],
    answer: { summary: 'SYNTHETIC summary.', limitations: ['The AI model chose which statements to show.'], findings: [
      { statement: 'Generation was below what was expected.', kind: 'observation', evidence: ['kpi:generation', 'kpi:expected'] },
      { statement: 'A possible cause: soiling.', kind: 'hypothesis', evidence: ['kpi:generation'] }, { statement: 'Worth checking: string currents.', kind: 'check', evidence: ['kpi:generation'] }] },
    ai: { status: 'ok', provider: 'mock', model: 'mock', costUsd: 0, cached: false } };
  let release = () => { /* set below */ }, n = 0;
  await page.route(/\/copilot$/, async (route) => {
    n += 1;
    if (n === 2) { await new Promise<void>((r) => { release = r; }); return route.fulfill({ status: 503, json: { error: { code: 'unavailable', message: 'busy' } } }); }
    return route.fulfill({ json: answer });
  });
  await page.goto(`${ENERGY}/?as=energy.manager%40example.invalid#/site/esite_coral_resort/performance`);
  const card = page.locator('section[aria-labelledby="copilot-h"]');
  await card.getByRole('button', { name: 'How did this site perform over the last 30 days?' }).click();
  await expect(card.getByRole('heading', { name: /What the figures say/ })).toBeVisible();
  await expect(card.getByText('Based on Generation: 23,373.4 kWh (simulated) · Expected generation: 24,700 kWh (estimated, simulated)')).toBeVisible();
  await expect(card.getByText('Nobody has confirmed these. They need a look on site.')).toBeVisible();
  await expect(card.getByRole('heading', { name: /What to check/ })).toBeVisible();
  await expect(card.getByText(/^Measured irradiation\. There is no value for it in this period/)).toBeVisible();
  const axe = await new AxeBuilder({ page }).include('section[aria-labelledby="copilot-h"]').withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).analyze();
  expect(axe.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  // The next question: nothing of the answer before while it is on its way, nor when it fails.
  await card.getByLabel('Your question').fill('Why was generation low?');
  await card.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(card.getByText('Why was generation low?', { exact: true })).toBeVisible();
  await expect(card.getByText('SYNTHETIC summary.')).toHaveCount(0);
  await expect(card.getByText(/Tropos works out the indicators/)).toBeVisible();
  release();
  await expect(card.getByText('This question could not be answered')).toBeVisible();
  await expect(card.getByText('SYNTHETIC summary.')).toHaveCount(0);
  await card.getByRole('button', { name: 'Try again' }).click();
  await expect(card.getByText('SYNTHETIC summary.')).toBeVisible();
  await expect(card.getByText('Why was generation low?', { exact: true })).toBeVisible();
});

test('Energy Copilot is not offered on a planned facility (no indicators until commissioning)', async ({ page }) => {
  await page.goto(`${ENERGY}/?as=energy.manager%40example.invalid`);
  await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
  await page.goto(`${ENERGY}/#/site/esite_reap_200kwac/performance`);
  await expect(page.getByRole('heading', { name: /REAP Conference/ })).toBeVisible();
  await expect(page.locator('section[aria-labelledby="copilot-h"]')).toHaveCount(0);
});
