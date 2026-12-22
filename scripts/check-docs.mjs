// Documentation check (Phase 6.3 §10; extended in Phase 6.4 §9):
//  - every relative link in the repository's Markdown points to a file or folder that exists;
//  - every #anchor (same file, or another Markdown file) names a heading that exists (GitHub's slug rules);
//  - every `npm run` command in the handbook and READMEs names a real script;
//  - docs/README.md and docs/qa/README.md list every document beside them;
//  - every script, tool or deployment file that a current document names exists;
//  - every Mermaid block passes a STRUCTURAL check (known diagram type, balanced brackets and quotes, subgraph/end
//    pairs). This is not a render: no Mermaid renderer is installed. GitHub renders the diagrams.
// External links (http, mailto) are not checked.
// Run: node scripts/check-docs.mjs   (part of npm run check)
import { readdirSync, readFileSync, statSync, existsSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(process.env.DOCS_ROOT ?? fileURLToPath(new URL('..', import.meta.url))); // DOCS_ROOT: tests only
// Replit's .local directory contains platform-provided skills, not Tropos docs.
// Their links and example scripts are outside this repository's control.
const SKIP = new Set(['node_modules', '.git', '.local', 'dist', 'dist-demo', 'dist-live', 'playwright-report', 'test-results', '.expo']);
const files = [];
(function walk(d) {
  for (const n of readdirSync(d)) {
    if (SKIP.has(n)) continue;
    const p = join(d, n); const s = statSync(p);
    if (s.isDirectory()) walk(p); else if (n.endsWith('.md')) files.push(p);
  }
})(root);
const broken = [];
// GitHub heading slugs: lower case; drop punctuation except - and _; spaces become -; duplicates get -1, -2…
const slugCache = new Map();
function slugsOf(file) {
  if (slugCache.has(file)) return slugCache.get(file);
  const seen = new Map(); const out = new Set();
  const body = readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
  for (const m of body.matchAll(/^#{1,6}\s+(.+?)\s*#*\s*$/gm)) {
    const base = m[1].replace(/<[^>]+>/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').toLowerCase().trim()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
    const n = seen.get(base) ?? 0; seen.set(base, n + 1);
    out.add(n ? `${base}-${n}` : base);
  }
  for (const m of body.matchAll(/<a\s+(?:name|id)="([^"]+)"/g)) out.add(m[1]);
  slugCache.set(file, out);
  return out;
}
for (const f of files) {
  const text = readFileSync(f, 'utf8').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
  for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    const href = m[1];
    if (/^(https?:|mailto:|data:)/.test(href)) continue;
    const [rawPath, anchor] = href.split('#');
    const path = decodeURIComponent(rawPath);
    const target = path ? resolve(dirname(f), path) : f;
    if (path && !existsSync(target)) { broken.push(`${relative(root, f)} → ${href}`); continue; }
    if (anchor && target.endsWith('.md') && !slugsOf(target).has(decodeURIComponent(anchor).toLowerCase())) broken.push(`${relative(root, f)} → ${href} (no such heading)`);
  }
}
// Every `npm run <script>` quoted in the handbook and the root README must exist: in the root package.json, or in
// the workspace named with -w. Commands in documentation must be real.
const pkg = (p) => JSON.parse(readFileSync(join(root, p), 'utf8'));
const rootScripts = pkg('package.json').scripts;
const ws = new Map();
for (const dir of ['apps', 'packages', 'services']) for (const n of readdirSync(join(root, dir))) {
  try { const j = pkg(`${dir}/${n}/package.json`); ws.set(j.name, j.scripts ?? {}); } catch { /* not a workspace */ }
}
const cmdFiles = files.filter((f) => /docs\/handbook\/|(^|\/)README\.md$/.test(relative(root, f).replace(/\\/g, '/')) && !relative(root, f).startsWith('apps/operations/docs'));
for (const f of cmdFiles) {
  // `npm run <script> [-w <workspace>]` or `npm run -w <workspace> <script>`
  for (const m of readFileSync(f, 'utf8').matchAll(/npm run (?:-w\s+([@\w/.-]+)\s+([\w:.-]+)|([\w:.-]+)(?:\s+-w\s+([@\w/.-]+))?)/g)) {
    const script = m[2] ?? m[3], w = m[1] ?? m[4];
    const scripts = w ? ws.get(w) : rootScripts;
    if (!scripts) broken.push(`${relative(root, f)} → npm run ${script} -w ${w} (no such workspace)`);
    else if (!scripts[script]) broken.push(`${relative(root, f)} → npm run ${script}${w ? ` -w ${w}` : ''} (no such script)`);
  }
}
// C.10.4: the two index pages name every document beside them, so that a new one is found and classified.
for (const dir of ['docs', 'docs/qa']) {
  const index = join(root, dir, 'README.md');
  if (!existsSync(index)) continue;
  const text = readFileSync(index, 'utf8');
  for (const n of readdirSync(join(root, dir))) {
    if (!n.endsWith('.md') || n === 'README.md') continue;
    if (!text.includes(`](${n})`) && !text.includes(`](${n}#`)) broken.push(`${dir}/README.md does not list ${n}: add it under Current, Plans or Historical`);
  }
}
// C.10.4: scripts, tools and deployment files that a CURRENT document names must exist. Records of past phases may name files
// that have gone since.
for (const f of files) {
  const rel = relative(root, f).replace(/\\/g, '/');
  if (/^docs\/(phase|qa\/|0[1-9]-|1[0-8]-|2[5-9]-|30-|4[01]-|5[14]-|6[2356]-|79-|92-)|^CHANGELOG|^release\/notes|^apps\/operations\/docs/.test(rel)) continue;
  for (const m of readFileSync(f, 'utf8').matchAll(/`(?:node |npx tsx |bash )?((?:scripts|tools|deploy|release|database\/migrations)\/[\w./-]+\.(?:mjs|cjs|ts|mts|sh|sql|yml|json|example|env))(?=[`\s:])/g))
    if (!existsSync(join(root, m[1])) && !/NNNN/.test(m[1])) broken.push(`${rel} names ${m[1]}, which does not exist`);
}
// Mermaid: structural check of every ```mermaid block.
const MERMAID_TYPES = /^(flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(-v2)?|erDiagram|gantt|pie|journey|gitGraph|mindmap|timeline|C4Context|C4Container|quadrantChart|sankey-beta|block-beta|architecture-beta)\b/;
let mermaidBlocks = 0;
for (const f of files) {
  for (const m of readFileSync(f, 'utf8').matchAll(/```mermaid\n([\s\S]*?)```/g)) {
    mermaidBlocks++;
    const lines = m[1].split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('%%'));
    const where = `${relative(root, f)} (mermaid block ${mermaidBlocks})`;
    if (!MERMAID_TYPES.test(lines[0] ?? '')) { broken.push(`${where}: unknown diagram type "${lines[0] ?? ''}"`); continue; }
    // Quoted labels and ER cardinality markers (||--o{, }o..|| …) are not brackets.
    const text = lines.join('\n').replace(/"[^"\n]*"/g, '""').replace(/[|}o]{1,2}(--|\.\.)[|{o]{1,2}/g, '--');
    if ((text.match(/"/g) ?? []).length % 2) broken.push(`${where}: unbalanced quotes`);
    for (const [o, c] of [['[', ']'], ['(', ')'], ['{', '}']]) {
      const n = (t) => text.split(t).length - 1;
      if (n(o) !== n(c)) broken.push(`${where}: unbalanced ${o}${c}`);
    }
    const subgraphs = lines.filter((l) => /^subgraph\b/.test(l)).length, ends = lines.filter((l) => l === 'end').length;
    if (/^(flowchart|graph)/.test(lines[0]) && subgraphs !== ends) broken.push(`${where}: ${subgraphs} subgraph(s) but ${ends} end(s)`);
  }
}
if (broken.length) { console.error(`${broken.length} documentation problem(s) (broken links or npm scripts that do not exist):\n  ${broken.join('\n  ')}`); process.exit(1); }
console.log(`docs: ${files.length} Markdown files, all relative links and anchors resolve; npm commands in ${cmdFiles.length} handbook/README files exist; ${mermaidBlocks} Mermaid blocks pass the structural check`);
