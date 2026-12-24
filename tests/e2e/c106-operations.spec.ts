// C.10.6 D: the portfolio of an organisation (B33) and the audit log (N9) in Operations. Synthetic data only.
import { test, expect, type Page } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';

// Requests that a page makes in the background may still be under way when a test has seen what it wanted (C.10.3).
test.afterEach(async ({ page }) => { await page.unrouteAll({ behavior: 'ignoreErrors' }); });

const OPS = 'http://127.0.0.1:3000';
const serious = async (page: Page) => (await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze()).violations.filter((v) => v.impact === 'serious' || v.impact === 'critical').map((v) => `${v.id}: ${v.nodes[0]?.target}`);

test('portfolio: sites in trouble first, silent chargers are not "available", planned ones are not "offline"', async ({ page }) => {
  await page.route(/\/v1\/sites(\?|$)/, async (route) => {
    const r = await route.fetch(), body = await r.json();
    const mine = body.data.filter((s: { operatorTenantId: string }) => s.operatorTenantId === 'ten_gog');
    const all = (i: number, change: object) => { for (const c of mine[i].chargers) for (const k of c.connectors) Object.assign(k, change); };
    expect(mine.length).toBeGreaterThan(4);
    all(0, { status: 'offline' }); mine[1].chargers[0].connectors[0].status = 'faulted'; mine[1].chargers[0].connectors.push({ ...mine[1].chargers[0].connectors[0], connectorNo: 9, status: 'available' });
    all(2, { status: 'available', freshness: 'stale' }); all(3, { status: 'planned' });
    await route.fulfill({ response: r, json: body });
  });
  await page.goto(`${OPS}/?role=orgrole&view=portfolio`);
  const attention = page.getByRole('region', { name: 'Needs attention' });
  await expect(attention.getByRole('listitem')).toHaveCount(3, { timeout: 20_000 });
  await expect(attention.getByRole('listitem')).toContainText([/no charger can be used/, /part of the chargers can be used/, /the state is not known/]);
  const board = page.getByRole('list', { name: 'Sites by state' }).getByRole('listitem');
  await expect(board).toContainText([/OFFLINE\s*1/, /DEGRADED\s*1/, /NO CURRENT DATA\s*1/, /ONLINE\s*3/, /PLANNED\s*1/]);
  const table = page.getByRole('table', { name: 'Sites of this organisation' });
  await expect(table.getByRole('row').nth(1)).toContainText('Offline');
  await expect(table.getByRole('row').filter({ hasText: 'Planned' })).toContainText('Not in service yet');
  // Sorted by another column, and back by what a person chooses.
  await table.getByRole('button', { name: /^Energy/ }).click(); await table.getByRole('button', { name: /^Energy/ }).click();
  await expect(table.getByRole('row').nth(1)).toContainText('kWh');
  expect(await serious(page)).toEqual([]);
});

test('audit log: the kind of entry is asked of Core, older entries follow, and a late answer to the kind before is dropped', async ({ page }) => {
  const asked: string[] = []; let hold: (() => void) | null = null;
  const entry = (id: number, category: string) => ({ id, tenant_id: 'ten_reap', actor_user_id: 'usr_synthetic', actor_role: 'operator', action: `synthetic.${category}.${id}`, category, target_type: 'charger', target_id: 'chg_1', correlation_id: `corr-${id}-synthetic`, detail: {}, occurred_at: '2026-12-01T12:00:00.000Z' });
  await page.route(/\/v1\/audit-events/, async (route) => {
    const q = new URL(route.request().url()).searchParams, category = q.get('category') ?? 'all', before = q.get('before'); asked.push(`${category} ${before ?? '-'}`);
    if (category === 'charger') await new Promise<void>((r) => { hold = r; }); // answered late
    const answer = category === 'money' ? (before ? { data: [entry(3, 'money')], nextBefore: null } : { data: [entry(9, 'money'), entry(5, 'money')], nextBefore: '5' }) : { data: [entry(20, category === 'all' ? 'config' : category)], nextBefore: null };
    await route.fulfill({ json: answer }).catch(() => { /* the page has moved on */ });
  });
  await page.goto(`${OPS}/?role=admin&view=audit`);
  const log = page.getByRole('region', { name: 'Audit log' }), kind = page.getByRole('group', { name: 'Kind of entry' });
  await expect(log.getByText('synthetic.config.20')).toBeVisible({ timeout: 20_000 });
  await expect(log.getByText('REAP', { exact: false }).first()).toBeVisible(); // the name of the organisation, not its id
  await kind.getByRole('button', { name: 'Charger' }).click();
  await expect(log).toHaveCount(0); // nothing of the kind before
  await kind.getByRole('button', { name: 'Money' }).click();
  await expect(log.getByText('synthetic.money.9')).toBeVisible();
  hold!();
  await page.getByRole('button', { name: 'Show older entries' }).click();
  await expect(log.getByText('synthetic.money.3')).toBeVisible();
  await expect(page.getByText('3 entries shown, that is all')).toBeVisible();
  await expect(log.getByText(/synthetic\.charger/)).toHaveCount(0);
  expect(asked).toEqual(['all -', 'charger -', 'money -', 'money 5']);
  const file = page.waitForEvent('download'); await page.getByRole('button', { name: 'Export CSV' }).click();
  const text = (await (await (await file).createReadStream()).toArray()).join('');
  expect(text).toContain('synthetic.money.3'); expect(text).not.toContain('synthetic.config');
  expect(await serious(page)).toEqual([]);
});

test('audit log: a failure is said, and can be tried again', async ({ page }) => {
  let fail = true;
  await page.route(/\/v1\/audit-events/, (route) => (fail ? route.fulfill({ status: 503, json: { error: { code: 'unavailable', message: 'busy' } } }) : route.continue()));
  await page.goto(`${OPS}/?role=admin&view=audit`);
  await expect(page.getByRole('alert').filter({ hasText: 'This could not be loaded' })).toBeVisible({ timeout: 20_000 });
  fail = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByRole('region', { name: 'Audit log' }).getByRole('row').nth(1)).toBeVisible();
});
