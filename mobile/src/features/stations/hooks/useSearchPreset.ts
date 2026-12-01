import { useLocalSearchParams } from 'expo-router';
import { useAuth } from '@/src/providers/AuthProvider';
import { useStationFilterStore } from '@/src/store/stationFilterStore';

export function useSearchPreset() {
  const { preset } = useLocalSearchParams<{ preset?: string }>();
  const { state } = useAuth();
  return useStationFilterStore((store) => {
    const saved = store.preset;
    return state.status === 'authenticated' && saved?.owner === state.user.id && saved?.id === preset ? saved : undefined;
  });
}
