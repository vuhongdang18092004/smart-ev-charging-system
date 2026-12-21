import { View } from 'react-native';
import { StatusBadge } from '@/src/components/base/StatusBadge';
import { JourneyMetrics } from './JourneyMetrics';
import { spacing } from '@/src/constants/theme';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import type { PreviewState } from '../hooks/useStationPreview';
import type { TripSuggestion } from '../types/tripWorkflow';

const fmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const leg = (km: number, min: number) => fmt.format(km) + ' km · ' + fmt.format(min) + ' phút';
const pin = (soc: number) => fmt.format(soc * 100) + '%';

export function StationPreviewDetails({ state, summary, clear }: {
  state: PreviewState; summary: TripSuggestion['result']['trip_summary']; clear: () => void;
}) {
  const colors = Colors[useColorScheme()];
  const { loading, data, error, retry } = state;
  if (!loading && !data && !error) return null;
  return <DriverCard density="compact" variant="outlined">
    {loading && <View accessibilityLiveRegion="polite"><StatusBadge tone="info" icon="hourglass-outline" label="Đang tính tuyến đường…" /></View>}
    {!!error && <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</ThemedText>}
    {retry && <BaseButton icon="refresh" disabled={loading} label="Thử lại" onPress={retry} />}
    {data && ('segment' in data ? <>
      {data.mode === 'NO_CHARGE_REQUIRED' && <>
        {summary.direct_distance_km != null && summary.direct_drive_time_min != null &&
          <ThemedText>A → B · {leg(summary.direct_distance_km, summary.direct_drive_time_min)}</ThemedText>}
        <ThemedText>B → Trạm (tím) · {leg(data.distance_km, data.drive_time_min)}</ThemedText>
      </>}
      <ThemedText type="defaultSemiBold">
        {data.mode === 'NEARBY' ? 'A → Trạm' : 'Tổng A → B → Trạm'} · {leg(data.total_distance_km, data.total_drive_time_min)}
      </ThemedText>
      {data.soc_on_arrival != null && <ThemedText>Pin dự kiến tại trạm · {pin(data.soc_on_arrival)}</ThemedText>}
      {!data.energy_feasible && <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>
        Không đủ pin để đến trạm mà vẫn giữ mức dự phòng. Hãy chọn trạm khác.
      </ThemedText>}
    </> : <View style={{ gap: spacing.sm }}>
      <StatusBadge tone="success" icon="checkmark-circle" label="Đã kiểm tra tuyến qua trạm" />
      <JourneyMetrics plan={data} />
      <ThemedText>A → Trạm · {leg(data.stops[0].distance_km, data.stops[0].driving_minutes)}</ThemedText>
      <ThemedText>Pin tại trạm · {pin(data.stops[0].arrival_soc)} → {pin(data.stops[0].departure_soc)}</ThemedText>
      <ThemedText>Trạm → B · {leg(data.distance_km - data.stops[0].distance_km,
        data.driving_minutes - data.stops[0].driving_minutes)}</ThemedText>
    </View>)}
    <BaseButton variant="ghost" size="sm" label="Bỏ chọn trạm" onPress={clear} />
  </DriverCard>;
}
