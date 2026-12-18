// Map and routing providers are configuration, not code. Nothing third-party is
// contacted unless REAP configures a provider it has a licence or agreement for.
//
//   EXPO_PUBLIC_MAP_TILE_URL          XYZ template, e.g. https://tiles.example.invalid/{z}/{x}/{y}.png
//   EXPO_PUBLIC_MAP_TILE_ATTRIBUTION  Attribution text the provider's terms require
//   EXPO_PUBLIC_ROUTING_URL           Base URL of an OSRM-compatible service (…/route/v1/driving/)
//   EXPO_PUBLIC_ROUTING_LABEL         Provenance shown to drivers, e.g. "REAP routing (OSRM)"
//
// Without a tile URL the map shows pins on a plain background and says so.
// Without a routing URL no route or arrival time is shown: only the straight-line
// distance and a hand-off to the phone's own maps app.

export interface MapProviders {
  tileUrl: string | null;
  tileAttribution: string;
  routingUrl: string | null;
  routingLabel: string;
}

const clean = (v: string | undefined) => {
  const s = (v ?? '').trim();
  return s.startsWith('https://') ? s : null;
};

export function resolveMapProviders(env: Record<string, string | undefined>): MapProviders {
  const routing = clean(env.EXPO_PUBLIC_ROUTING_URL);
  return {
    tileUrl: clean(env.EXPO_PUBLIC_MAP_TILE_URL),
    tileAttribution: (env.EXPO_PUBLIC_MAP_TILE_ATTRIBUTION ?? '').trim(),
    routingUrl: routing ? (routing.endsWith('/') ? routing : `${routing}/`) : null,
    routingLabel: (env.EXPO_PUBLIC_ROUTING_LABEL ?? '').trim() || 'configured routing service',
  };
}

// Expo inlines EXPO_PUBLIC_* only for direct property access.
export const MAP_PROVIDERS = resolveMapProviders({
  EXPO_PUBLIC_MAP_TILE_URL: process.env.EXPO_PUBLIC_MAP_TILE_URL,
  EXPO_PUBLIC_MAP_TILE_ATTRIBUTION: process.env.EXPO_PUBLIC_MAP_TILE_ATTRIBUTION,
  EXPO_PUBLIC_ROUTING_URL: process.env.EXPO_PUBLIC_ROUTING_URL,
  EXPO_PUBLIC_ROUTING_LABEL: process.env.EXPO_PUBLIC_ROUTING_LABEL,
});
