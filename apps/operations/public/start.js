// Each app runs on its own port. Locally: the port itself. On a Replit preview, ports map to the external
  // ports declared in .replit (5174→3001, 4000→3002, 8081→3003, 5176→4200, 5177→8000). scripts/tests/replit-ports.test.mjs keeps
  // this table and .replit in step.
  const replit = /replit\.(dev|app)|repl\.co/.test(location.hostname);
  const ports = replit ? { energy: 3001, api: 3002, driver: 3003, transition: 4200, field: 8000 } : { energy: 5174, api: 4000, driver: 8081, transition: 5176, field: 5177 };
  const base = (app) => `${location.protocol}//${location.hostname}:${ports[app]}`;
  for (const a of document.querySelectorAll('a[data-app]')) {
    const app = a.dataset.app;
    a.href = (app === 'energy' || app === 'driver' || app === 'transition' || app === 'field') && a.dataset.as ? `${base(app)}/?as=${encodeURIComponent(a.dataset.as)}${a.dataset.hash ?? ''}` : app === 'api' ? `/api${a.dataset.path}`
      : a.dataset.path ? base(app) + a.dataset.path : base(app) + '/'; // C.9.6: static pages of an app (e.g. Energy's sample reports)
  }
  const mark = (el, ok, text) => {
    if (!el) return;
    el.className = `pill ${ok ? 'up' : 'down'}`;
    el.textContent = text;
  };
  // When the answer below was obtained, and what it covers: a badge is only as good as its last check.
  let lastChecked = null;
  const clock = (d) => d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const checked = document.getElementById('checked');
  const refreshStatus = async () => {
    try {
      const r = await fetch('/demo/status', { cache: 'no-store', signal: AbortSignal.timeout(5000) });
      if (!r.ok) throw new Error('Status unavailable');
      const status = await r.json();
      for (const app of status.apps) {
        mark(document.getElementById(`health-${app.id}`), app.available, app.available ? 'ONLINE' : 'UNAVAILABLE');
        const badge = document.getElementById(`health-${app.id}`);
        if (badge) badge.title = `${app.name} ${app.version} · server reachability checked ${status.checkedAt}`;
      }
      const edge = document.getElementById('health-edge');
      if (edge) {
        const lab = status.edge;
        mark(edge, !!lab?.simulator, lab?.simulator ? (lab.uplink === 'offline' ? 'LAB · UPLINK OFFLINE' : 'LAB RUNNING') : 'LAB NOT RUNNING');
        edge.title = lab ? `Edge agent ${lab.version} · simulator ${lab.simulator ? 'reachable' : 'not reachable'} · uplink ${lab.uplink ?? 'unknown'}` : '';
      }
      lastChecked = new Date();
      checked.textContent = `The badges say whether each application answered at ${clock(lastChecked)}. They are checked every 15 seconds and say nothing about the data inside.`;
      const api = status.apps.find((app) => app.id === 'api');
      mark(document.getElementById('api'), api?.available, api?.available ? 'CORE API ONLINE' : 'CORE API UNAVAILABLE');
      document.getElementById('build-info').textContent = `Ecosystem ${status.version} · Commit ${status.commit ?? 'unavailable'}${status.dirty ? ' (uncommitted changes)' : ''} · ${status.apps.map((app) => `${app.name} ${app.version}`).join(' · ')}`;
    } catch {
      checked.textContent = `The applications could not be checked at ${clock(new Date())}, so their state is unknown.${lastChecked ? ` The last answer was at ${clock(lastChecked)}.` : ''}`;
      mark(document.getElementById('api'), false, 'STATUS UNAVAILABLE');
      for (const id of ['operations', 'energy', 'driver', 'transition', 'field', 'edge']) mark(document.getElementById(`health-${id}`), false, 'UNKNOWN');
      document.getElementById('build-info').textContent = 'Application status and build reference unavailable. Checks will retry automatically.';
    }
  };
  refreshStatus();
  setInterval(() => { if (!document.hidden) refreshStatus(); }, 15000);
  // A link to something inside a closed section opens it (also from another page or the address bar).
  const reveal = () => {
    const target = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
    if (!target) return;
    for (let e = target; e; e = e.parentElement) if (e.tagName === 'DETAILS') e.open = true;
    target.scrollIntoView();
  };
  addEventListener('hashchange', reveal);
  reveal();
