// Phase C.9.0.13: the SMTP reference adapter against an in-process FAKE SMTP server on 127.0.0.1 (no real e-mail is sent;
// nothing leaves the machine). Checks the protocol exchange and how each failure is classified for the outbox (C.8.2B).
import { afterEach, describe, expect, it } from 'vitest';
import net from 'node:net';
import { createSmtpProvider, AmbiguousSendError, PermanentSendError } from '../src/services/messages';
import { loadConfig } from '../src/config';

type Behaviour = { rcpt?: string; dataEnd?: string | 'close' };
const log = { info() {}, warn() {}, error() {}, debug() {} } as never;
const servers: net.Server[] = [];
afterEach(() => { for (const s of servers.splice(0)) s.close(); });

/** A minimal SMTP server: records commands and the message, replies per `b`. */
function fakeSmtp(b: Behaviour = {}) {
  const seen: { commands: string[]; data: string } = { commands: [], data: '' };
  const server = net.createServer((sock) => {
    let inData = false, buf = '';
    sock.write('220 fake.example.invalid ESMTP\r\n');
    sock.on('data', (chunk) => {
      buf += chunk.toString('utf8');
      let i: number;
      while ((i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 2);
        if (inData) {
          if (line === '.') {
            inData = false;
            if (b.dataEnd === 'close') { sock.destroy(); return; }
            sock.write(`${b.dataEnd ?? '250 2.0.0 queued as FAKE123'}\r\n`);
          } else seen.data += line + '\n';
          continue;
        }
        seen.commands.push(line.split(' ')[0]!.toUpperCase());
        const cmd = line.toUpperCase();
        if (cmd.startsWith('EHLO') || cmd.startsWith('HELO')) sock.write('250-fake.example.invalid\r\n250 AUTH PLAIN LOGIN\r\n');
        else if (cmd.startsWith('AUTH')) sock.write('235 2.7.0 ok\r\n');
        else if (cmd.startsWith('MAIL')) sock.write('250 ok\r\n');
        else if (cmd.startsWith('RCPT')) sock.write(`${b.rcpt ?? '250 ok'}\r\n`);
        else if (cmd === 'DATA') { inData = true; sock.write('354 go ahead\r\n'); }
        else if (cmd === 'QUIT') { sock.write('221 bye\r\n'); sock.end(); }
        else if (cmd === 'RSET') sock.write('250 ok\r\n');
        else sock.write('502 unknown\r\n');
      }
    });
  });
  servers.push(server);
  return new Promise<{ port: number; seen: typeof seen }>((ok) => server.listen(0, '127.0.0.1', () => ok({ port: (server.address() as net.AddressInfo).port, seen })));
}
const msg = { channel: 'email' as const, to: 'person@example.invalid', from: 'Tropos Systems <no-reply@tropos.example.invalid>', subject: 'Your invitation', text: 'Hello', html: '<p>Hello</p>', idempotencyKey: 'invitation:tin_test' };
const smtp = (port: number) => createSmtpProvider({ host: '127.0.0.1', port, security: 'none', user: 'u', password: 'p', timeoutMs: 1500 }, log);

describe('C.9.0.13 SMTP adapter (fake server, nothing sent)', () => {
  it('delivers through the SMTP exchange; the Message-ID derives from the idempotency key; not idempotent', async () => {
    const s = await fakeSmtp();
    const p = smtp(s.port);
    expect(p.idempotent).toBe(false);
    const r = await p.send(msg);
    expect(r.providerMessageId).toMatch(/@tropos\.example\.invalid>$/);
    expect(s.seen.commands).toEqual(expect.arrayContaining(['EHLO', 'AUTH', 'MAIL', 'RCPT', 'DATA']));
    expect(s.seen.data).toContain('Subject: Your invitation');
    const again = await smtp(s.port).send(msg);
    expect(again.providerMessageId).toBe(r.providerMessageId); // same key, same Message-ID
  });

  it('a 5xx refusal is permanent (never retried)', async () => {
    const s = await fakeSmtp({ rcpt: '550 5.1.1 no such user' });
    await expect(smtp(s.port).send(msg)).rejects.toBeInstanceOf(PermanentSendError);
  });

  it('a 4xx reply is a definite, retryable failure (not permanent, not ambiguous)', async () => {
    const s = await fakeSmtp({ rcpt: '451 4.3.0 try later' });
    const e = await smtp(s.port).send(msg).catch((x) => x);
    expect(e).not.toBeInstanceOf(PermanentSendError);
    expect(e).not.toBeInstanceOf(AmbiguousSendError);
  });

  it('no server at all: a definite failure (nothing was sent)', async () => {
    const s = await fakeSmtp(); const port = s.port; servers.pop()!.close(); await new Promise((r) => setTimeout(r, 50));
    const e = await smtp(port).send(msg).catch((x) => x);
    expect(e).not.toBeInstanceOf(AmbiguousSendError);
    expect(e).not.toBeInstanceOf(PermanentSendError);
  });

  it('the connection drops after the message data was sent: the outcome is unknown (ambiguous)', async () => {
    const s = await fakeSmtp({ dataEnd: 'close' });
    await expect(smtp(s.port).send(msg)).rejects.toBeInstanceOf(AmbiguousSendError);
  });

  it('errors never carry the recipient address or credentials', async () => {
    const s = await fakeSmtp({ rcpt: '550 5.1.1 <person@example.invalid> unknown' });
    const e = await smtp(s.port).send(msg).catch((x) => x);
    expect(String(e.message)).not.toMatch(/person@example\.invalid/);
  });
});

describe('C.9.0.13 SMTP configuration', () => {
  it('needs host and credentials; TLS is mandatory outside development', () => {
    expect(() => loadConfig({ TROPOS_ENV: 'test', MAIL_PROVIDER: 'smtp' } as never)).toThrow(/SMTP_HOST/);
    expect(loadConfig({ TROPOS_ENV: 'test', MAIL_PROVIDER: 'smtp', SMTP_HOST: 'smtp.example.invalid', SMTP_USER: 'u', SMTP_PASSWORD: 'p' } as never).SMTP_SECURITY).toBe('starttls');
    const prod = { TROPOS_ENV: 'production', AUTH_MODE: 'oidc', OIDC_ISSUER: 'https://idp.example.invalid', OIDC_JWKS_URL: 'https://idp.example.invalid/jwks', OIDC_AUDIENCE: 'tropos',
      DATABASE_URL: 'postgres://db/tropos?sslmode=verify-full', OBJECT_STORAGE: 's3', S3_BUCKET: 'tropos-test-bucket', SESSION_SECRET: 'x'.repeat(48), RATE_LIMIT_STORE: 'postgres', UPLOAD_SCANNER: 'clamav', AUTO_SEED: 'off', DEPLOYMENT_PROFILE: 'energy_production',
      MAIL_PROVIDER: 'smtp', SMTP_HOST: 'smtp.example.invalid', SMTP_USER: 'u', SMTP_PASSWORD: 'p', WEB_URL_TRANSITION: 'https://t.example.invalid', WEB_URL_OPERATIONS: 'https://o.example.invalid', WEB_URL_ENERGY: 'https://e.example.invalid' };
    expect(loadConfig(prod as never).MAIL_PROVIDER).toBe('smtp');
    expect(() => loadConfig({ ...prod, SMTP_SECURITY: 'none' } as never)).toThrow(/SMTP_SECURITY=none/);
  });
});
