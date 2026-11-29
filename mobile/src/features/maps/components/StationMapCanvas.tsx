import type { Station } from '@/src/features/stations/types/stations';

export type MapPoint = [longitude: number, latitude: number];
export interface StationMapCanvasProps {
  stations: Station[];
  selectedId?: string;
  location?: MapPoint;
  styleUrl: string;
  onSelect: (id: string) => void;
  onFail: () => void;
}

export default function StationMapCanvas(_props: StationMapCanvasProps) {
  return null;
}
