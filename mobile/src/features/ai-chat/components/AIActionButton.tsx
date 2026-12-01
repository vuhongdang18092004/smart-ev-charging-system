import { useState } from 'react';
import { useRouter } from 'expo-router';
import { randomUUID } from 'expo-crypto';
import { BaseButton } from '@/src/components/base/BaseButton';
import { ThemedText } from '@/components/themed-text';
import { useAuth } from '@/src/providers/AuthProvider';
import { stationService } from '@/src/features/stations/services/stationService';
import { useCurrentPosition } from '@/src/features/maps/hooks/useCurrentPosition';
import { hasStationCoordinates, openStationDirections } from '@/src/features/stations/utils/stationLocation';
import { useStationFilterStore } from '@/src/store/stationFilterStore';
import { actionRoute, actionSchema } from '../utils/actions';

export function AIActionButton({ value }: { value: unknown }) {
  const router = useRouter();
  const { state } = useAuth();
  const { locate } = useCurrentPosition();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const parsed = actionSchema.safeParse(value);
  if (!parsed.success) {
    return <ThemedText>Thao tác này chưa được hỗ trợ.</ThemedText>;
  }
  const action = parsed.data;
  async function open() {
    if (busy || state.status !== 'authenticated') return;
    setBusy(true);
    setError('');
    try {
      if (action.type === 'OPEN_NAVIGATION') {
        const detail = await stationService.detail(action.payload.station_id, new AbortController().signal);
        if (!hasStationCoordinates(detail.station)) throw new Error();
        openStationDirections(detail.station);
        return;
      }
      let preset: string | undefined;
      if ((action.type === 'OPEN_STATION_SEARCH' || action.type === 'OPEN_MAP') && 'filters' in action.payload) {
        const { filters, current_location, location_name } = action.payload;
        const point = current_location ? await locate() : undefined;
        if (current_location && !point) {
          setError('Không lấy được vị trí hiện tại. Hãy kiểm tra quyền và dịch vụ vị trí.');
          return;
        }
        preset = randomUUID();
        useStationFilterStore.getState().applyPreset({ id: preset, owner: state.user.id, label: location_name,
          criteria: point ? { ...filters, longitude: point[0], latitude: point[1] } : filters });
      }
      const route = actionRoute(action, preset);
      if (!route) throw new Error();
      router.push(route);
    } catch {
      setError('Không mở được màn hình hoặc trạm đã thay đổi.');
    } finally {
      setBusy(false);
    }
  }
  return <>
    <BaseButton secondary icon="chevron-forward-outline" label={action.label} disabled={busy} onPress={() => void open()} />
    {!!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
  </>;
}
