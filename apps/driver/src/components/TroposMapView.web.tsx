// Web build of the map: the same bundled Leaflet page as the native WebView (TroposMapView.tsx), hosted in an
// iframe. react-native-webview has no web implementation, so without this the web Driver showed no map.
// Security: the iframe is sandboxed with scripts only (opaque origin, no access to the app, its storage or
// tokens). The two sides talk only by postMessage; each side checks the sender and the message shape.
import React, { useEffect, useMemo, useRef } from 'react';
import { sitesVersion } from '../data/sites';
import { buildHtml, parseMapMessage, type Props } from './mapHtml';

export default function TroposMapView({ ids, selectedId, routeId, onSelectSite, onHoverSite, onDirections, onRoute }: Props) {
  const v = sitesVersion();
  const html = useMemo(buildHtml, [v]);
  const ref = useRef<HTMLIFrameElement>(null);
  const opts = useMemo(() => ({ ids: ids ?? [], selectedId: selectedId ?? '', routeId: routeId ?? '' }), [ids, selectedId, routeId]);
  const apply = () => { ref.current?.contentWindow?.postMessage(JSON.stringify({ tropos: 'apply', opts }), '*'); };
  useEffect(() => { apply(); }, [opts]); // eslint-disable-line react-hooks/exhaustive-deps

  const handlers = useRef({ onSelectSite, onHoverSite, onDirections, onRoute });
  handlers.current = { onSelectSite, onHoverSite, onDirections, onRoute };
  useEffect(() => {
    const on = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return; // only our own map frame
      const d = parseMapMessage(e.data);
      if (!d) return;
      const h = handlers.current;
      if (d.type === 'select') h.onSelectSite?.(d.id);
      else if (d.type === 'hover') h.onHoverSite?.(d.id);
      else if (d.type === 'directions') h.onDirections?.(d.id);
      else if (d.type === 'route') h.onRoute?.(d.id, d.route);
    };
    window.addEventListener('message', on);
    return () => window.removeEventListener('message', on);
  }, []);

  return <iframe ref={ref} title="Charger map" sandbox="allow-scripts" srcDoc={html} onLoad={apply} style={{ flex: 1, width: '100%', height: '100%', border: 0, background: '#E8E6E1' }} />;
}
