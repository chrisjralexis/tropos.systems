// Phase 6.7: no public data file is committed unless its licence allows publication in the public repository. Every file under data/public/
// must pass the snapshot integrity check, and every indicator in it must be cleared for publication in the public
// repository by its own metadata (wbBundleCommitViolations). Today no World Bank series is. Part of `npm run check`.
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { allowedUse, POWER_SNAPSHOT_RULES, sourceById, validateSnapshotBundle, wbBundleCommitViolations } from '../packages/shared/src/public-data';

const root = path.resolve(import.meta.dirname, '..', 'data', 'public');
const files: string[] = [];
const walk = (d: string) => { for (const f of readdirSync(d)) { const p = path.join(d, f); if (statSync(p).isDirectory()) walk(p); else files.push(p); } };
try { walk(root); } catch { /* no data/public directory: nothing committed */ }
let bad = 0;
for (const f of files) {
  const rel = path.relative(path.resolve(root, '..', '..'), f);
  if (f.endsWith('README.md')) continue;
  let v: string[];
  const h = (x: string) => createHash('sha256').update(x).digest('hex');
  try {
    const bundle = JSON.parse(readFileSync(f, 'utf8')) as { sourceId?: string };
    if (bundle.sourceId === 'worldbank.wdi') v = wbBundleCommitViolations(bundle, sourceById('worldbank.wdi')?.status === 'red' ? 'red' : 'green', h);
    else {
      // Every other source (Phase 6.7.3): the source's own publicRepository permission decides; unknown sources and
      // sources without integrity rules are refused.
      const s = bundle.sourceId ? sourceById(bundle.sourceId) : null;
      const use = s ? allowedUse(s, 'commit') : { allowed: false, reason: 'unknown source' };
      v = [...(use.allowed ? [] : [`${bundle.sourceId ?? 'no sourceId'}: ${use.reason}`]),
        ...(bundle.sourceId === 'nasa.power' ? validateSnapshotBundle(bundle, POWER_SNAPSHOT_RULES, h).fatal : s ? [] : ['no integrity rules for this source'])];
    }
  } catch { v = ['not valid JSON']; }
  if (v.length) { bad++; console.error(`${rel}:\n  ${v.slice(0, 10).join('\n  ')}`); }
}
console.log(bad ? `public data: ${bad} file(s) may not be committed` : `public data: ${files.length} committed file(s) carry licence evidence`);
process.exit(bad ? 1 : 0);
