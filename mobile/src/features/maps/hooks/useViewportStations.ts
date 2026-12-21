import { distanceKm } from '../utils/distanceKm';
import { useMemo, useState } from 'react';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { MapRegion as Region } from '../utils/mapRegion';
import { z } from 'zod';
import type { Station } from '@/src/features/stations/types/stations';
import { stationService } from '@/src/features/stations/services/stationService';
import { hasStationCoordinates } from '@/src/features/stations/utils/stationLocation';

export const initialRegion: Region = { latitude: 21.0285, longitude: 105.8542, latitudeDelta: 0.16, longitudeDelta: 0.16 };
export const vehicleLabels = { VINFAST: 'VinFast', OTHER_EV: 'Ô tô điện khác' } as const;
export const powerLabels = {
  AC: 'AC', DC_20_60: 'DC 20–60 kW', DC_60_120: 'DC 60–120 kW',
  DC_120_180: 'DC 120–180 kW', DC_ABOVE_180: 'DC > 180 kW',
} as const;
const vehicles = ['VINFAST', 'OTHER_EV'] as const satisfies readonly (keyof typeof vehicleLabels)[];
const powers = ['AC', 'DC_20_60', 'DC_60_120', 'DC_120_180', 'DC_ABOVE_180'] as const satisfies readonly (keyof typeof powerLabels)[];
export const regionSchema = z.object({
  latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180),
  latitudeDelta: z.number().positive(), longitudeDelta: z.number().positive(),
});
const filtersSchema = z.object({
  open: z.boolean(), maintenance: z.boolean(), always: z.boolean(),
  vehicles: z.array(z.enum(vehicles)), powers: z.array(z.enum(powers)),
});
export const scopeSchema = z.object({ region: regionSchema, coverage: regionSchema, filters: filtersSchema });
export type DiscoveryFilters = z.infer<typeof filtersSchema>;
export const defaultFilters: DiscoveryFilters = { open: false, maintenance: false, always: false, vehicles: [], powers: [] };
export type DiscoveryScope = z.infer<typeof scopeSchema>;

const prefix = 'station-discovery';
const freshMs = 45_000;
const cacheMs = 90_000;
export const COVERAGE_BUFFER = 0.3;
const wrap = (value: number) => ((value + 540) % 360) - 180;
const latMin = (r: Region) => Math.max(-90, r.latitude - r.latitudeDelta / 2);
const latMax = (r: Region) => Math.min(90, r.latitude + r.latitudeDelta / 2);
const west = (r: Region) => wrap(r.longitude - r.longitudeDelta / 2);
const east = (r: Region) => wrap(r.longitude + r.longitudeDelta / 2);
const empty: Station[] = [];
const epsilon = 1e-9;
let fetchSequence = 0;

export { distanceKm };

export function isTooWide(region: Region) {
  return region.latitudeDelta > 2 || region.longitudeDelta > 2
    || Math.max(distanceKm(region.latitude, region.longitude, latMin(region), east(region)),
      distanceKm(region.latitude, region.longitude, latMax(region), east(region))) > 50;
}

export function bufferedCoverage(region: Region): Region {
  // Keep a smaller margin near the 50 km limit instead of falling back to zero buffer.
  for (const margin of [COVERAGE_BUFFER, COVERAGE_BUFFER / 2, COVERAGE_BUFFER / 4, COVERAGE_BUFFER / 8]) {
    const padded = { ...region, latitudeDelta: region.latitudeDelta * (1 + margin * 2),
      longitudeDelta: region.longitudeDelta * (1 + margin * 2) };
    if (!isTooWide(padded)) return padded;
  }
  return region;
}

export function covers(coverage: Region, region: Region) {
  return latMin(coverage) <= latMin(region) + epsilon && latMax(coverage) + epsilon >= latMax(region)
    && Math.abs(wrap(region.longitude - coverage.longitude)) + region.longitudeDelta / 2 <= coverage.longitudeDelta / 2 + epsilon;
}

export function visibleStations(stations: Station[], region: Region) {
  return stations.filter((station) => hasStationCoordinates(station)
    && station.lat >= latMin(region) - epsilon && station.lat <= latMax(region) + epsilon
    && Math.abs(wrap(station.lng - region.longitude)) <= region.longitudeDelta / 2 + epsilon);
}

function searchFilters(filters: DiscoveryFilters) {
  const statuses: ('open' | 'maintenance')[] = [];
  if (filters.open) statuses.push('open');
  if (filters.maintenance) statuses.push('maintenance');
  return { statuses, always_open: filters.always || undefined,
    vehicle_categories: [...filters.vehicles].sort(), power_categories: [...filters.powers].sort() };
}

function keyFor(filtersKey: string, coverage: Region) {
  return [prefix, filtersKey, coverage] as const;
}

export function freshCoverage(cache: QueryClient, coverage: Region, filters: DiscoveryFilters) {
  const state = cache.getQueryState(keyFor(JSON.stringify(searchFilters(filters)), coverage));
  return !!state && state.status === 'success' && !state.isInvalidated && Date.now() - state.dataUpdatedAt < freshMs;
}

