import { distanceKm } from '../../maps/utils/distanceKm';
import type { Coordinates, SuggestionStation, TripProgressStop } from '../types/tripWorkflow';

export type Estimate = { state: 'near' | 'far' | 'unknown'; km?: number; from: string };
export type Estimates = Map<string, Estimate>;

export function estimateStations(stations: SuggestionStation[], stops: TripProgressStop[],
  origin: Coordinates, range?: number): Estimates {
  const last = stops[stops.length - 1];
  const previous = last && stations.find(item => item.station_id === last.station_id);
  const start = last ? previous : origin;
  const from = last ? previous?.station_name ?? 'trạm cuối' : 'A';
  const estimates: Estimates = new Map();
  for (const station of stations) {
    if (stops.some(s => s.station_id === station.station_id)) continue;
    const km = start?.latitude != null && start.longitude != null && station.latitude != null && station.longitude != null
      ? distanceKm(start.latitude, start.longitude, station.latitude, station.longitude) : undefined;
    estimates.set(station.station_id, { from, km,
      state: km == null || !Number.isFinite(km) || range == null ? 'unknown' : km <= range ? 'near' : 'far' });
  }
  return estimates;
}

// Stable groups preserve the original corridor order within each estimate.
export function candidateOrder(stations: SuggestionStation[], estimates?: Estimates) {
  if (!estimates) return stations;
  const priority = (id: string) => {
    const item = estimates.get(id);
    return item ? { near: 0, unknown: 1, far: 2 }[item.state] : 3;
  };
  return [...stations].sort((a, b) => priority(a.station_id) - priority(b.station_id));
}
