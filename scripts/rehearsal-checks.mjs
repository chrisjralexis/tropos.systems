#!/usr/bin/env node
// C.9.1.11: deployment rehearsal checks beyond the container smoke, run against a running staging-shaped stack (the local
// rehearsal, or a real staging deployment with a test organisation). Synthetic data only; nothing external is contacted
// except the services under test. Needs an access token for a platform administrator (TOKEN) — in the rehearsal it comes
// from the mock IdP through the Operations sign-in, exactly as container-smoke.mjs does.
//   API=http://127.0.0.1:4000 OPS=http://127.0.0.1:3000 IDP=http://127.0.0.1:4210 node scripts/rehearsal-checks.mjs
// Checks:
//   • customer onboarding under ENFORCED entitlements (no subscription ⇒ refused; with one ⇒ allowed);
//   • a clean upload is scanned by the real ClamAV and becomes downloadable;
//   • the EICAR anti-malware test file is rejected (422), never downloadable, and a security event is recorded;
//   • tenant isolation: another organisation's administrator cannot see the site or its documents.
import { randomUUID } from 'node:crypto';

const API = process.env.API ?? 'http://127.0.0.1:4000';
const OPS = process.env.OPS ?? 'http://127.0.0.1:3000';
const IDP = process.env.IDP ?? 'http://127.0.0.1:4210';
let failed = 0;
const check = (ok, name) => { console.log(`${ok ? '✓' : '✗'} ${name}`); if (!ok) failed++; };
const j = async (r) => { try { return await r.json(); } catch { return {}; } };

