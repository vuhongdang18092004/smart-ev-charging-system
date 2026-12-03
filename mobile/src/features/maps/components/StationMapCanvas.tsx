import type { Region } from 'react-native-maps';
import type { Station } from '@/src/features/stations/types/stations';

export type MapPoint = [longitude: number, latitude: number];
export interface StationMapCanvasProps {
  stations: Station[];
  selectedId?: string;
  location?: MapPoint;
  initialRegion?: Region;
  cameraTarget?: Region;
  onRegionComplete?: (region: Region) => void;
  onSelect: (id: string) => void;
}

export default function StationMapCanvas(_props: StationMapCanvasProps) {
  return null;
}
