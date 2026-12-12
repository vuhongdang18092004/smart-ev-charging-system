import type { Station } from '@/src/features/stations/types/stations';
import { distanceKm } from '../hooks/useViewportStations';

export type StationSort = 'distance' | 'price' | 'power';

export function sortStations(stations: Station[], sort: StationSort, position?: [number, number]) {
  return stations.map((station) => ({
    station,
    distance: position ? distanceKm(position[1], position[0], station.lat, station.lng) : undefined,
  })).sort((a, b) => {
    const delta = sort === 'distance' ? (a.distance ?? Infinity) - (b.distance ?? Infinity)
      : sort === 'price' ? (a.station.price_per_kwh ?? Infinity) - (b.station.price_per_kwh ?? Infinity)
        : (b.station.max_power_kw ?? -Infinity) - (a.station.max_power_kw ?? -Infinity);
    return delta || a.station.name.localeCompare(b.station.name, 'vi') || a.station.id.localeCompare(b.station.id);
  });
}
