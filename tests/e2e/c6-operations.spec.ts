// Phase C.6.1: Operations workflows in the browser, against Tropos Core (synthetic data).
//  • Support: assign, reassign, a stale update refused, resolve, history; the panel is per case.
//  • Charger maintenance: a CSMS fault raises an alarm → work order → technician → start → close with findings.
//  • Failed background jobs: platform administrators only; operators have no such screen and the API refuses them.
import { test, expect, type Page, type APIRequestContext } from '@playwright/test';

const OPS = 'http://127.0.0.1:3000';
const API = 'http://127.0.0.1:4000';
const CSMS = `${API}/v1/csms/citrineos/frames/e2e-csms-token-0123456789abcdefghijklmn`;
const signedIn = (page: Page) => expect(page.getByTestId('data-notice')).toContainText('Sandbox · Tropos Core', { timeout: 20_000 });
async function token(request: APIRequestContext, email: string) {
  return (await (await request.post(`${API}/v1/auth/dev-login`, { data: { email } })).json()).token as string;
}

test('C.6.1 support: assign, refuse a stale reassignment, resolve; history shows each step', async ({ page, request }) => {
  const subject = `C.6.1 e2e: kiosk screen frozen ${Date.now()}`;
  const drv = await token(request, 'driver.demo@example.invalid');
  const created = await request.post(`${API}/v1/support/cases`, { headers: { authorization: `Bearer ${drv}` }, data: { category: 'other', description: subject } });
  expect(created.status()).toBe(201);
  const caseId = (await created.json()).id as string;

  await page.goto(`${OPS}/?role=operator`);
  await signedIn(page);
  await page.getByRole('button', { name: /^Support inbox/ }).first().click();
  const inbox = page.getByRole('table').filter({ hasText: 'CHANNEL' }).first();
  const row = inbox.getByRole('row').filter({ hasText: subject });
  await expect(row).toContainText('Unassigned');
  await row.getByRole('button').first().click();
  const panel = page.getByRole('region', { name: /assignment and history/ }).or(page.locator('section[aria-labelledby="case-panel-h"]'));
  await expect(panel).toBeVisible();

  await panel.getByLabel('Assign to').selectOption({ label: 'REAP Charge Operator' });
  await panel.getByRole('button', { name: 'Assign' }).click();
  await expect(page.getByText(/^SP.* assigned to REAP Charge Operator\.$/)).toBeVisible();
  await expect(row).toContainText('REAP Charge Operator');

  // Someone else reassigns the case through the API while this screen still shows the old assignee.
  const op = await token(request, 'operator@example.invalid');
  const staff = (await (await request.get(`${API}/v1/support/cases/${caseId}/assignees`, { headers: { authorization: `Bearer ${op}` } })).json()).data as { userId: string; displayName: string }[];
  const finance = staff.find((s) => /Finance/.test(s.displayName))!;
  const me = staff.find((s) => s.displayName === 'REAP Charge Operator')!;
  expect((await request.post(`${API}/v1/support/cases/${caseId}/assign`, { headers: { authorization: `Bearer ${op}` }, data: { userId: finance.userId, expectedAssigneeUserId: me.userId } })).status()).toBe(200);
  await panel.getByRole('button', { name: 'Unassign' }).click();
  await expect(page.getByText(/Someone else changed this meanwhile/)).toBeVisible();
  await expect(row).toContainText(finance.displayName);

  await panel.getByLabel(/Resolution note/).fill('Kiosk restarted remotely; screen working.');
  await panel.getByRole('button', { name: 'Resolve' }).click();
  await expect(page.getByText(/resolved\./)).toBeVisible();
  await expect(row).toContainText(/RESOLVED/i);
  const history = page.getByRole('table', { name: /History of/ });
  await expect(history).toContainText('Assignment');
  await expect(history).toContainText('Reply to driver');
  await expect(history).not.toContainText('usr_'); // staff ids are shown as names
});

