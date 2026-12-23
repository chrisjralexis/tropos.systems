#!/usr/bin/env node
// C.10.8: are the images we pin still current, and is the Node.js inside our image behind a security release?
//
// Why: a vulnerability scanner reads package databases. The Node.js program of the distroless base is in none, so Trivy
// reported nothing while the pinned base carried 22.23.5 and 22.24.0 corrected 15 flaws, four of them high.
//
//   node scripts/base-image-digests.mjs                            pinned digests compared with their upstream tags
//   node scripts/base-image-digests.mjs --image tropos:ci          also: the Node.js in that image against nodejs.org
//   node scripts/base-image-digests.mjs --image <image> --strict   release: exit 1 when it is behind a security release,
//                                                                  or when that cannot be found out (fails closed)
// A newer digest is a reviewed change, never an automatic one, so it is reported and does not fail anything.
// Behind a proxy: NODE_USE_ENV_PROXY=1. Reads public registries and nodejs.org only; sends nothing about this repository.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { startedDirectly } from './platform.mjs';

const REF = /([a-z0-9][a-z0-9./-]*):([A-Za-z0-9._-]+)@(sha256:[0-9a-f]{64})/;

/** Every image this repository pins by tag and digest: the Dockerfile's ARGs and the compose defaults. */
export function pins(files) {
  const out = [];
  for (const [file, text] of Object.entries(files)) for (const line of text.split('\n')) {
    if (!/^\s*(ARG|image:|CANDIDATE:)/.test(line)) continue;
    const m = REF.exec(line); if (m) out.push({ file, image: m[1], tag: m[2], digest: m[3] });
  }
  return out;
}

/** Security releases of the same major line that are newer than `version`. `index` is nodejs.org/dist/index.json. */
export function missedSecurityReleases(version, index) {
  const n = (v) => /^v(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number);
  const mine = n(version); if (!mine) throw new Error(`not a Node.js version: ${version}`);
  const line = index.filter((r) => n(r.version)?.[0] === mine[0]);
  if (!line.length) throw new Error(`nodejs.org lists no release of Node.js ${mine[0]}`);
  const newer = (a) => a[1] !== mine[1] ? a[1] > mine[1] : a[2] > mine[2];
  return line.filter((r) => r.security === true && newer(n(r.version))).map((r) => ({ version: r.version, date: r.date }));
}

async function upstreamDigest({ image, tag }) {
  const first = image.split('/')[0], other = first.includes('.');
  const host = other ? first : 'registry-1.docker.io', name = other ? image.slice(first.length + 1) : image.includes('/') ? image : `library/${image}`;
  const headers = { accept: 'application/vnd.oci.image.index.v1+json, application/vnd.docker.distribution.manifest.list.v2+json' };
  const get = (u, o = {}) => fetch(u, { ...o, signal: AbortSignal.timeout(20_000) });
  if (!other) headers.authorization = `Bearer ${(await (await get(`https://auth.docker.io/token?service=registry.docker.io&scope=repository:${name}:pull`)).json()).token}`;
  const r = await get(`https://${host}/v2/${name}/manifests/${tag}`, { method: 'HEAD', headers });
  const d = r.headers.get('docker-content-digest'); if (!r.ok || !d) throw new Error(`${host} answered ${r.status}`);
  return d;
}

if (startedDirectly(import.meta.url)) {
  const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  const strict = process.argv.includes('--strict'), image = arg('--image');
  const note = (level, text) => console.log(process.env.GITHUB_ACTIONS ? `::${level}::${text}` : `${level.toUpperCase()}  ${text}`);
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  const files = Object.fromEntries(['deploy/Dockerfile', 'deploy/compose.staging.yml', 'deploy/compose.staging.local.yml'].map((f) => [f, read(f)]));
  for (const p of pins(files)) {
    try { const up = await upstreamDigest(p); up === p.digest ? console.log(`PASS  ${p.image}:${p.tag} is the current upstream digest`) : note('notice', `${p.image}:${p.tag} has a newer digest upstream: ${up} (pinned in ${p.file}: ${p.digest.slice(0, 19)}…)`); }
    catch (e) { note('notice', `${p.image}:${p.tag}: the upstream digest could not be read (${e.message})`); }
  }
  let failed = false;
  if (image) {
    try {
      const v = JSON.parse(execFileSync('docker', ['run', '--rm', '--network', 'none', image, 'node', '-p', 'JSON.stringify({node:process.version,openssl:process.versions.openssl})'], { encoding: 'utf8' }));
      const missed = missedSecurityReleases(v.node, await (await fetch('https://nodejs.org/dist/index.json', { signal: AbortSignal.timeout(20_000) })).json());
      if (missed.length) { failed = true; note(strict ? 'error' : 'warning', `${image} runs Node.js ${v.node}; security releases since: ${missed.map((m) => `${m.version} (${m.date})`).join(', ')}. Refresh BUILD_IMAGE and RUNTIME_IMAGE in deploy/Dockerfile`); }
      else console.log(`PASS  ${image} runs Node.js ${v.node} (OpenSSL ${v.openssl}); no later security release of its line`);
    } catch (e) { failed = true; note(strict ? 'error' : 'warning', `whether ${image} runs a current Node.js could not be found out: ${String(e.message).split('\n')[0]}`); }
  }
  process.exit(strict && failed ? 1 : 0);
}
