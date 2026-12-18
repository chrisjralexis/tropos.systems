import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { resolveMapProviders } from '../src/config/mapProviders';

describe('map and routing providers', () => {
  it('contacts nothing third-party unless configured', () => {
    expect(resolveMapProviders({})).toEqual({ tileUrl: null, tileAttribution: '', routingUrl: null, routingLabel: 'configured routing service' });
  });

  it('accepts only https providers and normalises the routing base', () => {
    const p = resolveMapProviders({
      EXPO_PUBLIC_MAP_TILE_URL: 'https://tiles.example.invalid/{z}/{x}/{y}.png',
      EXPO_PUBLIC_MAP_TILE_ATTRIBUTION: '© Example',
      EXPO_PUBLIC_ROUTING_URL: 'https://route.example.invalid/route/v1/driving',
      EXPO_PUBLIC_ROUTING_LABEL: 'REAP routing',
    });
    expect(p.routingUrl).toBe('https://route.example.invalid/route/v1/driving/');
    expect(p.tileAttribution).toBe('© Example');
    expect(resolveMapProviders({ EXPO_PUBLIC_MAP_TILE_URL: 'http://insecure.example.invalid/{z}/{x}/{y}.png' }).tileUrl).toBeNull();
  });

  it('the map loads no CDN script and never fabricates a route or drive time', () => {
    const src = ['TroposMapView.tsx', 'TroposMapView.web.tsx', 'mapHtml.ts'].map((f) => readFileSync(join(__dirname, '../src/components', f), 'utf8')).join('\n');
    for (const host of ['unpkg.com', 'project-osrm.org', 'arcgisonline.com', 'tile.openstreetmap.org', 'cdn']) expect(src).not.toContain(host);
    expect(src).toMatch(/mins: null, source: 'unavailable'/);
    expect(src).not.toMatch(/dashArray/);
    const dir = readFileSync(join(__dirname, '../src/screens/DirectionsScreen.tsx'), 'utf8');
    expect(dir).not.toMatch(/SPEED_KMH|\* 60\)/);
  });
});
