import { Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { IconButton } from '@/src/components/base/IconButton';
import { MetricTile } from '@/src/components/base/MetricTile';
import { StatusBadge } from '@/src/components/base/StatusBadge';
import { pointLabel } from './JourneyMetrics';
import { spacing } from '@/src/constants/theme';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { formatVnd } from '@/src/lib/formatVnd';
import { TRIP_COPY as copy } from '../constants/tripCopy';
import type { Coordinates, TripPlanProgress, TripProgressStop, TripSuggestion } from '../types/tripWorkflow';

const distance = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const format = (n: number) => distance.format(n);
const percent = (n: number) => format(n * 100) + '%';
const drive = (km?: number, min?: number) => [
  km == null ? null : format(km) + ' km', min == null ? null : format(min) + ' phút lái',
].filter(Boolean).join(' · ');

export function RejectedLeg({ rejected }: { rejected: TripPlanProgress }) {
  const leg = rejected.last_leg;
  const from = rejected.stops[rejected.stops.length - 1]?.station_name ?? 'A';
  return <DriverCard tone="danger" density="compact">
    <StatusBadge label="Điểm dừng bị từ chối" icon="alert-circle" tone="danger" />
    <ThemedText type="defaultSemiBold">{from} → {rejected.blocked_station}</ThemedText>
    <ThemedText accessibilityRole="alert">{copy.stopUnreachable(rejected.blocked_station ?? '')}</ThemedText>
    <ThemedText>Tầm chạy từ {from} · {format(rejected.remaining_range_km)} km</ThemedText>
    {leg && <>
      <ThemedText>Cần {format(leg.distance_km)} km · Vượt {format(leg.excess_km)} km</ThemedText>
      <ThemedText>{leg.arrival_soc == null ? 'Không đủ pin tới trạm' : 'Pin dự kiến ' + percent(leg.arrival_soc)}
        {' · Dự phòng ' + percent(leg.reserve_soc)}</ThemedText>
    </>}
  </DriverCard>;
}

export function ManualTimeline({ result, origin, destination, manual, progress, busy, moveStop, editStops, select,
  showList, expired }: {
  expired?: boolean;
  result: TripSuggestion['result']; origin?: Coordinates; destination?: Coordinates | null;
  manual: TripProgressStop[]; progress?: TripPlanProgress; busy: boolean;
  moveStop: (i: number, offset: number) => void; editStops: (stops: TripProgressStop[]) => void;
  select: (id: string) => void; showList: () => void;
}) {
  const colors = Colors[useColorScheme()];
  const summary = result.trip_summary;
  const last = progress?.last_leg;
  const finalLeg = progress ? drive(last?.distance_km, last?.driving_minutes)
    : drive(summary.direct_distance_km ?? undefined, summary.direct_drive_time_min ?? undefined);
  return <View style={[styles.track, { borderColor: colors.tint }]}>
    <StatusBadge tone="info" icon="location" label="A · Xuất phát" />
    {!!origin && <ThemedText>{pointLabel(origin)}</ThemedText>}
    <ThemedText>{summary.initial_soc != null && 'Pin ' + percent(summary.initial_soc) + ' · '}
      Tầm chạy {format(summary.initial_range_km)} km</ThemedText>
    {manual.map((stop, index) => {
      const station = result.corridor_stations.find(item => item.station_id === stop.station_id);
      const connectors = station?.compatible_connectors ?? [];
      const verified = progress?.stops.find(item => item.station_id === stop.station_id);
      const reference = connectors.find(port => port.id === verified?.connector_id);
      return <View key={stop.station_id} style={styles.group}>
        {verified && <ThemedText style={{ color: colors.icon }}>↓ {drive(verified.distance_km, verified.driving_minutes)}</ThemedText>}
        <DriverCard density="compact" variant="outlined">
          <Pressable style={styles.link} accessibilityRole="button" accessibilityHint="Xem chi tiết và định vị trên bản đồ" onPress={() => select(stop.station_id)}>
            <ThemedText type="cardTitle" style={{ color: colors.primary }}>
              {index + 1} · {verified?.station_name ?? station?.station_name}  ↗
            </ThemedText>
          </Pressable>
          {reference && <ThemedText type="label">Cổng tham chiếu · {[reference.code || reference.name, reference.current_type].filter(Boolean).join(' · ')}</ThemedText>}
          {verified && <>
            <View style={styles.row}>
              <StatusBadge icon="battery-half" tone="warning" label={'Pin đến ' + percent(verified.arrival_soc)} />
              <StatusBadge icon="battery-charging" tone="energy" label={'Sau sạc ' + percent(verified.departure_soc)} />
            </View>
            <ThemedText type="body">{[
              verified.power_kw == null ? null : format(verified.power_kw) + ' kW hiệu dụng',
              verified.energy_kwh == null ? null : 'Nạp ' + format(verified.energy_kwh) + ' kWh',
            ].filter(Boolean).join(' · ')}</ThemedText>
            <View style={styles.row}>
              {verified.charging_minutes != null && <MetricTile density="compact" tone="warning" label="Sạc"
                value={format(verified.charging_minutes)} unit="phút" />}
              {verified.cost_vnd != null && <MetricTile density="compact" tone="brand" label="Chi phí sạc" value={formatVnd(verified.cost_vnd)} />}
            </View>
          </>}
          <View style={styles.row}>
            <IconButton variant="soft" icon="arrow-up" accessibilityLabel={copy.moveStopUp + ' · ' + (index + 1)}
              disabled={busy || index === 0} onPress={() => moveStop(index, -1)} />
            <IconButton variant="soft" icon="arrow-down" accessibilityLabel={copy.moveStopDown + ' · ' + (index + 1)}
              disabled={busy || index === manual.length - 1} onPress={() => moveStop(index, 1)} />
            <IconButton variant="soft" tone="danger" icon="trash-outline" accessibilityLabel={copy.removeStop + ' · ' + (index + 1)}
              disabled={busy} onPress={() => editStops(manual.filter(item => item.station_id !== stop.station_id))} />
          </View>
        </DriverCard>
      </View>;
    })}
    {progress && <ThemedText>{copy.remainingRange(format(progress.remaining_range_km))}</ThemedText>}
    {!!finalLeg && <ThemedText style={{ color: colors.icon }}>↓ {finalLeg}</ThemedText>}
    <StatusBadge icon="flag" tone={progress?.preview && !expired ? 'success' : 'warning'} label="B · Điểm đến" />
    {!!destination && <ThemedText>{pointLabel(destination)}</ThemedText>}
    {expired ? <ThemedText type="bodyStrong">Cần xác minh lại phương án đã hết hiệu lực.</ThemedText>
      : progress?.preview ? <ThemedText type="bodyStrong">Có thể đến đích · Pin tại B · {percent(progress.preview.destination_soc)}</ThemedText>
      : <>
        <ThemedText>{copy.moreChargingNeeded}</ThemedText>
        {last && <ThemedText>Chặng cuối vượt tầm chạy {format(last.excess_km)} km</ThemedText>}
        {manual.length < 5 ? <BaseButton label="Chọn trạm tiếp theo" onPress={showList} />
          : <ThemedText>Đã đủ 5 điểm dừng. Hãy điều chỉnh các trạm đã chọn.</ThemedText>}
      </>}
  </View>;
}

const styles = StyleSheet.create({
  track: { marginLeft: spacing.xs, paddingLeft: spacing.md, borderLeftWidth: 2, gap: spacing.sm },
  group: { gap: spacing.sm },
  link: { minHeight: 48, justifyContent: 'center' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
