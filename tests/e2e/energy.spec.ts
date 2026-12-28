import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

/** Open a section of the site page (Phase 5.3 tabs; the tab is part of the URL). */
const tab = async (page: import('@playwright/test').Page, name: string) => {
  await page.getByRole('navigation', { name: 'Site sections' }).getByRole('link', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('navigation', { name: 'Site sections' }).getByRole('link', { name: new RegExp(`^${name}`) })).toHaveAttribute('aria-current', 'page');
};

const signIn = async (page: import('@playwright/test').Page, label: string) => {
  await page.goto('http://127.0.0.1:5174/');
  await page.getByRole('button', { name: new RegExp(label) }).click();
  await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
};

/** The portfolio's own table; named, so that another table on the page is never counted. */
const siteRows = (page: Page) => page.getByRole('table', { name: /^Energy sites/ }).locator('tbody tr');

test('asset manager sees the portfolio with provenance and opens a site', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  // Four operating sites plus the planned 200 kWac facility.
  await expect(siteRows(page)).toHaveCount(5);
  await expect(page.getByText('SYNTHETIC DATA · MONITOR ONLY')).toBeVisible();
  // C.9.6: the portfolio workspace shows lifecycle as a badge and keeps planned facilities out of the attention queue.
  await expect(page.getByRole('row', { name: /REAP Conference/ }).getByText('Planned', { exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Needs attention' })).toBeVisible();
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Coral Cove/ }).click();
  await expect(page.getByText('Daily generation and consumption')).toBeVisible();
  // C.9.5: the advisory recommendation lives on Performance; the Overview stays concise.
  await expect(page.getByText(/Decision support only/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Show table' }).click();
  await expect(page.locator('table').first()).toContainText('kWh');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Coral Cove/ }).click();
  await tab(page, 'Performance');
  await expect(page.getByText(/Decision support only/)).toBeVisible();
});

test('planned facility shows no data rather than invented figures', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /200 kWac/ }).click();
  // Phase 6 WS5: REAP's St Andrew facility as a project record; no commissioning date is known (the old fixture invented one).
  await expect(page.getByText(/223\.2 kWp \/ 200 kW AC · REAP project record/)).toBeVisible();
  await expect(page.getByText(/planned, not yet commissioned/)).toBeVisible();
  await expect(page.getByText('Planned facility — no telemetry until commissioning')).toBeVisible();
  await expect(page.getByText('Add equipment')).toHaveCount(0);
  // C.9.5: the Overview summarises setup; the checklists live on "Setup & commissioning".
  await expect(page.getByRole('heading', { name: 'Setup', exact: true })).toBeVisible();
  await expect(page.getByText(/no commissioning record yet/)).toBeVisible();
  await tab(page, 'Setup & commissioning');
  await expect(page.getByRole('heading', { name: /^Onboarding · \d+ of \d+ steps complete, \d+ not needed yet$/ })).toBeVisible(); // a planned facility: what comes later is counted (C.10.9)
  // C.9.4.4: it becomes operating only through an accepted commissioning record; the checklist is shown, nothing accepted.
  const com = page.locator('section', { has: page.getByRole('heading', { name: 'Commissioning and acceptance' }) });
  await expect(com.getByRole('heading', { name: 'Commissioning and acceptance' })).toBeVisible();
  await expect(com.getByText(/Planned · no target date recorded|target .* \(a plan, not a commissioning date\)|no target date recorded/).first()).toBeVisible();
  await expect(com.getByText(/IEC 62446-1/)).toBeVisible();
  await expect(com.getByRole('button', { name: /^Accept/ })).toHaveCount(0);
});

test('asset manager registers equipment, runs a work order to closure and ingests a vendor payload once', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Harbour Foods/ }).click();
  await tab(page, 'Equipment');
  await page.getByRole('button', { name: 'Add equipment' }).click();
  await page.getByRole('textbox', { name: 'Manufacturer' }).fill('GoodWe');
  await page.getByRole('textbox', { name: 'Model', exact: true }).fill('GW50K-SMT');
  await page.getByRole('textbox', { name: 'Serial number' }).fill('GW-E2E-0001');
  await page.getByRole('button', { name: 'Save to register' }).click();
  await expect(page.getByText('Equipment added to the asset register.')).toBeVisible();
  await expect(page.getByText('GW50K-SMT').first()).toBeVisible();

  await tab(page, 'Alarms & maintenance');
  await page.getByRole('button', { name: 'New work order' }).click();
  await page.getByRole('textbox', { name: 'Title' }).fill('E2E thermal drone inspection');
  await page.getByRole('button', { name: 'Raise work order' }).last().click();
  await expect(page.getByText('Work order raised.')).toBeVisible();
  const wo = page.getByRole('region', { name: 'Work orders' }).getByRole('listitem').filter({ hasText: 'E2E thermal drone inspection' }); // its own row, whatever else is open here
  await expect(wo).toContainText('open');
  for (const [step, state] of [['Schedule', 'scheduled'], ['Start work', 'in progress']] as const) {
    await wo.getByRole('button', { name: new RegExp(`^${step}`) }).click();
    await expect(wo).toContainText(state);
  }
  await wo.getByRole('button', { name: /^Close with findings/ }).click();
  await page.getByLabel(/Findings for/).fill('Thermal scan clean; no hotspots above 10 K.');
  await page.getByRole('button', { name: 'Close work order' }).click();
  await expect(page.getByText(/Findings: Thermal scan clean/)).toBeVisible();

  await tab(page, 'Data & integrations');
  await page.getByRole('button', { name: 'Simulate payload' }).click();
  await expect(page.getByText(/stored raw and normalised/)).toBeVisible();
  await expect(page.getByText('NORMALISED').first()).toBeVisible();
  await page.getByRole('button', { name: 'Simulate payload' }).click();
  await expect(page.getByText(/already received \(duplicate, ignored\)/)).toBeVisible();
});

