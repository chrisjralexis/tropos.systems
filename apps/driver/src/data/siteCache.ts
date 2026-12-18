// Offline copy of the public charger registry (locations, connectors, tariffs).
// Shown only when Tropos is unreachable, always with its age, and with every
// connector status replaced by `unknown`: cached availability is never presented
// as current. Nothing financial or command-related is cached or replayed.
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';
import type { Site } from './sites';

export interface SiteCache { savedAt: string; sites: Site[] }
const KEY = 'tropos.driver.sites.v1';

/** Pure: the cached registry as it may be shown. Exported for tests. */
/** `savedAt = null`: the bundled reference list, which has never reported a status. */
export function toCachedSites(sites: readonly Site[], savedAt: string | null): Site[] {
  const when = savedAt ? new Date(savedAt) : null;
  const stamp = when && !Number.isNaN(when.getTime()) ? when.toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : null;
  return sites.map((s) => ({
    ...s,
    connectors: s.connectors.map((k) => (k.state === 'planned' ? k : {
      ...k, state: 'unknown' as const, eta: undefined,
      note: stamp
        ? `Last reported ${k.state === 'inuse' ? 'in use' : k.state} at ${stamp}. Not current.`
        : 'No current status: Tropos could not be reached.',
    })),
  }));
}

/** Pure: "12 min", "3 h", "2 days". Exported for tests. */
export function cacheAge(savedAt: string, now = Date.now()): string {
  const mins = Math.max(0, Math.round((now - new Date(savedAt).getTime()) / 60_000));
  if (!Number.isFinite(mins)) return 'unknown age';
  if (mins < 60) return `${mins} min`;
  const h = Math.round(mins / 60);
  return h < 48 ? `${h} h` : `${Math.round(h / 24)} days`;
}

function file() { return new File(Paths.document, `${KEY}.json`); }

/** Pure: only public sites are kept offline. Restricted (fleet, government) sites are visible only to their
 *  members and must not outlive the session on a shared device. Exported for tests. */
export function cacheableSites(sites: readonly Site[]): Site[] {
  return sites.filter((s) => s.access === 'public');
}

export async function saveSiteCache(sites: Site[], now = new Date()): Promise<void> {
  const body = JSON.stringify({ savedAt: now.toISOString(), sites: cacheableSites(sites) } satisfies SiteCache);
  if (Platform.OS === 'web') { try { globalThis.localStorage?.setItem(KEY, body); } catch { /* storage unavailable */ } return; }
  const f = file();
  if (!f.exists) f.create();
  f.write(body);
}

export async function loadSiteCache(): Promise<SiteCache | null> {
  try {
    const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(KEY) ?? null : (file().exists ? await file().text() : null);
    if (!raw) return null;
    const c = JSON.parse(raw) as SiteCache;
    return Array.isArray(c.sites) && typeof c.savedAt === 'string' && c.sites.length ? c : null;
  } catch { return null; }
}

/** Remove the offline copy (sign-out). */
export async function clearSiteCache(): Promise<void> {
  if (Platform.OS === 'web') { try { globalThis.localStorage?.removeItem(KEY); } catch { /* storage unavailable */ } return; }
  const f = file();
  if (f.exists) f.delete();
}
