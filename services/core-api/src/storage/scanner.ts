// Malware scanning for uploads.
//
// • `clamav`: ClamAV daemon over TCP using clamd's documented INSTREAM command ("zINSTREAM\0",
//   then chunks of <4-byte big-endian length><bytes>, terminated by a zero-length chunk). Replies are
//   "stream: OK" or "stream: <signature> FOUND". Run clamd as a sidecar (e.g. the official clamav image).
// • `none`: no scanning; documents are stored with scan status "not_scanned" and the UI says so.
//   Production refuses to start without a scanner (config guard).
import { Socket } from 'node:net';

export type ScanVerdict = { verdict: 'clean' } | { verdict: 'infected'; signature: string } | { verdict: 'error'; detail: string };
export interface MalwareScanner { kind: 'none' | 'clamav'; scan(bytes: Uint8Array): Promise<ScanVerdict> }

export function createNoScanner(): MalwareScanner {
  return { kind: 'none', async scan() { return { verdict: 'error', detail: 'no scanner configured' }; } };
}

export function createClamAvScanner(host: string, port: number, timeoutMs = 30_000): MalwareScanner {
  return {
    kind: 'clamav',
    scan(bytes) {
      return new Promise<ScanVerdict>((resolve) => {
        const sock = new Socket();
        let reply = '';
        let done = false;
        const finish = (v: ScanVerdict) => { if (!done) { done = true; sock.destroy(); resolve(v); } };
        sock.setTimeout(timeoutMs, () => finish({ verdict: 'error', detail: 'scanner timeout' }));
        sock.on('error', (e) => finish({ verdict: 'error', detail: `scanner unreachable (${(e as NodeJS.ErrnoException).code ?? 'error'})` }));
        sock.on('data', (d) => { reply += d.toString('utf8'); if (reply.includes('\0')) parse(); });
        sock.on('end', parse);
        function parse() {
          const r = reply.replace(/\0/g, '').trim();
          if (/^stream: OK$/.test(r)) return finish({ verdict: 'clean' });
          const m = /^stream: (.+) FOUND$/.exec(r);
          if (m) return finish({ verdict: 'infected', signature: m[1]!.slice(0, 200) });
          return finish({ verdict: 'error', detail: r ? `unexpected scanner reply: ${r.slice(0, 120)}` : 'empty scanner reply' });
        }
        sock.connect(port, host, () => {
          sock.write('zINSTREAM\0');
          const CHUNK = 64 * 1024;
          for (let i = 0; i < bytes.length; i += CHUNK) {
            const part = bytes.subarray(i, i + CHUNK);
            const len = Buffer.alloc(4); len.writeUInt32BE(part.length, 0);
            sock.write(len); sock.write(part);
          }
          sock.write(Buffer.alloc(4)); // zero-length chunk ends the stream
        });
      });
    },
  };
}