test('quick report preview opens with provenance and methodology, labelled as an uncontrolled preview', async ({ page, context }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Coral Cove/ }).click();
  await tab(page, 'Reports');
  // C.9R H1: the quick preview is labelled as not a controlled report; controlled reports are under Engineering reports.
  await expect(page.getByText('Quick performance preview (not a controlled report)')).toBeVisible();
  const [report] = await Promise.all([context.waitForEvent('page'), page.getByRole('button', { name: 'Open preview (print to PDF)' }).click()]);
  await report.waitForLoadState();
  await expect(report.locator('body')).toContainText(/Methodology/i);
  await expect(report.locator('body')).toContainText(/synthetic/i);
});

test('technician only sees the granted site and no financial figures', async ({ page }) => {
  await signIn(page, 'REAP O&M technician');
  await expect(siteRows(page)).toHaveCount(1);
  await expect(siteRows(page)).toContainText('Harbour Foods');
  await expect(page.getByText(/Not shared with your role/)).toBeVisible();
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Harbour Foods/ }).click();
  await tab(page, 'Equipment');
  await expect(page.getByText('Add equipment')).toHaveCount(0);
  await tab(page, 'Alarms & maintenance');
  await expect(page.getByRole('button', { name: 'New work order' })).toBeVisible();
});

test('energy portfolio has no serious accessibility violations', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await expect(siteRows(page)).toHaveCount(5);
  const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
  const serious = r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
  expect(serious.map((v) => `${v.id}: ${v.nodes.length}`)).toEqual([]);
});

test('asset manager switches resolution, uploads a document and downloads it, and creates a maintenance plan', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Harbour Foods/ }).click();
  await page.getByRole('button', { name: '12 months' }).click();
  await expect(page.getByRole('heading', { name: 'Monthly generation and consumption' })).toBeVisible();
  await expect(page.getByText('GENERATION (12 M)')).toBeVisible();
  await tab(page, 'Documents & warranty');
  await page.getByTestId('document-file').setInputFiles({ name: 'e2e-sld.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 e2e single-line diagram') });
  await expect(page.getByText('e2e-sld.pdf').first()).toBeVisible();
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Download', exact: true }).first().click()]);
  expect(dl.suggestedFilename()).toMatch(/\.pdf$/);
  // A file whose bytes are not a PDF is refused.
  await page.getByTestId('document-file').setInputFiles({ name: 'fake.pdf', mimeType: 'application/pdf', buffer: Buffer.from('not a pdf') });
  await expect(page.getByText(/does not match its declared type/)).toBeVisible();
  await tab(page, 'Alarms & maintenance');
  await page.getByRole('button', { name: 'New maintenance plan' }).click();
  await page.getByRole('textbox', { name: 'Title' }).last().fill('E2E quarterly inspection');
  await page.getByRole('button', { name: 'Create plan' }).click();
  await expect(page.getByText('E2E quarterly inspection')).toBeVisible();
});

test('the planned facility can hold documents but shows no telemetry', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /200 kWac/ }).click();
  await expect(page.getByText(/telemetry not available/)).toBeVisible();
  await tab(page, 'Documents & warranty');
  await expect(page.getByRole('heading', { name: 'Documents' })).toBeVisible();
});

test('asset manager records an inspection with a finding and accepts a minor risk; low irradiance is flagged', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Harbour Foods/ }).click();
  await tab(page, 'Inspections');
  await page.getByRole('button', { name: 'Record inspection' }).click();
  const ins = page.locator('form', { has: page.getByRole('button', { name: 'Save inspection' }) });
  await ins.getByLabel('Type').selectOption('thermal_drone');
  await ins.getByLabel('Title').fill('E2E thermography (fictional)');
  await ins.getByLabel('Irradiance (W/m²)').fill('520');
  await page.getByRole('button', { name: 'Save inspection' }).click();
  await expect(page.getByText(/below the 600 W\/m² minimum/).first()).toBeVisible();
  await page.getByRole('button', { name: 'Findings' }).first().click();
  await page.getByRole('button', { name: 'Add finding' }).click();
  const fnd = page.locator('form', { has: page.getByRole('button', { name: 'Save finding' }) });
  await fnd.getByLabel('Severity').selectOption('minor');
  await fnd.getByLabel('Defect class').selectOption('soiling');
  await fnd.getByRole('textbox', { name: 'Observation' }).fill('Bird soiling on the lower module edge');
  await page.getByRole('button', { name: 'Save finding' }).click();
  await expect(page.getByText('Bird soiling on the lower module edge')).toBeVisible();
  await page.getByRole('button', { name: 'Accept risk' }).first().click();
  await page.getByRole('dialog').getByLabel('Why is this risk acceptable?').fill('Included in the quarterly wash schedule');
  await page.getByRole('dialog').getByRole('button', { name: 'Accept risk' }).click();
  await expect(page.getByText('RISK ACCEPTED', { exact: true })).toBeVisible();
  await expect(page.getByText(/Risk accepted: Included in the quarterly wash/)).toBeVisible();
});

