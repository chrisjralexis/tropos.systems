// C.10.6 D, end to end on the synthetic demonstration: a facility closed by two people and reopened; replaced equipment accepted on its
// own; a maintenance plan stopped; a technician's hours recorded without a connection and confirmed; an instrument with its certificate.
import { test, expect, type APIRequestContext, type Page } from '@playwright/test';

const ENERGY = 'http://127.0.0.1:5174', FIELD = 'http://127.0.0.1:5177', API = 'http://127.0.0.1:4000';
const mail = (who: string) => `${who}@example.invalid`;
async function call(request: APIRequestContext, who: string, method: 'GET' | 'POST', path: string, data?: unknown) {
  const { token } = await (await request.post(`${API}/v1/auth/dev-login`, { data: { email: mail(who) } })).json();
  const r = await request.fetch(`${API}${path}`, { method, headers: { authorization: `Bearer ${token}` }, data });
  const body = await r.json().catch(() => null);
  expect(r.ok(), `${method} ${path}: ${r.status()} ${JSON.stringify(body)}`).toBe(true);
  return body;
}
const as = async (page: Page, who: string, hash: string) => { await page.goto('about:blank'); await page.goto(`${ENERGY}/?as=${encodeURIComponent(mail(who))}#${hash}`); };

test('a facility is closed by two people, leaves the portfolio, keeps its history, takes nothing new, and can be reopened', async ({ page, request }) => {
  const id = `esite_c106_${Date.now().toString(36)}`, name = `SYNTHETIC retired roof ${id.slice(-5)}`;
  await call(request, 'energy.manager', 'POST', '/v1/energy/sites', { id, tenantId: 'ten_coral', portfolio: 'Coral Cove Hospitality', name, segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 20 });
  const plan = 'SYNTHETIC yearly look';
  await call(request, 'energy.manager', 'POST', '/v1/maintenance/plans', { energySiteId: id, kind: 'inspection', title: plan, everyDays: 365, firstDueOn: '2027-12-01' });
  await as(page, 'energy.manager', `/site/${id}/commissioning`);
  const card = page.getByRole('region', { name: 'Closing the facility' });
  await expect(card).toContainText('Maintenance plans that still create work: 1', { timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Ask to close this facility…' })).toBeDisabled();
  // Stop the plan where it lives (N11).
  await page.getByRole('navigation', { name: 'Site sections' }).getByRole('link', { name: /^Alarms & maintenance/ }).click();
  await page.getByRole('button', { name: `Stop the plan ${plan}` }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Stop plan' }).click();
  await expect(page.getByText('STOPPED')).toBeVisible();
  await page.getByRole('navigation', { name: 'Site sections' }).getByRole('link', { name: 'Setup & commissioning' }).click();
  await page.getByRole('button', { name: 'Ask to close this facility…' }).click();
  await page.getByLabel(/^Reason/).fill('SYNTHETIC: the roof is being rebuilt and the array was sold.');
  await page.getByRole('button', { name: 'Ask to close it' }).click();
  await expect(page.getByText(/^Another person decides it:/)).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close the facility…' })).toHaveCount(0); // not their own request
  // The owner decides.
  await as(page, 'host', `/site/${id}/commissioning`);
  await page.getByRole('button', { name: 'Close the facility…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Close facility' }).click();
  await expect(page.getByRole('note').filter({ hasText: 'Closed since the end of' })).toBeVisible();
  // In the portfolio: listed apart, in no figure, and no choice for new work.
  await as(page, 'energy.manager', '/');
  const closed = page.getByRole('table', { name: 'Closed facilities' });
  await expect(closed.getByRole('link', { name })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole('table', { name: /^Energy sites/ })).not.toContainText(name);
  await closed.getByRole('link', { name }).click();
  await page.getByRole('navigation', { name: 'Site sections' }).getByRole('link', { name: /^Alarms & maintenance/ }).click();
  await expect(page.getByText(plan)).toBeVisible(); // history
  await expect(page.getByRole('button', { name: /New work order|New maintenance plan/ })).toHaveCount(0);
  // Taken back, again by two.
  await page.getByRole('navigation', { name: 'Site sections' }).getByRole('link', { name: 'Setup & commissioning' }).click();
  await page.getByRole('button', { name: 'Closed by mistake? Ask to reopen it…' }).click();
  await page.getByLabel(/^Reason/).fill('SYNTHETIC: the sale did not happen; the array stays in use.');
  await page.getByRole('button', { name: 'Ask to reopen it' }).click();
  await expect(page.getByText(/^Another person decides it:/)).toBeVisible();
  await as(page, 'host', `/site/${id}/commissioning`);
  await page.getByRole('button', { name: 'Reopen the facility…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Reopen facility' }).click();
  await expect(page.getByRole('heading', { name: 'Closing the facility' })).toBeVisible();
  await expect(page.getByRole('table', { name: /Earlier requests/ }).getByRole('row')).toHaveCount(3);
  // It ends closed: the suite shares one database, and later tests count the operating facilities.
  const { today } = await call(request, 'energy.manager', 'GET', `/v1/energy/sites/${id}/lifecycle`);
  const ask = await call(request, 'energy.manager', 'POST', `/v1/energy/sites/${id}/closures`, { kind: 'close', closedOn: today, reason: 'SYNTHETIC: end of the test, for good.' });
  await call(request, 'host', 'POST', `/v1/energy/closures/${ask.id}/decision`, { decision: 'applied' });
});

test('equipment that replaced other equipment is checked and accepted by two people; the facility stays commissioned', async ({ page, request }) => {
  const serial = `SYN-${Date.now()}`, SITE = 'esite_harbour_cold';
  const devices = (await call(request, 'energy.manager', 'GET', `/v1/energy/devices?energySiteId=${SITE}`)).data as { id: string; kind: string; decommissionedOn?: string | null }[];
  const old = devices.find((d) => d.kind === 'inverter' && !d.decommissionedOn)!;
  const claim = (await call(request, 'energy.manager', 'POST', '/v1/warranty-claims', { deviceId: old.id, faultDescription: 'SYNTHETIC repeated insulation fault' })).id;
  for (const status of ['submitted', 'approved']) await call(request, 'energy.manager', 'POST', `/v1/warranty-claims/${claim}/status`, { status, note: 'SYNTHETIC' });
  await call(request, 'energy.manager', 'POST', `/v1/warranty-claims/${claim}/status`, { status: 'replaced', note: 'SYNTHETIC exchange', replacement: { manufacturer: 'SYNTHETIC', model: 'Replacement inverter', serial } });
  await as(page, 'energy.manager', `/site/${SITE}/commissioning`);
  const row = page.getByRole('region', { name: 'Replacement: SYNTHETIC Replacement inverter' }).filter({ hasText: serial });
  await expect(row).toContainText('Not accepted yet', { timeout: 20_000 });
  await row.getByRole('button', { name: 'Prepare acceptance' }).click();
  for (const g of await row.getByRole('radiogroup').all()) await g.getByRole('radio', { name: 'Pass' }).click();
  await row.getByRole('button', { name: 'Save draft' }).click();
  await expect(row).toContainText('Being prepared');
  await row.getByRole('button', { name: 'Submit for acceptance' }).click();
  await expect(row).toContainText('Awaiting acceptance');
  await expect(row.getByRole('button', { name: 'Accept…' })).toHaveCount(0);
  await as(page, 'facilities', `/site/${SITE}/commissioning`);
  await row.getByRole('button', { name: 'Review' }).click();
  await row.getByLabel('Date of acceptance').fill(await row.getByLabel('Date of acceptance').getAttribute('max') ?? '');
  await row.getByRole('button', { name: 'Accept…' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Accept equipment' }).click();
  await expect(row).toContainText(/accepted \d/);
  await expect(page.getByText('Operating', { exact: true }).first()).toBeVisible();
});

test('a technician records hours without a connection; they are sent once, and the supervisor confirms them', async ({ page, request, context }) => {
  const now = Date.now(), title = `SYNTHETIC hours ${now}`;
  const d = await call(request, 'service.manager', 'POST', '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: 'ten_coral', energySiteIds: ['esite_coral_resort'], activities: ['corrective_maintenance'],
    effectiveFrom: new Date(now - 3_600_000).toISOString(), expiresAt: new Date(now + 10 * 86_400_000).toISOString(), reference: 'SYNTHETIC hours e2e' });
  await call(request, 'host', 'POST', `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' });
  const wo = await call(request, 'energy.manager', 'POST', '/v1/work-orders', { energySiteId: 'esite_coral_resort', kind: 'corrective', title });
  const v = await call(request, 'service.manager', 'POST', '/v1/field/visits', { workOrderId: wo.id, activity: 'corrective_maintenance', providerTenantId: 'ten_reap', assigneeUserId: 'usr_field_tech' });
  for (const action of ['accept', 'start']) await call(request, 'field.technician', 'POST', `/v1/field/visits/${v.id}/transition`, { action });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(`${FIELD}/?as=${mail('field.technician')}#/visit/${v.id}`);
  await page.getByRole('button', { name: 'Download for offline use' }).click();
  await expect(page.getByText(/^Offline copy until/)).toBeVisible();
  const card = page.getByRole('region', { name: 'Your time' });
  await expect(card.getByRole('button', { name: 'Record time' })).toBeDisabled();
  const day = new Date(now - 2 * 86_400_000).toISOString().slice(0, 10); // the day before yesterday: never in the future
  await page.getByLabel('Day').fill(day);
  await page.getByLabel('From').fill('08:00'); await page.getByLabel('To', { exact: true }).fill('09:30');
  await expect(page.getByText('1 h 30 min, 08:00 to 09:30')).toBeVisible();
  await page.getByLabel('To', { exact: true }).fill('07:00');
  await expect(page.getByText(/23 h, 08:00 to 07:00 on the next day/)).toBeVisible();
  await page.getByLabel('To', { exact: true }).fill('09:30');
  // Typed, not recorded: asked about before the visit is submitted.
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Time is typed but not recorded.' })).toBeVisible();
  await page.getByRole('button', { name: 'Go back to the visit' }).click();
  await context.setOffline(true);
  await page.getByRole('button', { name: 'Record time' }).click();
  await expect(page.getByText(/waiting to send.*Time: work, 1 h 30 min/)).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText('waiting for your supervisor')).toBeVisible({ timeout: 20_000 });
  const mine = async () => ((await call(request, 'field.technician', 'GET', '/v1/field/time-entries')).data as { visitId: string; startedAt: string; minutes: number; status: string }[]).filter((t) => t.visitId === v.id);
  expect(await mine()).toEqual([expect.objectContaining({ minutes: 90, status: 'recorded' })]);
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await page.getByRole('button', { name: 'Submit anyway' }).click({ timeout: 5000 }).catch(() => { /* nothing to ask about */ });
  await expect(page.getByText('submitted', { exact: true })).toBeVisible();
  // The same hour typed again on the visit is pointed out to the supervisor, who decides (C.10.7).
  const from = Date.parse((await mine())[0]!.startedAt), half = (n: number) => new Date(from + n * 1_800_000).toISOString();
  const again = await call(request, 'field.technician', 'POST', '/v1/field/sync', { protocol: 1, operations: [{ opId: `op_c107_${now}`, kind: 'time.record', visitId: v.id, createdAt: new Date().toISOString(), baseVersion: null,
    payload: { kind: 'travel', startedAt: half(1), endedAt: half(2), note: 'SYNTHETIC twice' } }] });
  expect(again.results[0].result).toBe('applied');
  // The supervisor confirms, in Energy.
  await as(page, 'field.supervisor', '/field'); await page.setViewportSize({ width: 1280, height: 900 });
  await page.getByRole('tab', { name: 'Review queue' }).click();
  await page.getByRole('region', { name: /^Visits to review/ }).locator('div').filter({ hasText: title }).getByRole('button', { name: 'Review' }).last().click();
  await expect(page.getByText('overlaps other hours of this person')).toHaveCount(2);
  await page.getByRole('listitem').filter({ hasText: 'SYNTHETIC twice' }).getByRole('button', { name: 'Not correct…' }).click();
  await page.getByLabel(/^Why not/).fill('SYNTHETIC: typed twice'); await page.getByRole('button', { name: 'Do not accept' }).click();
  await expect(page.getByText('overlaps other hours of this person')).toHaveCount(0);
  await page.getByRole('button', { name: 'Confirm time' }).click();
  await expect(page.getByText('Time confirmed.')).toBeVisible();
  expect((await mine()).map((x) => x.status).sort()).toEqual(['approved', 'rejected']);
});

test('an instrument is registered, gets its certificate, and is taken out of use', async ({ page }) => {
  const name = `SYNTHETIC tester ${Date.now()}`;
  await as(page, 'field.supervisor', '/field');
  await page.getByRole('tab', { name: 'Instruments' }).click({ timeout: 20_000 });
  await page.getByLabel(/^Name/).fill(name); await page.getByLabel('Serial number').fill(`S-${Date.now()}`);
  await page.getByRole('button', { name: 'Register instrument' }).click();
  const row = page.getByRole('row').filter({ hasText: name });
  await expect(row).toContainText('No certificate');
  await page.getByRole('button', { name: `New certificate for ${name}` }).click();
  const ask = page.getByRole('dialog');
  await ask.getByLabel(/^Certificate/).setInputFiles({ name: 'SYNTHETIC-certificate.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n% SYNTHETIC\n%%EOF\n') });
  await ask.getByLabel(/^Valid until/).fill('2031-06-30');
  await ask.getByRole('button', { name: 'Record calibration' }).click();
  await expect(row).toContainText('Calibrated'); await expect(row).toContainText('30 Jun 2031');
  await page.getByRole('button', { name: `Take ${name} out of use` }).click();
  await ask.getByLabel(/^Why/).fill('SYNTHETIC: broken');
  await ask.getByRole('button', { name: 'Take out of use' }).click();
  await expect(row).toContainText('Out of use'); await expect(row.getByRole('button')).toHaveCount(0);
});
