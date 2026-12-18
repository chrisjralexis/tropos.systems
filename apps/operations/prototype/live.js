// Tropos Operations — live sandbox console. Plain ES module (no build), same-origin /api proxy.
const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '—').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const money = (m) => (m ? `EC$ ${(m.amountMinor / 100).toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '—');
const key = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
let token = null;
try { token = sessionStorage.getItem('tropos.ops.token'); } catch { /* storage unavailable */ }

const ACCOUNTS = [
  ['operator@example.invalid', 'REAP Charge operator', 'Chargers, commands, sessions, audit'],
  ['operator.green@example.invalid', 'Green Power operator', 'Another CPO — tenant isolation'],
  ['fleet.manager@example.invalid', 'GoG fleet manager', 'Fleet vehicles & telemetry freshness'],
  ['ministry@example.invalid', 'Ministry analyst', 'Aggregated national report only'],
  ['host@example.invalid', 'Coral Cove site owner', 'Host-site revenue'],
  ['admin@example.invalid', 'Tropos platform admin', 'System health, tenants'],
];

async function api(method, path, body) {
  const r = await fetch(`/api${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error(`${j?.error?.message ?? r.status}${j?.error?.correlationId ? ` (ref ${j.error.correlationId.slice(0, 8)})` : ''}`);
  return j;
}
function msg(text, err = false) { const m = $('#msg'); m.textContent = text; m.className = err ? 'err' : ''; }

const VIEWS = {
  chargers: { label: 'Chargers', perm: 'chargers.read', async render(v) {
    const { data } = await api('GET', '/v1/chargers');
    v.innerHTML = `<div class="card scroll"><h2>Chargers (${data.length})</h2><table><thead><tr><th>Charger</th><th>Site</th><th>Connectors</th><th>Heartbeat</th><th>Commands</th></tr></thead><tbody>${data.map((c) => `
      <tr><td class="mono">${esc(c.ocppId)}</td><td>${esc(c.siteName)}</td>
      <td>${c.connectors.map((k) => `<span class="pill ${k.status === 'available' ? 'ok' : k.status === 'inuse' ? 'neutral' : k.status === 'planned' ? 'neutral' : 'bad'}">${k.connectorNo} ${esc(k.standard)} ${esc(k.status)}</span>`).join(' ')}</td>
      <td><span class="pill ${c.freshness === 'live' ? 'ok' : c.freshness === 'stale' ? 'warn' : 'neutral'}">${esc(c.freshness)}</span><div class="small muted">${esc(c.lastSeenAt?.slice(0, 16).replace('T', ' '))}</div></td>
      <td><button data-cmd="soft_reset" data-id="${esc(c.id)}">Soft reset</button> <button data-cmd="hard_reset" data-id="${esc(c.id)}">Hard reset</button></td></tr>`).join('')}</tbody></table>
      <p class="small muted">Commands go through the simulated OCPP adapter. A command is only “completed” once the charger confirms; offline chargers time out.</p></div>`;
    v.querySelectorAll('button[data-cmd]').forEach((b) => b.addEventListener('click', async () => {
      if (b.dataset.cmd === 'hard_reset' && !confirm('Hard reset this charger? Any session on it will be interrupted.')) return;
      b.disabled = true;
      try { const r = await api('POST', `/v1/chargers/${b.dataset.id}/commands`, { command: b.dataset.cmd, idempotencyKey: key('cmd') }); msg(`${b.dataset.cmd} → ${r.state}: ${r.detail}`, r.state !== 'completed'); await VIEWS.chargers.render(v); }
      catch (e) { msg(e.message, true); b.disabled = false; }
    }));
  } },
  sessions: { label: 'Sessions', perm: 'sessions.read', async render(v) {
    const { data } = await api('GET', '/v1/sessions?scope=tenant&limit=100');
    v.innerHTML = `<div class="card scroll"><h2>Recent sessions</h2><table><thead><tr><th>Session</th><th>Site</th><th>State</th><th class="num">kWh</th><th class="num">Gross</th><th>Ended</th></tr></thead><tbody>${data.map((s) => `<tr><td class="small mono">${esc(s.id)}</td><td>${esc(s.siteName)}</td><td>${esc(s.state)}</td><td class="num">${s.energyKwh == null ? '—' : s.energyKwh.toFixed(1)}</td><td class="num">${money(s.gross)}</td><td class="small">${esc(s.endedAt?.slice(0, 16).replace('T', ' '))}</td></tr>`).join('')}</tbody></table></div>`;
  } },
  revenue: { label: 'Revenue', perm: 'reports.tenant', async render(v) {
    const r = await api('GET', '/v1/reports/operator');
    v.innerHTML = `<div class="card scroll"><h2>Revenue by site · last 60 days</h2><table><thead><tr><th>Site</th><th class="num">Sessions</th><th class="num">kWh</th><th class="num">Net</th><th class="num">VAT</th><th class="num">Gross</th><th class="num">Utilisation</th></tr></thead><tbody>${r.sites.map((s) => `<tr><td>${esc(s.name)}</td><td class="num">${s.sessions}</td><td class="num">${s.energyKwh}</td><td class="num">${money(s.net)}</td><td class="num">${money(s.tax)}</td><td class="num">${money(s.gross)}</td><td class="num">${s.utilisation == null ? '—' : (s.utilisation * 100).toFixed(1) + '%'}</td></tr>`).join('')}</tbody></table><p class="small muted">${esc(r.methodology)}</p></div>`;
  } },
  fleet: { label: 'Fleet', perm: 'vehicles.read', async render(v) {
    const { data } = await api('GET', '/v1/vehicles?scope=tenant');
    v.innerHTML = `<div class="card scroll"><h2>Fleet vehicles (${data.length})</h2><table><thead><tr><th>Vehicle</th><th>Plate</th><th>Inlet</th><th class="num">SoC</th><th>Telemetry</th></tr></thead><tbody>${data.map((x) => `<tr><td>${esc(x.make)} ${esc(x.model)}</td><td class="mono">${esc(x.plate)}</td><td>${esc(x.inlet)}</td><td class="num">${x.soc.value == null ? '—' : x.soc.value + '%'}</td><td><span class="pill ${x.telematics.linked ? 'warn' : 'neutral'}">${x.telematics.linked ? 'simulated feed' : 'no integration'}</span></td></tr>`).join('')}</tbody></table><p class="small muted">State of charge is shown only with an active consent and a telemetry reading; otherwise “—”.</p></div>`;
  } },
  national: { label: 'National report', perm: 'reports.aggregate', async render(v) {
    const r = await api('GET', '/v1/reports/national');
    v.innerHTML = `<div class="tiles">${[['Live sites', r.infrastructure.liveSites], ['Connectors', r.infrastructure.connectors], ['Sessions', r.utilisation.sessions], ['Energy', `${Math.round(r.utilisation.energyKwh).toLocaleString('en-GB')} kWh`], ['Avoided CO₂ (est.)', `${(r.emissions.avoidedKgCo2 / 1000).toFixed(1)} t`]].map(([k, val]) => `<div class="card tile"><div class="k">${k}</div><div class="v">${esc(val)}</div></div>`).join('')}</div>
      <div class="card scroll"><h2>By parish</h2><table><thead><tr><th>Parish</th><th class="num">Sessions</th><th class="num">kWh</th></tr></thead><tbody>${r.byParish.map((p) => `<tr><td>${esc(p.parish)}</td><td class="num">${p.suppressed ? '<span class="pill neutral">suppressed &lt;5</span>' : p.sessions}</td><td class="num">${p.suppressed ? '—' : p.energyKwh}</td></tr>`).join('')}</tbody></table>
      <p class="small muted">${esc(r.disclosure.scope)}. No personal data. Emission factor ${esc(r.emissions.emissionFactorId)} (${esc(r.emissions.factorStatus)}).</p></div>`;
  } },
  audit: { label: 'Audit log', perm: 'audit.read', async render(v) {
    const { data } = await api('GET', '/v1/audit-events');
    v.innerHTML = `<div class="card scroll"><h2>Audit log</h2><table><thead><tr><th>Time (UTC)</th><th>Category</th><th>Action</th><th>Target</th><th>Correlation</th></tr></thead><tbody>${data.map((e) => `<tr><td class="small">${esc(e.occurred_at?.slice(0, 19).replace('T', ' '))}</td><td><span class="pill neutral">${esc(e.category)}</span></td><td>${esc(e.action)}</td><td class="small">${esc(e.target_type)} ${esc(e.target_id)}</td><td class="small mono">${esc(e.correlation_id?.slice(0, 8))}</td></tr>`).join('')}</tbody></table></div>`;
  } },
  health: { label: 'System health', perm: 'tenants.manage', async render(v) {
    const h = await api('GET', '/v1/system/health');
    v.innerHTML = `<div class="tiles">${[['Database', h.database], ['Chargers online', `${h.chargers.online}/${h.chargers.total}`], ['Latest energy interval', h.energyLatestInterval?.slice(0, 16).replace('T', ' ')], ['Simulation', h.simulation ? 'ON' : 'off']].map(([k, val]) => `<div class="card tile"><div class="k">${k}</div><div class="v" style="font-size:18px">${esc(val)}</div></div>`).join('')}</div>
      <div class="card scroll"><h2>Integrations</h2><table><thead><tr><th>Adapter</th><th>Status</th><th class="num">Connections</th></tr></thead><tbody>${h.integrations.map((i) => `<tr><td class="mono">${esc(i.adapter)}</td><td>${esc(i.status)}</td><td class="num">${i.count}</td></tr>`).join('')}</tbody></table></div>`;
  } },
};

async function boot() {
  $('#accounts').innerHTML = ACCOUNTS.map(([e, l, n]) => `<button data-email="${e}"><strong>${l}</strong><br><span class="small muted">${n}</span></button>`).join('');
  $('#accounts').querySelectorAll('button').forEach((b) => b.addEventListener('click', async () => {
    try { token = (await api('POST', '/v1/auth/dev-login', { email: b.dataset.email })).token; try { sessionStorage.setItem('tropos.ops.token', token); } catch { /* ignore */ } await start(); }
    catch (e) { msg(e.message, true); $('#app').hidden = false; }
  }));
  if (token) await start().catch(() => { token = null; });
}

async function start() {
  const me = await api('GET', '/v1/me');
  $('#who').innerHTML = `${esc(me.user.displayName)} · ${esc([...new Set(me.memberships.map((m) => m.role))].join(', '))} <button id="out" style="min-height:26px;margin-left:8px">Sign out</button>`;
  $('#out').addEventListener('click', () => { token = null; try { sessionStorage.removeItem('tropos.ops.token'); } catch { /* ignore */ } location.reload(); });
  $('#login').hidden = true; $('#app').hidden = false;
  const avail = Object.entries(VIEWS).filter(([, v]) => me.permissions.includes(v.perm));
  if (!avail.length) { $('#view').innerHTML = '<div class="card">This role has no Operations views yet.</div>'; return; }
  $('#tabs').innerHTML = avail.map(([k, v]) => `<button role="tab" data-v="${k}">${v.label}</button>`).join('');
  const show = async (k) => {
    $('#tabs').querySelectorAll('button').forEach((b) => b.setAttribute('aria-selected', String(b.dataset.v === k)));
    msg(''); $('#view').innerHTML = '<p class="muted">Loading…</p>';
    try { await VIEWS[k].render($('#view')); } catch (e) { $('#view').innerHTML = ''; msg(e.message, true); }
  };
  $('#tabs').querySelectorAll('button').forEach((b) => b.addEventListener('click', () => show(b.dataset.v)));
  await show(avail[0][0]);
}
boot();