test('C.6.1 maintenance: a charger fault becomes a work order, is assigned, worked and closed with findings', async ({ page, request }) => {
  const code = `E2E-${Date.now() % 100000}`;
  const fault = { ocppConnectionName: 'GND-REAP-GRANDA-01', event: 'message', origin: 'cs', message: JSON.stringify([2, `c61-${Date.now()}`, 'StatusNotification', { connectorId: 2, errorCode: 'GroundFailure', status: 'Faulted', timestamp: new Date().toISOString(), vendorErrorCode: code }]) };
  expect((await (await request.post(CSMS, { data: fault })).json()).outcome).toBe('applied');

  await page.goto(`${OPS}/?role=operator`);
  await signedIn(page);
  await page.getByRole('button', { name: /^Chargers/ }).first().click();
  const alarms = page.getByRole('table', { name: 'Charger alarms' });
  const alarm = alarms.getByRole('row').filter({ hasText: code });
  await expect(alarm).toBeVisible({ timeout: 20_000 });
  await alarm.getByRole('button', { name: 'Create work order' }).click();
  await expect(page.getByText('Work order created from the alarm.')).toBeVisible();
  await expect(alarm.getByRole('button', { name: 'Create work order' })).toHaveCount(0);

  const orders = page.getByRole('table', { name: 'Charger work orders' });
  const wo = orders.getByRole('row').filter({ hasText: code });
  await wo.getByRole('button', { name: 'Manage…' }).click();
  const step = page.getByRole('group', { name: /Manage/ });
  await step.getByLabel('Technician').selectOption({ index: 1 });
  await step.getByRole('button', { name: 'Assign' }).click();
  await expect(page.getByText('Technician assigned and notified.')).toBeVisible();
  await expect(wo).toContainText('SCHEDULED');
  await step.getByRole('button', { name: 'Start work' }).click();
  await expect(wo).toContainText('IN PROGRESS');
  await expect(step.getByRole('button', { name: 'Close with findings' })).toBeDisabled(); // findings are required
  await step.getByLabel(/Findings/).fill('Earth fault in connector 2 cable; cable replaced, insulation test passed.');
  await step.getByRole('button', { name: 'Close with findings' }).click();
  await expect(page.getByText('Work order closed; its alarm is cleared.')).toBeVisible();
  await expect(wo).toContainText('DONE');
  await expect(wo).toContainText('Findings: Earth fault');
  await expect(alarm).toContainText('cleared');

  // Back in service for the other tests.
  const ok = { ...fault, message: JSON.stringify([2, `c61-ok-${Date.now()}`, 'StatusNotification', { connectorId: 2, errorCode: 'NoError', status: 'Available', timestamp: new Date(Date.now() + 1000).toISOString() }]) };
  await request.post(CSMS, { data: ok });
});

test('C.6.1 failed jobs: shown to platform administrators only; the retry endpoint refuses operators', async ({ page, request }) => {
  await page.goto(`${OPS}/?role=admin`);
  await signedIn(page);
  await page.getByRole('button', { name: /^System health/ }).first().click();
  await expect(page.getByText('Failed background jobs')).toBeVisible();
  await expect(page.getByRole('table', { name: 'Failed background jobs' })).toBeVisible();

  const op = await token(request, 'operator@example.invalid');
  expect((await request.get(`${API}/v1/system/jobs?state=dead`, { headers: { authorization: `Bearer ${op}` } })).status()).toBe(403);
  expect((await request.post(`${API}/v1/system/jobs/1/retry`, { headers: { authorization: `Bearer ${op}` }, data: {} })).status()).toBe(403);
  await page.goto(`${OPS}/?role=operator`);
  await signedIn(page);
  await expect(page.getByRole('button', { name: /^System health/ })).toHaveCount(0);
  await expect(page.getByText('Failed background jobs')).toHaveCount(0);
});

test('C.6.4 getting started: an organisation administrator sees a pilot checklist from live usage and integration availability', async ({ page }) => {
  await page.goto(`${OPS}/?role=orgrole`);
  await signedIn(page);
  await page.getByRole('button', { name: /^Users & access/ }).first().click();
  const list = page.getByRole('list', { name: 'Pilot checklist' });
  await expect(list).toContainText('Product entitlement agreed with REAP');
  await expect(list).toContainText('People invited');
  await expect(list).toContainText('First assets registered');
  await expect(page.getByText(/Prices and contract terms are held in your agreement with REAP/)).toBeVisible();
  await page.getByText('Which integrations are available').click();
  await expect(page.getByRole('table', { name: 'Integration availability' })).toContainText(/Huawei/);
});
