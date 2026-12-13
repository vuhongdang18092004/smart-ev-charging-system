import type { MapPoint, MapRegion } from '../utils/mapRegion';
import type { Station } from '@/src/features/stations/types/stations';

export type { MapPoint } from '../utils/mapRegion';
export interface StationMapCanvasProps {
  stations: Station[];
  selectedId?: string;
  location?: MapPoint;
  initialRegion?: MapRegion;
  cameraTarget?: MapRegion;
  onRegionComplete?: (region: MapRegion) => void;
  onSelect: (id: string) => void;
}

export default function StationMapCanvas(_props: StationMapCanvasProps) {
  return null;
}
