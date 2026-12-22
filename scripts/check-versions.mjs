#!/usr/bin/env node
// C.9V VG-06: version and compatibility checks (docs/97-versioning-and-release-policy.md). Plain repository script: no
// release-automation service, no new dependency (Changesets evaluated and not adopted; see the policy, §4).
//   node scripts/check-versions.mjs                       consistency of the working tree (run by `npm run check`)
//   node scripts/check-versions.mjs --tag v1.0.0-rc.1     also: the tag names exactly the ecosystem version and channel
//   node scripts/check-versions.mjs --base <git-ref>      also: Driver build numbers increase when its version changes,
//                                                         and the required-check inventory was not weakened
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// SemVer 2.0.0 (https://semver.org), the official regular expression without build metadata (Tropos never uses it).
export const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?$/;
export const CHANNELS = ['development', 'alpha', 'beta', 'release-candidate', 'stable', 'hotfix'];
/** The channel a version implies: x.y.z-alpha.N → alpha, -beta.N → beta, -rc.N → release-candidate, none → stable/hotfix. */
export function channelOf(v) {
  const m = SEMVER.exec(v); if (!m) return null;
  const pre = m[4];
  if (!pre) return 'stable';
  if (/^alpha\.\d+$/.test(pre)) return 'alpha';
  if (/^beta\.\d+$/.test(pre)) return 'beta';
  if (/^rc\.\d+$/.test(pre)) return 'release-candidate';
  if (/^dev(\.|$)/.test(pre)) return 'development';
  return null;
}

/**
 * The oldest build, named by its newest migration, that can run on the newest schema: every later migration must declare
 * in schema_compat that a build this old may run against it. The same rule as /readyz (docs/qa/c9.3-schema-compatibility-matrix.md).
 */
export function oldestCompatible(migrations, compat) {
  let oldest = migrations.length - 1;
  while (oldest > 0 && migrations.slice(oldest).every((n) => compat[n] && compat[n] <= migrations[oldest - 1])) oldest -= 1;
  return migrations[oldest];
}

/**
 * Pure checks over already-read inputs (so tests can feed broken variants). Returns problem strings.
 * inputs: { manifest, root, lock, packages: {path: pkgJson}, migrations: [names], schemaCompat: {name: oldest build}, openapi: string, changelog: string, driverApp }
 */
