import type { Coordinates } from '../types/tripWorkflow';
import type { SavedTripDetail } from '../schemas/savedTripDetail';

export interface SavedTripMapProps {
  origin: { latitude?: number | null; longitude?: number | null };
  destination: { latitude?: number | null; longitude?: number | null };
  geometry: Coordinates[];
  stops: NonNullable<SavedTripDetail['plan']>['stops'];
}

export function SavedTripMap(_props: SavedTripMapProps) {
  return null;
}
