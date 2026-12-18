// C.9.5/C.9.6 accessibility sweep (optional argument: JSON output path): axe-core (WCAG 2.0/2.1/2.2 A and AA rules) and a count of visible interactive elements
// smaller than 24 px (WCAG 2.2 2.5.8) on the screens changed in C.9.5, at 1440 and 390 px, against npm run demo.
// Automated only: it does not replace keyboard and screen-reader testing by a person. Run: node scripts/ui-a11y.cjs
const { chromium } = require('playwright');
const { AxeBuilder } = require('@axe-core/playwright');
(async () => {
  const b = await chromium.launch(); const out = [];
  const pages = [
    ['Design system showcase', 'http://localhost:3000/design-system.html'],
    ['Ops fleet schedule', 'http://localhost:3000/?role=fleet&view=schedule'],
    ['Ops operator overview', 'http://localhost:3000/?role=operator&view=op-overview'],
    ['Energy overview', 'http://localhost:5174/?as=technician%40example.invalid#/site/esite_harbour_cold/overview'],
    ['Energy setup & commissioning', 'http://localhost:5174/?as=technician%40example.invalid#/site/esite_harbour_cold/commissioning'],
    ['Transition methodology', 'http://localhost:5176/?as=transition.publisher%40example.invalid#/methodology/GD'],
    ['Experience Centre', 'http://localhost:3000/start.html'],
    // C.9.6 additions
    ['Energy portfolio workspace', 'http://localhost:5174/?as=energy.manager%40example.invalid#/'],
    ['Energy commissioning (manager)', 'http://localhost:5174/?as=energy.manager%40example.invalid#/site/esite_harbour_cold/commissioning'],
    ['Energy sample reports', 'http://localhost:5174/reports/samples/index.html'],
    ['Ops system health + storage reconciliation', 'http://localhost:3000/?role=admin&view=health'],
  ];
  for (const w of [1440, 390]) for (const [name, url] of pages) {
    const ctx = await b.newContext({ viewport: { width: w, height: 900 } }); const p = await ctx.newPage();
    await p.goto(url, { waitUntil: 'load' }); await p.waitForTimeout(3500);
    const r = await new AxeBuilder({ page: p }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
    const small = await p.evaluate(() => [...document.querySelectorAll('button, a[href], [role=button], [role=tab], [role=radio], input, select')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && r.height < 24 && getComputedStyle(e).display !== 'inline'; }).length);
    out.push({ name, width: w, violations: r.violations.map((v) => `${v.id}(${v.impact}) x${v.nodes.length}`), targetsUnder24px: small });
    await ctx.close();
  }
  console.log(JSON.stringify(out, null, 1));
  if (process.argv[2]) require('node:fs').writeFileSync(process.argv[2], JSON.stringify({ revision: require('node:child_process').execSync('git rev-parse --short HEAD').toString().trim(), at: new Date().toISOString(), results: out }, null, 1));
  await b.close();
})();
