#!/usr/bin/env node
// Container smoke test: checks the production image running under deploy/compose.staging.yml +
// deploy/compose.smoke.yml (mock IdP) from the outside, the way a load balancer and a browser would.
// Env: INVITE_TOKEN (from `cli.mjs bootstrap-admin`), EXPECT_BUILD (image GIT_SHA).
const API = process.env.API_URL || 'http://127.0.0.1:4000';
const OPS = process.env.OPS_URL || 'http://127.0.0.1:3000';
const EN = process.env.ENERGY_URL || 'http://127.0.0.1:5174';
const IDP = process.env.IDP_URL || 'http://127.0.0.1:4210';
// Set only by the Transition-enabled job (deploy/compose.smoke-transition.yml); otherwise Transition must be OFF.
const TR = process.env.TRANSITION_URL || '';
let failures = 0;
const check = (ok, msg) => { console.log(`${ok ? '✓' : '✗'} ${msg}`); if (!ok) failures++; };
const json = async (r) => { try { return await r.json(); } catch { return {}; } };
// The bootstrapped administrator signs in with the invited, verified e-mail (Core checks it at acceptance: C.3 INV-02).
const ADMIN_EMAIL = 'container.admin@example.invalid';
const idToken = async (sub, amr, email = ADMIN_EMAIL) => (await (await fetch(`${IDP}/test/token`, { method: 'POST', body: JSON.stringify({ sub, amr, email }) })).json()).id_token;
const authed = (t) => ({ authorization: `Bearer ${t}` });
const session = async (sub, email) => (await json(await fetch(`${API}/v1/auth/session`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ idToken: await idToken(sub, ['pwd', 'mfa'], email) }) }))).accessToken;

