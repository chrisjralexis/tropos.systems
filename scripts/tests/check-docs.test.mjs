// The documentation check fails on broken anchors, broken Mermaid structure and npm commands that do not exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const CHECK = fileURLToPath(new URL('../check-docs.mjs', import.meta.url));
function tree(files) {
  const d = mkdtempSync(join(tmpdir(), 'docs-'));
  writeFileSync(join(d, 'package.json'), JSON.stringify({ scripts: { check: 'true' }, workspaces: [] }));
  for (const w of ['apps', 'services', 'packages']) mkdirSync(join(d, w));
  for (const [p, c] of Object.entries(files)) { mkdirSync(join(d, p, '..'), { recursive: true }); writeFileSync(join(d, p), c); }
  return d;
}
const run = (d) => spawnSync('node', [CHECK], { env: { ...process.env, DOCS_ROOT: d }, encoding: 'utf8' });
const FENCE = '```';

test('clean documentation passes, including numbered headings, ER diagrams and duplicate headings', () => {
  const r = run(tree({
    'README.md': `See [setup](docs/a.md#15--deployment-proposed) and [twice](docs/a.md#notes-1). Run \`npm run check\`.\n`,
    'docs/a.md': `# A\n## 15 · Deployment (proposed)\n## Notes\n## Notes\n${FENCE}mermaid\nerDiagram\n  A ||--o{ B : has\n  B { string id }\n${FENCE}\n${FENCE}mermaid\nflowchart LR\n  subgraph X\n  a["label (x)"] --> b\n  end\n${FENCE}\n`,
  }));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /2 Mermaid blocks/);
});

test('a missing heading, an unknown script and broken Mermaid all fail', () => {
  const r = run(tree({
    'README.md': `See [gone](docs/a.md#no-such-heading) and [self](#missing). Run \`npm run nope\`.\n`,
    'docs/a.md': `# A\n${FENCE}mermaid\nflowchart LR\n  a[open --> b\n  subgraph X\n${FENCE}\n${FENCE}mermaid\nnotADiagram\n${FENCE}\n`,
  }));
  assert.equal(r.status, 1);
  for (const want of [/a\.md#no-such-heading \(no such heading\)/, /#missing \(no such heading\)/, /npm run nope/, /unbalanced \[\]/, /1 subgraph\(s\) but 0 end/, /unknown diagram type "notADiagram"/]) assert.match(r.stderr, want);
});

test('a document that its index page does not name fails; other folders are free', () => {
  const files = { 'docs/README.md': '[a](a.md)\n', 'docs/a.md': '# A\n', 'docs/qa/README.md': '[r](r.md#top)\n', 'docs/qa/r.md': '# Top\n', 'docs/adr/x.md': '# X\n' };
  assert.equal(run(tree(files)).status, 0);
  const r = run(tree({ ...files, 'docs/new.md': '# New\n', 'docs/qa/report.md': '# R\n' }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /docs\/README\.md does not list new\.md/);
  assert.match(r.stderr, /docs\/qa\/README\.md does not list report\.md/);
});

test('a current document may not name a script that does not exist; a record of a past phase may', () => {
  const r = run(tree({ 'docs/handbook/a.md': '# A\nRun `node scripts/gone.mjs --x` and `deploy/also-gone.yml`.\n', 'docs/phase5-report.md': '`scripts/old.mjs`\n', 'docs/README.md': '[p](phase5-report.md)\n' }));
  assert.equal(r.status, 1);
  assert.match(r.stderr, /docs\/handbook\/a\.md names scripts\/gone\.mjs/);
  assert.match(r.stderr, /names deploy\/also-gone\.yml/);
  assert.doesNotMatch(r.stderr, /old\.mjs/);
});

test('Replit platform skills are excluded, while repository documentation is still checked', () => {
  const ignored = {
    '.local/skills/example/README.md': '[Platform-only reference](not-installed.md)\nRun `npm run platform-example`.',
  };
  const clean = run(tree({ ...ignored, 'README.md': '# Tropos\n' }));
  assert.equal(clean.status, 0, clean.stderr);
  const broken = run(tree({ ...ignored, 'docs/application.md': '[Broken Tropos link](missing.md)' }));
  assert.equal(broken.status, 1);
  assert.match(broken.stderr, /docs\/application.md → missing.md/);
  assert.doesNotMatch(broken.stderr, /Platform-only|platform-example|not-installed/);
});
