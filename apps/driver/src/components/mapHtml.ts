// Shared by the native WebView map and the web iframe map. Kept separate so platform files can import it.
import { ALL_SITES, DRIVER, NETWORKS } from '../data/sites';
import { currencyLabel } from '../state/chargingFlow';
import type { RouteResult } from '../state/AppState';
import { MAP_PROVIDERS } from '../config/mapProviders';
import { CLUSTER_CSS, CLUSTER_JS, LEAFLET_CSS, LEAFLET_JS } from './vendor/leafletAssets';

export interface Props {
  ids?: string[];
  selectedId?: string;
  routeId?: string;
  onSelectSite?: (id: string) => void;
  onHoverSite?: (id: string) => void;
  onDirections?: (id: string) => void;
  onRoute?: (id: string, route: RouteResult) => void;
}

/** A value as JSON inside a <script>: "</script>" in a station's address would end the script and leave every driver without a map (C.10.7). */
const inScript = (v: unknown) => JSON.stringify(v).replace(/[<\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

export function buildHtml() {
  const payload = inScript(
    ALL_SITES.map((s) => ({
      id: s.id,
      name: s.name,
      address: s.address,
      parish: s.parish,
      lat: s.lat,
      lng: s.lng,
      network: s.network,
      access: s.access,
      status: s.status,
      state: s.state,
      pill: s.pill,
      maxKw: s.maxKw,
      types: s.types,
      price: s.price,
      // Live: the station tariff's own currency; the bundled reference list is Grenada (EC$).
      cur: s.currency ? currencyLabel(s.currency) : 'EC$',
      hours: s.hours,
      avail: s.avail,
      km: s.km,
      crow: s.crow,
      total: s.connectors.length,
    })),
  );

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">
<style>${LEAFLET_CSS}</style>
<style>${CLUSTER_CSS}</style>
<style>
  html,body,#map{margin:0;padding:0;width:100%;height:100%;background:#E8E6E1;}
  .leaflet-tile-pane{filter:saturate(0.32) contrast(0.95) brightness(1.05);}
  .leaflet-control-attribution{font:400 9px/1.4 system-ui,sans-serif!important;background:rgba(255,255,255,.72)!important}
  @keyframes tmpulse{0%,100%{opacity:1}50%{opacity:.3}}
  .tpin{display:flex;align-items:center;justify-content:center;gap:6px;height:24px;box-sizing:border-box;
    padding:5px 9px;border-radius:9px;box-shadow:0 5px 14px rgba(20,21,26,.16);
    font:600 11px/1 'JetBrains Mono',ui-monospace,monospace;white-space:nowrap;}
  .tpin.sel{height:30px;font-size:12px;box-shadow:0 8px 20px rgba(20,21,26,.3);}
  .tdot{width:6px;height:6px;border-radius:3px;flex:none;}
  .tcluster{display:flex;align-items:center;justify-content:center;gap:5px;height:28px;padding:0 10px;
    border-radius:9px;box-shadow:0 5px 14px rgba(20,21,26,.18);
    font:600 12px/1 'JetBrains Mono',ui-monospace,monospace;color:#F6F5F2;}
  .tcluster .n{font-size:12px;}
  .tcluster .s{font:500 8.5px/1 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.06em;}
  .leaflet-popup-content-wrapper{border-radius:14px;box-shadow:0 10px 34px rgba(20,21,26,.22);}
  .leaflet-popup-content{margin:14px 15px;width:232px!important;font-family:Archivo,system-ui,sans-serif;}
  .pop-h{display:flex;align-items:center;gap:6px;}
  .pop-name{margin-top:7px;font:600 15px/1.25 Archivo,sans-serif;color:#14151A;}
  .pop-sub{margin-top:4px;font:400 12px/1.4 Archivo,sans-serif;color:#666A77;}
  .pop-rule{margin:11px 0;height:1px;background:#EFEDE8;}
  .pop-row{display:flex;justify-content:space-between;font:500 11.5px Archivo,sans-serif;color:#54576A;}
  .pop-status{margin-top:9px;font:600 11.5px Archivo,sans-serif;}
  .nobase{font:500 10px/1.3 system-ui,sans-serif;color:#54576A;background:rgba(255,255,255,.85);padding:4px 7px;border-radius:6px;}
  .pop-btns{margin-top:12px;display:flex;gap:7px;}
  .pop-btn{flex:1;height:34px;border:0;border-radius:9px;font:600 12.5px Archivo,sans-serif;cursor:pointer;}
</style>
</head>
<body>
<div id="map"></div>
<script>${LEAFLET_JS}</script>
<script>${CLUSTER_JS}</script>
<script>
  var SITES = ${payload};
  var NETWORKS = ${inScript(NETWORKS)};
  var DRIVER = ${inScript(DRIVER)};
  var PROVIDERS = ${inScript(MAP_PROVIDERS)};
  var map, markers = {}, routeLayer = null, mounted = false, cluster = null;

  // 15 of the 22 sites sit within ~6 km of St George's and 16 pairs are under
  // 600 m apart, so at island zoom the label pills collide into an unreadable
  // clump. Collapse them into a count bubble until the zoom can separate them.
  var CLUSTER_OFF_ZOOM = 14;

  function post(type, payload) {
    var msg = JSON.stringify(Object.assign({ type: type, tropos: true }, payload));
    if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(msg);
    else if (window.parent !== window) window.parent.postMessage(msg, '*');
  }

  // Names, addresses and hours are typed by the operators of the stations: they are text here, never HTML (C.10.7).
  function esc(t) { return String(t).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); }

  function pinHtml(s, selected) {
    var net = NETWORKS[s.network] || NETWORKS.other;
    var fleetOrPlanned = s.access === 'restricted' || s.status === 'planned';
    // Pin labels are small: Green Power's brand green is darkened slightly here so white text reaches 4.5:1.
    var fill = net.id === 'green' ? '#0B7A5E' : net.color;
    var bg = fill, fg = net.ink, border = fill, dot = net.ink, pulse = '';
    var dashed = fleetOrPlanned ? 'dashed' : 'solid';
    if (s.state === 'busy') { bg = net.deep; pulse = 'animation:tmpulse 1.6s infinite;'; }
    if (fleetOrPlanned) { bg = '#fff'; fg = net.deep; border = net.color; dot = net.color; }
    if (s.state === 'offline') { bg = '#fff'; fg = '#9A2D22'; border = '#E7C2BB'; dot = '#C13B2E'; }
    if (s.state === 'unknown') { bg = '#fff'; fg = '#54576A'; border = '#D8D5CF'; dot = '#666A77'; dashed = 'dashed'; }
    return '<div class="tpin' + (selected ? ' sel' : '') + '" style="background:' + bg +
      ';border:1px ' + dashed + ' ' + border + ';color:' + fg + '">' +
      '<span class="tdot" style="background:' + dot + ';' + pulse + '"></span>' + esc(s.pill) + '</div>';
  }

  function popupHtml(s) {
    var net = NETWORKS[s.network] || NETWORKS.other;
    var statusText, statusColor;
    if (s.status === 'planned') { statusText = 'Planned'; statusColor = '#666A77'; }
    else if (s.state === 'offline') { statusText = 'Offline — not accepting sessions'; statusColor = '#C13B2E'; }
    else if (s.state === 'unknown') { statusText = 'Status unknown — not current'; statusColor = '#54576A'; }
    else if (s.state === 'busy') { statusText = 'All ' + s.total + ' in use'; statusColor = net.deep; }
    else { statusText = s.avail + ' of ' + s.total + ' free'; statusColor = '#0A6E55'; }
    var priceLine = s.price == null ? (s.access === 'restricted' ? 'Fleet card' : 'No public price') : s.cur + ' ' + s.price.toFixed(2) + '/kWh';
    var accessChip = s.access === 'restricted'
      ? '<span style="padding:2px 6px;border-radius:5px;background:#F2F0EB;font:600 8.5px \\'JetBrains Mono\\',monospace;color:#54576A">FLEET</span>' : '';
    return '<div>' +
      '<div class="pop-h"><span class="tdot" style="background:' + net.color + '"></span>' +
        '<span style="font:600 9px \\'JetBrains Mono\\',monospace;letter-spacing:.1em;color:' + net.deep + '">' + net.name.toUpperCase() + '</span>' +
        accessChip + '</div>' +
      '<div class="pop-name">' + esc(s.name) + '</div>' +
      '<div class="pop-sub">' + esc(s.address) + ' · ' + esc(s.parish) + '<br>' + s.crow.toFixed(1) + ' km from ' + DRIVER.label + ' (straight line)</div>' +
      '<div class="pop-rule"></div>' +
      '<div class="pop-row"><span>' + s.maxKw + ' kW · ' + esc(s.types.join(' / ')) + '</span><span style="white-space:nowrap">' + esc(priceLine) + '</span></div>' +
      '<div class="pop-row" style="margin-top:5px"><span>' + esc(s.hours) + '</span></div>' +
      '<div class="pop-status" style="color:' + statusColor + '">' + statusText + '</div>' +
      '<div class="pop-btns">' +
        '<button class="pop-btn" style="background:#174C4F;color:#fff" data-id="' + esc(s.id) + '" onclick="details(this.dataset.id)">Details</button>' +
        '<button class="pop-btn" style="background:#fff;color:#14151A;border:1px solid #D8D5CF" data-id="' + esc(s.id) + '" onclick="directions(this.dataset.id)">Directions</button>' +
      '</div></div>';
  }

  window.details = function (id) { post('select', { id: id }); };
  window.directions = function (id) { post('directions', { id: id }); };

  // A cluster takes the network colour when every site in it is one network,
  // and the neutral deep teal when it is mixed.
  function clusterIcon(c) {
    var children = c.getAllChildMarkers();
    var nets = {}, n = children.length;
    children.forEach(function (m) { if (m.__net) nets[m.__net] = 1; });
    var keys = Object.keys(nets);
    // The network's deep shade: its light text meets WCAG AA contrast (the base green did not at this size).
    var bg = keys.length === 1 ? ((NETWORKS[keys[0]] || NETWORKS.other).deep || (NETWORKS[keys[0]] || NETWORKS.other).color) : '#0E2E30';
    var w = 46 + String(n).length * 7;
    return L.divIcon({
      className: '',
      html: '<div class="tcluster" style="background:' + bg + '">' +
        '<span class="n">' + n + '</span><span class="s">SITES</span></div>',
      iconSize: [w, 28], iconAnchor: [w / 2, 34],
    });
  }

  function render(ids, selectedId) {
    if (cluster) { map.removeLayer(cluster); }
    markers = {};
    cluster = L.markerClusterGroup({
      // Below CLUSTER_OFF_ZOOM, nearby sites group as before. From it on, only pins that would cover each other still group:
      // a pin is 24 px high (30 px when chosen), so two anchors closer than about 38 px can leave less than the 24 px of a
      // pin that WCAG 2.2 (2.5.8) asks for. It was 20 px: with Hillsborough chosen, 19 px of its neighbour was left (C.10.6).
      maxClusterRadius: function (z) { return z >= CLUSTER_OFF_ZOOM ? 40 : 48; },
      // Stations at one place (two operators in one car park) never come apart by zooming: a tap spreads them in a column, one pin below
      // the other. Without this they stayed one count that did nothing when tapped (C.10.7). The chosen one stands on top: its card opens
      // upwards, and nothing is left half hidden under it.
      spiderfyOnMaxZoom: true,
      spiderfyShapePositions: function (n, at) {
        var m = markers[selectedId], all = m && m.__parent ? m.__parent.getAllChildMarkers(null, true) : [], first = all.length === n ? all.indexOf(m) : -1, out = [];
        for (var i = 0; i < n; i++) out.push(L.point(at.x, at.y + 40 * (i === first ? 0 : i < first ? i + 1 : i)));
        return out;
      },
      showCoverageOnHover: false,
      // C.7 (C7-11): no cluster animation. While it ran, a pin was briefly drawn on both the old and new zoom layers,
      // so two copies of one station overlapped (an intermittent target-size finding in the WebKit sweep); it also
      // respects people who prefer reduced motion. The view still changes; it just does not animate.
      animate: false,
      animateAddingMarkers: false,
      zoomToBoundsOnClick: true,
      iconCreateFunction: clusterIcon,
    });
    // While its stations are spread, the count would be a second, half hidden thing to tap in the same place.
    cluster.on('spiderfied unspiderfied', function (e) { if (e.cluster._icon) e.cluster._icon.style.display = e.type === 'spiderfied' ? 'none' : ''; });
    var shown = SITES.filter(function (s) { return !ids || !ids.length || ids.indexOf(s.id) >= 0; });
    shown.forEach(function (s) {
      var selected = s.id === selectedId;
      var w = 30 + s.pill.length * 7.4;
      var icon = L.divIcon({
        className: '', html: pinHtml(s, selected),
        iconSize: [w, selected ? 30 : 24], iconAnchor: [w / 2, (selected ? 30 : 24) + 6],
      });
      var m = L.marker([s.lat, s.lng], { icon: icon, title: s.name, zIndexOffset: selected ? 1000 : 0 })
        .bindPopup(popupHtml(s))
        .on('click', function () { post('hover', { id: s.id }); });
      m.__net = s.network;
      markers[s.id] = m;
      cluster.addLayer(m);
    });
    map.addLayer(cluster);
    return shown;
  }

  function fit(shown) {
    var mainland = shown.filter(function (s) { return s.lat < 12.3; });
    var use = mainland.length ? mainland : shown;
    if (!use.length) return;
    map.fitBounds(L.latLngBounds(use.map(function (s) { return [s.lat, s.lng]; })),
      { padding: [100, 180], maxZoom: 12.4, animate: false });
  }

  // Routes come only from the configured routing service. Without one, or when it
  // fails, nothing is drawn and no arrival time is given: never a fabricated route.
  function drawRoute(id) {
    if (routeLayer) { map.removeLayer(routeLayer); routeLayer = null; }
    var s = SITES.filter(function (x) { return x.id === id; })[0];
    if (!s) return;
    if (!PROVIDERS.routingUrl) return unavailable(s, 'not_configured');
    var from = DRIVER.lng + ',' + DRIVER.lat, to = s.lng + ',' + s.lat;
    var url = PROVIDERS.routingUrl + from + ';' + to + '?overview=full&geometries=geojson&steps=true';
    var done = false;
    var timer = setTimeout(function () { if (!done) { done = true; unavailable(s, 'failed'); } }, 4000);
    fetch(url).then(function (r) { return r.json(); }).then(function (j) {
      if (done) return; done = true; clearTimeout(timer);
      var route = j && j.routes && j.routes[0];
      if (!route || !route.geometry || !route.legs) return unavailable(s, 'failed');
      var coords = route.geometry.coordinates.map(function (p) { return [p[1], p[0]]; });
      routeLayer = L.layerGroup([
        L.polyline(coords, { color: '#fff', weight: 8 }),
        L.polyline(coords, { color: '#174C4F', weight: 4.5 }),
      ]).addTo(map);
      map.fitBounds(L.latLngBounds(coords), { padding: [60, 200] });
      post('route', { id: id, route: {
        km: route.distance / 1000, mins: Math.round(route.duration / 60),
        source: 'road', provider: PROVIDERS.routingLabel, steps: buildSteps(route.legs[0].steps),
      }});
    }).catch(function () { if (!done) { done = true; clearTimeout(timer); unavailable(s, 'failed'); } });
  }

  function unavailable(s, reason) {
    map.fitBounds(L.latLngBounds([[DRIVER.lat, DRIVER.lng], [s.lat, s.lng]]), { padding: [60, 200] });
    post('route', { id: s.id, route: {
      km: s.crow, mins: null, source: 'unavailable', reason: reason, provider: null, steps: [],
    }});
  }

  // Manoeuvre copy must stay grammatical — never a dangling "Left onto".
  function buildSteps(steps) {
    var out = [];
    steps.forEach(function (st) {
      var road = st.name || '';
      var mod = (st.maneuver.modifier || '').replace(/^\\w/, function (ch) { return ch.toUpperCase(); });
      var t = st.maneuver.type, text;
      if (t === 'depart') text = road ? 'Start out on ' + road : 'Start out';
      else if (t === 'arrive') text = 'Arrive at destination';
      else if (t === 'roundabout' || t === 'rotary') text = road ? 'Take the roundabout onto ' + road : 'Take the roundabout';
      else if (!road) text = mod ? mod + ' at the junction' : 'Continue';
      else if (!mod) text = 'Continue on ' + road;
      else if (mod === 'Straight') text = 'Continue straight onto ' + road;
      else text = mod + ' onto ' + road;
      if (st.distance < 40 && t !== 'depart' && t !== 'arrive') return;
      out.push({ text: text, distance: st.distance >= 1000
        ? (st.distance / 1000).toFixed(1) + ' km' : Math.round(st.distance) + ' m' });
    });
    return out;
  }

  // C.9.6: no fade or zoom animation (as C7-11 did for clustering). A popup fading in is briefly semi-transparent, so an
  // accessibility check taken mid-fade read its text as low contrast (intermittent WebKit QA-sweep finding); it also
  // respects people who prefer reduced motion. Popups and zoom still work, without the transition.
  map = L.map('map', { center: [12.09, -61.71], zoom: 11, minZoom: 8, maxZoom: 19, zoomControl: false, attributionControl: true, fadeAnimation: false, zoomAnimation: false, markerZoomAnimation: false }); // maxZoom on the map: marker clustering needs it when no tile layer is configured
  if (PROVIDERS.tileUrl) {
    L.tileLayer(PROVIDERS.tileUrl, { attribution: PROVIDERS.tileAttribution, maxZoom: 19 }).addTo(map);
  } else {
    var note = L.control({ position: 'bottomleft' });
    note.onAdd = function () { var d = L.DomUtil.create('div', 'nobase'); d.textContent = 'Base map not configured'; return d; };
    note.addTo(map);
  }
  L.circleMarker([DRIVER.lat, DRIVER.lng], { radius: 7, color: '#fff', weight: 3, fillColor: '#174C4F', fillOpacity: 1 })
    .addTo(map).bindTooltip('You are here');

  // Web host: instructions arrive only from the parent page, as JSON of a known shape.
  window.addEventListener('message', function (e) {
    if (e.source !== window.parent || typeof e.data !== 'string') return;
    try {
      var d = JSON.parse(e.data);
      if (d && d.tropos === 'apply' && d.opts && Array.isArray(d.opts.ids)) window.__apply(d.opts);
    } catch (err) { /* ignore */ }
  });
  // Leaflet cannot fly on a map that has no size yet (the page opened before it was laid out): it computes NaN and throws, and
  // the chosen charger, its card and the route were then not shown. Without a size the view is set, not flown to (C.10.6).
  // Nor is it flown to for people who asked their device for less motion.
  var still = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function show(lat, lng) {
    var size = map.getSize(), zoom = Math.max(map.getZoom(), CLUSTER_OFF_ZOOM);
    if (!still && size.x > 0 && size.y > 0) map.flyTo([lat, lng], zoom, { duration: 0.6 });
    else map.setView([lat, lng], zoom, { animate: false });
  }
  // The card of the chosen station. The view may have ended with the station still under a count: then the count is spread first. The
  // library does that itself, but without animation it closes the spread again at the end of the same zoom, card included (C.10.7).
  function openCard(m) {
    var seen = cluster.getVisibleParent(m);
    if (!seen || seen === m) return m.openPopup();
    cluster.once('spiderfied', function () { m.openPopup(); });
    seen.spiderfy();
  }
  window.__apply = function (opts) {
    var shown = render(opts.ids, opts.selectedId);
    if (!mounted) { mounted = true; fit(shown); }
    else if (opts.selectedId && markers[opts.selectedId]) {
      var s = SITES.filter(function (x) { return x.id === opts.selectedId; })[0];
      show(s.lat, s.lng);
      setTimeout(function () {
        var m = markers[opts.selectedId];
        if (!m) return;
        // Past CLUSTER_OFF_ZOOM the marker is uncollapsed, but if the fly was
        // interrupted it may still be inside a cluster — expand it first.
        if (cluster && !map.hasLayer(m)) cluster.zoomToShowLayer(m, function () { setTimeout(function () { if (markers[opts.selectedId] === m) openCard(m); }, 0); });
        else m.openPopup();
      }, still ? 0 : 640);
    } else if (!opts.selectedId) { fit(shown); }
    if (opts.routeId) drawRoute(opts.routeId);
    else if (routeLayer) { map.removeLayer(routeLayer); routeLayer = null; }
  };

  setTimeout(function () { map.invalidateSize(); }, 60);
</script>
</body>
</html>`;
}


/** Validate a message from the map frame (web). Unknown or malformed messages are ignored. */
export function parseMapMessage(data: unknown): { type: 'select' | 'hover' | 'directions'; id: string } | { type: 'route'; id: string; route: RouteResult } | null {
  if (typeof data !== 'string' || data.length > 20_000) return null;
  let d: any;
  try { d = JSON.parse(data); } catch { return null; }
  if (!d || d.tropos !== true || typeof d.id !== 'string' || !/^[\w.-]{1,64}$/.test(d.id)) return null;
  if (d.type === 'select' || d.type === 'hover' || d.type === 'directions') return { type: d.type, id: d.id };
  if (d.type === 'route' && d.route && typeof d.route.km === 'number' && (d.route.mins === null || typeof d.route.mins === 'number') && (d.route.source === 'road' || d.route.source === 'unavailable') && Array.isArray(d.route.steps)) {
    return { type: 'route', id: d.id, route: d.route as RouteResult };
  }
  return null;
}
