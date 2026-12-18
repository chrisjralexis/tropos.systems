import { describe, expect, it, vi } from 'vitest';
vi.mock('../src/data/sites', () => ({ ALL_SITES: [], DRIVER: { lat: 0, lng: 0 }, NETWORKS: {} }));
vi.mock('./vendor/leafletAssets', () => ({}));
import path from 'node:path';
import { parseMapMessage } from '../src/components/mapHtml';
import { resolveStatic } from '../../../scripts/driver-server.mjs';

describe('web map messages are validated', () => {
  it('accepts only known shapes from the map frame', () => {
    expect(parseMapMessage(JSON.stringify({ tropos: true, type: 'select', id: 'reap-grand-anse' }))).toEqual({ type: 'select', id: 'reap-grand-anse' });
    expect(parseMapMessage(JSON.stringify({ tropos: true, type: 'route', id: 'x', route: { km: 1.2, mins: null, source: 'unavailable', steps: [] } }))?.type).toBe('route');
    for (const bad of [
      { type: 'select', id: 'x' }, // not from Tropos
      { tropos: true, type: 'eval', id: 'x' },
      { tropos: true, type: 'select', id: '<img src=x onerror=1>' },
      { tropos: true, type: 'route', id: 'x', route: { km: '1', mins: 2, source: 'road', steps: [] } },
      { tropos: true, type: 'route', id: 'x', route: { km: 1, mins: 2, source: 'measured', steps: [] } },
    ]) expect(parseMapMessage(JSON.stringify(bad))).toBeNull();
    expect(parseMapMessage({ tropos: true, type: 'select', id: 'x' })).toBeNull(); // objects are not accepted
    expect(parseMapMessage('not json')).toBeNull();
  });
});

describe('Driver web server keeps requests inside its build directory', () => {
  const root = path.resolve('/srv/driver/dist');
  it('serves files inside, refuses traversal, sibling prefixes, NUL and dot-files', () => {
    expect(resolveStatic(root, '/_expo/static/js/web/index.js')).toBe(path.join(root, '_expo/static/js/web/index.js'));
    expect(resolveStatic(root, '/../../etc/passwd')).toBeNull();
    expect(resolveStatic(root, '/../dist-evil/x.js')).toBeNull();
    expect(resolveStatic(root, '/a\0.js')).toBeNull();
    expect(resolveStatic(root, '/.env')).toBeNull();
  });
});
