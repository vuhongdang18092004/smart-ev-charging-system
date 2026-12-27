type Location = { latitude?: number | null; longitude?: number | null; address?: string | null };
type Stop = Location & { sequence: number };
export type DirectionsSegment = { url: string; from: number; to: number };

export function savedTripStationId(id?: string | null): string | undefined {
  return id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id) ? id : undefined;
}

export async function openSavedTripDirections(url: string, open: (url: string) => Promise<unknown>): Promise<boolean> {
  try {
    await open(url);
    return true;
  } catch {
    return false;
  }
}

function locationValue(location: Location | null | undefined): string | undefined {
  if (!location) return undefined;
  const { latitude, longitude } = location;
  if (typeof latitude === 'number' && Number.isFinite(latitude) && Math.abs(latitude) <= 90 &&
      typeof longitude === 'number' && Number.isFinite(longitude) && Math.abs(longitude) <= 180) {
    return latitude + ',' + longitude;
  }
  const address = location.address?.trim();
  // A pipe is the waypoint separator, even after URL decoding.
  return address && address.length >= 3 && !address.includes('|') ? address : undefined;
}

function directionsUrl(points: string[]): string {
  const params = new URLSearchParams({
    api: '1', origin: points[0], destination: points[points.length - 1], travelmode: 'driving',
  });
  if (points.length > 2) params.set('waypoints', points.slice(1, -1).join('|'));
  return 'https://www.google.com/maps/dir/?' + params.toString();
}

// Mobile browsers support at most three intermediate waypoints per URL.
export function savedTripDirections(origin: Location, stops: Stop[], destination: Location, stopsComplete: boolean):
  DirectionsSegment[] | undefined {
  if (!stopsComplete || !stops.every((stop, index) => stop.sequence === index + 1)) return undefined;
  const values = [origin, ...stops, destination].map(locationValue);
  if (values.some(value => !value)) return undefined;
  const points = values as string[];
  const segments: DirectionsSegment[] = [];
  for (let from = 0; from < points.length - 1;) {
    let to = Math.min(from + 4, points.length - 1);
    let url = directionsUrl(points.slice(from, to + 1));
    while (url.length > 2048 && to > from + 1) {
      to--;
      url = directionsUrl(points.slice(from, to + 1));
    }
    if (url.length > 2048) return undefined;
    segments.push({ url, from, to });
    from = to;
  }
  return segments;
}
