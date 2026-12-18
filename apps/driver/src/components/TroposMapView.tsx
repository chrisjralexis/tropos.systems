import React, { useEffect, useMemo, useRef } from 'react';
import { StyleSheet } from 'react-native';
import { WebView } from 'react-native-webview';
import { sitesVersion } from '../data/sites';

// Leaflet map hosted in a WebView — React Native has no native Leaflet, and the
// design's pin/popup treatment is specified in CSS. Leaflet is bundled (no CDN);
// tiles and routing come only from providers REAP configures (config/mapProviders).
// Keep the desaturated tiles so pins stay dominant.

import { buildHtml, type Props } from './mapHtml';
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
        try {
          const data = JSON.parse(event.nativeEvent.data);
          if (data.type === 'select') onSelectSite?.(data.id);
          else if (data.type === 'hover') onHoverSite?.(data.id);
          else if (data.type === 'directions') onDirections?.(data.id);
          else if (data.type === 'route') onRoute?.(data.id, data.route);
        } catch {
          // ignore malformed messages
        }
      }}
    />
  );
}

const styles = StyleSheet.create({
  webview: { flex: 1, backgroundColor: '#E8E6E1' },
});
