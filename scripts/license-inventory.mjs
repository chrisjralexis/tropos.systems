#!/usr/bin/env node
// Production dependency and licence inventory from the CycloneDX SBOM (npm sbom). Flags licences that need a
// commercial-use review (copyleft, unknown). Usage: node scripts/license-inventory.mjs [out.md]
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const bom = JSON.parse(execFileSync('npm', ['sbom', '--sbom-format', 'cyclonedx', '--omit', 'dev'], { maxBuffer: 256 * 1024 * 1024 }).toString());
const lic = (c) => (c.licenses ?? []).map((l) => l.license?.id ?? l.license?.name ?? l.expression).filter(Boolean).join(' OR ') || 'UNKNOWN';
const comps = (bom.components ?? []).filter((c) => c.type === 'library').map((c) => ({ name: c.name, version: c.version, license: lic(c) }));
const by = new Map();
for (const c of comps) by.set(c.license, (by.get(c.license) ?? 0) + 1);
const REVIEW = /GPL|AGPL|LGPL|SSPL|BUSL|CC-BY-NC|UNKNOWN|UNLICENSED|SEE LICENSE/i;
// Tropos's own workspace packages are proprietary (UNLICENSED, owned by REAP) — listed separately, not flagged.
const own = new Set(['tropos', 'driver', 'energy', 'transition', 'operations', 'api-client', 'design-tokens', 'ui-web', 'shared', 'core-api', 'field', 'edge-agent', 'edge-protocol', 'tropos-driver', 'tropos-operations', 'website']);
const firstOption = (l) => l.replace(/[()]/g, '').split(' OR ')[0]?.trim() ?? '';
const flagged = comps.filter((c) => !own.has(c.name) && REVIEW.test(c.license) && !/^(MIT|Apache|BSD|ISC|0BSD)/.test(firstOption(c.license)));
const md = [
  '# Production dependency licence inventory', '',
  `Generated from \`npm sbom --sbom-format cyclonedx --omit dev\` (${comps.length} packages). Regenerate with \`node scripts/license-inventory.mjs docs/sbom/licences.md\`.`, '',
  '| Licence | Packages |', '|---|---:|', ...[...by.entries()].sort((a, b) => b[1] - a[1]).map(([l, n]) => `| ${l} | ${n} |`), '',
  '## Needs review before commercial distribution', '',
  flagged.length ? ['| Package | Version | Licence |', '|---|---|---|', ...flagged.map((c) => `| ${c.name} | ${c.version} | ${c.license} |`)].join('\n') : 'None flagged.', '',
  'Notes: a dual licence ("A OR B") with a permissive first option is not flagged. "UNKNOWN" means the package metadata declares no licence — check the package before distribution. This is an engineering inventory, not legal advice.',
].join('\n');
const check = process.argv.includes('--check');
const out = process.argv.slice(2).find((a) => !a.startsWith('--'));
if (out) writeFileSync(out, md + '\n'); else console.log(md);
console.error(`${comps.length} packages · ${flagged.length} flagged for review`);
if (check && flagged.length) process.exit(1);
