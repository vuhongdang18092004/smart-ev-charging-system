import type { MapPoint } from '../../maps/utils/mapRegion';
import type { Coordinates } from '../types/tripWorkflow';
import type { TripRouteMapProps } from '../components/TripRouteMap';

function valid(value: Partial<Coordinates> | null | undefined): value is Coordinates {
  if (!value) return false;
  const { longitude, latitude } = value;
  return typeof longitude === 'number' && Math.abs(longitude) <= 180
    && typeof latitude === 'number' && Math.abs(latitude) <= 90;
}

const point = ({ longitude, latitude }: Coordinates): MapPoint => [longitude, latitude];

function mapBounds() {
  const bounds = { west: Infinity, east: -Infinity, south: Infinity, north: -Infinity };
  function include([lng, lat]: MapPoint) {
    bounds.west = Math.min(bounds.west, lng);
    bounds.east = Math.max(bounds.east, lng);
    bounds.south = Math.min(bounds.south, lat);
    bounds.north = Math.max(bounds.north, lat);
  }
  return { bounds, include };
}

export function tripPath({ points, extension, reachable, beyondReserve }: Pick<TripRouteMapProps,
  'points' | 'extension' | 'reachable' | 'beyondReserve'>) {
  const routeValid = points.length >= 2 && points.every(valid);
  const lines: { id: string; shape: { type: 'LineString'; coordinates: MapPoint[] } }[] = [];
  function line(id: string, path?: Coordinates[]) {
    if (path && path.length > 1 && path.every(valid)) {
      lines.push({ id, shape: { type: 'LineString', coordinates: path.map(point) } });
    }
  }
  if (reachable === undefined) line('route', points);
  else line('reachable', reachable);
  line('beyond', beyondReserve);
  line('extension', extension);

  const pathBounds = mapBounds();
  if (routeValid) points.forEach(p => pathBounds.include(point(p)));
  if (extension?.length && extension.every(valid)) extension.forEach(p => pathBounds.include(point(p)));
  return { lines, routeValid, pathBounds: pathBounds.bounds };
}

export function tripMapGeometry({ points, estimates, extension, previewStationId, reachable, beyondReserve, stations, stops, endLabel, origin, destination, rejectedStationId, pendingStationId }: TripRouteMapProps,
  path = tripPath({ points, extension, reachable, beyondReserve })) {
  const { lines, routeValid, pathBounds } = path;
  const start = origin ?? (routeValid ? points[0] : undefined);
  const end = destination === undefined && routeValid ? points[points.length - 1] : destination;
  const { bounds, include } = mapBounds();
  const blocked = mapBounds();
  if (rejectedStationId) lines.find(line => line.id === 'beyond')?.shape.coordinates.forEach(blocked.include);
  Object.assign(bounds, pathBounds);
  const markers: { id: string; coordinate: MapPoint; label: string; symbol: string; logo?: string | null; station?: boolean; warning?: boolean; estimate?: 'near' | 'far' | 'unknown'; numbered?: boolean }[] = [];
  const order = new Map(stops?.map(({ station_id }, index) => [station_id, index + 1]));
  const seen = new Set<string>();
  for (const station of stations ?? []) {
    const { station_id: id, latitude, longitude, station_name } = station;
    const index = order.get(id);
    if (seen.has(id) || latitude == null || longitude == null || !valid(station)) continue;
    seen.add(id);
    const coordinate: MapPoint = [longitude, latitude];
    const estimate = estimates?.get(id)?.state;
    markers.push({ id, coordinate, station: true, estimate, logo: station.operator_logo_url,
      warning: id === rejectedStationId, numbered: !!index && id !== rejectedStationId,
      symbol: id === rejectedStationId ? '×' : id === pendingStationId ? '…' : index ? String(index)
        : estimate === 'unknown' ? '?' : estimate === 'far' ? '≈' : station.rank != null ? '⚡' + station.rank : '⚡',
      label: id === rejectedStationId ? station_name + " · Bị từ chối" : index ? index + '. ' + station_name : station_name });
  }
  const limit = beyondReserve?.[0];
  if (limit && beyondReserve.length > 1 && valid(limit)) {
    markers.push({ id: 'limit', coordinate: point(limit), label: 'Giới hạn quãng đường khả dụng', symbol: '!' });
  }
  if (valid(start)) markers.push({ id: 'start', coordinate: point(start), label: 'Điểm bắt đầu', symbol: 'A' });
  if (valid(end)) markers.push({ id: 'end', coordinate: point(end), label: endLabel ?? 'Điểm đến', symbol: 'B' });
  markers.forEach(marker => {
    if (!previewStationId || !marker.station || marker.id === previewStationId) include(marker.coordinate);
  });
  if (!Number.isFinite(bounds.west)) return null;
  return { lines, markers, ...bounds, blockedBounds: Number.isFinite(blocked.bounds.west) ? blocked.bounds : undefined };
}
