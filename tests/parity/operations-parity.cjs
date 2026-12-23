// Visual parity: original Tropos design prototype vs the React/TS port, view by view.
// Usage: node tests/parity/operations-parity.cjs <baseUrl> <outDir>
// Writes <outDir>/<role>__<view>__{proto,react}.png and parity.json (pixel diff % per view).
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const ROLES = [
  ['Fleet manager', ['Overview', 'Vehicles', 'Vehicle readiness', 'Charging schedule', 'Roles & data access', 'Depot', 'Cost analytics']],
  ['Charge operator', ['Overview', 'Chargers', 'Sessions', 'Refunds & disputes', 'Support inbox', 'Tariffs', 'Revenue']],
  ['Organisation / government', ['Portfolio', 'Departments & budget', 'Users & access']],
  ['Ministry / national', ['National overview', 'Decarbonisation report', 'Grid impact']],
  ['Site owner', ['Site performance']],
  ['Tropos admin', ['Organisations', 'System health', 'Audit log']],
  ['Fleet driver', ['My vehicle', 'Privacy notice']],
  ['Energy orchestration', ['Energy flow']],
];
(async () => {
  const [base, out] = process.argv.slice(2);
  fs.mkdirSync(out, { recursive: true });
  const b = await chromium.launch();
  const shots = {};
  for (const [kind, url] of [['proto', base + '/prototype/operations.dc.html'], ['react', base + '/?parity=1']]) {
    const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
    const errs = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    await p.goto(url);
    await p.getByRole('button', { name: 'Charge operator', exact: true }).waitFor({ timeout: 20000 });
    await p.addStyleTag({ content: '*{animation:none!important;transition:none!important;caret-color:transparent!important}' });
    for (const [role, views] of ROLES) {
      await p.getByRole('button', { name: role, exact: true }).click();
      for (const view of views) {
        await p.locator('.ops-side :is(a, button)').filter({ hasText: new RegExp('^\\s*' + view.replace(/[.*+?^${}()|[\]\\&]/g, '\\$&')) }).first().click(); // links since C.10.6
        await p.waitForTimeout(150);
        const f = path.join(out, `${role}__${view}__${kind}.png`.replace(/[^\w.-]+/g, '_'));
        await p.screenshot({ path: f, fullPage: true });
        (shots[`${role} › ${view}`] ||= {})[kind] = f;
      }
    }
    if (errs.length) console.log(kind, 'page errors:', errs);
    await p.close();
  }
  await b.close();
  fs.writeFileSync(path.join(out, 'shots.json'), JSON.stringify(shots, null, 1));
  console.log('captured', Object.keys(shots).length, 'views');
})().catch((e) => { console.error('FAILED', e.message); process.exit(1); });
