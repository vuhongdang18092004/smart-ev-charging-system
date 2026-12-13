import { View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { formatVnd } from '@/src/lib/formatVnd';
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
  return <DriverCard tone="subtle">
    {loading && <ThemedText accessibilityLiveRegion="polite">Đang tính tuyến đường…</ThemedText>}
    {!!error && <ThemedText accessibilityRole="alert" style={{ color: colors.danger }}>{error}</ThemedText>}
    {retry && <BaseButton label="Thử lại" onPress={retry} />}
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
    </> : <View>
      <ThemedText type="defaultSemiBold">Đã kiểm tra · {leg(data.distance_km, data.estimated_minutes)}</ThemedText>
      <ThemedText>A → Trạm · {leg(data.stops[0].distance_km, data.stops[0].driving_minutes)}</ThemedText>
      <ThemedText>Pin tại trạm · {pin(data.stops[0].arrival_soc)} → {pin(data.stops[0].departure_soc)}</ThemedText>
      <ThemedText>Sạc {fmt.format(data.charging_minutes)} phút · {formatVnd(data.cost_vnd)}</ThemedText>
      <ThemedText>Trạm → B · {leg(data.distance_km - data.stops[0].distance_km,
        data.driving_minutes - data.stops[0].driving_minutes)}</ThemedText>
      <ThemedText>Pin dự kiến tại B · {pin(data.destination_soc)}</ThemedText>
    </View>)}
    <BaseButton secondary label="Bỏ chọn trạm" onPress={clear} />
  </DriverCard>;
}