test('workflow 6: the customer confirms completed maintenance raised from an alarm', async ({ page }) => {
  await signIn(page, 'Harbour Foods facilities');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Harbour Foods/ }).click();
  await expect(page.getByText('Investigate SG50CX over-voltage trips; check utility voltage logs')).toBeVisible();
  await expect(page.getByText('Awaiting customer confirmation').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close with findings' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirm work done' }).first().click();
  await expect(page.getByText('Thank you. The work is confirmed.')).toBeVisible();
  await expect(page.getByText(/^Customer accepted \d{1,2} [A-Z][a-z]{2} \d{4}$/).first()).toBeVisible();
});

test('asset manager checks and imports a CSV energy file; changing settings invalidates the check', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Harbour Foods/ }).click();
  await tab(page, 'Data & integrations');
  const csv = 'timestamp,generation_kwh,consumption_kwh,vendor_note\n2026-10-03 08:00,2.5,1.1,x\n2026-10-03 08:15,,1.2,y\n2026-10-03 08:30,3.1,1.0,z\n';
  await page.getByLabel(/^CSV file/).setInputFiles({ name: 'portal-export.csv', mimeType: 'text/csv', buffer: Buffer.from(csv) });
  await page.getByRole('button', { name: 'Check file' }).click();
  await expect(page.getByText(/Ready to import into Harbour Foods/)).toBeVisible();
  await expect(page.getByText(/Channels: generation, consumption\. Ignored columns: vendor_note/)).toBeVisible();
  await expect(page.getByText(/1 empty cell kept as missing/)).toBeVisible();
  // Changing the interval after the check invalidates it: nothing can be imported until the file is checked again.
  await page.getByRole('combobox', { name: 'Interval', exact: true }).selectOption('60');
  await expect(page.getByRole('button', { name: /^Import \d+ intervals$/ })).toHaveCount(0);
  await page.getByRole('combobox', { name: 'Interval', exact: true }).selectOption('15');
  await page.getByRole('button', { name: 'Check file' }).click();
  await page.getByRole('button', { name: 'Import 3 intervals' }).click();
  await expect(page.getByText(/Imported 3 new intervals|Imported 0 new intervals, 3 (corrected|already there)/)).toBeVisible();
});

test('invalid CSV: line-numbered problems and nothing is written', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Harbour Foods/ }).click();
  await tab(page, 'Data & integrations');
  await page.getByLabel(/^CSV file/).setInputFiles({ name: 'bad.csv', mimeType: 'text/csv', buffer: Buffer.from('timestamp,generation_kwh\n2026-10-03 08:07,1\n2026-10-03 08:15,-2\n') });
  await page.getByRole('button', { name: 'Check file' }).click();
  await expect(page.getByText(/2 problems found; nothing was written/)).toBeVisible();
  await expect(page.getByText(/Line 2: .*boundary/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Import/ })).toHaveCount(0);
});

test('controlled report via the production server: prepared, approved by a second person, issued, then disputed by the customer', async ({ page }) => {
  // C.9.6.2 (B31). Production-style server (built app, same-origin proxy). Each persona is a separate sign-in.
  const as = (email: string) => page.goto(`http://127.0.0.1:5175/?as=${encodeURIComponent(email)}#/site/esite_harbour_cold/reports`);
  const reports = page.getByRole('region', { name: 'Engineering reports' });
  await as('energy.manager@example.invalid');
  await reports.getByRole('button', { name: 'Prepare a report' }).click();
  await reports.getByRole('button', { name: 'Prepare draft' }).click();
  const detail = page.getByRole('region', { name: /TRP-PERF-/ });
  await expect(detail.getByText(/Draft · Rev 1/)).toBeVisible();
  // The preview opens and says it is not issued.
  const [p1] = await Promise.all([page.waitForEvent('popup'), detail.getByRole('button', { name: 'Preview this revision' }).click()]);
  await expect(p1.locator('body')).toContainText(/Draft/);
  await p1.close();
  await detail.getByRole('button', { name: 'Submit for review' }).click();
  await expect(detail.getByText(/You prepared this revision, so a different person reviews and approves it/)).toBeVisible();
  await expect(detail.getByRole('button', { name: 'Approve' })).toHaveCount(0);

  // The customer does not see a report in review.
  await as('facilities@example.invalid');
  await expect(reports.getByText('No issued reports yet')).toBeVisible();

  // A second REAP engineer approves and issues; nothing is sent.
  await as('engineering.reviewer@example.invalid');
  await reports.getByRole('button', { name: /^TRP-PERF-/ }).first().click();
  // Approval names the rendering opened (C963-04): Approve is enabled only after the reviewer opens the revision.
  await expect(detail.getByRole('button', { name: 'Approve' })).toBeDisabled();
  const [pr] = await Promise.all([page.waitForEvent('popup'), detail.getByRole('button', { name: 'Preview this revision' }).click()]);
  await pr.close();
  await detail.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await expect(detail.getByText(/Approved, not issued · Rev 1/)).toBeVisible();
  await detail.getByRole('button', { name: 'Issue' }).click();
  await expect(page.getByRole('dialog')).toContainText(/Nothing is e-mailed or sent/);
  await page.getByRole('dialog').getByRole('button', { name: 'Issue' }).click();
  await expect(detail.getByText(/Issued · Rev 1/)).toBeVisible();

  // The customer opens the issued document and disputes that exact revision.
  await as('facilities@example.invalid');
  await reports.getByRole('button', { name: /^TRP-PERF-/ }).first().click();
  await expect(detail.getByRole('button', { name: 'Dispute…' })).toBeDisabled(); // open the document first (C963-07)
  const [p2] = await Promise.all([page.waitForEvent('popup'), detail.getByRole('button', { name: 'View issued document' }).click()]);
  await expect(p2.locator('body')).toContainText(/REAP Engineering Reviewer/);
  await expect(p2.locator('body')).not.toContainText(/digitally signed|certified by/i);
  await p2.close();
  await detail.getByRole('button', { name: 'Dispute…' }).click();
  await detail.getByLabel(/What is wrong with this report/).fill('Export figures look low for the second week');
  await detail.getByRole('button', { name: 'Send' }).click();
  await expect(detail.getByRole('table', { name: 'Revisions' })).toContainText(/disputed/);
  await expect(reports.getByText(/Disputed \(rev 1\)/)).toBeVisible();
});

