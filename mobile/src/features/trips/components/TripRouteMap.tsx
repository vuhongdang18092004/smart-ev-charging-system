import type { Coordinates, SuggestionStation } from '../types/tripWorkflow';

export type CameraCommand = { target: 'fit' | 'location' | 'station' };

export interface TripRouteMapProps {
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
