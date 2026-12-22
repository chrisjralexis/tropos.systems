// C.9I combined Field–Edge acceptance journey in real browsers (closes the C.9EF report's limitation 5).
// Real processes: the Core API, Field Mobile and Energy started by the Playwright configuration, plus — started here —
// the synthetic Modbus simulator and the Edge agent CLI (read-only, `run --once` at chosen moments, so the readings
// before and after the intervention are deterministic). A REAP technician runs a diagnostic session on a customer
// visit; a supervisor verifies; the customer's report staff prepare a controlled diagnostic summary that a different
// person approves and issues. Isolation, revocation and the closed-window rule are checked along the way.
// All organisations, people, equipment and readings are synthetic. Screenshots go to generated-artifacts/c9i/, which
// Git ignores: running the tests never changes a file of the repository. The pictures in docs/screenshots/c9i/ are the record of C.9I.
import { test, expect, devices, type APIRequestContext, type Page } from '@playwright/test';
import { spawn, execFile, type ChildProcess } from 'node:child_process';
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);
const FIELD = 'http://127.0.0.1:5177';
const ENERGY = 'http://127.0.0.1:5174';
const API = 'http://127.0.0.1:4000';
const ROOT = process.cwd();
const TSX = ['--import', 'tsx']; // one Node process, so that it starts and stops the same way on every system
const CLI = path.join(ROOT, 'services', 'edge-agent', 'src', 'cli.ts');
const SIM_PORT = 15120;
const SHOTS = path.join(ROOT, 'generated-artifacts', 'c9i');
mkdirSync(SHOTS, { recursive: true });
const shot = (page: Page, name: string) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true });
const pause = () => new Promise((r) => setTimeout(r, 1100)); // distinct observation instants

let sim: ChildProcess | null = null;
let data = '';
const agent = async (...args: string[]) => {
  const { stdout } = await run(process.execPath, [...TSX, CLI, ...args], { cwd: ROOT, env: { ...process.env, NODE_NO_WARNINGS: '1' }, timeout: 60_000 });
  return JSON.parse(stdout.trim().split('\n').filter((l) => l.startsWith('{')).at(-1)!);
};
async function tokenFor(request: APIRequestContext, email: string) {
  const r = await request.post(`${API}/v1/auth/dev-login`, { data: { email } });
  expect(r.status()).toBe(200);
  return (await r.json()).token as string;
}
async function call(request: APIRequestContext, token: string, method: 'GET' | 'POST', p: string, body?: unknown, expected = 200) {
  const r = method === 'GET' ? await request.get(`${API}${p}`, { headers: { authorization: `Bearer ${token}` } })
    : await request.post(`${API}${p}`, { headers: { authorization: `Bearer ${token}` }, data: body ?? {} });
  const json = await r.json().catch(() => null);
  expect(r.status(), `${method} ${p}: ${JSON.stringify(json)}`).toBe(expected);
  return json;
}

test.beforeAll(async () => {
  sim = spawn(process.execPath, [...TSX, CLI, 'simulate', '--port', String(SIM_PORT)], { cwd: ROOT, env: { ...process.env, NODE_NO_WARNINGS: '1' }, stdio: 'ignore' });
  data = mkdtempSync(path.join(tmpdir(), 'tropos-e2e-edge-'));
  await new Promise((r) => setTimeout(r, 1500));
});
test.afterAll(async () => { sim?.kill('SIGTERM'); rmSync(data, { recursive: true, force: true }); });

