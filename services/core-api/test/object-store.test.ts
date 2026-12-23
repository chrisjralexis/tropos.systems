import { describe, expect, it } from 'vitest';
import { createS3Store } from '../src/storage/objects';

const env = { AWS_ACCESS_KEY_ID: 'AKIDEXAMPLE', AWS_SECRET_ACCESS_KEY: 'test-secret-not-real' } as NodeJS.ProcessEnv;

describe('S3-compatible object store (signed requests against a mock endpoint)', () => {
  it('signs path-style requests with SigV4, requests server-side encryption, and maps 404 to null', async () => {
    const seen: Request[] = [];
    const store = new Map<string, Uint8Array>();
    const f = (async (req: Request) => {
      seen.push(req.clone());
      const key = new URL(req.url).pathname;
      if (req.method === 'PUT') { store.set(key, new Uint8Array(await req.arrayBuffer())); return new Response(null, { status: 200 }); }
      if (req.method === 'GET') { const b = store.get(key); return b ? new Response(b, { status: 200, headers: { 'content-type': 'application/pdf' } }) : new Response('', { status: 404 }); }
      store.delete(key); return new Response(null, { status: 204 });
    }) as unknown as typeof fetch;
    const s3 = createS3Store({ S3_ENDPOINT: 'https://objects.example.invalid/', S3_BUCKET: 'tropos-staging', S3_REGION: 'eu-west-1' }, env, f);
    await s3.put('ten_reap/doc_1', new Uint8Array([0x25, 0x50, 0x44, 0x46]), 'application/pdf');
    const put = seen[0]!;
    expect(put.url).toBe('https://objects.example.invalid/tropos-staging/ten_reap/doc_1');
    expect(put.headers.get('authorization')).toMatch(/^AWS4-HMAC-SHA256 Credential=AKIDEXAMPLE\/\d{8}\/eu-west-1\/s3\/aws4_request, SignedHeaders=.*x-amz-server-side-encryption.*, Signature=[0-9a-f]{64}$/);
    expect(put.headers.get('x-amz-server-side-encryption')).toBe('AES256');
    // Body is sent with UNSIGNED-PAYLOAD (TLS protects it); content integrity is enforced by the stored SHA-256 checked on download.
    expect(put.headers.get('x-amz-content-sha256')).toBe('UNSIGNED-PAYLOAD');
    expect((await s3.get('ten_reap/doc_1'))!.bytes).toEqual(new Uint8Array([0x25, 0x50, 0x44, 0x46]));
    expect(await s3.get('ten_reap/doc_missing')).toBeNull();
    await s3.delete('ten_reap/doc_1');
    expect(await s3.get('ten_reap/doc_1')).toBeNull();
  });
  it('refuses to start without credentials from the secret store, and rejects unsafe keys', async () => {
    expect(() => createS3Store({ S3_ENDPOINT: undefined, S3_BUCKET: 'b', S3_REGION: undefined }, {} as NodeJS.ProcessEnv)).toThrow(/secret store/);
    const s3 = createS3Store({ S3_ENDPOINT: undefined, S3_BUCKET: 'b', S3_REGION: undefined }, env, (async () => new Response(null)) as unknown as typeof fetch);
    await expect(s3.put('../etc/passwd', new Uint8Array([1]), 'text/csv')).rejects.toThrow();
  });

  // C.10.8: found with a real S3 service in the staging rehearsal. "Compatible" does not include the request for encryption.
  it('asks for encryption unless a person has confirmed that the provider always encrypts', async () => {
    const seen: (string | null)[] = []; const f = (async (r: Request) => { seen.push(r.headers.get('x-amz-server-side-encryption')); return new Response(null); }) as unknown as typeof fetch;
    const put = (S3_SERVER_SIDE_ENCRYPTION?: 'AES256' | 'provider-default') => createS3Store({ S3_ENDPOINT: 'https://o.example.invalid', S3_BUCKET: 'b', S3_REGION: undefined, S3_SERVER_SIDE_ENCRYPTION }, env, f).put('t/doc_1', new Uint8Array([1]), 'text/csv');
    await put(); await put('AES256'); await put('provider-default');
    expect(seen).toEqual(['AES256', 'AES256', null]);
  });
  it('a refusal names the provider\'s reason and nothing else of its answer', async () => {
    const answer = '<Error><Code>NotImplemented</Code><Message>A header you provided</Message><AWSAccessKeyId>AKIDEXAMPLE</AWSAccessKeyId></Error>';
    const s3 = createS3Store({ S3_ENDPOINT: 'https://o.example.invalid', S3_BUCKET: 'b', S3_REGION: undefined }, env, (async () => new Response(answer, { status: 501 })) as unknown as typeof fetch);
    const e = await s3.put('t/doc_1', new Uint8Array([1]), 'text/csv').catch((x: Error) => x.message);
    expect(e).toBe('object store PUT failed (501 NotImplemented)');
  });
  it('examine() finds a public bucket, missing versions and a deletion that is not bound to a version, and leaves nothing behind', async () => {
    const provider = (o: { open: number; versions: string; honoursIfMatch: boolean }) => {
      const kept = new Map<string, Uint8Array>();
      const f = (async (r: Request) => {
        const u = new URL(r.url), signed = !!r.headers.get('authorization');
        if (u.search === '?versioning') return new Response(o.versions === 'denied' ? '<Error/>' : `<VersioningConfiguration>${o.versions === 'on' ? '<Status>Enabled</Status>' : ''}</VersioningConfiguration>`, { status: o.versions === 'denied' ? 403 : 200 });
        if (r.method === 'PUT') { kept.set(u.pathname, new Uint8Array(await r.arrayBuffer())); return new Response(null); }
        if (r.method === 'DELETE') { if (r.headers.get('if-match') && o.honoursIfMatch) return new Response(null, { status: 412 }); kept.delete(u.pathname); return new Response(null, { status: 204 }); }
        if (!signed) return new Response(null, { status: o.open });
        const b = kept.get(u.pathname); return b ? new Response(b as unknown as string) : new Response('', { status: 404 });
      }) as unknown as typeof fetch;
      return { kept, s3: createS3Store({ S3_ENDPOINT: 'https://o.example.invalid', S3_BUCKET: 'b', S3_REGION: undefined }, env, f) };
    };
    const good = provider({ open: 403, versions: 'on', honoursIfMatch: true }), bad = provider({ open: 200, versions: 'off', honoursIfMatch: false }), shy = provider({ open: 401, versions: 'denied', honoursIfMatch: true });
    expect(await good.s3.examine!('probe/x')).toEqual({ encryptionAccepted: true, privateRead: true, versioning: 'on', conditionalDelete: true });
    expect(await bad.s3.examine!('probe/x')).toEqual({ encryptionAccepted: true, privateRead: false, versioning: 'off', conditionalDelete: false });
    expect(await shy.s3.examine!('probe/x')).toMatchObject({ privateRead: true, versioning: null });
    expect([good.kept.size, bad.kept.size, shy.kept.size]).toEqual([0, 0, 0]);
  });
});
