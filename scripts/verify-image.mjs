#!/usr/bin/env node
// C.9.2.1: verify a built Tropos runtime image (used by CI and scripts/release-dry-run.sh). The runtime is distroless
// (no shell), so every in-container check runs through `node` itself.
//   node scripts/verify-image.mjs <image> [expected TROPOS_BUILD_SHA]   → prints a JSON summary; exit 1 on any failure
// Checks: fixed non-root user, no entrypoint, base image pinned by digest AND equal to the Dockerfile's pin, build SHA,
// no shell / package manager / interpreter tools, only server production dependencies, code not writable by the runtime
// user, object directory writable.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

// --release (release dry run and publication): the OS-patch stage must have run (/etc/tropos-os-patch "applied: …").
const release = process.argv.includes('--release');
const [image, expectSha] = process.argv.slice(2).filter((a) => a !== '--release');
if (!image) { console.error('usage: verify-image.mjs <image> [expected build sha]'); process.exit(2); }
const failures = [];
const check = (ok, msg) => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${msg}`); if (!ok) failures.push(msg); };

const [cfg] = JSON.parse(execFileSync('docker', ['image', 'inspect', image], { encoding: 'utf8' }));
const env = Object.fromEntries((cfg.Config.Env ?? []).map((e) => [e.slice(0, e.indexOf('=')), e.slice(e.indexOf('=') + 1)]));
const labels = cfg.Config.Labels ?? {};
const pinned = /ARG RUNTIME_IMAGE=(\S+)/.exec(readFileSync(new URL('../deploy/Dockerfile', import.meta.url), 'utf8'))?.[1];

check(cfg.Config.User === '10001:10001', `runs as the fixed unprivileged user 10001:10001 (image: ${cfg.Config.User || 'root'})`);
check(!cfg.Config.Entrypoint || cfg.Config.Entrypoint.length === 0, 'no entrypoint (compose commands run `node` directly)');
check(/@sha256:[0-9a-f]{64}$/.test(labels['org.opencontainers.image.base.name'] ?? ''), `base image pinned by digest (${labels['org.opencontainers.image.base.name'] ?? 'no label'})`);
check(labels['org.opencontainers.image.base.name'] === pinned, 'base image is the one pinned in deploy/Dockerfile');
if (expectSha) check(env.TROPOS_BUILD_SHA === expectSha, `build SHA ${env.TROPOS_BUILD_SHA} matches ${expectSha}`);

// Inside the container, with node only.
const probe = `
const fs=require('fs'),path=require('path');
const absent=['/bin/sh','/bin/bash','/bin/dash','/usr/bin/apt-get','/usr/bin/dpkg','/usr/bin/perl','/bin/gzip','/usr/local/bin/npm','/nodejs/bin/npm','/nodejs/bin/npx','/nodejs/bin/corepack'].filter(f=>fs.existsSync(f));
const forbidden=['vitest','vite','typescript','react','react-native','expo','@babel/core','esbuild','rolldown','lightningcss','playwright'].filter(p=>fs.existsSync(path.join('node_modules',p)));
const top=fs.readdirSync('node_modules').flatMap(d=>d.startsWith('@')?fs.readdirSync(path.join('node_modules',d)).map(x=>d+'/'+x):[d]);
let codeWritable=true; try{fs.accessSync('/app/services/core-api/dist',fs.constants.W_OK)}catch{codeWritable=false}
let dataWritable=false; try{fs.accessSync('/data/objects',fs.constants.W_OK);dataWritable=true}catch{}
let osPatch='missing'; try{osPatch=fs.readFileSync('/etc/tropos-os-patch','utf8').trim()}catch{} let osManifest=null; try{osManifest=fs.readFileSync('/etc/tropos-os-patch.manifest','utf8')}catch{}
const ver=(p)=>{try{return /^Version: (.+)$/m.exec(fs.readFileSync('/var/lib/dpkg/status.d/'+p,'utf8'))[1]}catch{return null}};
const files=(d)=>{try{return fs.readdirSync(d,{recursive:true}).length}catch{return 0}}; const locales=files('/usr/lib/locale')+files('/usr/share/i18n');
console.log(JSON.stringify({osPatch,locales,lang:process.env.LANG??process.env.LC_ALL??null,osManifest,libc6:ver('libc6'),libssl:ver('libssl3t64'),present:absent,forbidden,packages:top.length,codeWritable,dataWritable,node:process.version,uid:process.getuid()}));`;
const r = JSON.parse(execFileSync('docker', ['run', '--rm', '--network', 'none', image, 'node', '-e', probe], { encoding: 'utf8' }).trim());
// C.11A: what the assessment of CVE-2026-146838 (libc6, character set CP1255) rests on. Without locale files no program in the image can be switched to that set.
check(r.locales === 0 && r.lang === null, `no system locale is installed or chosen (files: ${r.locales}, LANG: ${r.lang ?? 'not set'})`);
check(r.present.length === 0, `no shell, package manager or OS tools (${r.present.join(', ') || 'none present'})`);
check(r.forbidden.length === 0, `only server production dependencies (${r.packages} packages; forbidden present: ${r.forbidden.join(', ') || 'none'})`);
check(r.uid === 10001, `processes run as uid ${r.uid}`);
check(!r.codeWritable, 'application code is not writable by the runtime user');
check(r.dataWritable, 'local object directory is writable (demo/rehearsal only; staging uses S3)');
// C.9.3.1 (A14): Debian security updates applied to the base's packages at build time (deploy/os-patch.sh).
check(/^(applied|skipped):/.test(r.osPatch), `OS-patch marker present (${r.osPatch})`);
if (release) check(r.osPatch.startsWith('applied:'), 'release build: Debian security updates were applied (a "skipped" development build is not releasable)');
// C.9.4.10: every package the patch replaced is in the provenance manifest with its .deb SHA-256.
if (release) {
  const replaced = [...r.osPatch.matchAll(/ ([a-z0-9.+-]+) [^ ;]+->[^ ;]+;/g)].map((m) => m[1]);
  const rows = (r.osManifest ?? '').split('\n').filter((l) => l && !l.startsWith('#')).map((l) => l.split('\t'));
  check(r.osManifest != null && /Release Date: \S/.test(r.osManifest), 'release build: OS-patch provenance manifest present with the trixie-security Release date');
  check(replaced.every((p) => rows.some((x) => x[0] === p && /^[a-f0-9]{64}$/.test(x[3] ?? ''))), `release build: every replaced package has a .deb SHA-256 in the manifest (${replaced.join(', ') || 'none replaced'})`);
}
console.log(`INFO  shipped glibc ${r.libc6}, OpenSSL ${r.libssl}`);

const summary = { image, id: cfg.Id, sizeBytes: cfg.Size, base: labels['org.opencontainers.image.base.name'] ?? null, build: env.TROPOS_BUILD_SHA ?? null, osPatch: r.osPatch, libc6: r.libc6, node: r.node, runtimePackages: r.packages, failures };
console.log(JSON.stringify(summary));
process.exit(failures.length ? 1 : 0);
