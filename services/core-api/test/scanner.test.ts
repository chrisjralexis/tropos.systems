import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer, type Server } from 'node:net';
import { harness, U } from './helpers';
import { createClamAvScanner } from '../src/storage/scanner';
import { jobHandlers } from '../src/services/handlers';

// A fake clamd speaking the INSTREAM protocol: "infected" when the stream contains the EICAR marker.
function fakeClamd(): Promise<{ server: Server; port: number }> {
  return new Promise((resolve) => {
    const server = createServer((sock) => {
      let buf = Buffer.alloc(0);
      sock.on('data', (d) => {
        buf = Buffer.concat([buf, d]);
        if (!buf.subarray(0, 10).equals(Buffer.from('zINSTREAM\0'))) return;
        let off = 10; const parts: Buffer[] = [];
        while (off + 4 <= buf.length) {
          const len = buf.readUInt32BE(off);
          if (len === 0) { const all = Buffer.concat(parts).toString('latin1'); sock.end(all.startsWith('X5O!P%@AP') && all.includes('EICAR-STANDARD-ANTIVIRUS-TEST-FILE') ? 'stream: Eicar-Test-Signature FOUND\0' : 'stream: OK\0'); return; }
          if (off + 4 + len > buf.length) return;
          parts.push(buf.subarray(off + 4, off + 4 + len)); off += 4 + len;
        }
      });
    }).listen(0, '127.0.0.1', () => resolve({ server, port: (server.address() as { port: number }).port }));
  });
}

const PDF = new Uint8Array(Buffer.from('%PDF-1.4 clean test document'));
// C.9R: the EICAR test string must start the file (EICAR standard; the real ClamAV rehearsal showed an embedded copy is not
// flagged), so the fake models that. The test file is uploaded as CSV, as the deployment rehearsal does.
const EICAR_FILE = new Uint8Array(Buffer.from('X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'));

let clam: { server: Server; port: number };
let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { clam = await fakeClamd(); h = await harness({ UPLOAD_SCANNER: 'clamav', CLAMAV_PORT: String(clam.port) }); });
afterAll(async () => { await h.close(); clam.server.close(); });

async function upload(bytes: Uint8Array, name: string, type = 'application/pdf') {
  const t = await h.token(U.energyMgr);
  const { createApp } = await import('../src/http/app');
  const r = await createApp(h.deps, h.svc).request('/v1/documents/upload?ownerType=energy_site&ownerId=esite_harbour_cold&kind=commissioning_report', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': type, 'x-filename': name }, body: bytes });
  return { status: r.status, json: (await r.json()) as any };
}

describe('upload quarantine and malware scanning (clamd INSTREAM)', () => {
  it('the scanner client speaks the protocol', async () => {
    const s = createClamAvScanner('127.0.0.1', clam.port);
    expect(await s.scan(PDF)).toEqual({ verdict: 'clean' });
    expect(await s.scan(EICAR_FILE)).toEqual({ verdict: 'infected', signature: 'Eicar-Test-Signature' });
    expect((await createClamAvScanner('127.0.0.1', 1).scan(PDF)).verdict).toBe('error');
  });

  it('clean files become downloadable; infected files are rejected, deleted and raise a security event', async () => {
    const ok = await upload(PDF, 'clean.pdf');
    expect(ok.status).toBe(201);
    expect(ok.json).toMatchObject({ state: 'stored', scanStatus: 'clean' });
    const bad = await upload(EICAR_FILE, 'invoice.csv', 'text/csv');
    expect(bad.status).toBe(422);
    const row = (await h.deps.db.sys((q) => q.query<any>(`SELECT state, scan_status, storage_ref FROM documents WHERE filename='invoice.csv'`))).rows[0];
    expect(row).toMatchObject({ state: 'rejected', scan_status: 'infected' });
    expect(await h.deps.objects.get(String(row.storage_ref).replace(/^local:\/\//, ''))).toBeNull();
    const ev = await h.req('GET', '/v1/platform/security-events?severity=high', { as: U.admin });
    expect(ev.json.data.some((e: any) => e.kind === 'upload.quarantined')).toBe(true);
  });

  it('when the scanner is down the file stays quarantined (not downloadable) until the retry job scans it', async () => {
    const port = clam.port;
    (h.deps as any).scanner = createClamAvScanner('127.0.0.1', 1);
    const r = await upload(PDF, 'later.pdf');
    expect(r.json).toMatchObject({ state: 'quarantined', scanStatus: 'error' });
    const dl = await h.req('GET', `/v1/documents/${r.json.id}/content`, { as: U.energyMgr });
    expect(dl.status).toBe(409);
    (h.deps as any).scanner = createClamAvScanner('127.0.0.1', port);
    await h.deps.jobs.runDue(jobHandlers(h.deps));
    const row = (await h.deps.db.sys((q) => q.query<any>('SELECT state, scan_status FROM documents WHERE id=$1', [r.json.id]))).rows[0];
    expect(row).toMatchObject({ state: 'stored', scan_status: 'clean' });
  });
});
