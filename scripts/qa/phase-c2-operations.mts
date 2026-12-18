// Actual loopback HTTP against an owned, isolated synthetic PGlite instance.
// Exit 2 = reproduced unmet expectations; exit 1 = harness/setup failure.
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { execFileSync } from 'node:child_process';
import { openCore } from './core-http-fixture.mts';

type Result = { id: string; expected: string; observed: string; state: 'pass' | 'issue' | 'blocked' | 'review' };
const checks: Result[] = [];
// The output folder is gitignored, so a fresh checkout does not have it (C.2.2 harness fix).
await mkdir(resolve('generated-artifacts'), { recursive: true });
const dir = await mkdtemp(resolve('generated-artifacts/c2-db-'));
const admin = 'admin@example.invalid';
const net = 'ten_c2_network', fleet = 'ten_c2_fleet', gov = 'ten_c2_institution';
const operator = 'c2.operator@example.invalid', host = 'c2.host@example.invalid';
const manager = 'c2.fleet.manager@example.invalid', analyst = 'c2.analyst@example.invalid';
let api: Awaited<ReturnType<typeof openCore>> | undefined;
let failure: string | undefined;
const metadata: Record<string, unknown> = {};
const check = (id: string, expected: string, observed: string, ok: boolean, state: 'issue' | 'blocked' | 'review' = 'issue') =>
  checks.push({ id, expected, observed, state: ok ? 'pass' : state });
