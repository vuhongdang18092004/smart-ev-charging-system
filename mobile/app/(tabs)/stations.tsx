import { useLocalSearchParams } from 'expo-router';
import { StationDiscoveryScreen } from '@/src/features/maps/screens/StationDiscoveryScreen';
import { StationSearchScreen } from '@/src/features/stations/screens/StationSearchScreen';

export default function Stations() {
  const { q, preset } = useLocalSearchParams<{ q?: string; preset?: string }>();
  return q || preset ? <StationSearchScreen /> : <StationDiscoveryScreen />;
}
