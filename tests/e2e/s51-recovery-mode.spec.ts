// Stage 5.1C: the platform administrator reconciles and accepts a restored system in Operations. Core's part, with a real mark in the database, is tested in
// services/core-api/test/s51-recovery-mode.test.ts and in scripts/review-rehearsal.mjs; here its answers stand in.
import { test, expect } from '@playwright/test';

const PAGE = 'http://127.0.0.1:3000/?role=admin&view=incidents';
const items = ['withdrawn_consent', 'deactivated_accounts'].map((key) => ({ key, title: key === 'withdrawn_consent' ? 'Withdrawn consent' : 'Deactivated accounts and ended roles', ask: 'SYNTHETIC question', inCopy: 'SYNTHETIC: 2 in the copy' }));
const waiting = { mode: 'recovery', restoration: { id: 'rec_0123456789', restoredAt: '2026-12-31T08:00:00.000Z', backup: 'tropos-20261231T020000Z.dump', backupTakenAt: '2026-12-31T02:00:00Z' }, accepted: null, items, administrators: [{ id: 'usr_admin', email: 'admin@example.invalid' }], waitingWork: [{ kind: 'message.send', count: 1 }], notRecovered: 'SYNTHETIC: what was done after the backup was not brought back.' };

test('a restored system: every point is answered before it can be opened, and a refusal is said', async ({ page }) => {
  let open = false; const sent: any[] = [];
  await page.route('**/v1/platform/recovery', (r) => r.fulfill({ json: open ? { mode: 'normal', restoration: waiting.restoration, accepted: { at: '2026-12-31T09:00:00.000Z', by: 'usr_admin' }, items: [], administrators: [], waitingWork: [], notRecovered: null } : waiting }));
  await page.route('**/v1/platform/recovery/accept', (r) => {
    sent.push(r.request().postDataJSON());
    if (!sent.at(-1).listSha256) return r.fulfill({ status: 422, json: { error: { code: 'unprocessable', message: 'Not accepted. The reference is missing.', correlationId: 'x' } } });
    open = true; return r.fulfill({ json: { mode: 'normal' } });
  });
  await page.route('**/v1/platform/recovery/end-again', (r) => { sent.push(r.request().postDataJSON()); return r.fulfill({ json: { ended: true } }); });
  await page.goto(PAGE);
  const box = page.getByTestId('recovery'); await expect(box).toBeVisible({ timeout: 20_000 });
  await expect(box).toContainText('message.send × 1');
  const accept = box.getByRole('button', { name: /Accept, and open/ }); await expect(accept).toBeDisabled();

  await box.getByLabel('Id', { exact: true }).fill('dlg_1'); await box.getByLabel(/^Reason/).fill('SYNTHETIC: by the list'); await box.getByRole('button', { name: 'End it' }).click();
  await expect.poll(() => sent.at(-1)).toEqual({ kind: 'service_delegation', id: 'dlg_1', reason: 'SYNTHETIC: by the list' });

  await box.getByLabel('Withdrawn consent: answer').selectOption('reconciled'); await box.getByLabel('Withdrawn consent: note').fill('SYNTHETIC: ended once more');
  await box.getByRole('radio', { name: /^No\./ }).check();
  await expect(box.getByLabel('Deactivated accounts and ended roles: answer').locator('option[value=none_found]')).toBeDisabled();
  await box.getByRole('radio', { name: /^Yes/ }).check();
  await box.getByRole('checkbox', { name: /I understand/ }).check(); await expect(accept).toBeDisabled();
  await box.getByLabel('Deactivated accounts and ended roles: answer').selectOption('none_found'); await accept.click();
  await expect(box.getByRole('alert')).toContainText('The reference is missing');
  await box.getByLabel(/^Reference of the list/).fill('A'.repeat(64)); await accept.click();
  await expect(box).toBeHidden();
  expect(sent.at(-1)).toMatchObject({ recoveryId: 'rec_0123456789', oldDatabase: 'read', listSha256: 'a'.repeat(64), understood: true, items: { withdrawn_consent: { outcome: 'reconciled' }, deactivated_accounts: { outcome: 'none_found' } } });
});

test('in a system that was never restored there is nothing of it, and at phone width the page does not scroll sideways', async ({ page }) => {
  await page.goto(PAGE); await expect(page.getByRole('table', { name: 'Accounts' })).toBeVisible({ timeout: 20_000 }); await expect(page.getByTestId('recovery')).toHaveCount(0);
  await page.route('**/v1/platform/recovery', (r) => r.fulfill({ json: waiting })); await page.setViewportSize({ width: 390, height: 844 }); await page.reload();
  await expect(page.getByTestId('recovery')).toBeVisible({ timeout: 20_000 });
  expect(await page.getByTestId('recovery').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
});
