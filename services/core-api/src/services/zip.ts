// A ZIP file written while it is read: nothing of it is held in memory but the present piece (C.11B).
//
// Why ZIP: every computer opens it, and its table of contents is written LAST. A download that broke off has none, so no program opens it: a
// file that is not complete cannot be mistaken for one that is. Sizes and checksums stand behind each entry (data descriptor), because they
// are not known before. Positions beyond 4 GB and more than 65,535 entries use ZIP64; a single entry is limited to 4 GB.
import { createHash } from 'node:crypto';
import { crc32, createDeflateRaw } from 'node:zlib';

export type Sink = (bytes: Uint8Array) => Promise<void>;
export interface Written { path: string; bytes: number; sha256: string }
const MAX32 = 0xffffffff, FLAGS = 0x0808; // sizes behind the data; names in UTF-8

/** Two records of the format: numbers of two, four and eight bytes, little-endian. */
const record = (...fields: [2 | 4 | 8, number][]) => {
  const b = Buffer.alloc(fields.reduce((n, [size]) => n + size, 0)); let at = 0;
  for (const [size, v] of fields) { if (size === 2) b.writeUInt16LE(v, at); else if (size === 4) b.writeUInt32LE(v, at); else b.writeBigUInt64LE(BigInt(v), at); at += size; }
  return b;
};

export class ZipWriter {
  private at = 0;
  private entries: { name: Buffer; method: number; crc: number; packed: number; size: number; offset: number }[] = [];
  private readonly time: number; private readonly date: number;
  constructor(private readonly sink: Sink, now: Date) {
    this.time = (now.getUTCHours() << 11) | (now.getUTCMinutes() << 5) | (now.getUTCSeconds() >> 1);
    this.date = ((now.getUTCFullYear() - 1980) << 9) | ((now.getUTCMonth() + 1) << 5) | now.getUTCDate();
  }
  private async out(b: Uint8Array) { this.at += b.length; await this.sink(b); }

  /** One file. `packed`: compress it (tables); photographs and PDF files are compressed already. */
  async file(path: string, content: AsyncIterable<Uint8Array> | Iterable<Uint8Array>, packed = true): Promise<Written> {
    const name = Buffer.from(path, 'utf8'), offset = this.at, method = packed ? 8 : 0, hash = createHash('sha256');
    let crc = 0, size = 0;
    await this.out(Buffer.concat([record([4, 0x04034b50], [2, 20], [2, FLAGS], [2, method], [2, this.time], [2, this.date], [4, 0], [4, 0], [4, 0], [2, name.length], [2, 0]), name]));
    const start = this.at;
    const seen = async function* () { for await (const c of content) { crc = crc32(c, crc); size += c.length; hash.update(c); yield c; } };
    if (packed) {
      const deflate = createDeflateRaw(), source = seen();
      // An error of the source has to reach the reader of the other side, or it would wait for ever.
      const feeding = (async () => { try { for await (const c of source) if (!deflate.write(c)) await new Promise<void>((ok) => { const go = () => { deflate.off('drain', go).off('close', go); ok(); }; deflate.on('drain', go).on('close', go); }); deflate.end(); } catch (e) { deflate.destroy(e as Error); } })();
      try { for await (const c of deflate) await this.out(c as Uint8Array); } finally { deflate.destroy(); await feeding; }
    } else for await (const c of seen()) await this.out(c);
    const stored = this.at - start;
    if (size > MAX32 || stored > MAX32) throw new Error(`"${path}" is larger than 4 GB`);
    await this.out(record([4, 0x08074b50], [4, crc], [4, stored], [4, size]));
    this.entries.push({ name, method, crc, packed: stored, size, offset });
    return { path, bytes: size, sha256: hash.digest('hex') };
  }

  /** The table of contents. Without this call there is no ZIP file. */
  async end(): Promise<void> {
    const from = this.at;
    for (const e of this.entries) {
      const far = e.offset > MAX32, extra = far ? record([2, 1], [2, 8], [8, e.offset]) : Buffer.alloc(0);
      await this.out(Buffer.concat([record([4, 0x02014b50], [2, far ? 45 : 20], [2, far ? 45 : 20], [2, FLAGS], [2, e.method], [2, this.time], [2, this.date], [4, e.crc], [4, e.packed], [4, e.size],
        [2, e.name.length], [2, extra.length], [2, 0], [2, 0], [2, 0], [4, 0], [4, far ? MAX32 : e.offset]), e.name, extra]));
    }
    const length = this.at - from, n = this.entries.length, big = from > MAX32 || n > 0xffff;
    if (big) {
      const at = this.at;
      await this.out(record([4, 0x06064b50], [8, 44], [2, 45], [2, 45], [4, 0], [4, 0], [8, n], [8, n], [8, length], [8, from]));
      await this.out(record([4, 0x07064b50], [4, 0], [8, at], [4, 1]));
    }
    await this.out(record([4, 0x06054b50], [2, 0], [2, 0], [2, big ? 0xffff : n], [2, big ? 0xffff : n], [4, length], [4, big ? MAX32 : from], [2, 0]));
  }
}