try {
  let ready = {};
  for (let i = 0; i < 60 && ready.status !== 'ready'; i++) {
    try { ready = await json(await fetch(`${API}/readyz`)); } catch { /* starting */ }
    if (ready.status !== 'ready') await new Promise((res) => setTimeout(res, 2000));
  }
  check(ready.status === 'ready' && /^\d{4}_/.test(ready.schema ?? ''), `API ready on migrated schema ${ready.schema}`);
  if (process.env.EXPECT_BUILD) check(ready.build === process.env.EXPECT_BUILD, `build id ${ready.build} matches the image`);
  const meta = await json(await fetch(`${API}/v1/meta`));
  check(meta.profile === 'staging' && meta.authMode === 'oidc', `staging profile with OIDC (${meta.profile}/${meta.authMode})`);
  check((await fetch(`${API}/v1/auth/dev-login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"email":"admin@example.invalid"}' })).status >= 400, 'dev sign-in refused');
  check(((await json(await fetch(`${API}/v1/sites`))).data ?? [1]).length === 0, 'no synthetic data');

  const tok = await idToken('idp|container-admin', ['pwd', 'mfa']);
  const acc = await fetch(`${API}/v1/invitations/accept`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${tok}` }, body: JSON.stringify({ token: process.env.INVITE_TOKEN, displayName: 'Container Admin' }) });
  check(acc.status === 201, `bootstrap invitation accepted (${acc.status})`);
  // Browser path: sign in through the Operations server; the refresh token stays in the cookie.
  const s = await fetch(`${OPS}/bff/session`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1' }, body: JSON.stringify({ idToken: tok }) });
  const sj = await json(s); const cookie = (s.headers.get('set-cookie') ?? '').split(';')[0];
  check(s.ok && sj.accessToken && !sj.refreshToken && cookie.startsWith('__Host-tropos_rt='), 'web sign-in via Operations sets a __Host- HttpOnly cookie');
  const r = await fetch(`${OPS}/bff/refresh`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-tropos-csrf': '1', cookie }, body: '{}' });
  const at = (await json(r)).accessToken;
  check(r.ok && !!at, 'cookie refresh works through the proxy');
  const overview = await fetch(`${OPS}/api/v1/platform/overview`, { headers: { authorization: `Bearer ${at}` } });
  const ov = await json(overview);
  check(overview.ok && Array.isArray(ov.tenants), 'platform console reachable through the Operations proxy');
  // The worker container runs the engine: its monitor job must complete within ~90 s.
  let worker = null;
  for (let i = 0; i < 30 && !worker?.ok; i++) {
    const h = await json(await fetch(`${API}/v1/system/health`, { headers: { authorization: `Bearer ${at}` } }));
    worker = (h.checks ?? []).find((c) => c.name === 'worker');
    if (!worker?.ok) await new Promise((res) => setTimeout(res, 3000));
  }
  check(!!worker?.ok, `separate worker is alive (${worker?.detail ?? 'no check'})`);

  const ops = await fetch(`${OPS}/`);
  check(ops.ok && /script-src 'self';/.test(ops.headers.get('content-security-policy') ?? ''), 'Operations served with strict CSP');
  check((await fetch(`${OPS}/prototype/`)).status === 404, 'Operations prototypes hidden in staging');
  const en = await fetch(`${EN}/`);
  check(en.ok && /frame-ancestors 'none'/.test(en.headers.get('content-security-policy') ?? '') && en.headers.get('x-frame-options') === 'DENY', 'Energy served with strict CSP and frame denial');
  check((await json(await fetch(`${EN}/healthz`))).profile === 'staging', 'Energy reports the staging profile');

  if (!TR) {
    // Default commercial staging: Tropos Transition is not authorised, so its routes are disabled.
    const off = await fetch(`${API}/v1/transition/me`, { headers: authed(at) });
    check(off.status === 503 && (await json(off)).error?.code === 'capability_disabled', `Transition is off by default (${off.status})`);
  } else {
    // C.5.3: Transition explicitly enabled. A platform administrator onboards a FICTIONAL demonstration jurisdiction
    // through the API and grants a viewer role to an institutional account created through the normal invitation flow.
    check((await json(await fetch(`${TR}/healthz`))).profile === 'staging', 'Transition web app reports the staging profile');
    const page = await fetch(`${TR}/`);
    check(page.ok && /frame-ancestors 'none'/.test(page.headers.get('content-security-policy') ?? ''), 'Transition served with strict CSP');
    const me = await json(await fetch(`${API}/v1/transition/me`, { headers: authed(at) }));
    check(me.platformAdmin === true && me.jurisdictions?.length === 0, 'platform administrator: onboarding only, no jurisdiction data');
    const INST = 'institution.viewer@example.invalid';
    const org = await json(await fetch(`${API}/v1/tenants`, { method: 'POST', headers: { ...authed(at), 'content-type': 'application/json' },
      body: JSON.stringify({ id: 'ten_smoke_institution', name: 'Smoke institution (synthetic)', kind: 'government', territory: 'GD', planId: 'gov_reporting', products: ['operations'], adminEmail: INST }) }));
    const instAcc = await fetch(`${API}/v1/invitations/accept`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${await idToken('idp|smoke-institution', ['pwd', 'mfa'], INST)}` },
      body: JSON.stringify({ token: org.adminInvitation?.token, displayName: 'Institution viewer (synthetic)' }) });
    check(instAcc.status === 201, `institutional account created through the invitation flow (${instAcc.status})`);
    const adm = async (path, body) => fetch(`${API}/v1/transition/admin${path}`, { method: 'POST', headers: { ...authed(at), 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const steps = [
      await adm('/jurisdictions', { code: 'XS', name: 'Smoke island (fictional demonstration)', demonstration: true }),
      await adm('/jurisdictions/XS/agencies', { id: 'tag_xs_ministry', name: 'Smoke island ministry (fictional)', kind: 'ministry' }),
      await adm('/jurisdictions/XS/systems', { id: 'XS-MAIN', name: 'Smoke island grid (fictional)', boundaryNote: 'Fictional boundary for the container smoke test' }),
      await adm('/jurisdictions/XS/members', { email: INST, agencyId: 'tag_xs_ministry', role: 'viewer' }),
    ];
    check(steps.every((r) => r.status === 201), `onboarding through the API (${steps.map((r) => r.status).join(', ')})`);
    const it = await session('idp|smoke-institution', INST);
    const itMe = await json(await fetch(`${TR}/api/v1/transition/me`, { headers: authed(it) }));
    check(itMe.jurisdictions?.map((j) => j.code).join() === 'XS' && itMe.jurisdictions[0].roles.join() === 'viewer', 'institutional user reaches Transition through the web app (viewer of XS only)');
    check((await fetch(`${TR}/api/v1/transition/jurisdictions/XS/dashboard`, { headers: authed(it) })).ok, 'authorised institutional user reads the XS dashboard');
    check((await fetch(`${API}/v1/transition/admin/jurisdictions`, { headers: authed(it) })).status === 403, 'institutional user cannot use onboarding');
    check((await fetch(`${API}/v1/transition/jurisdictions/XS/dashboard`, { headers: authed(at) })).status === 404, 'platform administrator cannot read jurisdiction data');
    check((await fetch(`${API}/v1/platform/overview`, { headers: authed(it) })).status === 403, 'institutional user has no platform or commercial access');
    check((await fetch(`${TR}/api/v1/transition/me`)).status === 401, 'unauthenticated Transition request refused through the web app');
  }
} catch (e) { console.error(e); failures++; }
console.log(failures ? `\n${failures} check(s) failed` : '\ncontainer smoke: all checks passed');
process.exit(failures ? 1 : 0);
