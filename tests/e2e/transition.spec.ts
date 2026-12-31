// Tropos Transition (Phase 6 WS8) through its production-style server (built app + same-origin /api proxy).
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

const BASE = 'http://127.0.0.1:5176';
// Interceptors that fetch the real response must not outlive the test (see driver-charging.spec.ts).
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });
const as = async (page: Page, email: string, hash = '') => {
  await page.goto(`${BASE}/?as=${encodeURIComponent(email)}${hash}`);
  await expect(page.getByText('Energy Transition & Climate Intelligence').first()).toBeVisible();
  // Signed in as THIS account (the previous one is dropped first), not merely on the page.
  await expect(page.getByRole('button', { name: 'Sign out' })).toBeVisible();
};

test('country dashboard: published, labelled synthetic, with numerator and denominator; no serious accessibility violations', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/dashboard/GD');
  // The page-wide banner specifically: once data loads, the data-basis note also mentions synthetic data (CI flake on f627591).
  await expect(page.locator('.banner[role=note]').filter({ hasText: 'Synthetic demonstration data' })).toBeVisible();
  const share = page.locator('.tp-metric').filter({ hasText: 'Renewable generation share' });
  await expect(share).toContainText('8.4%');
  await expect(share).toContainText('of 228,760');
  await expect(page.locator('.tp-metric').filter({ hasText: 'Renewable capacity share' })).not.toContainText('8.4%');
  await expect(page.getByText(/Not an official statistic/).first()).toBeVisible();
  // Viewers do not get the review queue.
  await expect(page.getByRole('link', { name: 'Review queue' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Show table' }).first().click();
  await expect(page.getByRole('cell', { name: 'Utility-scale solar' })).toBeVisible();
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
});

test('a contributor\'s invalid file is refused with line-level reasons and nothing is stored', async ({ page }) => {
  await as(page, 'transition.contributor@example.invalid', '#/submissions/GD');
  await page.getByLabel('Title').fill('Generation 2026 (e2e)');
  await page.getByLabel(/Source of the data/).fill('Utility monthly returns (e2e test)');
  await page.getByLabel('CSV').fill('system_id,period,metric,technology,value,data_status,note\nGD-MAIN,2026,generation_mwh,wind,,reported,');
  await page.getByLabel(/^Period/).fill('2026');
  await page.getByRole('button', { name: 'Validate and submit' }).click();
  await expect(page.getByRole('alert')).toContainText('missing is never zero');
});

test('review queue for the regulator; regional view excludes a country that has not opted in', async ({ page }) => {
  await as(page, 'transition.reviewer@example.invalid', '#/review/GD');
  await expect(page.getByRole('heading', { name: 'Review queue' })).toBeVisible();
  await expect(page.getByText('Electricity generation 2025, revised (synthetic, awaiting review)')).toBeVisible();
  await as(page, 'transition.regional@example.invalid', '#/regional');
  await expect(page.getByRole('heading', { name: 'Regional comparison' })).toBeVisible();
  const countries = page.getByRole('group', { name: 'Countries to compare' });
  await expect(countries.getByRole('button', { name: /Synthetic Island A/ })).toBeVisible();
  await expect(countries.getByRole('button', { name: /Synthetic Island B/ })).toHaveCount(0);
  await expect(page.getByText(/Not shown: Synthetic Island B .*has not opted in/)).toBeVisible();
});

// ── Phase 6.1 ──

test('sign-in fails closed: if Tropos Core cannot confirm the sign-in mode, no demonstration accounts are offered', async ({ page }) => {
  await page.route('**/api/v1/meta', (r) => r.abort());
  await page.goto(BASE);
  await expect(page.getByRole('alert')).toContainText('sign-in is unavailable');
  await expect(page.getByRole('button', { name: /Statistics officer/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
  await page.unroute('**/api/v1/meta');
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('button', { name: /Statistics officer/ })).toBeVisible();
});

test('a slow answer for an earlier period never replaces the period chosen since', async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((r) => { release = r; });
  await page.route('**/dashboard?period=2023', async (route) => { const res = await route.fetch(); await held; await route.fulfill({ response: res }); });
  await as(page, 'transition.viewer@example.invalid', '#/dashboard/GD');
  const share = page.locator('.tp-metric').filter({ hasText: 'Renewable generation share' });
  await expect(share).toContainText('8.4%');
  await page.getByLabel('Period').selectOption('2023');      // held
  await expect(page.getByRole('status')).toContainText('Loading Grenada, 2023');
  await page.getByLabel('Period').selectOption('2024');      // answered at once
  await expect(page.getByText('National energy dashboard · 2024')).toBeVisible();
  release();                                                   // the stale 2023 answer now arrives
  await page.waitForTimeout(300);
  await expect(page.getByText('National energy dashboard · 2024')).toBeVisible();
});

test('an incomplete national dataset gives unavailable indicators with the reason, never an understated share', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/dashboard/GD');
  await page.getByLabel('Period').selectOption('2023');
  const share = page.locator('.tp-metric').filter({ hasText: 'Renewable generation share' });
  await expect(share).toContainText('—');
  await expect(share).toContainText('INCOMPLETE');
  await expect(share).toContainText(/GD-CARRIACOU: solar_distributed \(not declared\)/);
  await expect(share).toContainText(/GD-PM/);
  await share.getByText('How this is calculated').click(); // C.10.3C: the method is one step away, not on every tile
  await share.getByRole('link', { name: 're_generation_share@2.0' }).click();
  await expect(page.getByRole('heading', { name: 'Indicator and methodology register' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 're_generation_share@1.0' })).toContainText('retired');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
});

test('NDC targets are compared with a comparable indicator; the declared status is kept apart', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/ndc/GD');
  // The first E-1 row is the targets table (the trajectory table below also lists E-1).
  const e1 = page.getByRole('row').filter({ hasText: 'E-1' }).first();
  await expect(e1).toContainText('8.4 %');
  await expect(e1).toContainText('41.6 percentage points to go');
  await expect(e1).toContainText('declared baseline');
  await expect(e1).toContainText('declared, not calculated');
  await expect(page.getByRole('row').filter({ hasText: 'X-1' }).first()).toContainText('greenhouse-gas inventory');
});

test('a corrected dataset supersedes the earlier release, which stays readable; a manifest is recorded', async ({ page }) => {
  const REV = 'Electricity generation 2025, revised';
  const stateOf = async () => (await page.getByRole('row').filter({ hasText: REV }).locator('.pill').first().textContent())?.trim();
  // Each step runs only if the dataset is still at that state (safe under a CI retry).
  await as(page, 'transition.reviewer@example.invalid', '#/review/GD');
  await expect(page.getByRole('row').filter({ hasText: REV })).toBeVisible();
  if ((await stateOf()) === 'validated') {
    await page.getByRole('row').filter({ hasText: REV }).getByRole('button', { name: 'Mark reviewed' }).click();
    await expect(page.getByRole('status')).toContainText('review recorded');
  }
  await as(page, 'transition.publisher@example.invalid', '#/review/GD');
  const row = page.getByRole('row').filter({ hasText: REV });
  // Wait until the queue has loaded (the row, or an empty queue after a retry) before reading its state.
  await expect(row.or(page.getByText('Nothing here.'))).toBeVisible();
  if (await row.count() && (await stateOf()) === 'reviewed') {
    await row.getByRole('button', { name: 'Approve' }).click();
    await expect(page.getByRole('status')).toContainText('approve recorded');
    await expect(row.locator('.pill').first()).toHaveText('approved');
  }
  if (await row.count() && (await stateOf()) === 'approved') {
    await row.getByRole('button', { name: 'Publish' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Publish dataset' }).click();
    await expect(page.getByRole('status')).toContainText('release manifest');
  }
  await page.goto(`${BASE}/#/submissions/GD`);
  await expect(page.getByRole('row').filter({ hasText: 'Electricity generation 2025 (synthetic)' })).toContainText('superseded');
  await expect(page.getByRole('row').filter({ hasText: REV })).toContainText('published');
  await page.goto(`${BASE}/#/reports/GD`);
  await expect(page.getByText(/release manifest [0-9a-f]{12}…/)).toBeVisible();
});

// ── Phase 6.2 ──

test('monthly analytics: an incomplete month is a gap, not zero; a part year is labelled year to date; accessible', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/analytics/GD');
  await expect(page.getByRole('heading', { name: 'Monthly and annual analytics' })).toBeVisible();
  await page.getByRole('button', { name: 'Show table' }).first().click();
  const oct = page.getByRole('row').filter({ hasText: '2026-10' }).first();
  await expect(oct).toContainText('—');
  await expect(oct).not.toContainText(/\b0\.0\b/);
  await expect(page.getByRole('row').filter({ hasText: '2026-09' }).first()).toContainText(/\d+\.\d/);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  await page.getByLabel('View').selectOption('annual');
  await expect(page.getByRole('row').filter({ hasText: /^2026/ }).last()).toContainText('Year to date (January–09)');
  await expect(page.getByRole('row').filter({ hasText: /^2025/ }).last()).toContainText('Complete year');
  await page.getByLabel('Boundary').selectOption({ label: 'Carriacou' });
  await expect(page.getByText(/to 2026/).first()).toBeVisible();
});

test('data quality and per-country approvals: overdue data, gaps, synthetic approvals labelled; accessible', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/quality/GD');
  await expect(page.getByRole('heading', { name: /National data quality/ })).toBeVisible();
  await expect(page.getByRole('row', { name: /^capacity 2023 / })).toContainText('OVERDUE');
  await expect(page.getByText(/illustrative until agreed/)).toBeVisible();
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  await page.goto(`${BASE}/#/methodology/GD`);
  await expect(page.getByRole('heading', { name: 'Approvals in this jurisdiction' })).toBeVisible();
  const row = page.getByRole('row').filter({ hasText: 're_generation_share@2.0' }).first();
  await expect(row).toContainText('APPROVED');
  await expect(row).toContainText('SYNTHETIC');
  await expect(page.getByRole('row').filter({ hasText: 're_supply_share@1.0' }).first()).toContainText('NOT APPROVED');
});

test('guided submission: template for the country\'s systems, a check that stores nothing, row-level guidance', async ({ page }) => {
  await as(page, 'transition.contributor@example.invalid', '#/submissions/GD');
  await page.getByLabel(/^Period/).fill('2026-11');
  const dl = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download template' }).click();
  expect((await dl).suggestedFilename()).toBe('tropos-GD-generation-2026-11-template.csv');
  await expect(page.getByLabel('CSV')).toHaveValue(/GD-CARRIACOU,2026-11,generation_mwh,wind,,,/);
  await page.getByRole('button', { name: 'Check file' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Not ready' })).toContainText('would be version 1');
  await expect(page.getByRole('alert')).toContainText('State every row');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
});

test('project register: stages apart, pipeline scenario labelled as a projection; NDC workspace shows milestones and policies', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/register/GD');
  await expect(page.getByRole('row', { name: /^approved 1 10/ })).toBeVisible();
  const sc = page.getByRole('note', { name: 'Pipeline scenario' });
  await expect(sc).toContainText('SCENARIO — not installed capacity');
  await expect(sc).toContainText('PROJECTION');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  await page.goto(`${BASE}/#/ndc/GD`);
  await expect(page.getByRole('heading', { name: 'Trajectories, interim milestones and projections' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Planned pipeline (synthetic)' })).toContainText('2027: 20 %');
  await expect(page.getByRole('row').filter({ hasText: 'National energy policy (synthetic)' }).first()).toContainText('superseded');
});

test('reports: monthly, quality, pipeline and evidence downloads; release history with verified manifests; public page disabled; accessible', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/reports/GD');
  const dl = page.getByRole('region', { name: 'Report downloads' });
  for (const [button, file] of [['Monthly CSV', 'tropos-transition-GD-2025-monthly.csv'], ['Quality CSV', 'tropos-transition-GD-data-quality.csv'], ['Pipeline CSV', 'tropos-transition-GD-pipeline.csv'], ['Evidence JSON', 'tropos-transition-GD-2025-evidence.json']]) {
    const d = page.waitForEvent('download');
    await dl.getByRole('button', { name: button }).click();
    expect((await d).suggestedFilename()).toBe(file);
  }
  const hist = page.getByRole('region', { name: 'Release history' });
  await expect(hist.getByText('verified').first()).toBeVisible();
  await expect(hist.getByText('hash mismatch')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Public release page' }).getByRole('button', { name: 'Publish public page' })).toBeDisabled();
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
  await as(page, 'transition.regional@example.invalid', '#/regional');
  await expect(page.getByRole('note', { name: 'Comparability' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Grenada' }).first()).toContainText('Grenada main grid');
});

// Phase 6.7 public data. Responses for /profile and /compare are SYNTHETIC (dataset version 2099, invented values) so the
// tests check the rendering rules deterministically; /sources is the real register served by Core.
const synthObs = (rows: [string, number | null][]) => rows.map(([period, value]) => ({ period, value, provenance: value == null ? 'unavailable' : 'publicly_reported', datasetVersion: '2099-01-01', retrievedAt: '2099-02-01T00:00:00.000Z', originalRef: 'synthetic', superseded: false }));
const IEA_PROVIDER = 'IEA Energy Statistics Data Browser, International Energy Agency (IEA)';
// displayOnly: a synthetic licence that allows display but not the API, export or derived figures.
const synthInd = (code: string, name: string, unit: string, rows: [string, number | null][], displayOnly = false) => ({
  source: 'worldbank.wdi', code, name, unit, decimals: unit === '%' ? 1 : 0, definition: 'Synthetic definition', limitations: null, provider: 'Synthetic provider',
  originalUrl: 'https://data.worldbank.org/country/grenada', metadataRef: null, licence: { status: 'green', name: 'CC BY 4.0', url: null, evidence: 'synthetic' },
  uses: { display: true, api: !displayOnly, export: !displayOnly, derive: !displayOnly }, exportable: !displayOnly,
  attribution: 'Source: World Bank, World Development Indicators (CC BY 4.0), dataset version 2099-01-01. Original data: Synthetic provider. Shown by Tropos without endorsement by the publisher or the data provider.',
  observations: synthObs(rows),
});
// Reference-only (Phase 6.7.3): commercial display not confirmed, so the API sends metadata and no values.
const synthRestricted = (code: string, name: string) => ({ source: 'worldbank.wdi', code, name, unit: '%', provider: IEA_PROVIDER, publisher: 'World Bank', dataset: 'World Development Indicators', originalUrl: 'https://data.worldbank.org/country/grenada', licenceStatus: 'green', evidence: 'synthetic', reason: 'Values held for internal licence review only.' });
const routeProfile = (page: Page, indicators: unknown[], restricted: unknown[] = []) => page.route(/\/v1\/public-data\/profile\?/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ territory: 'GD', note: 'Public reference statistics; not Tropos-connected assets.', use: 'display', indicators, restricted }) }));

test('Phase 6.7: Grenada public profile — each figure with its year, "—" for unpublished, IEA reference-only, attribution, correct banner', async ({ page }) => {
  await routeProfile(page, [
    synthInd('SP.POP.TOTL', 'Population, total', 'people', [['2097', 117303], ['2098', null]]),
    synthInd('EG.ELC.ACCS.ZS', 'Access to electricity (% of population)', '%', [['2093', 1.96573875802998], ['2097', null]]),
    synthInd('NY.GDP.MKTP.CD', 'GDP (current US$)', 'USD', [['2096', null], ['2097', null]]),
  ], [synthRestricted('EG.ELC.RNEW.ZS', 'Renewable electricity output (% of total electricity output)'), synthRestricted('EG.USE.ELEC.KH.PC', 'Electric power consumption (kWh per capita)')]);
  await page.goto(`${BASE}/?as=${encodeURIComponent('transition.viewer@example.invalid')}#/public/GD`);
  await expect(page.getByRole('heading', { name: /Public reference data · Grenada/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Real public statistics on this page.')).toBeVisible(); // not "Grenada figures are invented"
  await expect(page.getByText(/Grenada figures are invented/)).toHaveCount(0);
  await expect(page.getByText('117,303').first()).toBeVisible();
  await expect(page.getByText(/2097 · publicly reported · latest published/).first()).toBeVisible(); // the latest year WITH a value
  await expect(page.getByText('1.97 %').first()).toBeVisible(); // small shares keep two decimals, not "2 %"
  await expect(page.getByText(/2093 · publicly reported · historical, not current/).first()).toBeVisible(); // 4 years older than the newest value
  await expect(page.getByText('Not published by the source for this country')).toBeVisible();
  await expect(page.getByText(/no value published/)).toBeVisible();
  // IEA-derived series: named, linked and attributed, never with values.
  const ref = page.getByRole('region', { name: 'Reference only: values not shown' });
  await expect(ref).toContainText('Renewable electricity output');
  await expect(ref).toContainText('original data: IEA Energy Statistics Data Browser');
  // Charts mark unpublished years as gaps, never zero: the accessible chart text says "no data".
  await expect(page.getByRole('img', { name: /Access to electricity.*2097 no data/ })).toBeVisible();
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
});

test('Phase 6.7: with nothing cleared, the public profile says so instead of showing empty figures', async ({ page }) => {
  await routeProfile(page, []);
  await page.goto(`${BASE}/?as=${encodeURIComponent('transition.viewer@example.invalid')}#/public/GD`);
  await expect(page.getByText(/No public indicator is cleared for display/)).toBeVisible({ timeout: 20_000 });
});

test('Phase 6.7: compare countries — same indicator and year, coverage stated, no series vs not published, not ranked or exported when the licence forbids', async ({ page }) => {
  await page.route(/\/v1\/public-data\/compare\?/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
    indicator: synthInd('EG.ELC.ACCS.ZS', 'Access to electricity (% of population)', '%', [], true), year: '2097', rankable: false,
    coverage: { selected: 3, withValue: 1, noSeries: 1 }, note: 'x',
    rows: [{ territory: 'GD', name: 'Grenada', wbCovered: true, status: 'value', value: 1.5, latest: { period: '2097', value: 1.5 }, stale: false },
      { territory: 'BB', name: 'Barbados', wbCovered: true, status: 'unavailable', value: null, latest: { period: '2090', value: 9 }, stale: true },
      { territory: 'MS', name: 'Montserrat', wbCovered: false, status: 'no_series', value: null, latest: null, stale: false }],
    series: { GD: [{ period: '2097', value: 1.5 }], BB: [{ period: '2097', value: null }], MS: [] },
  }) }));
  await page.goto(`${BASE}/?as=${encodeURIComponent('transition.viewer@example.invalid')}#/public/GD`);
  await page.getByRole('button', { name: 'Compare countries' }).click();
  await expect(page.getByRole('heading', { name: /Compare countries/ })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('status')).toContainText('1 of 3 selected territories have a value for 2097; 1 has no series in this dataset. This is not complete CARICOM coverage.');
  await expect(page.getByRole('status')).toContainText('Not ranked');
  await expect(page.getByRole('row', { name: /Barbados/ })).toContainText('— not published');
  await expect(page.getByRole('row', { name: /Barbados/ })).toContainText('STALE');
  await expect(page.getByRole('row', { name: /Montserrat/ })).toContainText('no series');
  await expect(page.getByRole('button', { name: /Export comparison/ })).toHaveCount(0); // synthetic display-only licence: not exportable
  await expect(page.getByText(/average/i).first()).toContainText(/No regional average is calculated/);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
});

test('Phase 6.7: sources and documents — licence statuses, NDC as a reference pending clearance, unverified membership disclosed', async ({ page }) => {
  await page.goto(`${BASE}/?as=${encodeURIComponent('transition.viewer@example.invalid')}#/public/GD`);
  await page.getByRole('button', { name: 'Sources and documents' }).click();
  await expect(page.getByRole('row', { name: /IRENA/ })).toContainText('RED', { timeout: 20_000 });
  await expect(page.getByRole('row', { name: /World Development Indicators/ })).toContainText('AMBER');
  await expect(page.getByRole('link', { name: /Grenada — Nationally Determined Contribution \(NDC 3\.0\)/ })).toHaveAttribute('href', 'https://unfccc.int/sites/default/files/2026-10/NDC_Grenada_2025-v4-WEB.pdf');
  await expect(page.getByText('EXTRACTION PENDING CLEARANCE')).toBeVisible();
  await expect(page.getByText(/Not yet verified: caricom\.org and oecs\.int/)).toBeVisible();
  await expect(page.getByText(/This registry lists 15 \+ 7/)).toBeVisible(); // owner reports 8 associates: gap disclosed
  await expect(page.getByRole('row', { name: /Montserrat/ })).toContainText('No series');
  await expect(page.getByRole('row', { name: /Montserrat/ })).toContainText('Via administering state (GB)');
  await expect(page.getByRole('row', { name: /Martinique/ })).toContainText('from 2026-06-16');
  await expect(page.getByRole('row', { name: /Martinique/ })).toContainText('owner-reported, to verify');
  await expect(page.getByRole('row', { name: /Saint Martin/ })).toContainText('French overseas collectivity');
  await expect(page.getByRole('region', { name: 'Territories' }).getByRole('row', { name: /^Grenada GD/ })).toContainText('Own NDC (UNFCCC Party)');
});

test('C.4 MRV-02/03: an incomplete year shows "at least" subtotals with the missing systems; the regional view says insufficient information', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/dashboard/GD');
  await page.getByLabel('Period').selectOption('2023');
  const mix = page.getByRole('region', { name: /Electricity generation by technology, 2023/ });
  await expect(mix.getByRole('note')).toContainText('reported subtotals (lower bounds)');
  await mix.getByRole('button', { name: 'Show table' }).click();
  await expect(mix.getByRole('row').filter({ hasText: 'Distributed (rooftop) solar' })).toContainText('≥ 4,300');
  await expect(mix.getByRole('row').filter({ hasText: 'Distributed (rooftop) solar' })).toContainText('GD-PM not reported');
  // The original case of MRV-03: Grenada and Island A, where neither has a usable value for 2023.
  await as(page, 'transition.regional@example.invalid', '#/regional?c=GD,XA&p=2023');
  const note = page.getByRole('note', { name: 'Comparability' });
  await expect(note).toContainText('None of these indicators can be compared across both countries.');
  await expect(note).toContainText('Synthetic Island A (fictional): No published data for 2023.');
  await expect(page.getByRole('region', { name: 'Renewable share of generation', exact: true })).toContainText(/insufficient information/i);
});

test('C.5.2 onboarding: a platform administrator sees only Onboarding; Check validates without writing; Apply creates; errors are explained', async ({ page }) => {
  await page.goto(`${BASE}/?as=${encodeURIComponent('admin@example.invalid')}#/onboarding`);
  await expect(page.getByRole('heading', { name: 'Jurisdiction onboarding' })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Platform administrator · onboarding only')).toBeVisible();
  const nav = page.getByRole('navigation', { name: 'Sections' });
  await expect(nav.getByRole('link')).toHaveText(['Onboarding']); // no country data, no regional view
  const table = page.getByRole('region', { name: 'Jurisdictions' });
  await expect(table.getByRole('row').filter({ has: page.getByRole('cell', { name: 'GD', exact: true }) })).toContainText('DEMONSTRATION');
  // The status must be chosen: Core refuses a jurisdiction without it.
  const add = page.getByRole('region', { name: 'Add a jurisdiction' }).or(page.locator('section', { has: page.getByRole('heading', { name: 'Add a jurisdiction' }) }));
  await add.getByLabel('Code (ISO 3166-1 alpha-2)').fill('XE');
  await add.getByLabel('Name').fill('Island E (fictional demonstration, e2e)');
  await add.getByRole('button', { name: 'Apply' }).click();
  await expect(add.getByRole('alert')).toContainText(/validation failed|demonstration/i);
  await add.getByLabel('Demonstration (synthetic data only)').check();
  await add.getByRole('button', { name: 'Check' }).click();
  await expect(add.getByRole('status')).toContainText('Check passed: would be created (nothing written)');
  await expect(table.getByRole('row').filter({ has: page.getByRole('cell', { name: 'XE', exact: true }) })).toHaveCount(0);
  await add.getByRole('button', { name: 'Apply' }).click();
  await expect(add.getByRole('status')).toContainText('created');
  await expect(table.getByRole('row').filter({ has: page.getByRole('cell', { name: 'XE', exact: true }) })).toBeVisible();
  await table.getByRole('row').filter({ has: page.getByRole('cell', { name: 'XE', exact: true }) }).getByRole('button', { name: 'Open' }).click();
  await expect(page.getByRole('heading', { name: 'XE: configuration' })).toBeVisible();
  await expect(page.getByRole('list', { name: 'Software readiness checks' })).toContainText('✗ At least one participating agency');
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
});

test('C.6.2 institutional invitation: an administrator invites, the person accepts once and sees only that jurisdiction', async ({ page, browser }) => {
  const email = `xa.e2e.${Date.now()}@example.invalid`;
  await page.goto(`${BASE}/?as=${encodeURIComponent('admin@example.invalid')}#/onboarding`);
  await expect(page.getByRole('heading', { name: 'Jurisdiction onboarding' })).toBeVisible({ timeout: 20_000 });
  const table = page.getByRole('region', { name: 'Jurisdictions' });
  await table.getByRole('row').filter({ has: page.getByRole('cell', { name: 'XA', exact: true }) }).getByRole('button', { name: 'Open' }).click();
  await expect(page.getByRole('heading', { name: 'XA: configuration' })).toBeVisible();
  const inv = page.locator('section', { has: page.getByRole('heading', { name: 'XA: configuration' }) });
  await inv.getByLabel('E-mail', { exact: true }).fill(email);
  await inv.getByLabel('Agency').last().selectOption({ index: 1 });
  await inv.getByLabel('Role').last().selectOption('viewer');
  await page.getByRole('heading', { name: /Invite a person/ }).scrollIntoViewIfNeeded();
  const buttons = inv.getByRole('button', { name: 'Apply' });
  await buttons.last().click();
  const status = inv.getByRole('status').filter({ hasText: 'Sandbox acceptance link' });
  await expect(status).toBeVisible();
  const link = (await status.textContent())!.match(/https?:\/\/\S+\?invite=[\w-]+/)![0];
  await expect(page.getByRole('region', { name: 'Invitations' })).toContainText(email);

  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await p2.goto(link);
  await expect(p2.getByRole('heading', { name: 'Accept your Tropos Transition invitation' })).toBeVisible({ timeout: 20_000 });
  await p2.getByLabel(/Your name/).fill('SYNTHETIC Island A statistician');
  await p2.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(p2.getByText(/Island A energy office \(fictional\) · viewer/)).toBeVisible({ timeout: 20_000 });
  await expect(p2.getByRole('combobox', { name: 'Country' }).locator('option')).toHaveCount(1); // one jurisdiction only
  await expect(p2.getByRole('button', { name: 'Accept invitation' })).toHaveCount(0);
  // The same link again: refused.
  const p3 = await (await browser.newContext()).newPage();
  await p3.goto(link);
  await p3.getByLabel(/Your name/).fill('Someone else');
  await p3.getByRole('button', { name: 'Accept invitation' }).click();
  await expect(p3.getByRole('alert')).toContainText(/invalid, used, revoked(, replaced)? or expired/);
  await page.reload();
  await page.goto(`${BASE}/#/onboarding`);
  await table.getByRole('row').filter({ has: page.getByRole('cell', { name: 'XA', exact: true }) }).getByRole('button', { name: 'Open' }).click();
  await expect(page.getByRole('region', { name: 'Invitations' }).getByRole('row').filter({ hasText: email })).toContainText('accepted');
});

// C.9.0 (TRN-01): revoking asks for confirmation; a failure is shown on the page (role=alert), not in a browser alert box.
test('C.9 invitation revocation is confirmed, and a failed revocation is reported inline', async ({ page }) => {
  const email = `xa.revoke.${Date.now()}@example.invalid`;
  await page.goto(`${BASE}/?as=${encodeURIComponent('admin@example.invalid')}#/onboarding`);
  await expect(page.getByRole('heading', { name: 'Jurisdiction onboarding' })).toBeVisible({ timeout: 20_000 });
  const table = page.getByRole('region', { name: 'Jurisdictions' });
  await table.getByRole('row').filter({ has: page.getByRole('cell', { name: 'XA', exact: true }) }).getByRole('button', { name: 'Open' }).click();
  const inv = page.locator('section', { has: page.getByRole('heading', { name: 'XA: configuration' }) });
  await inv.getByLabel('E-mail', { exact: true }).fill(email);
  await inv.getByLabel('Agency').last().selectOption({ index: 1 });
  await inv.getByLabel('Role').last().selectOption('viewer');
  await inv.getByRole('button', { name: 'Apply' }).last().click();
  await expect(inv.getByRole('status').filter({ hasText: 'Sandbox acceptance link' })).toBeVisible();
  const row = page.getByRole('region', { name: 'Invitations' }).getByRole('row').filter({ hasText: email });
  const ask = page.getByRole('dialog', { name: 'Revoke this invitation?' });
  // The question is part of the page (C.10.6); the browser's own box, which this would leave open, is never used.
  const boxes: string[] = []; page.on('dialog', (d) => { boxes.push(d.type()); void d.dismiss(); });
  // 1. Cancelled confirmation: nothing happens.
  await row.getByRole('button', { name: 'Revoke' }).click();
  await ask.getByRole('button', { name: 'Cancel' }).click();
  await expect(ask).toBeHidden();
  await expect(row).toContainText('pending');
  // 2. The server fails: the reason appears on the page.
  await page.route('**/invitations/*/revoke', (r) => r.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: { code: 'internal', message: 'synthetic failure' } }) }));
  await row.getByRole('button', { name: 'Revoke' }).click();
  await ask.getByRole('button', { name: 'Revoke invitation' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'The invitation was not revoked' })).toBeVisible();
  // 3. Confirmed and successful.
  await page.unroute('**/invitations/*/revoke');
  await row.getByRole('button', { name: 'Revoke' }).click();
  await ask.getByRole('button', { name: 'Revoke invitation' }).click();
  await expect(page.getByText('Invitation revoked. Its link no longer works.')).toBeVisible();
  await expect(row).toContainText('revoked');
  expect(boxes).toEqual([]);
});