test('C.9R Journeys 5–6: a correction keeps the original, states its status, and keeps internal reasons from customers', async ({ page }) => {
  // Continues from the disputed revision 1 above (same server, synthetic data).
  const as = (email: string) => page.goto(`http://127.0.0.1:5175/?as=${encodeURIComponent(email)}#/site/esite_harbour_cold/reports`);
  const reports = page.getByRole('region', { name: 'Engineering reports' });
  const detail = page.getByRole('region', { name: /TRP-PERF-/ });
  const INTERNAL = 'SYNTHETIC internal: export meter CT ratio mis-keyed by REAP';
  await as('energy.manager@example.invalid');
  await reports.getByRole('button', { name: /^TRP-PERF-/ }).first().click();
  await detail.getByRole('button', { name: 'Start corrected revision…' }).click();
  await detail.getByLabel(/Why is a corrected revision needed\? Internal/).fill(INTERNAL);
  await detail.getByLabel(/Notice for the customer/).fill('Corrected after your query about export figures.');
  await detail.getByRole('button', { name: 'Send' }).click();
  await expect(detail.getByText(/Draft · Rev 2/)).toBeVisible();
  await expect(detail.getByText(/Internal reason for revision 2/)).toBeVisible();
  await detail.getByRole('button', { name: 'Submit for review' }).click();

  await as('engineering.reviewer@example.invalid');
  await reports.getByRole('button', { name: /^TRP-PERF-/ }).first().click();
  const [pr] = await Promise.all([page.waitForEvent('popup'), detail.getByRole('button', { name: 'Preview this revision' }).click()]);
  await pr.close();
  await detail.getByRole('button', { name: 'Approve' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Approve' }).click();
  await detail.getByRole('button', { name: 'Issue', exact: true }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Issue', exact: true }).click();
  await expect(detail.getByText(/Issued · Rev 2/)).toBeVisible();

  // Customer with financial visibility: the notice written for them, the status of revision 1, never the internal reason.
  await as('facilities@example.invalid');
  await reports.getByRole('button', { name: /^TRP-PERF-/ }).first().click();
  await expect(detail.getByText('Corrected after your query about export figures.')).toBeVisible();
  await expect(detail.getByTestId('revision-status-notice')).toContainText(/Superseded on .* by revision 2\. .*do not rely on it/);
  await expect(page.locator('body')).not.toContainText('mis-keyed');
  const [orig] = await Promise.all([page.waitForEvent('popup'), detail.getByRole('button', { name: 'Open original (superseded)' }).click()]);
  await expect(orig.locator('body')).toContainText(/Revision 1|Rev 1|revision 1/i);
  await orig.close();

  // Restricted viewer (REAP technician, no financial visibility): status sentence only.
  await as('technician@example.invalid');
  await reports.getByRole('button', { name: /^TRP-PERF-/ }).first().click();
  await expect(detail.getByTestId('revision-status-notice')).toContainText(/Superseded/);
  await expect(page.locator('body')).not.toContainText('mis-keyed');
  await expect(page.locator('body')).not.toContainText('Corrected after your query');
  await expect(page.locator('body')).not.toContainText('Export figures look low'); // another person's dispute note
});

test('Journey D (C.9.6.3 B34): portfolio maintenance → overdue work → facility → closure → maintenance report draft', async ({ page, request }) => {
  // Its own job, overdue since yesterday. It closed the one overdue job of the demonstration data, and every test that looks for that job
  // then passed or failed by the order of the files (found by running them in the opposite order, C.10.7).
  const title = 'Restore the logger of the second array (synthetic)', day = new Date(Date.now() - 36 * 3_600_000).toISOString().slice(0, 10);
  const { token } = await (await request.post('http://127.0.0.1:4000/v1/auth/dev-login', { data: { email: 'energy.manager@example.invalid' } })).json();
  const core = async (path: string, data: object) => { const r = await request.post(`http://127.0.0.1:4000/v1/work-orders${path}`, { data, headers: { authorization: `Bearer ${token}` } }); expect(r.ok(), path).toBe(true); return r.json(); };
  const { id } = await core('', { energySiteId: 'esite_res_morne', kind: 'corrective', title, dueOn: day });
  await core(`/${id}/state`, { state: 'scheduled' }); await core(`/${id}/state`, { state: 'in_progress' });
  await signIn(page, 'REAP asset manager');
  await page.getByRole('navigation', { name: 'Portfolio views' }).getByRole('link', { name: 'Maintenance' }).click();
  await expect(page.getByRole('heading', { name: 'Maintenance', level: 1 })).toBeVisible();
  await expect(page.getByText(/not contractual service levels/)).toBeVisible();
  const attention = page.getByRole('list', { name: 'Facilities needing attention' });
  const row = attention.getByRole('listitem').filter({ hasText: /overdue/ }).first();
  await expect(row).toBeVisible();
  // Filters are kept in the address, so Back and reload return to the same list.
  await page.getByRole('combobox', { name: 'Due' }).selectOption('overdue');
  await expect(page).toHaveURL(/#\/maintenance\?due=overdue/);
  const work = page.getByRole('table', { name: 'Work orders' });
  await expect(work.getByText('Overdue').first()).toBeVisible();
  await work.getByRole('link', { name: title }).click();
  await expect(page.getByRole('navigation', { name: 'Site sections' }).getByRole('link', { name: /^Alarms & maintenance/ })).toHaveAttribute('aria-current', 'page');
  await page.getByRole('button', { name: `Close with findings: ${title}` }).click();
  await page.getByLabel(/Findings for/).fill('Gateway power supply replaced; backfill confirmed for the outage window (synthetic).');
  await page.getByRole('button', { name: 'Close work order' }).click();
  await expect(page.getByText(/Findings: Gateway power supply replaced/)).toBeVisible();
  // Back in maintenance, the closed job is no longer overdue.
  await page.goto('http://127.0.0.1:5174/#/maintenance?due=overdue');
  await expect(page.getByRole('table', { name: 'Work orders' }).getByRole('link', { name: title })).toHaveCount(0);
  // A customer-facing maintenance report is a controlled draft for review, never sent.
  await page.goto('http://127.0.0.1:5174/#/site/esite_res_morne/reports');
  const reports = page.getByRole('region', { name: 'Engineering reports' });
  await reports.getByRole('button', { name: 'Prepare a report' }).click();
  await page.getByRole('combobox', { name: 'Report' }).selectOption('maintenance');
  await reports.getByRole('button', { name: 'Prepare draft' }).click();
  await expect(page.getByRole('region', { name: /TRP-OM-/ }).getByText(/Draft · Rev 1/)).toBeVisible();
});

test('the portfolio maintenance view is limited to the customer\'s own facility', async ({ page }) => {
  await page.goto('http://127.0.0.1:5174/?as=facilities%40example.invalid#/maintenance');
  await expect(page.getByRole('heading', { name: 'Maintenance', level: 1 })).toBeVisible();
  await expect(page.getByRole('table', { name: 'Work orders' })).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/Coral Cove|Morne/);
});

test('maintenance and reports workspaces: no serious accessibility violations and no horizontal scroll at phone and tablet widths', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  for (const [w, hgt] of [[390, 844], [768, 1024]] as const) {
    await page.setViewportSize({ width: w, height: hgt });
    for (const hash of ['#/maintenance', '#/site/esite_harbour_cold/reports']) {
      await page.goto(`http://127.0.0.1:5174/${hash}`);
      await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), `${w} ${hash}`).toBe(true);
      const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${w} ${hash}: ${v.id}`)).toEqual([]);
    }
  }
});

test('site sections: deep links, Back, tablet width, and the planned facility shows no telemetry on any tab', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Coral Cove/ }).click();
  await tab(page, 'Equipment');
  await expect(page).toHaveURL(/#\/site\/esite_coral_resort\/equipment$/);
  await expect(page.getByRole('heading', { name: 'Equipment & integrations' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Daily generation and consumption' })).toBeHidden();
  await tab(page, 'Reports');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Equipment & integrations' })).toBeVisible();
  // Tablet (portrait): no horizontal page scroll on any section.
  await page.setViewportSize({ width: 768, height: 1024 });
  for (const name of ['Overview', 'Performance', 'Solar resource', 'Equipment', 'Alarms & maintenance', 'Inspections', 'Documents & warranty', 'Reports', 'Data & integrations']) {
    await tab(page, name);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), name).toBe(true);
  }
  // REAP's planned 200 kWac facility: no invented figures anywhere.
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto('http://127.0.0.1:5174/#/site/esite_reap_200kwac/performance');
  await expect(page.getByText(/Planned facility — no telemetry until commissioning/)).toBeVisible();
  await expect(page.locator('main')).not.toContainText(/\d+(\.\d+)? (MWh|kWh)\b(?! ·)/);
});

test('Experience Centre persona links sign in as that persona and open the requested section', async ({ page }) => {
  await page.goto('http://127.0.0.1:5174/?as=technician%40example.invalid#/site/esite_harbour_cold/maintenance');
  await expect(page.getByText(/O&M technician/).first()).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Site sections' }).getByRole('link', { name: /^Alarms & maintenance/ })).toHaveAttribute('aria-current', 'page');
  // A different persona link replaces the demo session (no silent carry-over of the previous persona).
  await page.goto('http://127.0.0.1:5174/?as=facilities%40example.invalid#/site/esite_harbour_cold/reports');
  await expect(page.getByText(/Energy client/).first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Engineering reports' })).toBeVisible();
  await expect(page).not.toHaveURL(/\?as=/);
});

test('Energy site sections have no serious accessibility violations at tablet size', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await signIn(page, 'REAP asset manager');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Coral Cove/ }).click();
  for (const name of ['Overview', 'Solar resource', 'Equipment', 'Reports', 'Data & integrations']) {
    await tab(page, name);
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${name}: ${v.id}`)).toEqual([]);
  }
});

