// The map on a phone: Leaflet, bundled, in a web view.
import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { sitesVersion } from '../data/sites';

// Leaflet map hosted in a WebView — React Native has no native Leaflet, and the
// design's pin/popup treatment is specified in CSS. Leaflet is bundled (no CDN);
// tiles and routing come only from providers REAP configures (config/mapProviders).
// Keep the desaturated tiles so pins stay dominant.

import { buildHtml, parseMapMessage, type Props } from './mapHtml';
export type { Props };

export default function TroposMapView({ ids, selectedId, routeId, onSelectSite, onHoverSite, onDirections, onRoute }: Props) {
  // Rebuilt when live data replaces the bundled registry.
  const v = sitesVersion();
  const html = useMemo(buildHtml, [v]);
  const ref = useRef<WebView>(null);

  const apply = `window.__apply && window.__apply(${JSON.stringify({
    ids: ids ?? [],
    selectedId: selectedId ?? '',
    routeId: routeId ?? '',
  })}); true;`;

  // The app drives the map only through these attributes, so push them on change.
  useEffect(() => {
    ref.current?.injectJavaScript(apply);
  }, [apply]);

  return (
    <WebView
      ref={ref}
      style={styles.webview}
      originWhitelist={['*']}
      source={{ html }}
      javaScriptEnabled
      domStorageEnabled
      injectedJavaScript={apply}
      onLoadEnd={() => ref.current?.injectJavaScript(apply)}
      onMessage={(event) => {
        const d = parseMapMessage(event.nativeEvent.data); // the same rules as on the web: anything else is ignored
        if (d?.type === 'select') onSelectSite?.(d.id);
        else if (d?.type === 'hover') onHoverSite?.(d.id);
        else if (d?.type === 'directions') onDirections?.(d.id);
        else if (d?.type === 'route') onRoute?.(d.id, d.route);
      }}
    />
  );
}

const styles = StyleSheet.create({
  webview: { flex: 1, backgroundColor: '#E8E6E1' },
});
