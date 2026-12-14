import type { Estimates } from '../utils/manualStations';
import type { Coordinates, SuggestionStation } from '../types/tripWorkflow';

export type CameraCommand = { target: 'hold' | 'fit' | 'location' | 'station' | 'blocked' };

export interface TripRouteMapProps {
  estimates?: Estimates;
  points: Coordinates[];
  extension?: Coordinates[];
  previewStationId?: string;
  stations?: SuggestionStation[];
  stops?: { station_id: string }[];
  reachable?: Coordinates[];
  beyondReserve?: Coordinates[];
  endLabel?: string;
  origin?: Coordinates;
  destination?: Coordinates | null;
  selectedStationId?: string;
  rejectedStationId?: string;
  pendingStationId?: string;
  onSelect?: (id: string) => void;
  location?: [number, number];
  command?: CameraCommand;
  topPadding?: number;
  bottomPadding?: number;
  compact?: boolean;
  cameraPaused?: boolean;
}

export function TripRouteMap(_props: TripRouteMapProps) {
  return null;
}
