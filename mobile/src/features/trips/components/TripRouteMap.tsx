import type { Coordinates } from '../types/tripWorkflow';

export interface TripRouteMapProps {
  points: Coordinates[];
  reachable?: Coordinates[];
  beyondReserve?: Coordinates[];
  endLabel?: string;
  compact?: boolean;
}

export function TripRouteMap(_props: TripRouteMapProps) {
  return null;
}
