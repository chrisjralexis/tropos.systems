// C.9R RC-10: the malware scanner rehearsal against a REAL clamd (the CI job "Malware scanner rehearsal" starts the
// candidate ClamAV image and sets CLAMAV_LIVE_HOST). Skipped everywhere else; the same flows run against a fake clamd in
// scanner.test.ts. Uses only the standard, harmless EICAR test string; no real malware.
//   CLAMAV_LIVE_EXPECT=down  → the scanner has been stopped: uploads must stay quarantined (fail closed).
import { Socket } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { harness, U } from './helpers';
import { createClamAvScanner } from '../src/storage/scanner';
import { jobHandlers } from '../src/services/handlers';

const HOST = process.env.CLAMAV_LIVE_HOST;
const PORT = Number(process.env.CLAMAV_LIVE_PORT ?? 3310);
const DOWN = process.env.CLAMAV_LIVE_EXPECT === 'down';
const live = !!HOST;

const EICAR = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join('');
const PDF = new Uint8Array(Buffer.from(`%PDF-1.4 clean C9R rehearsal document ${Date.now()}`));
// The EICAR standard requires the test string at the START of the file (C.9R finding: real ClamAV correctly ignores it
// after a "%PDF-1.4 " prefix, which the fake clamd in scanner.test.ts did not model). Uploaded as a CSV, as the
// deployment rehearsal does.
const EICAR_FILE = new Uint8Array(Buffer.from(EICAR));
const EICAR_EMBEDDED = new Uint8Array(Buffer.from(`%PDF-1.4 ${EICAR}`));

/** One clamd command over TCP (z-prefixed, NUL-terminated); resolves with the reply. */
const clamd = (cmd: string) => new Promise<string>((resolve, reject) => {
  const s = new Socket(); let out = '';
  s.setTimeout(10_000, () => { s.destroy(); reject(new Error('timeout')); });
  s.on('error', reject); s.on('data', (d) => { out += d.toString(); }); s.on('end', () => resolve(out.replace(/\0/g, '').trim()));
  s.connect(PORT, HOST!, () => s.write(`z${cmd}\0`));
});

let h: Awaited<ReturnType<typeof harness>>;
beforeAll(async () => { if (live) h = await harness({ UPLOAD_SCANNER: 'clamav', CLAMAV_HOST: HOST!, CLAMAV_PORT: String(PORT) }); });
afterAll(async () => { if (live) await h.close(); });

async function upload(bytes: Uint8Array, name: string, type = 'application/pdf') {
  const t = await h.token(U.energyMgr);
  const { createApp } = await import('../src/http/app');
  const r = await createApp(h.deps, h.svc).request('/v1/documents/upload?ownerType=energy_site&ownerId=esite_harbour_cold&kind=commissioning_report', { method: 'POST', headers: { authorization: `Bearer ${t}`, 'content-type': type, 'x-filename': name }, body: bytes });
  return { status: r.status, json: (await r.json()) as any };
}

describe.runIf(live && !DOWN)('RC-10 · live clamd: protocol, signatures, detection and the document lifecycle', () => {
  it('answers PING and reports its engine and signature database, which is recent', async () => {
    expect(await clamd('PING')).toBe('PONG');
    const v = await clamd('VERSION'); // "ClamAV 1.4.3/27850/Tue Dec 16 08:24:02 2026"
    console.log(`CLAMAV-VERSION ${v}`);
    const [, engine, db, date] = /^ClamAV ([^/]+)\/(\d+)\/(.+)$/.exec(v) ?? [];
    expect(engine, v).toBeTruthy();
    expect(Number(db)).toBeGreaterThan(0);
    const ageDays = (Date.now() - new Date(date!).getTime()) / 86_400_000;
    console.log(`CLAMAV-SIGNATURE-AGE-DAYS ${ageDays.toFixed(2)}`);
    expect(ageDays).toBeLessThan(7);
  });

  it('the scanner client: clean data passes, EICAR is detected', async () => {
    const s = createClamAvScanner(HOST!, PORT);
    expect(await s.scan(PDF)).toEqual({ verdict: 'clean' });
    const bad = await s.scan(EICAR_FILE);
    expect(bad.verdict).toBe('infected');
    console.log(`CLAMAV-EICAR ${JSON.stringify(bad)}`);
    // Recorded, not asserted as a defect: the EICAR string embedded after other bytes is not the standard test file.
    console.log(`CLAMAV-EICAR-EMBEDDED ${JSON.stringify(await s.scan(EICAR_EMBEDDED))}`);
  });

  it('application: a clean upload is stored; EICAR is rejected, its object deleted and a security event raised', async () => {
    const ok = await upload(PDF, 'c9r-clean.pdf');
    expect(ok.status).toBe(201);
    expect(ok.json).toMatchObject({ state: 'stored', scanStatus: 'clean' });
    expect((await h.req('GET', `/v1/documents/${ok.json.id}/content`, { as: U.energyMgr })).status).toBe(200);
    const bad = await upload(EICAR_FILE, 'c9r-eicar.csv', 'text/csv');
    expect(bad.status).toBe(422);
    const row = (await h.deps.db.sys((q) => q.query<any>(`SELECT state, scan_status, storage_ref FROM documents WHERE filename='c9r-eicar.csv'`))).rows[0];
    expect(row).toMatchObject({ state: 'rejected', scan_status: 'infected' });
    expect(await h.deps.objects.get(String(row.storage_ref).replace(/^local:\/\//, ''))).toBeNull();
    const ev = await h.req('GET', '/v1/platform/security-events?severity=high', { as: U.admin });
    expect(ev.json.data.some((e: any) => e.kind === 'upload.quarantined')).toBe(true);
  });

  it('scanner unreachable → quarantined and not downloadable; when it returns, the retry job settles the file', async () => {
    (h.deps as any).scanner = createClamAvScanner('127.0.0.1', 1);
    const r = await upload(PDF, 'c9r-later.pdf');
    expect(r.json).toMatchObject({ state: 'quarantined', scanStatus: 'error' });
    expect((await h.req('GET', `/v1/documents/${r.json.id}/content`, { as: U.energyMgr })).status).toBe(409);
    (h.deps as any).scanner = createClamAvScanner(HOST!, PORT);
    await h.deps.jobs.runDue(jobHandlers(h.deps));
    const row = (await h.deps.db.sys((q) => q.query<any>('SELECT state, scan_status FROM documents WHERE id=$1', [r.json.id]))).rows[0];
    expect(row).toMatchObject({ state: 'stored', scan_status: 'clean' });
  });
});

describe.runIf(live && DOWN)('RC-10 · live clamd stopped: uploads fail closed', () => {
  it('an upload stays quarantined and cannot be downloaded while the scanner is down', async () => {
    const r = await upload(PDF, 'c9r-down.pdf');
    expect(r.status).toBe(201);
    expect(r.json).toMatchObject({ state: 'quarantined', scanStatus: 'error' });
    expect((await h.req('GET', `/v1/documents/${r.json.id}/content`, { as: U.energyMgr })).status).toBe(409);
  });
});