async function adminToken() {
  if (process.env.TOKEN) return process.env.TOKEN;
  const idt = (await j(await fetch(`${IDP}/test/token`, { method: 'POST', body: JSON.stringify({ sub: 'idp|container-admin', amr: ['pwd', 'mfa'], email: 'container.admin@example.invalid' }) }))).id_token;
  const s = await fetch(`${OPS}/bff/session`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1' }, body: JSON.stringify({ idToken: idt }) });
  return (await j(s)).accessToken;
}
const tok = await adminToken();
if (!tok) { console.error('no administrator token (run container-smoke.mjs first, or set TOKEN)'); process.exit(2); }
const call = (method, path, body, t = tok, headers = {}) => fetch(`${API}${path}`, { method, headers: { authorization: `Bearer ${t}`, ...(body && typeof body !== 'string' && !(body instanceof Uint8Array) ? { 'content-type': 'application/json' } : {}), ...headers }, body: body && typeof body !== 'string' && !(body instanceof Uint8Array) ? JSON.stringify(body) : body });

const sfx = randomUUID().replaceAll('-', '').slice(0, 8);
const T = `ten_rehearsal_${sfx}`, SITE = `esite_rehearsal_${sfx}`;
/** Accept an invitation (if given) with an IdP identity, then sign in through the Operations server like a browser. */
async function person(email, invitation) {
  const idt = (await j(await fetch(`${IDP}/test/token`, { method: 'POST', body: JSON.stringify({ sub: `idp|${email}`, amr: ['pwd', 'mfa'], email }) }))).id_token;
  if (invitation) {
    const a = await fetch(`${API}/v1/invitations/accept`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${idt}` }, body: JSON.stringify({ token: invitation, displayName: `SYNTHETIC ${email.split('@')[0]}` }) });
    check(a.status === 201, `${email.split('@')[0]} accepted the invitation through the IdP (${a.status}${a.status === 201 ? '' : ` ${(await a.text()).slice(0, 160)}`})`);
  }
  return (await j(await fetch(`${OPS}/bff/session`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1' }, body: JSON.stringify({ idToken: idt }) }))).accessToken;
}
const ADMIN = `rehearsal.admin.${sfx}@example.invalid`, MGR = `rehearsal.manager.${sfx}@example.invalid`;
const org = await call('POST', '/v1/tenants', { id: T, name: `SYNTHETIC rehearsal customer ${sfx}`, kind: 'energy_client', territory: 'GD', planId: 'energy_per_site', products: ['energy'], adminEmail: ADMIN });
check(org.status === 201, `organisation created by the platform administrator (${org.status})`);
const siteBody = { tenantId: T, portfolio: 'Rehearsal', id: SITE, name: 'SYNTHETIC rehearsal rooftop', segment: 'commercial', parish: 'St. George', lat: 12.05, lng: -61.75, dcKwp: 10 };
check((await call('POST', '/v1/energy/sites', siteBody)).status === 403, 'the platform administrator cannot write customer energy data (no support grant)');
const adminTok = await person(ADMIN, (await j(org)).adminInvitation?.token);
const inv = await call('POST', '/v1/invitations', { tenantId: T, email: MGR, role: 'energy_manager' }, adminTok);
check(inv.status === 201, `customer administrator invited an energy manager (${inv.status})`);
const invTok = (await j(inv)).token;
// Entitlements are ENFORCED: a person cannot take a seat in an organisation with no active subscription.
const idtM = (await j(await fetch(`${IDP}/test/token`, { method: 'POST', body: JSON.stringify({ sub: `idp|${MGR}`, amr: ['pwd', 'mfa'], email: MGR }) }))).id_token;
const early = await fetch(`${API}/v1/invitations/accept`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${idtM}` }, body: JSON.stringify({ token: invTok, displayName: 'SYNTHETIC early' }) });
const earlyMsg = (await j(early)).error?.message ?? '';
check(early.status === 409 && /no active subscription/.test(earlyMsg), `entitlements enforced: no subscription ⇒ new seat refused (${early.status})`);
const sub = await call('POST', '/v1/platform/subscriptions', { tenantId: T, planId: 'energy_per_site', bundle: [], billingPeriod: 'annual', limits: { site: 1, asset: 2, user: 3 }, reason: 'SYNTHETIC deployment rehearsal' });
check(sub.status === 201, `subscription recorded (${sub.status})`);
const mgr = await person(MGR, invTok);
const site = await call('POST', '/v1/energy/sites', siteBody, mgr);
check(site.status === 201, `site created by the energy manager under the subscription (${site.status})`);

const upload = (name, type, bytes) => call('POST', `/v1/documents/upload?ownerType=energy_site&ownerId=${SITE}&kind=commissioning_report`, bytes, mgr, { 'content-type': type, 'x-filename': name });
const clean = await upload('commissioning.pdf', 'application/pdf', new TextEncoder().encode('%PDF-1.4\n% SYNTHETIC rehearsal document\n%%EOF\n'));
const cj = await j(clean);
check(clean.status === 201 && cj.state === 'stored' && cj.scanStatus === 'clean', `clean upload scanned by ClamAV and stored (${clean.status} ${cj.state}/${cj.scanStatus})`);
// C.9.4.8: an upload retried with the same Idempotency-Key returns the original document; nothing is stored twice.
{
  const body = new TextEncoder().encode('%PDF-1.4\n% SYNTHETIC idempotent rehearsal document\n%%EOF\n');
  const key = `rehearsal-${Date.now().toString(36)}`;
  const send = () => call('POST', `/v1/documents/upload?ownerType=energy_site&ownerId=${SITE}&kind=commissioning_report`, body, mgr, { 'content-type': 'application/pdf', 'x-filename': 'idempotent.pdf', 'idempotency-key': key });
  const a = await send(), aj = await j(a), b = await send(), bj = await j(b);
  check(a.status === 201 && b.status === 200 && aj.id && aj.id === bj.id && b.headers.get('idempotent-replayed') === 'true', `upload retried with the same Idempotency-Key returns the original document (${a.status}/${b.status})`);
}
if (cj.id) {
  const dl = await call('GET', `/v1/documents/${cj.id}/content`, undefined, mgr);
  check(dl.status === 200, `clean document downloadable (${dl.status})`);
}
// The standard EICAR anti-malware TEST string (harmless by design), assembled at run time so no scanner quarantines this file.
const eicar = ['X5O!P%@AP[4\\PZX54(P^)7CC)7}$', 'EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'].join('');
const bad = await upload('readings.csv', 'text/csv', new TextEncoder().encode(eicar));
check(bad.status === 422, `EICAR test file rejected as malware (${bad.status})`);
const list = await j(await call('GET', `/v1/documents?ownerType=energy_site&ownerId=${SITE}`, undefined, mgr));
const rows = list.data ?? [];
check(!rows.some((d) => d.filename === 'readings.csv' && d.state === 'stored'), 'the rejected file is not available as a stored document');
const ev = await j(await call('GET', '/v1/platform/security-events'));
check((ev.data ?? []).some((e) => e.kind === 'upload.quarantined'), 'a security event records the quarantined upload');

// Tenant isolation: the other organisation's administrator (accepting its own invitation) sees nothing of this site.
const other = await call('POST', '/v1/tenants', { id: `${T}_other`, name: `SYNTHETIC other customer ${sfx}`, kind: 'energy_client', territory: 'GD', planId: 'energy_per_site', products: ['energy'], adminEmail: `rehearsal.other.${sfx}@example.invalid` });
check(other.status === 201, 'a second organisation created');
const oadmin = await person(`rehearsal.other.${sfx}@example.invalid`, (await j(other)).adminInvitation?.token);
// Probe as a person who CAN read energy data in their own organisation, so a 404 proves tenant isolation rather than
// a missing role.
check((await call('POST', '/v1/platform/subscriptions', { tenantId: `${T}_other`, planId: 'energy_per_site', bundle: [], billingPeriod: 'annual', limits: { site: 1, asset: 2, user: 3 }, reason: 'SYNTHETIC deployment rehearsal' })).status === 201, 'other organisation: subscription recorded');
const OMGR = `rehearsal.othermgr.${sfx}@example.invalid`;
const oinv = await call('POST', '/v1/invitations', { tenantId: `${T}_other`, email: OMGR, role: 'energy_manager' }, oadmin);
const otok = await person(OMGR, (await j(oinv)).token);
check((await call('GET', '/v1/energy/sites', undefined, otok)).status === 200, 'other organisation: its energy manager can read its own sites (200)');
const probe = await call('GET', `/v1/energy/sites/${SITE}`, undefined, otok);
check(probe.status === 404, `other organisation: the site is not found (${probe.status})`);
check((await call('GET', `/v1/documents?ownerType=energy_site&ownerId=${SITE}`, undefined, otok)).status === 404, 'other organisation: the documents are not found (404)');
if (cj.id) check((await call('GET', `/v1/documents/${cj.id}/content`, undefined, otok)).status === 404, 'other organisation: the file cannot be downloaded (404)');

console.log(failed ? `\nrehearsal checks: ${failed} failed` : '\nrehearsal checks: all passed');
process.exit(failed ? 1 : 0);
