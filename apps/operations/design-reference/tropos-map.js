// <tropos-map> — Leaflet + OpenStreetMap map of Grenada with Tropos charger pins.
// Data comes from window.TROPOS_SITES (tropos-sites.js). Loads Leaflet itself so
// it never races the host's mount timing.
//
// Attributes
//   ids="a,b,c"   which site ids to show (empty/absent = all)
//   selected="id" highlight + open popup
//   route="id"    draw a driving route from the driver to that site
//   lat lng zoom  initial view
// Callbacks the host may define
//   window.__troposSelectSite(id)  pin or popup "Details" tapped
//   window.__troposDirections(id)  popup "Directions" tapped
//   window.__troposRoute(id, {km, mins, source, steps})  route resolved
(function () {
  const CSS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.css';
  const JS = 'https://unpkg.com/leaflet@1.9.4/dist/leaflet.js';
  let loading = null;

  function loadLeaflet() {
    if (window.L) return Promise.resolve(window.L);
    if (loading) return loading;
    loading = new Promise((resolve, reject) => {
      if (!document.querySelector('link[data-leaflet]')) {
        const l = document.createElement('link');
        l.rel = 'stylesheet'; l.href = CSS; l.setAttribute('data-leaflet', '');
        l.integrity = 'sha384-sHL9NAb7lN7rfvG5lfHpm643Xkcjzp4jFvuavGOndn6pjVqS6ny56CAt3nsEVT4H';
        l.crossOrigin = 'anonymous';
        document.head.appendChild(l);
      }
      const s = document.createElement('script');
      s.src = JS;
      s.integrity = 'sha384-cxOPjt7s7Iz04uaHJceBmS+qpjv2JkIHNVcuOrM+YHwZOmJGBXI00mdUXEq65HTH';
      s.crossOrigin = 'anonymous';
      s.onload = () => resolve(window.L);
      s.onerror = reject;
      document.head.appendChild(s);
    });
    return loading;
  }

  function waitForSites() {
    if (window.TROPOS_SITES) return Promise.resolve(window.TROPOS_SITES);
    return new Promise((resolve) => {
      let n = 0;
      const iv = setInterval(() => {
        if (window.TROPOS_SITES || ++n > 120) { clearInterval(iv); resolve(window.TROPOS_SITES || []); }
      }, 40);
    });
  }

  const MONO = "'JetBrains Mono',ui-monospace,monospace";
  const SANS = 'Archivo,system-ui,sans-serif';

  function pinStyle(site, net) {
    if (site.status !== 'live') return { bg: '#FFFFFF', fg: '#8C909E', border: '#C9C6BE', dash: true };
    if (site.state === 'offline') return { bg: '#FFFFFF', fg: '#9A2D22', border: '#E7C2BB' };
    if (site.access === 'restricted') return { bg: '#FFFFFF', fg: net.deep, border: net.color, dash: true };
    if (site.state === 'busy') return { bg: net.deep, fg: '#FFFFFF', border: net.deep, pulse: true };
    return { bg: net.color, fg: '#FFFFFF', border: net.color };
  }

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

  function popupHtml(site, net) {
    const accessChip = site.access === 'restricted'
      ? '<span style="padding:3px 6px;border-radius:5px;background:#F1F0EB;border:1px solid #DDDAD3;font:600 9px ' + MONO + ';color:#54576A">FLEET ONLY</span>'
      : '<span style="padding:3px 6px;border-radius:5px;background:' + net.tint + ';font:600 9px ' + MONO + ';color:' + net.deep + '">PUBLIC</span>';
    const statusLine = site.status !== 'live'
      ? '<span style="color:#8C909E">Planned · ' + esc(site.hours) + '</span>'
      : site.state === 'offline' ? '<span style="color:#9A2D22">Offline — not accepting sessions</span>'
      : site.state === 'busy' ? '<span style="color:' + net.deep + '">All ' + site.connectors.length + ' connectors in use</span>'
      : '<span style="color:#0A6E55">' + site.avail + ' of ' + site.connectors.length + ' free</span>';
    const price = site.price == null ? 'No public tariff' : 'EC$ ' + site.price.toFixed(2) + '/kWh';
    return '' +
      '<div style="width:232px;font-family:' + SANS + ';color:#14151A">' +
      '<div style="display:flex;align-items:center;gap:6px;margin-bottom:7px">' +
        '<span style="width:8px;height:8px;border-radius:3px;background:' + net.color + '"></span>' +
        '<span style="font:600 9px ' + MONO + ';letter-spacing:.1em;color:#6B6E7A">' + esc(net.name.toUpperCase()) + '</span>' +
        accessChip +
      '</div>' +
      '<div style="font:600 15px/1.25 ' + SANS + '">' + esc(site.name) + '</div>' +
      '<div style="margin-top:3px;font:400 12px/1.45 ' + SANS + ';color:#6B6E7A">' + esc(site.address) + '<br>' + esc(site.parish) + ' · ' + site.km.toFixed(1) + ' km away</div>' +
      '<div style="margin-top:8px;display:flex;gap:12px;padding-top:8px;border-top:1px solid #EFEDE8">' +
        '<div><div style="font:600 13px ' + MONO + '">' + site.maxKw + ' kW</div><div style="font:400 10px ' + SANS + ';color:#8C909E">' + esc(site.types.join(' · ')) + '</div></div>' +
        '<div><div style="font:600 13px ' + MONO + '">' + esc(price.replace(' EC$', '')) + '</div><div style="font:400 10px ' + SANS + ';color:#8C909E">' + esc(site.hours) + '</div></div>' +
      '</div>' +
      '<div style="margin-top:7px;font:500 11px ' + SANS + '">' + statusLine + '</div>' +
      '<div style="margin-top:10px;display:flex;gap:6px">' +
        '<button data-tm-act="details" data-tm-id="' + site.id + '" style="flex:1;height:34px;border:0;border-radius:8px;background:#174C4F;color:#fff;font:600 12px ' + SANS + ';cursor:pointer">Details</button>' +
        '<button data-tm-act="dirs" data-tm-id="' + site.id + '" style="flex:1;height:34px;border:1px solid #D8D5CF;border-radius:8px;background:#fff;color:#14151A;font:600 12px ' + SANS + ';cursor:pointer">Directions</button>' +
      '</div></div>';
  }

  class TroposMap extends HTMLElement {
    static get observedAttributes() { return ['ids', 'selected', 'route']; }

    connectedCallback() {
      if (this._built) return;
      this._built = true;
      this.style.display = 'block';
      this.style.position = 'absolute';
      this.style.inset = '0';
      const host = document.createElement('div');
      host.style.cssText = 'position:absolute;inset:0;background:#E8E6E1';
      this.appendChild(host);
      this._markers = {};

      Promise.all([loadLeaflet(), waitForSites()]).then(([L, sites]) => {
        if (!this.isConnected) return;
        this._L = L; this._sites = sites;
        const zoom = Number(this.getAttribute('zoom') || 11);
        const lat = Number(this.getAttribute('lat') || 12.09);
        const lng = Number(this.getAttribute('lng') || -61.71);
        const map = L.map(host, { center: [lat, lng], zoom, zoomControl: false, attributionControl: true });
        this._map = map;
        L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', {
          attribution: 'Esri, HERE, Garmin, © OpenStreetMap contributors', maxZoom: 19,
        }).addTo(map);
        map.getPane('tilePane').style.filter = 'saturate(0.32) contrast(0.95) brightness(1.05)';

        const d = window.TROPOS_DRIVER || { lat: 12.0208, lng: -61.758 };
        L.circleMarker([d.lat, d.lng], { radius: 7, color: '#fff', weight: 3, fillColor: '#174C4F', fillOpacity: 1 })
          .addTo(map).bindTooltip('You are here', { direction: 'top', offset: [0, -8] });

        this._routeLayer = L.layerGroup().addTo(map);
        this._injectStyles();
        this._sync(true);

        host.addEventListener('click', (e) => {
          const b = e.target.closest && e.target.closest('[data-tm-act]');
          if (!b) return;
          const id = b.getAttribute('data-tm-id');
          if (b.getAttribute('data-tm-act') === 'dirs') { if (window.__troposDirections) window.__troposDirections(id); }
          else if (window.__troposSelectSite) window.__troposSelectSite(id);
        });

        setTimeout(() => map.invalidateSize(), 60);
        setTimeout(() => map.invalidateSize(), 320);
      });
    }

    attributeChangedCallback() { if (this._map) this._sync(false); }

    _visible() {
      const raw = (this.getAttribute('ids') || '').trim();
      if (!raw) return this._sites;
      const set = raw.split(',');
      return this._sites.filter((s) => set.indexOf(s.id) >= 0);
    }

    _sync(initial) {
      const L = this._L, map = this._map;
      const nets = window.TROPOS_NETWORKS || {};
      const vis = this._visible();
      const want = {};
      const sel = this.getAttribute('selected') || '';

      vis.forEach((s) => {
        want[s.id] = true;
        const net = nets[s.network] || { color: '#174C4F', deep: '#0E3336', tint: '#E7EEEE', name: s.network };
        const isSel = s.id === sel;
        const key = s.id + '|' + isSel;
        if (this._markers[s.id] && this._markers[s.id]._key === key) return;
        if (this._markers[s.id]) { map.removeLayer(this._markers[s.id]); delete this._markers[s.id]; }
        const st = pinStyle(s, net);
        const label = s.pill;
        const w = (isSel ? 38 : 30) + label.length * (isSel ? 8 : 7.2);
        const h = isSel ? 30 : 24;
        const icon = L.divIcon({
          className: '',
          html: '<div style="display:flex;align-items:center;justify-content:center;gap:6px;width:' + w + 'px;height:' + h + 'px;box-sizing:border-box;background:' + st.bg +
            ';border:' + (st.dash ? '1.5px dashed ' : '1px solid ') + st.border + ';padding:0 9px;border-radius:9px;box-shadow:0 ' + (isSel ? '8px 20px rgba(20,21,26,.3)' : '5px 14px rgba(20,21,26,.16)') +
            ';font:600 ' + (isSel ? 12 : 11) + 'px/1 ' + MONO + ';color:' + st.fg + ';white-space:nowrap;transition:all .18s ease">' +
            '<span style="width:6px;height:6px;border-radius:3px;background:' + st.fg + ';' + (st.pulse ? 'animation:tmpulse 1.6s infinite;' : '') + '"></span>' +
            esc(label) + '</div>',
          iconSize: [w, h], iconAnchor: [w / 2, h + 6],
        });
        const m = L.marker([s.lat, s.lng], { icon, keyboard: true, title: s.name, zIndexOffset: isSel ? 1000 : 0 });
        m._key = key;
        m.bindPopup(popupHtml(s, net), { closeButton: true, autoPan: true, offset: [0, -6], maxWidth: 260 });
        m.on('click', () => { if (window.__troposHoverSite) window.__troposHoverSite(s.id); });
        m.addTo(map);
        this._markers[s.id] = m;
      });

      Object.keys(this._markers).forEach((id) => {
        if (!want[id]) { map.removeLayer(this._markers[id]); delete this._markers[id]; }
      });

      const routeId = this.getAttribute('route') || '';
      if (routeId !== this._routeId) { this._routeId = routeId; this._drawRoute(routeId); }

      if (initial) {
        this._lastSel = sel;
        const main = vis.filter((s) => s.lat < 12.3);
        const fit = main.length > 1 ? main : vis;
        if (fit.length > 1) map.fitBounds(fit.map((s) => [s.lat, s.lng]), { padding: [100, 180], maxZoom: 12.4 });
        return;
      }
      if (sel && this._markers[sel] && sel !== this._lastSel) {
        this._lastSel = sel;
        const s = this._sites.filter((x) => x.id === sel)[0];
        if (!routeId) {
          map.flyTo([s.lat, s.lng], Math.max(map.getZoom(), 14), { duration: 0.6 });
          setTimeout(() => { if (this._markers[sel]) this._markers[sel].openPopup(); }, 640);
        }
      } else if (!sel) {
        this._lastSel = '';
        if (initial && vis.length > 1) {
          map.fitBounds(vis.map((s) => [s.lat, s.lng]), { padding: [70, 150], maxZoom: 13 });
        }
      }
    }

    _drawRoute(id) {
      const L = this._L, map = this._map;
      this._routeLayer.clearLayers();
      if (!id) return;
      const s = this._sites.filter((x) => x.id === id)[0];
      if (!s) return;
      const d = window.TROPOS_DRIVER || { lat: 12.0208, lng: -61.758 };

      const fallback = () => {
        const line = L.polyline([[d.lat, d.lng], [s.lat, s.lng]], {
          color: '#174C4F', weight: 4, opacity: 0.75, dashArray: '8 8',
        });
        this._routeLayer.addLayer(line);
        map.fitBounds(line.getBounds(), { padding: [60, 200] });
        if (window.__troposRoute) {
          window.__troposRoute(id, { km: s.km, mins: Math.round((s.km / 34) * 60), source: 'estimate', steps: null });
        }
      };

      const url = 'https://router.project-osrm.org/route/v1/driving/' +
        d.lng + ',' + d.lat + ';' + s.lng + ',' + s.lat + '?overview=full&geometries=geojson&steps=true';
      let done = false;
      const timer = setTimeout(() => { if (!done) { done = true; fallback(); } }, 4000);
      fetch(url).then((r) => r.json()).then((j) => {
        if (done) return;
        done = true; clearTimeout(timer);
        const route = j && j.routes && j.routes[0];
        if (!route) return fallback();
        const pts = route.geometry.coordinates.map((c) => [c[1], c[0]]);
        this._routeLayer.addLayer(L.polyline(pts, { color: '#FFFFFF', weight: 8, opacity: 0.9 }));
        this._routeLayer.addLayer(L.polyline(pts, { color: '#174C4F', weight: 4.5, opacity: 1 }));
        map.fitBounds(L.polyline(pts).getBounds(), { padding: [60, 200] });
        const legs = (route.legs && route.legs[0] && route.legs[0].steps) || [];
        const dist = (m) => (m >= 1000 ? (m / 1000).toFixed(1) + ' km' : Math.round(m) + ' m');
        const word = (st) => {
          const mod = st.maneuver.modifier ? st.maneuver.modifier.replace(/^\w/, (c) => c.toUpperCase()) : '';
          const road = st.name || '';
          if (st.maneuver.type === 'depart') return road ? 'Start out on ' + road : 'Start out';
          if (st.maneuver.type === 'arrive') return 'Arrive at destination';
          if (st.maneuver.type === 'roundabout' || st.maneuver.type === 'rotary') {
            return road ? 'Take the roundabout onto ' + road : 'Take the roundabout';
          }
          if (!mod) return road ? 'Continue on ' + road : 'Continue';
          if (!road) return mod === 'Straight' ? 'Continue straight at the junction' : mod + ' at the junction';
          return (mod === 'Straight' ? 'Continue straight onto ' : mod + ' onto ') + road;
        };
        const kept = legs.filter((st) => st.distance > 40 || st.maneuver.type === 'arrive' || st.maneuver.type === 'depart');
        const arrive = kept.filter((st) => st.maneuver.type === 'arrive');
        const body = kept.filter((st) => st.maneuver.type !== 'arrive');
        const shown = body.slice(0, 7);
        const steps = shown.map((st) => ({ text: word(st), dist: dist(st.distance) }));
        if (body.length > shown.length) {
          const skipped = body.slice(shown.length);
          steps.push({
            text: 'Continue for ' + (skipped.length) + ' more turn' + (skipped.length === 1 ? '' : 's'),
            dist: dist(skipped.reduce((a, st) => a + st.distance, 0)),
          });
        }
        steps.push({ text: 'Arrive at destination', dist: arrive.length ? '—' : '—' });
        if (window.__troposRoute) {
          window.__troposRoute(id, {
            km: route.distance / 1000, mins: Math.round(route.duration / 60), source: 'route', steps,
          });
        }
      }).catch(() => { if (!done) { done = true; clearTimeout(timer); fallback(); } });
    }

    _injectStyles() {
      if (document.getElementById('tmpulse-kf')) return;
      const st = document.createElement('style');
      st.id = 'tmpulse-kf';
      st.textContent = '@keyframes tmpulse{0%,100%{opacity:1}50%{opacity:.3}}' +
        '.leaflet-control-attribution{font:400 9px/1.4 system-ui,sans-serif!important;background:rgba(255,255,255,.72)!important}' +
        '.leaflet-popup-content-wrapper{border-radius:14px!important;box-shadow:0 10px 34px rgba(20,21,26,.22)!important;padding:4px!important}' +
        '.leaflet-popup-content{margin:11px 12px!important}' +
        '.leaflet-popup-tip{box-shadow:none!important}' +
        '.leaflet-container a.leaflet-popup-close-button{color:#8C909E!important;padding:8px 8px 0 0!important}';
      document.head.appendChild(st);
    }

    disconnectedCallback() {
      if (this._map) { this._map.remove(); this._map = null; }
      this._built = false; this._markers = {}; this._lastSel = ''; this._routeId = undefined;
    }
  }

  if (!customElements.get('tropos-map')) customElements.define('tropos-map', TroposMap);
})();
