import type { MapPoint } from '../../maps/utils/mapRegion';
import type { Coordinates } from '../types/tripWorkflow';
import type { TripRouteMapProps } from '../components/TripRouteMap';

function valid({ longitude, latitude }: Partial<Coordinates>): boolean {
  return typeof longitude === 'number' && Math.abs(longitude) <= 180
    && typeof latitude === 'number' && Math.abs(latitude) <= 90;
}

const point = ({ longitude, latitude }: Coordinates): MapPoint => [longitude, latitude];

export function tripMapGeometry({ points, reachable, beyondReserve, stations, stops, endLabel }: TripRouteMapProps) {
  if (points.length < 2 || !points.every(valid)) return null;
  const lines: { id: string; shape: { type: 'LineString'; coordinates: MapPoint[] } }[] = [];
  function line(id: string, path?: Coordinates[]) {
    if (path && path.length > 1 && path.every(valid)) {
      lines.push({ id, shape: { type: 'LineString', coordinates: path.map(point) } });
    }
  }
  if (reachable === undefined) line('route', points);
  else line('reachable', reachable);
  line('beyond', beyondReserve);

  let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
  function include([lng, lat]: MapPoint) {
    west = Math.min(west, lng);
    east = Math.max(east, lng);
    south = Math.min(south, lat);
    north = Math.max(north, lat);
  }
  points.forEach(p => include(point(p)));
  const markers: { id: string; coordinate: MapPoint; label: string; symbol: string }[] = [];
  const order = new Map(stops?.map(({ station_id }, index) => [station_id, index + 1]));
  const seen = new Set<string>();
  for (const station of stations ?? []) {
    const { station_id: id, latitude, longitude, station_name } = station;
    const index = order.get(id);
    if (seen.has(id) || (order.size && !index) || latitude == null || longitude == null || !valid(station)) continue;
    seen.add(id);
    const coordinate: MapPoint = [longitude, latitude];
    include(coordinate);
    markers.push({ id, coordinate, symbol: index ? String(index) : '⚡',
      label: index ? index + '. ' + station_name : station_name });
  }
  const limit = beyondReserve?.[0];
  if (limit && beyondReserve.length > 1 && valid(limit)) {
    markers.push({ id: 'limit', coordinate: point(limit), label: 'Giới hạn quãng đường khả dụng', symbol: '!' });
  }
  markers.push({ id: 'start', coordinate: point(points[0]), label: 'Điểm bắt đầu', symbol: 'A' },
    { id: 'end', coordinate: point(points[points.length - 1]), label: endLabel ?? 'Điểm đến', symbol: 'B' });
  return { lines, markers, west, east, south, north };
}
