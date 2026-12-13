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

export function distanceKm(lat: number, lng: number, otherLat: number, otherLng: number) {
  const rad = Math.PI / 180;
  const a = Math.sin((otherLat - lat) * rad / 2) ** 2
    + Math.cos(lat * rad) * Math.cos(otherLat * rad) * Math.sin((otherLng - lng) * rad / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function isTooWide(region: Region) {
  return region.latitudeDelta > 2 || region.longitudeDelta > 2
    || Math.max(distanceKm(region.latitude, region.longitude, latMin(region), east(region)),
      distanceKm(region.latitude, region.longitude, latMax(region), east(region))) > 50;
}

export function bufferedCoverage(region: Region): Region {
  const padded = { ...region, latitudeDelta: region.latitudeDelta * (1 + COVERAGE_BUFFER * 2),
    longitudeDelta: region.longitudeDelta * (1 + COVERAGE_BUFFER * 2) };
  return isTooWide(padded) ? region : padded;
}

export function covers(coverage: Region, region: Region) {
  return latMin(coverage) <= latMin(region) && latMax(coverage) >= latMax(region)
    && Math.abs(wrap(region.longitude - coverage.longitude)) + region.longitudeDelta / 2 <= coverage.longitudeDelta / 2;
}

export function visibleStations(stations: Station[], region: Region) {
  return stations.filter((station) => hasStationCoordinates(station)
    && station.lat >= latMin(region) && station.lat <= latMax(region)
    && Math.abs(wrap(station.lng - region.longitude)) <= region.longitudeDelta / 2);
}

function searchFilters(filters: DiscoveryFilters) {
  const statuses: ('open' | 'maintenance')[] = [];
  if (filters.open) statuses.push('open');
  if (filters.maintenance) statuses.push('maintenance');
  return { statuses, always_open: filters.always || undefined,
    vehicle_categories: [...filters.vehicles].sort(), power_categories: [...filters.powers].sort() };
}

function latestStations(cache: QueryClient, filtersKey: string) {
  return cache.getQueriesData<Station[]>({ queryKey: [prefix, filtersKey] })
    .filter(([, data]) => data !== undefined)
    .sort(([a], [b]) => (cache.getQueryState(b)?.dataUpdatedAt ?? 0) - (cache.getQueryState(a)?.dataUpdatedAt ?? 0))[0]?.[1];
}

export function chooseCoverage(cache: QueryClient, region: Region, filters: DiscoveryFilters): Region {
  const filtersKey = JSON.stringify(searchFilters(filters));
  const recent = cache.getQueryCache().findAll({ queryKey: [prefix, filtersKey] })
    .filter(({ state }) => state.data !== undefined && Date.now() - state.dataUpdatedAt < freshMs)
    .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
  for (const entry of recent) {
    const bound = regionSchema.safeParse(entry.queryKey[2]);
    if (bound.success && covers(bound.data, region)) return bound.data;
  }
  return bufferedCoverage(region);
}

export function useViewportStations({ region, coverage, filters }: DiscoveryScope) {
  const cache = useQueryClient();
  const criteria = searchFilters(filters);
  const filtersKey = JSON.stringify(criteria);
  const [last, setLast] = useState<{ filtersKey: string; stations: Station[] }>();
  const tooWide = isTooWide(region);
  const ready = !tooWide && covers(coverage, region);
  const query = useQuery<Station[]>({
    queryKey: [prefix, filtersKey, coverage] as const,
    enabled: !tooWide && !isTooWide(coverage),
    staleTime: freshMs,
    gcTime: cacheMs,
    placeholderData: (previous, previousQuery) => {
      if (previousQuery?.queryKey[1] === filtersKey) return previous;
      return latestStations(cache, filtersKey);
    },
    queryFn: async ({ signal }) => {
      const stations = new Map<string, Station>();
      let pages = 1;
      for (let page = 0; page < pages; page++) {
        const result = await stationService.list(signal, { page, size: 100 }, {
          south: latMin(coverage), north: latMax(coverage), west: west(coverage), east: east(coverage), ...criteria,
        });
        pages = result.total_pages;
        for (const station of result.content) stations.set(station.id, station);
      }
      return [...stations.values()];
    },
  });
  if (query.data && !query.isPlaceholderData && (last?.stations !== query.data || last.filtersKey !== filtersKey)) {
    setLast({ filtersKey, stations: query.data });
  }
  // Only complete results from the same applied filters may appear while the next area loads.
  const previous = query.data ?? (last?.filtersKey === filtersKey ? last.stations : undefined)
    ?? (query.isError ? latestStations(cache, filtersKey) : undefined);
  const stations = previous ?? empty;
  const visible = useMemo(() => visibleStations(stations, region), [stations, region]);
  return { ...query, tooWide, ready: ready && !query.isPlaceholderData, stations, visible, hasLoaded: previous !== undefined };
}