// ── Phase 6.5: asynchronous data integrity ──
test('Phase 6.5: a late answer for the previous site never replaces the site now selected', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  let release!: () => void; const held = new Promise<void>((ok) => { release = ok; });
  await page.route(/\/v1\/energy\/sites\/esite_coral_resort\?/, async (r) => { await held; await r.continue().catch(() => {}); });
  await Promise.all([page.waitForRequest(/\/v1\/energy\/sites\/esite_coral_resort\?/), page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Coral Cove/ }).click()]);
  await page.goBack();
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Harbour Foods/ }).click();
  await expect(page.getByRole('heading', { name: /Harbour Foods/ }).first()).toBeVisible();
  release();
  await page.waitForTimeout(1500);
  await expect(page.getByRole('heading', { name: /Harbour Foods/ }).first()).toBeVisible();
  await expect(page.getByRole('heading', { name: /Coral Cove/ })).toHaveCount(0);
});

test("Phase 6.5: after sign-out and a different sign-in, the previous account's sites are never shown", async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await expect(siteRows(page)).toHaveCount(5);
  await page.getByRole('button', { name: 'Sign out' }).click();
  let release!: () => void; const held = new Promise<void>((ok) => { release = ok; });
  await page.route(/\/v1\/energy\/sites(\?|$)/, async (r) => { await held; await r.continue().catch(() => {}); });
  await page.getByRole('button', { name: /REAP O&M technician/ }).click();
  await page.waitForTimeout(800);
  await expect(page.getByText('Coral Cove')).toHaveCount(0);           // nothing from the asset manager while loading
  release();
  await expect(siteRows(page)).toHaveCount(1);
  await expect(siteRows(page)).toContainText('Harbour Foods');
  await expect(page.getByText('Coral Cove')).toHaveCount(0);           // nor in the list of facilities that need somebody
});

