// Station finder state: search, network/availability filters, selection, routing, favourites.
import { useMemo, useState } from 'react';
import { isCompatible } from '@tropos/shared';
import { ALL_SITES, siteById, type DerivedSite, type NetworkId } from '../data/sites';
import { MAP_PROVIDERS } from '../config/mapProviders';
import type { MapMode, NetFilter, RouteResult } from './AppState';

/** The closest station a driver can use: open to everyone and in service, whatever the map's filters are. */
export function closestStation(sites: readonly DerivedSite[]): DerivedSite {
  const usable = sites.filter((s) => s.status === 'live' && s.access === 'public');
  return [...(usable.length ? usable : sites)].sort((a, b) => a.km - b.km)[0]!;
}

/** `inlet`: the active vehicle's charging port (null = no vehicle), for the "fits my vehicle" filter. */
export function useStationFilters(sitesVersion: number, inlet: string | null = null) {
  const [selectedId, setSelectedId] = useState('reap-grand-anse');
  const [query, setQueryState] = useState('');
  const [netFilter, setNetFilterState] = useState<NetFilter>('all');
  const [onlyAvail, setOnlyAvail] = useState(false);
  const [dcOnly, setDcOnly] = useState(false);
  const [publicOnly, setPublicOnly] = useState(false);
  const [fitsOnly, setFitsOnly] = useState(false);
  // Without a licensed basemap the map is pins on a blank background: the list is the better default.
  const [mapMode, setMapMode] = useState<MapMode>(MAP_PROVIDERS.tileUrl ? 'map' : 'list');
  const [routeId, setRouteId] = useState('');
  const [route, setRoute] = useState<RouteResult | null>(null);
  const [favs, setFavs] = useState<Record<string, boolean>>({});

  const filteredSites = useMemo(() => {
    const q = query.trim().toLowerCase();
    return ALL_SITES.filter((s) => {
      if (q && !`${s.name} ${s.address} ${s.parish}`.toLowerCase().includes(q)) return false;
      if (netFilter !== 'all' && s.network !== netFilter) return false;
      if (onlyAvail && !(s.status === 'live' && s.state === 'available')) return false;
      if (dcOnly && !s.dc) return false;
      if (publicOnly && s.access !== 'public') return false;
      if (fitsOnly && inlet && !s.connectors.some((k) => k.state !== 'planned' && isCompatible(inlet, k.type))) return false;
      return true;
    }).sort((a, b) => a.km - b.km);
    // sitesVersion: the registry is replaced in place when live data arrives.
  }, [query, netFilter, onlyAvail, dcOnly, publicOnly, fitsOnly, inlet, sitesVersion]); // eslint-disable-line react-hooks/exhaustive-deps

  return {
    state: { selectedId, query, netFilter, onlyAvail, dcOnly, publicOnly, fitsOnly: fitsOnly && !!inlet, mapMode, routeId, route, favs },
    sites: ALL_SITES,
    filteredSites,
    selectedSite: siteById(selectedId),
    nearestSite: filteredSites[0] ?? ALL_SITES[0],
    homeSite: closestStation(ALL_SITES),
    actions: {
      selectSite: setSelectedId,
      setQuery: (next: string) => { setQueryState(next); setSelectedId(''); }, // typing clears the selection so the map refits
      setNetFilter: (n: NetFilter) => setNetFilterState((cur) => (cur === n ? 'all' : n)),
      toggleOnlyAvail: () => setOnlyAvail((v) => !v),
      toggleDcOnly: () => setDcOnly((v) => !v),
      togglePublicOnly: () => setPublicOnly((v) => !v),
      toggleFitsOnly: () => setFitsOnly((v) => !v),
      clearFilters: () => { setQueryState(''); setNetFilterState('all'); setOnlyAvail(false); setDcOnly(false); setPublicOnly(false); setFitsOnly(false); },
      setMapMode,
      setRoute,
      toggleFav: (id: string) => setFavs((f) => ({ ...f, [id]: !f[id] })),
      /** Select a site and open directions to it. */
      directionsTo: (id: string) => { setSelectedId(id); setRouteId(id); setRoute(null); },
    },
  };
}
export type { NetworkId };
