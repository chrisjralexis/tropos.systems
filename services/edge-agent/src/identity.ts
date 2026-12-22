// Machine identity (ADR-0010 §4): an Ed25519 key pair generated ON the gateway. The private key never leaves the data
// directory (file mode 0600); only the public key is sent at enrolment. Employee credentials are never used here.
import { generateKeyPairSync, createPrivateKey, createPublicKey, sign, type KeyObject } from 'node:crypto';
import { existsSync, closeSync, fsyncSync, mkdirSync, openSync, readFileSync, renameSync, writeFileSync, chmodSync } from 'node:fs';
import path from 'node:path';
import { keyFingerprint } from '@tropos/edge-protocol';

export type Identity = { privateKey: KeyObject; publicKeyB64: string; fingerprint: string; gatewayId: string | null; api: string | null };
const FILE = 'identity.json';
/** Replace the file in one step: a power cut during a write must not destroy the only copy (the private key; the damage list). */
export function replaceJsonFile(f: string, value: unknown) {
  const tmp = `${f}.tmp`;
  writeFileSync(tmp, JSON.stringify(value, null, 2), { mode: 0o600 });
  const fd = openSync(tmp, 'r+'); try { fsyncSync(fd); } finally { closeSync(fd); }
  renameSync(tmp, f);
}

export function loadOrCreateIdentity(dir: string): Identity {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const f = path.join(dir, FILE);
  if (!existsSync(f)) {
    const { privateKey } = generateKeyPairSync('ed25519');
    replaceJsonFile(f, { privateKeyPem: privateKey.export({ type: 'pkcs8', format: 'pem' }), gatewayId: null, api: null });
  }
  chmodSync(f, 0o600);
  const j = JSON.parse(readFileSync(f, 'utf8')) as { privateKeyPem: string; gatewayId: string | null; api: string | null };
  const privateKey = createPrivateKey(j.privateKeyPem);
  const der = createPublicKey(privateKey).export({ type: 'spki', format: 'der' });
  return { privateKey, publicKeyB64: der.toString('base64'), fingerprint: keyFingerprint(der), gatewayId: j.gatewayId, api: j.api };
}
export function saveEnrolment(dir: string, gatewayId: string, api: string) {
  const f = path.join(dir, FILE);
  const j = JSON.parse(readFileSync(f, 'utf8'));
  replaceJsonFile(f, { ...j, gatewayId, api });
}
export const signBytes = (id: Identity, data: string) => sign(null, Buffer.from(data), id.privateKey).toString('base64');
