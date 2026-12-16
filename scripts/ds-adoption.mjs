#!/usr/bin/env node
// C.9.6 §6.4: Design System 2.0 adoption, measured the same way before and after.
//   node scripts/ds-adoption.mjs [baseRef]      (default base 53e50c9, the C.9.6 starting commit)
// For each priority screen file it counts recurring interface-pattern instances:
//   DS instances     — JSX elements imported from @tropos/ui-web (web) or ./ds / ../components/ds (Driver native)
//   legacy instances — hand-built equivalents: <button|table|input|select|textarea style=…>, and elements whose inline
//                      style hard-codes a hex colour for background/border (cards, pills, panels)
// Adoption = DS / (DS + legacy). It is a heuristic over source, not a visual audit: it counts real usages only (no
// unused imports or wrappers), and token-bound inline styles (var(--tp-…)) are not counted as legacy.
//
// C.9.6.1 (C961-12): that measure covers 13 priority screens only and misses raw controls whose attributes contain
// "=>" (an arrow-function handler ends its [^>]* match), so it overstates adoption. It is kept unchanged for
// comparison, and a COMPREHENSIVE inventory is printed beside it (`--comprehensive`, default on):
//   scope   — every .tsx under apps/{energy,operations,transition,driver}/src (shells, OpOverview, chargers, Driver…)
//   DS      — as above
//   legacy  — web: every raw <button|table|input|select|textarea> (input type=hidden excepted), whatever its
//             attributes, plus every inline style object hard-coding a hex colour; Driver: raw <Pressable|
//             TouchableOpacity|TouchableHighlight|TextInput|Switch> plus inline hex-coloured styles.
// Both are reported; the 85 % target is judged on the comprehensive measure.
import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const base = process.argv[2] ?? '53e50c9';
export const PRIORITY = [
  ['Energy', 'Portfolio (template + workspace)', ['apps/energy/src/Template.tsx', 'apps/energy/src/PortfolioWorkspace.tsx']],
  ['Energy', 'Setup & commissioning', ['apps/energy/src/Commissioning.tsx', 'apps/energy/src/SetupSummary.tsx']],
  ['Energy', 'Extras (documents, warranty, data)', ['apps/energy/src/EnergyExtras.tsx']],
  ['Energy', 'Inspections', ['apps/energy/src/Inspections.tsx']],
  ['Energy', 'Reporting', ['apps/energy/src/Reporting.tsx']],
  ['Operations', 'Platform console panels', ['apps/operations/src/PlatformConsole.tsx']],
  ['Operations', 'Storage reconciliation', ['apps/operations/src/StorageReconciliation.tsx']],
  ['Operations', 'Fleet plan detail', ['apps/operations/src/FleetPlanDetail.tsx']],
  ['Operations', 'Schedule', ['apps/operations/src/views/Schedule.tsx']],
  ['Operations', 'Workflows', ['apps/operations/src/Workflows.tsx']],
  ['Driver', 'Home charging', ['apps/driver/src/components/HomeChargingLog.tsx']],
  ['Driver', 'Analytics', ['apps/driver/src/screens/AnalyticsScreen.tsx']],
  ['Transition', 'Application', ['apps/transition/src/TransitionApp.tsx']],
];