test('Phase 6.5: if Tropos Core metadata cannot be read, no demonstration sign-in is offered', async ({ page }) => {
  await page.route(/\/v1\/meta$/, (r) => r.abort());
  await page.goto('http://127.0.0.1:5174/');
  await expect(page.getByText('Tropos Core cannot be reached', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /REAP asset manager/ })).toHaveCount(0);
  await page.unroute(/\/v1\/meta$/);
  await page.getByRole('button', { name: /Tropos Core cannot be reached/ }).click();
  await expect(page.getByRole('button', { name: /REAP asset manager/ })).toBeVisible();
});

// ── Phase 6.6: regression coverage for the Phase 6.5 Energy fixes ──
test('Phase 6.6: a value typed for one site (ingestion day) does not carry over to another site', async ({ page }) => {
  // Forms reset when opened; the ingestion day on the Data tab is not a form and used to carry across sites, so a
  // simulated ingest could be sent for the new site with the old site's date.
  await signIn(page, 'REAP asset manager');
  await page.evaluate(() => { location.hash = '#/site/esite_harbour_cold/data'; });
  const day = page.getByLabel('Day', { exact: true });
  await expect(day).toBeVisible();
  const initial = await day.inputValue();
  await day.fill('2026-01-15');
  await page.evaluate(() => { location.hash = '#/site/esite_coral_resort/data'; });
  await expect(page.getByRole('heading', { name: /Coral Cove/ }).first()).toBeVisible();
  await expect(page.getByLabel('Day', { exact: true })).toHaveValue(initial);
});