export function needsRefresh(cache: QueryClient, coverage: Region, filters: DiscoveryFilters) {
  const state = cache.getQueryState(keyFor(JSON.stringify(searchFilters(filters)), coverage));
  return state?.status === 'success' && state.fetchStatus === 'idle' && !freshCoverage(cache, coverage, filters);
}

function latestStations(cache: QueryClient, filtersKey: string) {
  return cache.getQueriesData<Station[]>({ queryKey: [prefix, filtersKey] })
    .filter(([, data]) => data !== undefined)
    .sort(([a], [b]) => (cache.getQueryState(b)?.dataUpdatedAt ?? 0) - (cache.getQueryState(a)?.dataUpdatedAt ?? 0))[0]?.[1];
}

export function chooseCoverage(cache: QueryClient, region: Region, filters: DiscoveryFilters): Region {
  const filtersKey = JSON.stringify(searchFilters(filters));
  const recent = cache.getQueryCache().findAll({ queryKey: [prefix, filtersKey] })
    .filter(({ state }) => state.status === 'success' && !state.isInvalidated && state.data !== undefined && Date.now() - state.dataUpdatedAt < freshMs)
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
  for (const entry of recent) {
    const bound = regionSchema.safeParse(entry.queryKey[2]);
    if (bound.success && covers(bound.data, region)) return bound.data;
  }
  return bufferedCoverage(region);
}

async function loadCoverage(signal: AbortSignal, coverage: Region, criteria: ReturnType<typeof searchFilters>) {
  const stations = new Map<string, Station>();
  const dev = typeof __DEV__ !== 'undefined' && __DEV__;
  const fetchId = ++fetchSequence;
  let pages = 1;
  const ids = new Set<string>();
  let received = 0;
  let valid = 0;
  let total: number | undefined;
  try {
    for (let page = 0; page < pages; page++) {
      if (signal.aborted) throw signal.reason;
      const result = await stationService.list(signal, { page, size: 100 }, {
        south: latMin(coverage), north: latMax(coverage), west: west(coverage), east: east(coverage), ...criteria,
      });
      // A transport can complete after its observer moved on. Never continue to the next page.
      if (signal.aborted) throw signal.reason;
      if (!Number.isInteger(result.total_pages) || result.total_pages < 0 ||
          (result.page != null && result.page !== page) ||
          (page > 0 && (pages !== result.total_pages || total !== result.total_elements)) ||
          (!result.content.length && result.total_pages > 0)) {
        throw new Error('Incomplete station page');
      }
      pages = result.total_pages;
      total = result.total_elements;
      received += result.content.length;
      for (const station of result.content) {
        if (typeof station.id !== 'string' || !station.id.trim()) continue;
        ids.add(station.id);
        if (!hasStationCoordinates(station)) continue;
        valid++;
        stations.set(station.id, station);
      }
    }
    if ((pages === 0 && received > 0) || (total != null && ids.size !== total)) {
      throw new Error('Incomplete station coverage');
    }
    const rows = [...stations.values()];
    if (dev) console.info('[Discovery] complete', { fetchId, pages, total, received, valid, unique: rows.length,
      samePosition: rows.length - new Set(rows.map(s => s.lat + ',' + s.lng)).size });
    return rows;
  } catch (error) {
    if (dev) console.info('[Discovery] stopped', { fetchId, canceled: signal.aborted, received, valid, total,
      incomplete: error instanceof Error && error.message.startsWith('Incomplete station') });
    throw error;
  }
}

export function useViewportStations({ region, coverage, filters }: DiscoveryScope, active = true) {
  const cache = useQueryClient();
  const criteria = searchFilters(filters);
  const filtersKey = JSON.stringify(criteria);
  const [last, setLast] = useState<{ filtersKey: string; stations: Station[] }>();
  const tooWide = isTooWide(region);
  const ready = active && !tooWide && !isTooWide(coverage) && covers(coverage, region);
  const query = useQuery<Station[]>({
    queryKey: keyFor(filtersKey, coverage),
    enabled: ready,
    staleTime: freshMs,
    gcTime: cacheMs,
    placeholderData: (previous, previousQuery) => {
      if (previousQuery?.queryKey[1] === filtersKey) return previous;
      return latestStations(cache, filtersKey);
    },
    queryFn: ({ signal }) => loadCoverage(signal, coverage, criteria),
  });
  // A recently revisited area may be older than an unrelated cached response.
  // Keep the last displayed complete set across placeholder -> failure transitions.
  if (query.data && !query.isPlaceholderData && (last?.stations !== query.data || last.filtersKey !== filtersKey)) {
    setLast({ filtersKey, stations: query.data });
  }
  const previous = query.data ?? (last?.filtersKey === filtersKey ? last.stations : undefined)
    ?? (query.isError ? latestStations(cache, filtersKey) : undefined);
  const stations = active ? previous ?? empty : empty;
  const visible = useMemo(() => visibleStations(stations, region), [stations, region]);
  return { ...query, tooWide, ready: ready && query.isSuccess && !query.isPlaceholderData && !query.isFetching, stations, visible, hasLoaded: previous !== undefined };
}