test('reporting periods: calendar default, a publisher records the institution\'s fiscal year, views derive from monthly data (C.9.4.7)', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/methodology/GD');
  const panel = page.getByRole('region', { name: 'Reporting periods' });
  await expect(panel.getByRole('heading', { name: 'Reporting periods' })).toBeVisible();
  await expect(panel.getByText('Record this institution\'s reporting convention')).toHaveCount(0); // viewers cannot record one
  await as(page, 'transition.publisher@example.invalid', '#/methodology/GD');
  await panel.getByText('Record this institution\'s reporting convention').click();
  await panel.getByLabel('Year starts in').selectOption('4');
  await panel.getByLabel('Authority reference').fill('Synthetic e2e decision E2E-FY-01');
  const record = panel.getByRole('button', { name: 'Record convention' });
  await expect(record).toBeDisabled(); // explicit confirmation required
  await panel.getByLabel('The institution has adopted this convention').check();
  await record.click();
  await expect(page.getByText(/Recorded as version \d+\. Published releases are unchanged\.|already the convention in force/)).toBeVisible();
  await expect(panel.getByText(/Fiscal year starting in April/)).toBeVisible();
  await expect(panel.getByText(/^FY\d{4}\/\d{2}/).first()).toBeVisible();
  const r = await new AxeBuilder({ page }).include('[aria-label="Reporting periods"]').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
});

