export type MapPoint = [longitude: number, latitude: number];
export interface MapRegion {
  latitude: number;
  longitude: number;
  latitudeDelta: number;
  longitudeDelta: number;
}

export function cameraBounds({ latitude, longitude, latitudeDelta, longitudeDelta }: MapRegion) {
  return {
    ne: [longitude + longitudeDelta / 2, Math.min(90, latitude + latitudeDelta / 2)],
    sw: [longitude - longitudeDelta / 2, Math.max(-90, latitude - latitudeDelta / 2)],
  };
}

// VietMap emits NE, SW in GeoJSON order. Fit the actual viewport, including across ±180°.
export function viewportRegion(bounds?: number[][]): MapRegion | undefined {
  const [east, north] = bounds?.[0] ?? [];
  const [west, south] = bounds?.[1] ?? [];
  if (![east, north, west, south].every(Number.isFinite) || north <= south || north > 90 || south < -90) return;
  const span = east - west;
  const longitudeDelta = Math.abs(span) >= 360 ? 360 : span < 0 ? span + 360 : span;
  if (!longitudeDelta) return;
  return {
    latitude: (north + south) / 2,
    longitude: ((west + longitudeDelta / 2 + 540) % 360) - 180,
    latitudeDelta: north - south,
    longitudeDelta,
  };
}

export function sameRegion(a: MapRegion, b: MapRegion) {
  const tolerance = 1e-6;
  return Math.abs(a.latitude - b.latitude) < tolerance && Math.abs(a.longitude - b.longitude) < tolerance
    && Math.abs(a.latitudeDelta - b.latitudeDelta) < tolerance && Math.abs(a.longitudeDelta - b.longitudeDelta) < tolerance;
}
