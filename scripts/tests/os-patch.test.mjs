// C.10.8: deploy/os-patch.sh against a small stand-in of Debian's archive. The script had never met a base image that was already up
// to date: it replaced nothing, and then stopped the whole image build. Real packages (built with dpkg-deb), stand-in apt-get/apt-cache.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';

const has = (c) => spawnSync('sh', ['-c', `command -v ${c}`]).status === 0;
const skip = has('dpkg') && has('dpkg-deb') ? false : 'dpkg is only present on Debian and Ubuntu (CI runs it)';
const dirs = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const put = (f, s, mode) => { mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, s); if (mode) chmodSync(f, mode); };

/** base: what the image ships; archive: what Debian offers. {name: {version, depends?}} */
function run(base, archive, env = { OS_PATCH: 'apply' }) {
  const d = mkdtempSync(join(tmpdir(), 'os-patch-')); dirs.push(d);
  mkdirSync(join(d, 'base-status'));
  for (const [n, p] of Object.entries(base)) put(join(d, 'base-status', n), `Package: ${n}\nVersion: ${p.version}\nArchitecture: all\n`);
  put(join(d, 'apt/sources.list.d/debian.sources'), 'Suites: trixie-security\n');
  put(join(d, 'lists/x_trixie-security_InRelease'), 'Date: Wed, 23 Dec 2026 00:00:00 UTC\nValid-Until: Wed, 30 Dec 2026 00:00:00 UTC\n');
  for (const [n, p] of Object.entries(archive)) {
    const x = join(d, 'src', n); put(join(x, `usr/share/${n}/file`), `${n} ${p.version}\n`);
    put(join(x, 'DEBIAN/control'), `Package: ${n}\nVersion: ${p.version}\nArchitecture: all\nMaintainer: x <x@example.invalid>\n${p.depends ? `Depends: ${p.depends}\n` : ''}Description: synthetic\n`);
    put(join(x, 'DEBIAN/md5sums'), execFileSync('md5sum', [`usr/share/${n}/file`], { cwd: x, encoding: 'utf8' }));
    mkdirSync(join(d, 'debs'), { recursive: true }); execFileSync('dpkg-deb', ['--root-owner-group', '-b', x, join(d, 'debs', `${n}_${p.version}_all.deb`)], { stdio: 'ignore' });
    put(join(d, 'cand', n), p.version);
  }
  put(join(d, 'bin/apt-get'), `#!/bin/sh\n[ "$1" = download ] && cp ${d}/debs/"\${2%%=*}"_*.deb . ; exit 0\n`, 0o755);
  put(join(d, 'bin/apt-cache'), `#!/bin/sh\necho "  Candidate: $(cat ${d}/cand/$2 2>/dev/null)"\n`, 0o755);
  const script = readFileSync(new URL('../../deploy/os-patch.sh', import.meta.url), 'utf8')
    .replace('OUT=/patch', `OUT=${d}/patch`).replaceAll('/base-status/', `${d}/base-status/`).replaceAll('/etc/apt/', `${d}/apt/`).replaceAll('/var/lib/apt/lists/', `${d}/lists/`);
  put(join(d, 'os-patch.sh'), script);
  const r = spawnSync('sh', [join(d, 'os-patch.sh')], { encoding: 'utf8', env: { PATH: `${d}/bin:${process.env.PATH}`, ...env } });
  const read = (f) => (existsSync(join(d, 'patch', f)) ? readFileSync(join(d, 'patch', f), 'utf8') : null);
  return { code: r.status, err: r.stderr, marker: read('etc/tropos-os-patch'), manifest: read('etc/tropos-os-patch.manifest'), read };
}

test('a base that is already up to date is left as it is, and the build goes on', { skip }, () => {
  const r = run({ libc6: { version: '2.41-12+deb13u8' } }, { libc6: { version: '2.41-12+deb13u8' } });
  assert.deepEqual([r.code, r.err], [0, '']);
  assert.match(r.marker, /^applied: no Debian updates newer than the base/);
  assert.match(r.manifest, /Release Date: Wed, 23 Dec 2026/);
  assert.equal(r.read('usr/share/libc6/file'), null);
});
test('a newer package is replaced and recorded with the checksum of its file', { skip }, () => {
  const r = run({ libc6: { version: '2.41-12' }, zlib1g: { version: '1.3' } }, { libc6: { version: '2.41-13' }, zlib1g: { version: '1.3', depends: 'libc6 (>= 2.4)' } });
  assert.equal(r.code, 0, r.err); assert.match(r.marker, /^applied: libc6 2\.41-12->2\.41-13;/);
  assert.match(r.manifest, /libc6\t2\.41-12\t2\.41-13\t[0-9a-f]{64}/); assert.equal(r.read('usr/share/libc6/file'), 'libc6 2.41-13\n');
  assert.match(r.read('var/lib/dpkg/status.d/libc6'), /Version: 2\.41-13/);
});
test('an update that needs another package newer than the image would ship stops the build', { skip }, () => {
  const r = run({ libc6: { version: '2.41-12' }, libssl3: { version: '3.5.1' } }, { libc6: { version: '2.41-12' }, libssl3: { version: '3.5.2', depends: 'libc6 (>= 2.42)' } });
  assert.equal(r.code, 1); assert.match(r.err, /libssl3 needs libc6 \(>= 2\.42\) but the image would ship 2\.41-12/);
});
test('a package the archive does not know stops the build', { skip }, () => {
  const r = run({ libc6: { version: '2.41-12' } }, {}); assert.equal(r.code, 1); assert.match(r.err, /no candidate for libc6/);
});
test('skipping is marked as not releasable, and any other word is refused', { skip }, () => {
  assert.match(run({}, {}, { OS_PATCH: 'skip' }).marker, /^skipped: .*not releasable/); assert.equal(run({}, {}, { OS_PATCH: 'maybe' }).code, 2);
});