test("Phase 6.6 (C.9.6.2): a late reports answer for the previous site is not shown on the next site", async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  let release!: () => void; const held = new Promise<void>((ok) => { release = ok; });
  // The previous site's answer is held, then arrives with a recognisable record.
  let asked = false;
  await page.route(/\/v1\/energy\/sites\/esite_harbour_cold\/reports$/, async (r) => { asked = true; await held;
    await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ canPrepare: true, canAcknowledge: false, financialVisible: true, data: [{ id: 'rpt_x', reference: 'TRP-PERF-202001-HARBOUR', kind: 'performance', siteId: 'esite_harbour_cold', from: '2020-01-01', to: '2020-02-01', commissioningRecordId: null, legacyAttestationId: null,
      revisions: [{ id: 'rrev_x', revision: 1, state: 'issued', reason: null, contentSha256: 'a'.repeat(64), variant: 'full', containsFinancial: true, preparedBy: 'u', preparedAt: null, submittedAt: null, approvedBy: null, approvedAt: null, issuedBy: null, issuedAt: null, supersededAt: null, withdrawnAt: null, withdrawnReason: null, acknowledgements: [] }] }] }) }); });
  await page.evaluate(() => { location.hash = '#/site/esite_harbour_cold/reports'; });
  await expect(page.getByRole('heading', { name: /Harbour Foods/ }).first()).toBeVisible();
  await expect.poll(() => asked).toBe(true); // on its way before the person moves on: the page now shows its name before it asks
  await page.evaluate(() => { location.hash = '#/site/esite_coral_resort/reports'; });
  await expect(page.getByRole('heading', { name: /Coral Cove/ }).first()).toBeVisible();
  release();
  await page.waitForTimeout(1000);
  await expect(page.getByText(/TRP-PERF-202001-HARBOUR/)).toHaveCount(0);
});

test('Phase 6.6: a temporary failure of the account request does not sign the person out', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  let failures = 0;
  await page.route(/\/v1\/me$/, (r) => (failures++ < 1 ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"error":{"code":"upstream_unavailable","message":"busy"}}' }) : r.continue()));
  await page.reload();
  // The frame of the page is there before the account answers (C.10.6): wait for the failed answer, then look.
  await expect.poll(() => failures).toBeGreaterThan(0);
  await expect(page.getByRole('heading', { name: 'Portfolio' })).toBeVisible();
  await expect(page.getByRole('button', { name: /REAP asset manager/ })).toHaveCount(0);   // not back at sign-in
});

// ── Phase 6.7.3: Solar Resource Intelligence ──
// The real register keeps NASA POWER AMBER, so Core returns no values: the first test uses Core as it is. The second
// routes a SYNTHETIC response (values invented, not NASA data) to check how cleared modelled data is rendered.
test('Phase 6.7.3: solar resource — public values withheld while the licence is unconfirmed; estimate from user-supplied inputs only', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Coral Cove/ }).click();
  await tab(page, 'Solar resource');
  const card = page.getByRole('region', { name: 'Solar resource (modelled public data)' });
  await expect(card.getByText('No public resource values shown.')).toBeVisible();
  await expect(card).toContainText(/AMBER/);
  await expect(card).toContainText('not measured at any site');
  await card.getByLabel('Peak sun hours (h/day, your own value)').fill('5');
  await card.getByLabel('Performance ratio (0.50–0.95)').fill('0.8');
  await card.getByLabel('Installed capacity (kWp DC)').fill('10');
  await expect(card.getByText('40.0 kWh')).toBeVisible();
  await expect(card.getByText('ESTIMATE · USER-SUPPLIED INPUTS')).toBeVisible();
  await card.getByLabel('Performance ratio (0.50–0.95)').fill('1.2');
  await expect(card.getByText(/No estimate: performance ratio must be between 0.50 and 0.95/)).toBeVisible();
  const r = await new AxeBuilder({ page }).include('#solar-h').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(r.violations.filter((v) => v.impact === 'serious' || v.impact === 'critical')).toEqual([]);
});

test('Phase 6.7.3: solar resource — cleared modelled data is labelled MODELLED, gaps are "no data", and the estimate says where its inputs came from', async ({ page }) => {
  const clim = (vals: (number | null)[]) => [...vals.map((v, i) => ({ period: `CLIM-${String(i + 1).padStart(2, '0')}`, value: v, provenance: v == null ? 'unavailable' : 'modelled' })), { period: 'CLIM-ANN', value: null, provenance: 'unavailable' }];
  const res = (id: string, name: string, vals: (number | null)[], derive: boolean) => ({
    point: { id, name, territory: 'GD', latitude: 12.05, longitude: -61.75, note: 'Synthetic point note.' },
    points: [{ id: 'gd-st-georges', name: "St George's, Grenada (south-west)", territory: 'GD', latitude: 12.05, longitude: -61.75 }, { id: 'gd-carriacou', name: 'Hillsborough, Carriacou', territory: 'GD', latitude: 12.48, longitude: -61.45 }],
    source: { publisher: 'NASA Langley Research Center (POWER project)', dataset: 'x', licenceStatus: 'green', verification: 'verified', originalUrl: 'https://power.larc.nasa.gov/', referencingUrl: null, attribution: 'SYNTHETIC attribution.' },
    limitations: ['Modelled satellite and reanalysis values for one grid cell around the point: not measured at any site.'],
    parameters: [{ code: 'ALLSKY_SFC_SW_DWN', name: 'All-sky surface shortwave downward irradiance (global horizontal)', unit: 'kWh/m²/day', decimals: 2, verifiedAgainstDocs: false, uses: { display: true, api: false, export: false, derive }, datasetVersion: '2099-01-01', retrievedAt: '2099-01-01T00:00:00.000Z', methodVersion: 'POWER API synthetic, 2001–2020', climatology: clim(vals) }],
    restricted: [],
  });
  await page.route(/\/v1\/public-data\/solar-resource\?point=gd-st-georges/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(res('gd-st-georges', "St George's, Grenada (south-west)", [5.1, 5.6, 6.2, 6.4, 6.1, 5.7, 5.8, 5.9, 5.6, 5.3, 4.9, 4.8], true)) }));
  await page.route(/\/v1\/public-data\/solar-resource\?point=gd-carriacou/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(res('gd-carriacou', 'Hillsborough, Carriacou', [5.3, null, 6.3, 6.5, 6.2, 5.8, 5.9, 6.0, 5.7, 5.4, 5.0, 4.9], false)) }));
  await signIn(page, 'REAP asset manager');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Coral Cove/ }).click();
  await tab(page, 'Solar resource');
  const card = page.getByRole('region', { name: 'Solar resource (modelled public data)' });
  await expect(card.getByText('MODELLED', { exact: true })).toBeVisible();
  await expect(card.getByRole('img', { name: /Jan 5\.10 kWh\/m²\/day/ })).toBeVisible();
  await expect(card.getByText(/not yet checked against the source documentation/)).toBeVisible();
  await expect(card.getByText('ESTIMATE · FROM MODELLED DATA')).toBeVisible();
  await card.getByLabel('Compare with (optional)').selectOption('gd-carriacou');
  await expect(card.getByRole('row', { name: /Hillsborough/ })).toContainText('—'); // February not published: a dash, not 0
  // The comparison point is not cleared for derived figures, so its values never feed the estimate.
  await card.getByLabel('Location (registered point)').selectOption('gd-carriacou');
  await expect(card.getByRole('img', { name: /Feb no data/ })).toBeVisible();
  await expect(card.getByText(/not cleared for derived figures, so enter your own peak sun hours/)).toBeVisible();
});

