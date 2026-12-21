import { useRouter } from 'expo-router';
import type { Station } from '../types/stations';
import { hasStationCoordinates, openStationDirections } from '../utils/stationLocation';
import { StationCard } from './StationCard';

// Only search results, the secondary map and favorites support external directions.
export function StationResult({ station, onRemove, busy, loading }: {
  station: Station; onRemove?: () => void; busy?: boolean; loading?: boolean;
}) {
  const router = useRouter();
  const variant = onRemove ? { variant: 'favorite' as const, onRemove, busy, loading } : { variant: 'default' as const };
  return <StationCard station={station} {...variant}
    onDetail={() => router.push({ pathname: '/stations/[id]', params: { id: station.id } })}
    onDirections={hasStationCoordinates(station) ? () => openStationDirections(station) : undefined} />;
}
