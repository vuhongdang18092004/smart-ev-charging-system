import { useQuery } from '@tanstack/react-query';
import type { Region } from 'react-native-maps';
import type { Station } from '@/src/features/stations/types/stations';
import { stationService } from '@/src/features/stations/services/stationService';
import { hasStationCoordinates } from '@/src/features/stations/utils/stationLocation';

export const initialRegion: Region = { latitude: 21.0285, longitude: 105.8542, latitudeDelta: 0.16, longitudeDelta: 0.16 };
export type DiscoveryFilters = { open: boolean; maintenance: boolean; always: boolean };
export const defaultFilters: DiscoveryFilters = { open: false, maintenance: false, always: false };
export type DiscoveryScope = { region: Region; filters: DiscoveryFilters };

export function distanceKm(lat: number, lng: number, otherLat: number, otherLng: number) {
  const rad = Math.PI / 180;
  const a = Math.sin((otherLat - lat) * rad / 2) ** 2
    + Math.cos(lat * rad) * Math.cos(otherLat * rad) * Math.sin((otherLng - lng) * rad / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
}

export function useViewportStations({ region, filters }: DiscoveryScope) {
  const { latitude, longitude, latitudeDelta, longitudeDelta } = region;
  const halfLat = latitudeDelta / 2;
  const halfLng = longitudeDelta / 2;
  const south = Math.max(-90, latitude - halfLat);
  const north = Math.min(90, latitude + halfLat);
  const wrap = (value: number) => ((value + 540) % 360) - 180;
  const radius = Math.max(0.1, Math.max(
    distanceKm(latitude, longitude, south, wrap(longitude + halfLng)),
    distanceKm(latitude, longitude, north, wrap(longitude + halfLng)),
  ) + 0.1);
  const tooWide = radius > 50 || longitudeDelta > 180 || latitudeDelta > 90;
  const query = useQuery({
    queryKey: ['station-discovery', region],
    enabled: !tooWide,
    staleTime: 45_000,
    select: (stations: Station[]) => ({
      totalInViewport: stations.length,
      stations: stations.filter((station) => (!filters.always || station.is_24_7 === true)
        && ((!filters.open && !filters.maintenance) || (filters.open && station.status === 'open')
          || (filters.maintenance && station.status === 'maintenance'))),
    }),
    queryFn: async ({ signal }) => {
      const stations = new Map<string, Station>();
      let pages = 1;
      for (let page = 0; page < pages; page++) {
        const result = await stationService.list(signal, { page, size: 100, sort: 'id,asc' }, {
          latitude, longitude, radius_km: radius,
        });
        pages = result.total_pages;
        for (const station of result.content) {
          if (hasStationCoordinates(station)
            && station.lat >= south && station.lat <= north
            && Math.abs(wrap(station.lng - longitude)) <= halfLng) stations.set(station.id, station);
        }
      }
      return [...stations.values()];
    },
  });
  return { ...query, tooWide };
}
