// Checks the copy of an organisation's records (docs/112) without Tropos: node scripts/check-organisation-copy.mjs <file.zip>
// Reads the file as any ZIP program would, and compares every entry with the manifest: checksum, size, number of records, nothing missing, nothing more.
// It uses nothing of Tropos and no package, so that a customer, a developer or an assessor can check a copy without trusting the software that made it.
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { crc32, inflateRawSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';

/** The entries of a ZIP file, by its table of contents. Throws when there is none: the download broke off. */
export function readZip(b) {
  let end = -1; for (let i = b.length - 22; i >= Math.max(0, b.length - 65_557); i--) if (b.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('This is not a whole ZIP file: it has no table of contents. The download broke off; ask for a new copy.');
  let n = b.readUInt16LE(end + 10), at = b.readUInt32LE(end + 16);
  if ((n === 0xffff || at === 0xffffffff) && b.readUInt32LE(end - 20) === 0x07064b50) { const far = Number(b.readBigUInt64LE(end - 12)); n = Number(b.readBigUInt64LE(far + 32)); at = Number(b.readBigUInt64LE(far + 48)); }
  const files = new Map();
  for (let i = 0; i < n; i++) {
    if (b.readUInt32LE(at) !== 0x02014b50) throw new Error('The table of contents is damaged.');
    const method = b.readUInt16LE(at + 10), crc = b.readUInt32LE(at + 16), packed = b.readUInt32LE(at + 20), size = b.readUInt32LE(at + 24), nl = b.readUInt16LE(at + 28), xl = b.readUInt16LE(at + 30), cl = b.readUInt16LE(at + 32);
    const name = b.toString('utf8', at + 46, at + 46 + nl); let offset = b.readUInt32LE(at + 42);
    if (offset === 0xffffffff) offset = Number(b.readBigUInt64LE(at + 46 + nl + 4));
    const from = offset + 30 + b.readUInt16LE(offset + 26) + b.readUInt16LE(offset + 28), raw = b.subarray(from, from + packed), data = method === 8 ? inflateRawSync(raw) : raw;
    if (data.length !== size || crc32(data) !== crc) throw new Error(`${name} is damaged.`);
    if (files.has(name)) throw new Error(`${name} is there twice.`);
    files.set(name, data); at += 46 + nl + xl + cl;
  }
  return files;
}
/** Rows of a CSV file as Tropos writes it, without the headings. A line break inside quotation marks is part of a cell. */
export const countRows = (b) => { let rows = 0, quoted = false; for (const c of b) { if (c === 34) quoted = !quoted; else if (c === 10 && !quoted) rows++; } return rows - 1; };

/** What is wrong with a copy. An empty list: every file is there and is the one that the manifest describes. */
export function checkCopy(bytes) {
  const files = readZip(bytes), wrong = [], manifest = JSON.parse(files.get('manifest.json')?.toString('utf8') ?? 'null');
  if (manifest?.schema !== 'tropos.organisation-export' || manifest.schemaVersion !== 1) throw new Error('manifest.json is missing or of a kind that this program does not know.');
  const named = new Set(['manifest.json', 'README.txt']);
  for (const e of [...manifest.lists, ...manifest.documents, ...manifest.reports]) {
    named.add(e.file); const f = files.get(e.file);
    if (!f) { wrong.push(`${e.file}: missing`); continue; }
    if (f.length !== e.bytes || createHash('sha256').update(f).digest('hex') !== e.sha256) wrong.push(`${e.file}: not the file that the manifest describes`);
    if ('records' in e && countRows(f) !== e.records) wrong.push(`${e.file}: ${countRows(f)} records, the manifest says ${e.records}`);
  }
  for (const name of files.keys()) if (!named.has(name)) wrong.push(`${name}: not in the manifest`);
  if (manifest.complete !== (manifest.problems.length === 0)) wrong.push('the manifest contradicts itself about being complete');
  return { manifest, files, wrong };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.argv[2]) { console.error('usage: node scripts/check-organisation-copy.mjs <file.zip>'); process.exit(2); }
  try {
    const { manifest: m, wrong } = checkCopy(readFileSync(process.argv[2]));
    console.log(`${m.organisation.name}, as of ${m.asOf}: ${m.lists.reduce((n, l) => n + l.records, 0)} records, ${m.documents.length} documents, ${m.reports.length} report files`);
    for (const p of m.problems) console.log(`not in the copy: ${p.name ?? p.record}. ${p.what}`);
    for (const w of wrong) console.error(`WRONG  ${w}`);
    console.log(wrong.length ? 'This copy cannot be relied on.' : m.complete ? 'Complete: every file is the one that the manifest describes.' : 'The files are right, but the copy is not complete (see above).');
    process.exit(wrong.length ? 1 : m.complete ? 0 : 3);
  } catch (e) { console.error(e.message); process.exit(1); }
}