test('C.5.1 A11Y-768-01/02: day targets stay 24 px with one Tab stop and arrow keys; the equipment table scroller is focusable', async ({ page }) => {
  for (const width of [320, 768]) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('http://127.0.0.1:5174/?as=energy.manager%40example.invalid#/site/esite_coral_resort/overview');
    const days = page.getByRole('group', { name: /Days of the month/ }).getByRole('button');
    await expect(days.first()).toBeVisible({ timeout: 20_000 });
    // The overview can re-render through "Loading" once after the first paint (session refresh): wait until the strip is
    // present with exactly one Tab stop, then measure. An empty list never passes (it was 0 in a CI race).
    await expect.poll(() => days.evaluateAll((els) => els.filter((e) => (e as HTMLElement).tabIndex === 0).length), { timeout: 20_000 }).toBe(1);
    const widths = await days.evaluateAll((els) => els.map((e) => e.getBoundingClientRect().width));
    expect(widths.length, `${width}px`).toBeGreaterThan(0);
    expect(Math.min(...widths), `${width}px`).toBeGreaterThanOrEqual(24);
    const first = days.first();
    await first.evaluate((e: HTMLElement) => { e.tabIndex = 0; e.focus(); });
    await page.keyboard.press('ArrowRight');
    await expect(days.nth(1)).toBeFocused();
    await page.keyboard.press('End');
    await expect(days.last()).toBeFocused();
    const r = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag22aa']).withRules(['target-size', 'scrollable-region-focusable']).analyze();
    expect(r.violations.map((v) => v.id), `${width}px overview`).toEqual([]);
  }
  await page.goto('http://127.0.0.1:5174/?as=energy.manager%40example.invalid#/site/esite_reap_200kwac/equipment');
  const scroller = page.getByRole('region', { name: /Equipment and integrations table/ });
  await expect(scroller).toBeVisible({ timeout: 20_000 });
  await scroller.focus();
  await expect(scroller).toBeFocused();
  const r = await new AxeBuilder({ page }).withRules(['scrollable-region-focusable']).analyze();
  expect(r.violations.map((v) => v.id)).toEqual([]);
});

test('CSV preview prevents edits during validation and distinguishes omitted rows from empty cells', async ({ page }) => {
  await signIn(page, 'REAP asset manager');
  await page.getByRole('table', { name: /^Energy sites/ }).getByRole('link', { name: /Harbour Foods/ }).click();
  await tab(page, 'Data & integrations');
  const file = page.getByLabel(/^CSV file/);
  const check = page.getByRole('button', { name: 'Check file' });
  const choose = (text: string) => file.setInputFiles({ name: 'sample.csv', mimeType: 'text/csv', buffer: Buffer.from(text) });
  const header = 'timestamp,generation_kwh\n';
  await choose(header + '2026-10-03 08:00,0\n2026-10-03 08:30,1\n');
  let release!: () => void;
  const hold = new Promise<void>(resolve => { release = resolve; });
  await page.route('**/import?**', async route => { await hold; await route.continue(); }, { times: 1 });
  try {
    await check.click();
    await expect(file).toBeDisabled();
    await expect(page.getByRole('combobox', { name: 'Interval', exact: true })).toBeDisabled();
    await expect(page.getByRole('combobox', { name: 'Values are' })).toBeDisabled();
  } finally { release(); }
  await expect(page.getByText(/1 missing 15-minute interval/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Import 2 intervals' })).toBeEnabled();
  await choose(header);
  await check.click();
  await expect(page.getByText(/no data rows after the header/)).toBeVisible();
  await expect(page.getByRole('button', { name: /^Import \d/ })).toHaveCount(0);
});