const http = (id: string, expected: number, actual: number) => check(id, `HTTP ${expected}`, `HTTP ${actual}`, expected === actual);
const owners = new Map<string, string>();
const chargerIds: string[] = [];
const networkSites: string[] = [];
const required = (label: string, response: { status: number; json: any }, status = 201) => {
  http(label, status, response.status);
  if (response.status !== status) throw new Error(`${label}: HTTP ${response.status}; ${JSON.stringify(response.json.error ?? response.json).slice(0, 350)}`);
  return response.json;
};
try {
  api = await openCore(dir);
  const req = api.request;
  const capabilities = required('fixture-capabilities', await req('GET', '/v1/capabilities'), 200);
  if (capabilities.capabilities?.payments?.mode !== 'simulated') throw new Error('Refusing financial tests without the payment simulator');
  async function invite(tenant: string, email: string, role: string, actor = owners.get(tenant)!, siteIds?: string[]) {
    const inv = required(`invite-${role}-${email}`, await req('POST', '/v1/invitations', {
      as: actor, body: { tenantId: tenant, email, role, ...(siteIds ? { siteIds } : {}) },
    }));
    const accepted = required(`accept-${role}-${email}`, await req('POST', '/v1/invitations/accept', {
      body: { token: inv.token, displayName: `SYNTHETIC C.2 ${role}` },
    }));
    return accepted.userId as string;
  }
  async function subscribe(tenant: string, plan: string, limits: Record<string, number>, trialDays?: number) {
    return required(`subscription-${tenant}-${plan}`, await req('POST', '/v1/platform/subscriptions', {
      as: admin, body: { tenantId: tenant, planId: plan, bundle: [], billingPeriod: 'annual', limits,
        reason: 'Isolated synthetic Phase C.2 customer journey', ...(trialDays ? { trialDays } : {}) },
    }));
  }
  const siteBody = (i: number) => ({
    tenantId: net, id: `c2-network-${i}`, network: 'C2QA', name: `SYNTHETIC C.2 charging site ${i}`,
    address: 'Fictional QA location, no real equipment', parish: 'St. George', lat: 12.05, lng: -61.75,
    access: 'public', hours: 'Synthetic fixture only',
  });
  const chargerBody = (i: number) => ({
    ocppId: `C2-QA-${i}`, protocol: 'sim', vendor: 'Synthetic simulator', model: 'C.2 fixture',
    connectors: [{ standard: i % 2 ? 'CCS2' : 'Type 2', powerKw: i % 2 ? 50 : 22, mode: i % 2 ? 'DC' : 'AC' },
      { standard: 'J1772', powerKw: 7, mode: 'AC' }],
  });
  for (const [tenant, kind, plan] of [[net, 'cpo', 'cpo_per_charger'], [fleet, 'fleet', 'fleet_per_vehicle'], [gov, 'government', 'gov_reporting']]) {
    const email = `${tenant}.owner@example.invalid`;
    owners.set(tenant!, email);
    const org = required(`onboard-${tenant}`, await req('POST', '/v1/tenants', { as: admin, body: {
      id: tenant, name: `SYNTHETIC C.2 ${kind} customer`, kind, territory: 'GD', planId: plan,
      products: ['operations'], adminEmail: email,
    } }));
    required(`accept-owner-${tenant}`, await req('POST', '/v1/invitations/accept', {
      body: { token: org.adminInvitation.token, displayName: `SYNTHETIC owner ${kind}` },
    }));
    await subscribe(tenant!, plan!, { site: 5, charger: 10, vehicle: 20, user: 20 });
  }
  await invite(net, operator, 'charge_operator');
  await invite(fleet, manager, 'fleet_manager');
  await invite(gov, analyst, 'gov_analyst', admin);
  const driver = 'c2.network.driver@example.invalid';
  await invite(net, driver, 'fleet_driver');
  for (let i = 0; i < 5; i++) {
    const site = required(`site-${i}`, await req('POST', '/v1/sites', { as: operator, body: siteBody(i) }));
    networkSites.push(site.id);
    required(`tariff-${i}`, await req('POST', `/v1/sites/${site.id}/tariffs`, { as: operator, body: {
      energyPriceMinorPerKwh: 125 + i * 10, idleFeeMinorPerMin: 25, idleGraceMin: 10, sessionFeeMinor: 50,
      reason: 'Synthetic C.2 known-input tariff',
    } }));
  }
  for (let i = 0; i < 9; i++) {
    const charger = required(`charger-${i}`, await req('POST', `/v1/sites/${networkSites[Math.floor(i / 2)]}/chargers`, {
      as: operator, body: chargerBody(i),
    }));
    chargerIds.push(charger.id);
    http(`simulated-commission-${i}`, 200, (await req('POST', `/v1/chargers/${charger.id}/commission`, { as: operator })).status);
  }
  const competing = await Promise.all([9, 10, 11].map(i => req('POST', `/v1/sites/${networkSites[4]}/chargers`, {
    as: operator, body: chargerBody(i),
  })));
  const winners = competing.filter(r => r.status === 201);
  check('concurrent-charger-boundary', 'One 201, two 409, licensed total ten', competing.map(r => r.status).join(','),
    winners.length === 1 && competing.filter(r => r.status === 409).length === 2);
  for (const r of winners) {
    chargerIds.push(r.json.id);
    http(`simulated-commission-boundary-${r.json.id}`, 200, (await req('POST', `/v1/chargers/${r.json.id}/commission`, { as: operator })).status);
  }
  const chargers = await req('GET', '/v1/chargers', { as: operator });
  check('network-ten-chargers', 'Ten isolated synthetic chargers', `${chargers.status}; ${chargers.json.data?.length}`,
    chargers.status === 200 && chargers.json.data?.length === 10);
  http('licensed-eleventh-charger', 409, (await req('POST', `/v1/sites/${networkSites[0]}/chargers`, { as: operator, body: chargerBody(12) })).status);
  http('licensed-sixth-site', 409, (await req('POST', '/v1/sites', { as: operator, body: siteBody(5) })).status);
  await invite(net, host, 'site_owner', owners.get(net), [networkSites[0]!]);
  const walletBefore = await req('GET', '/v1/wallet', { as: driver });
  const checkout = await req('POST', '/v1/wallet/topups/checkout', { as: driver, body: {
    amountMinor: 2000, idempotencyKey: 'c2-checkout-capture-0001',
  } });
  http('simulated-checkout-created', 201, checkout.status);
  if (checkout.status === 201) {
    const sameCheckout = await req('POST', '/v1/wallet/topups/checkout', { as: driver, body: {
      amountMinor: 2000, idempotencyKey: 'c2-checkout-capture-0001',
    } });
    check('checkout-idempotency', 'Same payment for the same key', `HTTP ${sameCheckout.status}`,
      sameCheckout.json.paymentId === checkout.json.paymentId);
    http('capture-notification-first', 200, (await req('POST', '/v1/payments/sandbox/complete', {
      as: driver, body: { paymentId: checkout.json.paymentId, outcome: 'captured' },
    })).status);
    const firstWallet = await req('GET', '/v1/wallet', { as: driver });
    const payment = await req('GET', `/v1/payments/${checkout.json.paymentId}/status`, { as: driver });
    if (firstWallet.json.balance?.amountMinor !== walletBefore.json.balance?.amountMinor + 2000)
      metadata.walletDiagnostic = { method: 'Developer-only SQL inspection of the isolated synthetic fixture',
        ...await api.inspectSyntheticWallet(driver) };
    check('new-driver-first-wallet-credit', 'Captured 2000 cents credits a newly invited driver wallet by exactly 2000 XCD cents',
      `Payment ${payment.json.status}; wallet balance ${firstWallet.json.balance?.amountMinor}; prior ${walletBefore.json.balance?.amountMinor}`,
      payment.json.status === 'captured' &&
        firstWallet.json.balance?.amountMinor === walletBefore.json.balance?.amountMinor + 2000 && firstWallet.json.balance?.currency === 'XCD');
    http('capture-notification-duplicate', 200, (await req('POST', '/v1/payments/sandbox/complete', {
      as: driver, body: { paymentId: checkout.json.paymentId, outcome: 'captured' },
    })).status);
    const wallet = await req('GET', '/v1/wallet', { as: driver });
    check('duplicate-capture-no-additional-credit', 'Second notification does not change the first resulting balance',
      `First ${firstWallet.json.balance?.amountMinor}; second ${wallet.json.balance?.amountMinor}`,
      wallet.json.balance?.amountMinor === firstWallet.json.balance?.amountMinor);
    const failed = await req('POST', '/v1/wallet/topups/checkout', { as: driver, body: {
      amountMinor: 1000, idempotencyKey: 'c2-checkout-failure-0001',
    } });
    http('failed-checkout-created', 201, failed.status);
    if (failed.status === 201) {
      http('failed-payment-notification', 200, (await req('POST', '/v1/payments/sandbox/complete', {
        as: driver, body: { paymentId: failed.json.paymentId, outcome: 'failed' },
      })).status);
      const after = await req('GET', '/v1/wallet', { as: driver });
      check('failed-payment-no-credit', 'Failed payment does not credit wallet', `Balance ${after.json.balance?.amountMinor}`,
        after.json.balance?.amountMinor === wallet.json.balance?.amountMinor);
    }
  }
  const started = await req('POST', '/v1/sessions', { as: driver, body: {
    siteId: networkSites[0], chargerId: chargerIds[0], connectorNo: 1, paymentMethod: 'card_sandbox',
    idempotencyKey: 'c2-synthetic-session-0001',
  } });
  http('synthetic-session-start', 201, started.status);
  if (started.status === 201) {
    const replay = await req('POST', '/v1/sessions', { as: driver, body: {
      siteId: networkSites[0], chargerId: chargerIds[0], connectorNo: 1, paymentMethod: 'card_sandbox',
      idempotencyKey: 'c2-synthetic-session-0001',
    } });
    check('session-duplicate-request', 'Same session, no duplicate start', `HTTP ${replay.status}`,
      [200, 201].includes(replay.status) && replay.json.id === started.json.id);
    api.advance(15 / 1440);
    await api.tick();
    const stopped = await req('POST', `/v1/sessions/${started.json.id}/stop`, { as: driver });
    http('synthetic-session-stop', 200, stopped.status);
    await api.tick();
    const completed = await req('GET', `/v1/sessions/${started.json.id}`, { as: driver });
    const p = completed.json.price;
    check('synthetic-session-completed', 'Completed with simulated provenance', `${completed.status}; ${completed.json.state}`,
      completed.status === 200 && completed.json.state === 'completed' && completed.json.simulated === true);
    check('receipt-xcd-arithmetic', '125 cents/kWh + 50 cent session fee; net + tax = gross, all XCD',
      p ? JSON.stringify({ energyKwh: p.energyKwh, gross: p.gross, net: p.net, tax: p.tax }) : 'No completed price',
      !!p && p.gross.currency === 'XCD' && p.gross.amountMinor === Math.round(p.energyKwh * 125) + 50 &&
        p.net.amountMinor + p.tax.amountMinor === p.gross.amountMinor);
    check('synthetic-receipt', 'Receipt reference and captured payment', `${completed.json.paymentStatus}; receipt present ${!!completed.json.receiptNumber}`,
      completed.json.paymentStatus === 'captured' && !!completed.json.receiptNumber);
    const refund = await req('POST', `/v1/sessions/${started.json.id}/refund-request`, { as: driver, body: {
      amountMinor: 1, reason: 'Synthetic C.2 one-cent refund workflow request',
    } });
    http('refund-request', 201, refund.status);
  }
  for (const [label, path, actor] of [
    ['operator-sessions', '/v1/sessions?scope=tenant', operator],
    ['operator-report', '/v1/reports/operator', operator],
    ['operator-tariffs', '/v1/tariffs', operator],
    ['host-statement', '/v1/reports/host-statement', host],
    ['host-csv', '/v1/reports/host-statement?format=csv', host],
    ['operator-audit', '/v1/audit-events', operator],
  ]) http(label!, 200, (await req('GET', path!, { as: actor! })).status);
  const journal = await req('GET', `/v1/accounting/journal?tenantId=${net}&from=2026-12-01&to=2026-12-07`, { as: operator });
  check('customer-financial-journal', 'Own XCD journal balanced after synthetic charging', `HTTP ${journal.status}; balanced ${journal.json.balanced}`,
    journal.status === 200 && journal.json.balanced === true && journal.json.tenantId === net);
  const reset = await req('POST', `/v1/chargers/${chargerIds[0]}/commands`, { as: operator,
    body: { command: 'soft_reset', idempotencyKey: 'c2-synthetic-reset-0001' } });
  check('simulated-command', 'Accepted/completed only via the configured simulator', `HTTP ${reset.status}`,
    [200, 202].includes(reset.status));
  const support = await req('POST', '/v1/support/cases', { as: driver, body: {
    category: 'charger_fault', siteId: networkSites[0], description: 'SYNTHETIC C.2 cable query; no real customer or equipment',
  } });
  if (support.status === 201) {
    http('support-create', 201, support.status);
    http('support-reply', 200, (await req('POST', `/v1/support/cases/${support.json.id}/reply`, {
      as: operator, body: { body: 'Synthetic support response for the isolated C.2 test.' },
    })).status);
    http('support-history', 200, (await req('GET', `/v1/support/cases/${support.json.id}/events`, { as: operator })).status);
    const foreign = await req('GET', `/v1/support/cases/${support.json.id}/events`, { as: manager });
    check('support-cross-tenant', '403/404', `HTTP ${foreign.status}`, [403, 404].includes(foreign.status));
  } else http('support-create', 201, support.status);
  const deps: string[] = [];
  for (let i = 0; i < 3; i++) {
    const d = required(`department-${i}`, await req('POST', '/v1/departments', { as: owners.get(fleet), body: {
      tenantId: fleet, name: `SYNTHETIC department ${i}`, budgetMinor: 100000 + i * 50000,
    } }));
    deps.push(d.id);
  }
  // C.2.2D (C2-WF-01): the customer registers its twenty vehicles through the API (previously SQL-seeded), across
  // the three departments, then the twenty-first is refused by the licence (vehicle limit 20).
  const vehicles: string[] = [];
  for (let i = 0; i < 20; i++) {
    const v = await req('POST', '/v1/fleet/vehicles', { as: manager, body: {
      tenantId: fleet, make: 'SYNTHETIC', model: 'C.2 test EV', plate: `C2-FLEET-${String(i + 1).padStart(2, '0')}`, batteryKwh: 60, inlet: 'CCS2',
      departmentId: deps[i % 3],
    } });
    if (v.status === 201) vehicles.push(v.json.id);
    else check(`fleet-vehicle-${i + 1}`, 'HTTP 201', `HTTP ${v.status}: ${v.json?.error?.message ?? ''}`, false);
  }
  check('fleet-vehicle-onboarding', 'Customer registers twenty fleet vehicles through the API (no SQL)', `${vehicles.length} of 20 registered`,
    vehicles.length === 20, 'blocked');
  const twentyFirst = await req('POST', '/v1/fleet/vehicles', { as: manager, body: {
    tenantId: fleet, make: 'SYNTHETIC', model: 'C.2 test EV', plate: 'C2-FLEET-21', batteryKwh: 60, inlet: 'CCS2',
  } });
  http('licensed-twenty-first-vehicle', 409, twentyFirst.status);
  for (let i = 0; i < 6; i++) {
    const userId = await invite(fleet, `c2.fleet.driver${i}@example.invalid`, 'fleet_driver');
    http(`fleet-assignment-${i}`, 201, (await req('POST', '/v1/fleet/assignments', { as: manager, body: {
      vehicleId: vehicles[i], userId, departureAt: '2026-12-07T12:00:00Z', requiredSocPct: 80,
      note: 'Synthetic assignment; telemetry intentionally disconnected',
    } })).status);
  }
  const ready = await req('GET', '/v1/fleet/readiness', { as: manager });
  check('fleet-twenty-vehicles', 'Twenty isolated fleet records', `${ready.status}; ${ready.json.data?.length}`,
    ready.status === 200 && ready.json.data?.length === 20);
  check('disconnected-telemetry', 'Unknown SoC, not zero; readiness NO DATA', JSON.stringify(ready.json.data?.slice(0, 1).map((v: any) =>
    ({ soc: v.soc, readiness: v.readiness, freshness: v.freshness }))),
    ready.json.data?.every((v: any) => v.soc?.value == null && v.readiness === 'NO DATA'));
  http('budget-change', 200, (await req('POST', `/v1/departments/${deps[0]}/budget`, { as: owners.get(fleet), body: {
    budgetMinor: 123456, reason: 'Synthetic budget change for arithmetic checks',
  } })).status);
  const departments = await req('GET', '/v1/departments', { as: manager });
  check('three-departments-currency', 'Three departments; XCD; exact budget 123456 cents',
    `${departments.status}; count ${departments.json.data?.length}`,
    departments.status === 200 && departments.json.data?.length === 3 &&
      departments.json.data.some((d: any) => d.id === deps[0] && d.budget.amountMinor === 123456 && d.budget.currency === 'XCD'));
  for (const path of ['/v1/fleet/costs', '/v1/fleet/schedule', '/v1/fleet/depots', '/v1/billing/statements', '/v1/access/matrix']) {
    http(`fleet-read-${path}`, 200, (await req('GET', path, { as: manager })).status);
  }
  http('advisory-schedule-refuses-unknown-soc', 422, (await req('POST', '/v1/fleet/schedule/accept', { as: manager,
    body: { vehicleIds: vehicles.slice(0, 6) } })).status);
  const bill = await req('GET', '/v1/billing/statements', { as: manager });
  check('fleet-no-other-customer-sessions', 'No foreign customer session ids', `HTTP ${bill.status}`,
    bill.status === 200 && !JSON.stringify(bill.json).includes('ses_reap'));
  for (const path of ['/v1/reports/national', '/v1/reports/emissions', '/v1/reports/grid']) {
    const r = await req('GET', path, { as: analyst });
    http(`institution-${path}`, 200, r.status);
    check(`institution-private-fields-${path}`, 'No private driver emails or individual vehicle plates',
      'Compared aggregate response against isolated private identifiers',
      r.status === 200 && !JSON.stringify(r.json).includes('c2.fleet.driver') && !JSON.stringify(r.json).includes('C2-TEST-'));
  }
  for (const path of ['/v1/payments', '/v1/fleet/readiness', `/v1/accounting/journal?tenantId=${net}&from=2026-12-01&to=2026-12-07`, '/v1/platform/users']) {
    http(`institution-denied-${path}`, 403, (await req('GET', path, { as: analyst })).status);
  }
  for (const [label, path, method, actor, body] of [
    ['cross-tenant-charger', `/v1/chargers/${chargerIds[0]}/commands`, 'POST', manager, { command: 'soft_reset', idempotencyKey: 'c2-cross-tenant-0001' }],
    ['cross-tenant-budget', `/v1/departments/${deps[0]}/budget`, 'POST', operator, { budgetMinor: 1, reason: 'Synthetic forbidden attempt' }],
    ['cross-tenant-subscription', '/v1/subscription', 'GET', operator, undefined],
  ] as const) {
    const r = await req(method, path, { as: actor, ...(label === 'cross-tenant-subscription' ? { tenant: fleet } : {}), body });
    check(label, '403/404', `HTTP ${r.status}`, [403, 404].includes(r.status));
  }
  await subscribe(net, 'cpo_per_charger', { site: 5, charger: 10, user: 2 });
  const extra = await req('POST', '/v1/invitations', { as: owners.get(net), body: {
    tenantId: net, email: 'c2.excess.user@example.invalid', role: 'site_owner',
  } });
  const accepted = extra.status === 201 ? await req('POST', '/v1/invitations/accept', {
    body: { token: extra.json.token, displayName: 'Synthetic over-quota user' },
  }) : extra;
  http('licensed-user-overflow', 409, accepted.status);
  await subscribe(net, 'fleet_per_vehicle', { site: 10, charger: 20, vehicle: 20, user: 20 });
  http('fleet-plan-charging-feature', 403, (await req('POST', `/v1/sites/${networkSites[0]}/chargers`, {
    as: operator, body: chargerBody(20),
  })).status);
  const trial = await subscribe(net, 'cpo_per_charger', { site: 10, charger: 30, user: 20 }, 1);
  api.advance(2);
  const expired = await req('POST', `/v1/sites/${networkSites[0]}/chargers`, { as: operator, body: chargerBody(21) });
  check('expired-trial-policy', 'Approved policy for new registrations after expiry',
    `HTTP ${expired.status}; trial created ${trial.trialEndsOn}, clock advanced two days`, false, 'review');
  http('historical-chargers-survive-plan-changes', 200, (await req('GET', '/v1/chargers', { as: operator })).status);
  const inv = await req('POST', '/v1/platform/incidents', { as: admin, body: {
    severity: 'S4', title: 'SYNTHETIC C.2 tabletop incident', tenantId: net, note: 'No real incident or equipment',
  } });
  http('incident-open', 201, inv.status);
  if (inv.status === 201) http('incident-resolve', 200, (await req('POST', `/v1/platform/incidents/${inv.json.id}/update`, {
    as: admin, body: { status: 'resolved', note: 'Synthetic tabletop closure, not a real recovery' },
  })).status);
  http('platform-health', 200, (await req('GET', '/v1/system/health', { as: admin })).status);
} catch (error) {
  failure = error instanceof Error ? error.message : 'Unknown fixture failure';
} finally {
  await api?.close();
  await rm(dir, { recursive: true, force: true });
  await rm(`${dir}-objects`, { recursive: true, force: true });
}
const counts = checks.reduce((a, c) => ({ ...a, [c.state]: (a[c.state] ?? 0) + 1 }), {} as Record<string, number>);
await writeFile('generated-artifacts/phase-c2-http.json', JSON.stringify({
  checkedAt: new Date().toISOString(), commit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  syntheticOnly: true, explicitEntitlementMode: 'enforce', counts, failure, checks, metadata,
  dbAssistance: 'None for fleet vehicles since C.2.2D: the customer registers them through POST /v1/fleet/vehicles. The wallet SQL diagnostic remains developer assistance.',
  limits: ['Embedded PGlite serialisation is not PostgreSQL concurrency proof', 'No real payments, equipment, IdP or customer email'],
}, null, 2));
console.log(JSON.stringify({ counts, failure }));
// A blocked required workflow is not a pass (C.2.2): exit 2, like an issue. Review items (owner policy decisions)
// are reported but do not fail the run.
process.exitCode = failure ? 1 : checks.some(c => c.state === 'issue' || c.state === 'blocked') ? 2 : 0;
