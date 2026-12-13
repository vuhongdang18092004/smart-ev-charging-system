import type { Coordinates, SuggestionStation } from '../types/tripWorkflow';

export interface TripRouteMapProps {
  points: Coordinates[];
  stations?: SuggestionStation[];
  stops?: { station_id: string }[];
  reachable?: Coordinates[];
  beyondReserve?: Coordinates[];
  endLabel?: string;
  compact?: boolean;
}

export function TripRouteMap(_props: TripRouteMapProps) {
  return null;
}