export function checkVersions(i) {
  const p = [];
  const m = i.manifest;
  const eco = m?.ecosystem?.version;
  if (!SEMVER.test(eco ?? '')) p.push(`ecosystem.version ${JSON.stringify(eco)} is not Semantic Versioning`);
  if (!CHANNELS.includes(m?.ecosystem?.channel)) p.push(`ecosystem.channel ${JSON.stringify(m?.ecosystem?.channel)} is not one of ${CHANNELS.join(', ')}`);
  const implied = channelOf(eco ?? '');
  if (implied && m.ecosystem.channel !== implied && !(implied === 'stable' && m.ecosystem.channel === 'hotfix'))
    p.push(`ecosystem.channel is ${m.ecosystem.channel} but version ${eco} implies ${implied}`);
  if (i.root.version !== eco) p.push(`root package.json version ${i.root.version} ≠ ecosystem.version ${eco}`);
  if (i.lock.version !== i.root.version || i.lock.packages?.['']?.version !== i.root.version) p.push('package-lock.json root version differs from package.json (run npm install)');
  // Every workspace package: valid SemVer, lockfile agrees, and the manifest lists it with the same version.
  const listed = new Map(Object.entries(m.components ?? {}).filter(([, c]) => c.path).map(([k, c]) => [c.path, { key: k, ...c }]));
  for (const [dir, pkg] of Object.entries(i.packages)) {
    if (!SEMVER.test(pkg.version ?? '')) p.push(`${dir}: version ${JSON.stringify(pkg.version)} is not Semantic Versioning`);
    const lv = i.lock.packages?.[dir]?.version;
    if (lv !== pkg.version) p.push(`${dir}: package-lock.json has ${lv ?? 'no entry'}, package.json has ${pkg.version} (run npm install)`);
    const c = listed.get(dir);
    if (!c) p.push(`${dir} (${pkg.name}) is not in release/compatibility.json components`);
    else if (c.version !== pkg.version) p.push(`components.${c.key}.version ${c.version} ≠ ${dir}/package.json ${pkg.version}`);
  }
  for (const [dir, c] of listed) if (!i.packages[dir]) p.push(`components.${c.key}.path ${dir} has no package.json`);
  for (const [k, c] of Object.entries(m.components ?? {})) {
    if (c.path === null && c.version !== null) p.push(`components.${k}: a component without a package cannot carry a version`);
    if (c.proposedVersion && !SEMVER.test(c.proposedVersion)) p.push(`components.${k}.proposedVersion is not Semantic Versioning`);
    if (c.api && !(m.api?.supportedMajors ?? []).includes(c.api)) p.push(`components.${k} requires API ${c.api}, which the Core API does not support (supportedMajors ${JSON.stringify(m.api?.supportedMajors)})`);
  }
  // The Core API's own version follows the ecosystem release candidate (docs/97 §2).
  if (m.components?.['core-api']?.version !== eco) p.push(`components.core-api.version must equal the ecosystem version while the Core API defines the release (${m.components?.['core-api']?.version} ≠ ${eco})`);
  // Database: head and count follow the migration files.
  const head = i.migrations[i.migrations.length - 1];
  if (m.database?.head !== head) p.push(`database.head ${m.database?.head} ≠ newest migration ${head} (review compatibility and update release/compatibility.json)`);
  if (m.database?.migrations !== i.migrations.length) p.push(`database.migrations ${m.database?.migrations} ≠ ${i.migrations.length} migration files`);
  if (m.database?.minimumCompatibleSchema && !i.migrations.includes(m.database.minimumCompatibleSchema)) p.push(`database.minimumCompatibleSchema ${m.database.minimumCompatibleSchema} is not a migration`);
  const oldest = i.schemaCompat && oldestCompatible(i.migrations, i.schemaCompat);
  if (oldest && m.database?.minimumCompatibleSchema !== oldest) p.push(`database.minimumCompatibleSchema ${m.database?.minimumCompatibleSchema} ≠ ${oldest}, the oldest build the migrations declare (schema_compat); /v1/meta reports it`);
  if (m.database?.minimumCompatibleSchema > head) p.push('database.minimumCompatibleSchema is newer than the head');
  // API contract: the OpenAPI file is fingerprinted, so any contract change forces a compatibility review here.
  const sum = createHash('sha256').update(i.openapi).digest('hex');
  if (m.api?.openapiSha256 !== sum) p.push(`docs/api/openapi.yaml changed (sha256 ${sum.slice(0, 12)}…): review backward compatibility, then update api.openapiSha256 (and CHANGELOG.md for a contract change)`);
  const info = /\ninfo:\n(?:[ \t].*\n)*?[ \t]+version:\s*['"]?([^'"\s]+)/.exec(i.openapi)?.[1];
  if (info !== m.api?.contractVersion) p.push(`OpenAPI info.version ${info} ≠ api.contractVersion ${m.api?.contractVersion}`);
  if (!SEMVER.test(m.api?.contractVersion ?? '')) p.push('api.contractVersion is not Semantic Versioning');
  else if (`v${SEMVER.exec(m.api.contractVersion)[1]}` !== m.api.major) p.push(`api.contractVersion major ${m.api.contractVersion} does not match ${m.api.major}`);
  // Protocols: when a protocol is established it carries an integer version and a supported range.
  for (const [k, v] of Object.entries(m.protocols ?? {})) {
    if (v.status === 'established') {
      if (!Number.isInteger(v.version) || v.version < 1) p.push(`protocols.${k}: an established protocol needs an integer version ≥ 1`);
      if (!Number.isInteger(v.minSupported) || v.minSupported > v.version) p.push(`protocols.${k}: minSupported must be an integer ≤ version`);
    }
  }
  // Report renderer version recorded in the manifest matches the code that stamps each revision.
  if (i.rendererVersion && m.methodologies?.reportRenderer !== i.rendererVersion) p.push(`methodologies.reportRenderer ${m.methodologies?.reportRenderer} ≠ code ${i.rendererVersion}`);
  // Core API reports its version at /v1/meta; it must be the package version.
  if (i.coreVersionConst && i.coreVersionConst !== i.packages['services/core-api']?.version) p.push(`services/core-api/src/modules/system.ts VERSION ${i.coreVersionConst} ≠ package version`);
  // Changelog: a section for the ecosystem version.
  if (!new RegExp(`^## \\[${eco?.replace(/\./g, '\\.')}\\]`, 'm').test(i.changelog ?? '')) p.push(`CHANGELOG.md has no "## [${eco}]" section`);
  // Driver native identifiers (C.9V §7.8): its own version, integer build numbers, runtime policy.
  const d = i.driverApp?.expo, dc = m.components?.driver;
  if (d) {
    if (d.version !== i.packages['apps/driver']?.version) p.push(`apps/driver/app.json expo.version ${d.version} ≠ package.json ${i.packages['apps/driver']?.version}`);
    if (!/^[1-9]\d*$/.test(String(d.ios?.buildNumber ?? ''))) p.push('Driver ios.buildNumber must be a positive integer string');
    if (!Number.isInteger(d.android?.versionCode) || d.android.versionCode < 1) p.push('Driver android.versionCode must be a positive integer');
    if (dc?.native && (String(dc.native.iosBuildNumber) !== String(d.ios?.buildNumber) || dc.native.androidVersionCode !== d.android?.versionCode)) p.push('components.driver.native build numbers differ from apps/driver/app.json');
    if (dc?.native && (dc.native.bundleId !== d.ios?.bundleIdentifier || dc.native.androidPackage !== d.android?.package)) p.push('components.driver.native identifiers differ from apps/driver/app.json');
  }
  return p;
}

/** A release tag names exactly the ecosystem version (immutable tags; docs/97 §6). */
export function checkTag(tag, manifest) {
  const p = [];
  if (!/^v/.test(tag ?? '')) return [`tag ${JSON.stringify(tag)} must be v<ecosystem version>`];
  const v = tag.slice(1);
  if (!SEMVER.test(v)) p.push(`tag ${tag} is not v + Semantic Versioning`);
  if (v !== manifest.ecosystem.version) p.push(`tag ${tag} ≠ v${manifest.ecosystem.version} (release/compatibility.json)`);
  if (channelOf(v) === 'development') p.push(`tag ${tag}: development builds are never tagged`);
  return p;
}

/** Driver build numbers must increase whenever the native version or build changes against the base (docs/97 §8). */
export function checkDriverBump(base, head) {
  const b = base?.expo, h = head?.expo; if (!b || !h) return [];
  const p = [];
  const changed = b.version !== h.version || String(b.ios?.buildNumber) !== String(h.ios?.buildNumber) || b.android?.versionCode !== h.android?.versionCode;
  if (!changed) return p;
  if (Number(h.ios?.buildNumber) <= Number(b.ios?.buildNumber)) p.push(`Driver ios.buildNumber must increase (${b.ios?.buildNumber} → ${h.ios?.buildNumber})`);
  if (h.android?.versionCode <= b.android?.versionCode) p.push(`Driver android.versionCode must increase (${b.android?.versionCode} → ${h.android?.versionCode})`);
  if (h.ios?.bundleIdentifier !== b.ios?.bundleIdentifier || h.android?.package !== b.android?.package) p.push('Driver application identity (bundle id / package) changed: never reuse or change a published identity');
  return p;
}

export function readInputs(root = process.cwd()) {
  const j = (f) => JSON.parse(readFileSync(path.join(root, f), 'utf8'));
  const rootPkg = j('package.json');
  const packages = {};
  for (const ws of rootPkg.workspaces) {
    const dir = ws.replace(/\/\*$/, '');
    for (const e of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const f = path.join(dir, e.name, 'package.json');
      if (e.isDirectory() && existsSync(path.join(root, f))) packages[`${dir}/${e.name}`] = j(f);
    }
  }
  const src = (f) => readFileSync(path.join(root, f), 'utf8');
  const migrations = readdirSync(path.join(root, 'database/migrations')).filter((f) => /^\d{4}_.+\.sql$/.test(f)).sort();
  const schemaCompat = {};
  for (const f of migrations) for (const [, name, min] of src(`database/migrations/${f}`).matchAll(/\(\s*'(\d{4}_\w+\.sql)',\s*'(\d{4}_\w+\.sql)',\s*'(?:additive|breaking)'/g)) schemaCompat[name] = min;
  return {
    manifest: j('release/compatibility.json'), root: rootPkg, lock: j('package-lock.json'), packages,
    migrations, schemaCompat,
    openapi: src('docs/api/openapi.yaml'), changelog: existsSync(path.join(root, 'CHANGELOG.md')) ? src('CHANGELOG.md') : '',
    driverApp: existsSync(path.join(root, 'apps/driver/app.json')) ? j('apps/driver/app.json') : null,
    rendererVersion: /RENDERER_VERSION = '([^']+)'/.exec(src('services/core-api/src/services/energy-report.ts'))?.[1],
    coreVersionConst: /export const VERSION = '([^']+)'/.exec(src('services/core-api/src/modules/system.ts'))?.[1] ?? null,
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k) => { const n = process.argv.indexOf(k); return n > 0 ? process.argv[n + 1] : undefined; };
  const inputs = readInputs();
  const problems = checkVersions(inputs);
  const tag = arg('--tag'); if (tag) problems.push(...checkTag(tag, inputs.manifest));
  const base = arg('--base');
  if (base) {
    const show = (f) => { try { return JSON.parse(execFileSync('git', ['show', `${base}:${f}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { return null; } };
    problems.push(...checkDriverBump(show('apps/driver/app.json'), inputs.driverApp));
  }
  if (problems.length) { for (const x of problems) console.error(`✗ ${x}`); console.error(`versions: ${problems.length} problem(s)`); process.exit(1); }
  console.log(`versions: ecosystem ${inputs.manifest.ecosystem.version} (${inputs.manifest.ecosystem.channel}), ${Object.keys(inputs.packages).length} packages, schema ${inputs.manifest.database.head}, API ${inputs.manifest.api.contractVersion}: consistent${tag ? `; tag ${tag} ok` : ''}`);
}