test('Journey H (C.9.6.3): executive dashboard → period → summary → analytics and methodology → back keeps jurisdiction and period', async ({ page }) => {
  await as(page, 'transition.viewer@example.invalid', '#/dashboard/GD');
  const headline = page.getByRole('group', { name: 'Headline indicators' });
  await expect(headline.locator('.tp-metric')).toHaveCount(4); // C.10.3C: installed capacity is a headline figure too
  await expect(page.getByText(/Renewables generated .* of electricity/)).toBeVisible();
  await expect(page.getByText(/Reporting coverage: \d+ of \d+ datasets published/)).toBeVisible();
  // Raw identifiers are secondary: present, but inside a collapsed section.
  await expect(page.getByText('Sources and identifiers used for', { exact: false })).toBeVisible();
  await expect(page.getByText(/Datasets used:/)).toBeHidden();
  const period = await page.getByLabel('Period').inputValue();
  const card = page.locator('section.tp-card').filter({ hasText: 'Reporting coverage' });
  await card.getByRole('link', { name: 'Monthly analytics' }).click();
  await expect(page).toHaveURL(new RegExp(`#/analytics/GD\\?period=${period}`));
  await page.goBack();
  await expect(page).toHaveURL(/#\/dashboard\/GD/);
  await expect(page.getByLabel('Period')).toHaveValue(period);
  await card.getByRole('link', { name: 'Methodology' }).click();
  await expect(page).toHaveURL(/#\/methodology\/GD/);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => v.id)).toEqual([]);
});