const read = (ref, f) => {
  if (ref === 'HEAD~WORKTREE') return existsSync(f) ? readFileSync(f, 'utf8') : null;
  try { return execSync(`git show ${ref}:${f}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 32e6 }); } catch { return null; }
};
export function count(src) {
  if (!src) return { ds: 0, legacy: 0 };
  const names = new Set();
  for (const m of src.matchAll(/import\s*\{([^}]+)\}\s*from\s*['"](@tropos\/ui-web|\.\/ds|\.\.\/components\/ds|\.\/components\/ds)['"]/g))
    for (const n of m[1].split(',')) { const k = n.trim().split(/\s+as\s+/).pop(); if (k && /^[A-Z]/.test(k) && !k.startsWith('type ')) names.add(k); }
  let ds = 0;
  for (const n of names) ds += (src.match(new RegExp(`<${n}[\\s/>]`, 'g')) ?? []).length;
  const legacyControls = (src.match(/<(button|table|input|select|textarea)\b[^>]*style=\{\{/g) ?? []).length;
  const hexStyled = (src.match(/style=\{\{[^}]*(background|border)[^}]*#[0-9A-Fa-f]{3,6}/g) ?? []).length;
  return { ds, legacy: legacyControls + hexStyled };
}
/** C961-12 comprehensive count for one file. */
export function countComprehensive(src, native = false) {
  if (!src) return { ds: 0, legacy: 0 };
  const { ds } = count(src);
  const raw = native
    ? (src.match(/<(Pressable|TouchableOpacity|TouchableHighlight|TextInput|Switch)\b/g) ?? []).length
    : (src.match(/<(button|table|input|select|textarea)\b/g) ?? []).length - (src.match(/<input\b[^]*?type=["']hidden["']/g) ?? []).length;
  let hex = 0;
  for (const m of src.matchAll(/style=\{\[?\s*\{/g)) {
    let depth = 0, i = m.index + m[0].length - 1, end = i;
    for (; end < src.length; end++) { if (src[end] === '{') depth++; else if (src[end] === '}' && --depth === 0) break; }
    if (/#[0-9A-Fa-f]{3,8}\b/.test(src.slice(i, end))) hex++;
  }
  return { ds, legacy: Math.max(0, raw) + hex };
}
const listFiles = (ref) => {
  const out = ref === 'HEAD~WORKTREE' ? execSync('git ls-files -co --exclude-standard apps', { encoding: 'utf8' }) : execSync(`git ls-tree -r --name-only ${ref} apps`, { encoding: 'utf8' });
  return out.split('\n').filter((f) => /^apps\/(energy|operations|transition|driver)\/src\/.*\.tsx$/.test(f) && !/\.test\.tsx$|\/vendor\//.test(f));
};
const pct = (c) => (c.ds + c.legacy ? Math.round((100 * c.ds) / (c.ds + c.legacy)) : null);
const rows = [];
let tb = { ds: 0, legacy: 0 }, ta = { ds: 0, legacy: 0 };
for (const [product, screen, files] of PRIORITY) {
  const b = files.map((f) => count(read(base, f))).reduce((x, y) => ({ ds: x.ds + y.ds, legacy: x.legacy + y.legacy }));
  const a = files.map((f) => count(read('HEAD~WORKTREE', f))).reduce((x, y) => ({ ds: x.ds + y.ds, legacy: x.legacy + y.legacy }));
  tb = { ds: tb.ds + b.ds, legacy: tb.legacy + b.legacy }; ta = { ds: ta.ds + a.ds, legacy: ta.legacy + a.legacy };
  rows.push({ product, screen, before: { ...b, pct: pct(b) }, after: { ...a, pct: pct(a) } });
}
const fmt = (c) => `${c.pct ?? '—'} % (${c.ds} DS / ${c.legacy} legacy)`;
console.log(`| Product | Screen | ${base} | working tree |\n|---|---|---|---|`);
for (const r of rows) console.log(`| ${r.product} | ${r.screen} | ${fmt(r.before)} | ${fmt(r.after)} |`);
console.log(`| **All priority screens** | | **${fmt({ ...tb, pct: pct(tb) })}** | **${fmt({ ...ta, pct: pct(ta) })}** |`);

if (!process.argv.includes('--priority-only')) {
  const inv = (ref) => {
    const by = {};
    for (const f of listFiles(ref)) {
      const product = f.split('/')[1];
      const c = countComprehensive(read(ref, f), product === 'driver');
      by[product] ??= { ds: 0, legacy: 0, files: 0 };
      by[product].ds += c.ds; by[product].legacy += c.legacy; by[product].files++;
    }
    return by;
  };
  const b = inv(base), a = inv('HEAD~WORKTREE');
  const sum = (o) => Object.values(o).reduce((x, y) => ({ ds: x.ds + y.ds, legacy: x.legacy + y.legacy, files: x.files + y.files }), { ds: 0, legacy: 0, files: 0 });
  console.log(`\nComprehensive inventory (C961-12; every React source file, all raw controls and hex-coloured inline styles)\n`);
  console.log(`| Product | ${base} | working tree |\n|---|---|---|`);
  for (const k of ['energy', 'operations', 'transition', 'driver']) {
    const x = b[k] ?? { ds: 0, legacy: 0, files: 0 }, y = a[k] ?? { ds: 0, legacy: 0, files: 0 };
    console.log(`| ${k} (${y.files} files) | ${fmt({ ...x, pct: pct(x) })} | ${fmt({ ...y, pct: pct(y) })} |`);
  }
  const tb2 = sum(b), ta2 = sum(a);
  console.log(`| **All products** | **${fmt({ ...tb2, pct: pct(tb2) })}** | **${fmt({ ...ta2, pct: pct(ta2) })}** |`);
}