test('Field–Edge: a diagnostic session in a visit, supervisor verification and a controlled summary', async ({ browser, request }) => {
  test.setTimeout(240_000);
  const manager = await tokenFor(request, 'energy.manager@example.invalid');
  const reviewer = await tokenFor(request, 'engineering.reviewer@example.invalid');
  const svc = await tokenFor(request, 'service.manager@example.invalid');
  const customer = await tokenFor(request, 'host@example.invalid');        // Coral Cove (the customer)
  const other = await tokenFor(request, 'facilities@example.invalid');     // Harbour Foods: another customer organisation
  const technician = await tokenFor(request, 'field.technician@example.invalid');

  // ── The journey runs at the fictional Coral Cove Resort (its second inverter), because the other suites assert the
  //    Harbour Foods site's latest readings and reports and the portfolio's site count; nothing they count is touched.
  const now = Date.now();
  const SITE = 'esite_coral_resort', DEVICE = 'edev_coral_inv2', CUSTOMER_TENANT = 'ten_coral';
  // ── The customer's gateway: created, enrolled by the agent, approved by fingerprint, mapped to the simulator.
  const g = await call(request, manager, 'POST', '/v1/edge/gateways', { tenantId: CUSTOMER_TENANT, energySiteId: SITE, name: 'SYNTHETIC e2e diagnostic gateway', pollSeconds: 5 }, 201);
  const gw = g.gateway.id as string;
  const e = await agent('enrol', '--api', API, '--code', g.enrolmentCode, '--data', data);
  await call(request, manager, 'POST', `/v1/edge/gateways/${gw}/approve`, { fingerprint: e.fingerprint });
  await call(request, manager, 'POST', `/v1/edge/gateways/${gw}/mappings`, { deviceId: DEVICE, profile: 'synthetic.inverter@1', host: '127.0.0.1', port: SIM_PORT, unitId: 1 }, 201);

  // ── The customer delegates corrective maintenance WITH diagnostic sessions to REAP; a visit is dispatched.
  const d = await call(request, svc, 'POST', '/v1/service-delegations', { providerTenantId: 'ten_reap', customerTenantId: CUSTOMER_TENANT, energySiteIds: [SITE],
    activities: ['corrective_maintenance', 'diagnostic_session'], effectiveFrom: new Date(now - 3_600_000).toISOString(), expiresAt: new Date(now + 30 * 86_400_000).toISOString(), reference: 'SYNTHETIC C.9I e2e' }, 201);
  await call(request, customer, 'POST', `/v1/service-delegations/${d.id}/decision`, { decision: 'approve' });
  const title = `SYNTHETIC C.9I diagnostic visit ${now}`;
  const wo = await call(request, manager, 'POST', '/v1/work-orders', { energySiteId: SITE, kind: 'corrective', title: `${title} work order` }, 201);
  const v = await call(request, svc, 'POST', '/v1/field/visits', { workOrderId: wo.id, activity: 'corrective_maintenance', providerTenantId: 'ten_reap', assigneeUserId: 'usr_field_tech', title }, 201);
  const V = v.id as string;

  // ── Field Mobile on a phone: the technician accepts, starts, and runs a diagnostic session.
  const phone = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await phone.newPage();
  await page.goto(`${FIELD}/?as=field.technician@example.invalid`); // Experience Centre persona link (development sign-in)
  await expect(page.getByRole('heading', { name: 'My visits' })).toBeVisible();
  await page.getByRole('link', { name: new RegExp(title) }).click();
  await page.getByRole('button', { name: 'Accept' }).click();
  await expect(page.getByText(/^Offline copy until/)).toBeVisible();
  await page.getByRole('button', { name: 'Start visit' }).click();
  await expect.poll(async () => (await call(request, technician, 'GET', `/v1/field/visits/${V}`)).visit.state, { timeout: 15_000 }).toBe('in_progress');
  await page.reload();
  const card = page.getByRole('region', { name: 'Edge diagnostics' });
  await expect(page.getByRole('heading', { name: 'Edge diagnostics' })).toBeVisible();
  await expect(page.getByLabel('Gateway')).toContainText('SYNTHETIC e2e diagnostic gateway');
  await page.getByLabel('Gateway').selectOption(gw);
  await page.getByRole('button', { name: 'Start diagnostic session' }).click();
  await expect(page.getByText('Diagnostic session started.')).toBeVisible();
  // The window is open: submission is disabled in the app and refused by the server.
  await expect(page.getByRole('button', { name: 'Submit for review' })).toBeDisabled();
  await expect(page.getByText(/End the Edge diagnostic session before submitting/)).toBeVisible();
  await call(request, technician, 'POST', `/v1/field/visits/${V}/transition`, { action: 'submit' }, 409);

  // Before the intervention: three agent polls (read-only) against the simulator.
  for (let i = 0; i < 3; i++) { await pause(); expect((await agent('run', '--once', '--data', data)).upload.stopped).toBe('empty'); }
  await pause();
  await page.getByLabel('Intervention (what you changed)').fill('SYNTHETIC DC isolator re-seated');
  await page.getByRole('button', { name: 'Mark intervention now' }).click();
  await expect(page.getByText('Intervention time marked.')).toBeVisible();
  // After the intervention: three more polls.
  for (let i = 0; i < 3; i++) { await pause(); expect((await agent('run', '--once', '--data', data)).upload.stopped).toBe('empty'); }
  await pause();
  await page.reload();
  await expect(card.getByText(/^ac active power: [\d.]+ kW · before → after: [\d.]+ kW → [\d.]+ kW \(0 kW\) \(6\/6 good\)$/)).toBeVisible();
  await expect(card.getByText(/not a diagnosis, an acceptance result or proof of improvement/)).toBeVisible();
  await shot(page, 'field-mobile-diagnostic-session-running');
  await page.getByRole('button', { name: 'End session' }).click();
  await expect(page.getByText('Diagnostic session ended.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Submit for review' })).toBeEnabled();
  await page.getByRole('button', { name: 'Submit for review' }).click();
  await expect.poll(async () => (await call(request, technician, 'GET', `/v1/field/visits/${V}`)).visit.state, { timeout: 15_000 }).toBe('submitted');

  // Descriptive comparison (API): 3 good readings each side; the simulator's output did not change.
  const diag = await call(request, customer, 'GET', `/v1/field/visits/${V}/diagnostics`);
  const power = diag.sessions[0].parameters.find((p: any) => p.parameter === 'ac_active_power');
  expect(power.prePost).toMatchObject({ before: { good: 3 }, after: { good: 3 }, meanChange: 0 });
  expect(diag.basis).toMatch(/not a diagnosis, an acceptance result or proof of improvement/);
  // Isolation: another customer cannot see the visit or its telemetry.
  await call(request, other, 'GET', `/v1/field/visits/${V}/diagnostics`, undefined, 404);
  await call(request, other, 'GET', `/v1/edge/gateways/${gw}`, undefined, 404);
  await phone.close();

  // ── Supervisor review in Energy (Field work → Review queue): the comparison is shown; verify.
  const desk = await browser.newContext();
  const sup = await desk.newPage();
  await sup.goto(`${ENERGY}/?as=field.supervisor@example.invalid#/field`);
  await sup.getByRole('tab', { name: 'Review queue' }).click();
  const row = sup.locator('div').filter({ hasText: title }).filter({ has: sup.getByRole('button', { name: 'Review' }) }).last();
  await row.getByRole('button', { name: 'Review' }).click();
  await expect(sup.getByText('Edge diagnostics', { exact: true })).toBeVisible();
  await expect(sup.getByText(/intervention .*SYNTHETIC DC isolator re-seated/)).toBeVisible();
  await expect(sup.getByText(/ac active power: [\d.]+ kW · before → after [\d.]+ kW → [\d.]+ kW \(0 kW\) \(6\/6 good\)$/)).toBeVisible();
  await shot(sup, 'energy-field-review-with-diagnostics');
  await sup.getByRole('button', { name: 'Verify recorded activity' }).click();
  await expect(sup.getByText('Visit verified.')).toBeVisible();

  // ── Controlled report: prepared in Energy by the customer's report staff from the verified visit.
  const rep = await desk.newPage();
  await rep.goto(`${ENERGY}/?as=energy.manager@example.invalid#/site/${SITE}/reports`);
  await rep.getByRole('button', { name: 'Prepare a report' }).click();
  const form = rep.getByRole('form', { name: 'Prepare a report' });
  await form.getByLabel('Report', { exact: true }).selectOption('diagnostic');
  await form.getByLabel('Based on').selectOption(V);
  await form.getByRole('button', { name: 'Prepare draft' }).click();
  await expect(rep.getByText(/Draft TRP-DIAG-.* prepared/)).toBeVisible();
  await rep.getByRole('button', { name: 'Submit for review' }).click();
  await expect(rep.getByText('Submitted for review by a second person.')).toBeVisible();
  await shot(rep, 'energy-diagnostic-summary-in-review');
  const list = await call(request, manager, 'GET', `/v1/energy/sites/${SITE}/reports`);
  const report = list.data.find((r: any) => r.serviceVisitId === V);
  const rv = report.revisions.at(-1).id as string;
  // Separate approval: never the preparer; the reviewer approves what they opened, then issues.
  const doc = await request.get(`${API}/v1/energy/report-revisions/${rv}/document`, { headers: { authorization: `Bearer ${reviewer}` } });
  expect(await doc.text()).toContain('SYNTHETIC DC isolator re-seated');
  const material = doc.headers()['x-report-material-sha256'];
  await call(request, manager, 'POST', `/v1/energy/report-revisions/${rv}/decision`, { decision: 'approved', reviewedSha256: material }, 403);
  await call(request, reviewer, 'POST', `/v1/energy/report-revisions/${rv}/decision`, { decision: 'approved', reviewedSha256: material });
  await call(request, reviewer, 'POST', `/v1/energy/report-revisions/${rv}/issue`, {});
  // The provider never reads the customer's controlled reports.
  await call(request, svc, 'GET', `/v1/energy/report-revisions/${rv}/document`, undefined, 404);

  // ── Revocation: the gateway is refused afterwards (it keeps its data); the recorded window stays readable.
  await call(request, manager, 'POST', `/v1/edge/gateways/${gw}/revoke`, { reason: 'SYNTHETIC end of e2e laboratory run' });
  expect(await agent('run', '--once', '--data', data)).toMatchObject({ config: 'not_approved' });
  const edge = await desk.newPage();
  await edge.goto(`${ENERGY}/?as=energy.manager@example.invalid#/edge`);
  await expect(edge.getByText('SYNTHETIC e2e diagnostic gateway').first()).toBeVisible();
  await shot(edge, 'energy-edge-connectivity-after-revocation');
  expect((await call(request, customer, 'GET', `/v1/field/visits/${V}/diagnostics`)).sessions).toHaveLength(1);
  await desk.close();
});
