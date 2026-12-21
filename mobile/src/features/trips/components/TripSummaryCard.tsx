import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import Ionicons from '@expo/vector-icons/Ionicons';
import { MetricTile } from '@/src/components/base/MetricTile';
import { number as format, pointLabel } from './JourneyMetrics';
import { formatVnd } from '@/src/lib/formatVnd';
import { Tones } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { spacing } from '@/src/constants/theme';
import { TRIP_COPY as copy } from '../constants/tripCopy';
import type { Coordinates, TripPlanProgress, TripSuggestion } from '../types/tripWorkflow';

const titles = {
  NEARBY: 'Trạm sạc gần bạn',
  NO_CHARGE_REQUIRED: 'Đủ pin để đến đích',
  SINGLE_STOP_POSSIBLE: 'Hành trình cần một lần sạc',
  MULTI_STOP_REQUIRED: 'Hành trình cần nhiều điểm sạc',
  NO_FEASIBLE_SINGLE_STOP: 'Chưa có phương án sạc một lần',
  INSUFFICIENT_INITIAL_RANGE: 'Pin chưa vượt mức dự phòng',
};
const metric = (label: string, value: number | null | undefined, unit: string) =>
  value == null ? undefined : label + ' ' + format.format(value) + unit;

export function TripSummaryCard({ result, origin, destination, rejected, expired, radius, count, progress, expanded, toggle, notice, onHeight }: {
  expired?: boolean;
  origin?: Coordinates; destination?: Coordinates | null; rejected?: boolean;
  result: TripSuggestion['result']; radius: number; count: number; progress?: TripPlanProgress;
  expanded: boolean; toggle: () => void; notice?: string; onHeight: (height: number) => void;
}) {
  const tones = Tones[useColorScheme()];
  const { mode, trip_summary: summary, stations } = result;
  const range = metric('Tầm chạy', summary.initial_range_km, ' km');
  const battery = metric('Pin', summary.initial_soc == null ? null : summary.initial_soc * 100, '%');
  const distance = metric('Tuyến gốc', summary.direct_distance_km, ' km');
  const warning = mode === 'INSUFFICIENT_INITIAL_RANGE' || mode === 'NO_FEASIBLE_SINGLE_STOP';
  const plan = progress?.preview;
  const manualMetrics = plan ? [
    count + ' trạm · Có thể đến đích', metric('Tổng', plan.distance_km, ' km'),
    metric('Lái', plan.driving_minutes, ' phút'), metric('Sạc', plan.charging_minutes, ' phút'),
    'Chi phí sạc ' + formatVnd(plan.cost_vnd), metric('Tổng thời gian', plan.estimated_minutes, ' phút'), metric('Pin tại B', plan.destination_soc * 100, '%'),
  ] : [
    count + ' trạm · Đang lập kế hoạch', progress ? metric('Từ trạm cuối còn', progress.remaining_range_km, ' km') : distance,
    progress ? metric('Tổng tuyến đang xét', progress.last_leg?.total_distance_km, ' km') ?? distance : range,
    metric('Tối thiểu theo tuyến gốc', summary.minimum_charging_stops, ' lần sạc'), copy.rangeLegend,
  ];
  const items = {
    NEARBY: [stations.length + ' trạm phù hợp', metric('Bán kính', radius, ' km'), battery, range],
    NO_CHARGE_REQUIRED: [distance,
      metric('Pin đến đích', summary.soc_at_destination == null ? null : summary.soc_at_destination * 100, '%'),
      metric('Lái xe', summary.direct_drive_time_min, ' phút'), stations.length + ' trạm quanh đích'],
    SINGLE_STOP_POSSIBLE: [distance, stations.length + ' phương án', range, battery,
      metric('Dự phòng', summary.reserve_soc == null ? null : summary.reserve_soc * 100, '%')],
    MULTI_STOP_REQUIRED: manualMetrics,
    NO_FEASIBLE_SINGLE_STOP: [distance, range],
    INSUFFICIENT_INITIAL_RANGE: [battery, range],
  }[mode].filter((item): item is string => !!item);
  const primary = items.slice(0, 2);
  const extra = items.slice(2).filter(item => item !== battery && item !== range);

  const manual = mode === 'MULTI_STOP_REQUIRED';
  const tone = rejected ? tones.danger : warning || expired ? tones.warning : manual && !plan ? tones.ai
    : mode === 'NEARBY' ? tones.info : tones.brand;
  const title = rejected ? 'Điểm dừng bị từ chối' : expired ? 'Phương án đã hết hiệu lực'
    : manual && plan ? 'Đủ pin đến đích' : titles[mode];
  const subtitle = rejected ? (count ? 'Giữ nguyên các trạm đã chọn' : 'Chưa thêm trạm')
    : expired ? count + ' trạm · Cần xác minh lại' : primary.join(' · ');
  const hint = mode === 'INSUFFICIENT_INITIAL_RANGE' ? copy.insufficient
    : mode === 'NO_FEASIBLE_SINGLE_STOP' ? copy.noSingleStop : manual && !plan ? copy.manualLimit : undefined;

  return <View style={styles.overlay} onLayout={e => onHeight(e.nativeEvent.layout.height + spacing.sm)}>
    <DriverCard variant="elevated" density="compact" style={styles.card}>
      <ScrollView>
        <Pressable accessibilityRole="button" accessibilityHint={expanded ? 'Thu gọn' : 'Xem thêm thông số'} accessibilityState={{ expanded }} onPress={toggle}
          style={{ minHeight: 48, justifyContent: 'center' }}>
          <View style={styles.row}>
            <Ionicons name={warning || rejected || expired ? 'warning-outline' : manual ? 'git-branch-outline'
              : mode === 'NO_CHARGE_REQUIRED' ? 'checkmark-circle' : 'flash'} size={20} color={tone.foreground} />
            <ThemedText type="cardTitle" style={{ flex: 1, color: tone.foreground }}>{title}</ThemedText>
            <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={20} color={tone.foreground} />
          </View>
          <ThemedText type="caption">{subtitle}</ThemedText>
        </Pressable>
        {!!notice && <ThemedText type="label" accessibilityLiveRegion="polite">{notice}</ThemedText>}
        {expanded && <View style={styles.details}>
          {!!hint && <ThemedText type="body">{hint}</ThemedText>}
          {origin && <ThemedText type="label">A · {pointLabel(origin)}</ThemedText>}
          {mode !== 'NEARBY' && destination && <ThemedText type="label">B · {pointLabel(destination)}</ThemedText>}
          <View style={[styles.row, { flexWrap: 'wrap' }]}>
            {summary.initial_soc != null && <MetricTile density="compact" label="Pin ban đầu" tone="energy"
              value={format.format(summary.initial_soc * 100)} unit="%" />}
            {summary.initial_range_km != null && <MetricTile density="compact" label="Tầm chạy" tone="info"
              value={format.format(summary.initial_range_km)} unit="km" />}
          </View>
          {!rejected && !expired && extra.map(item =>
            <ThemedText key={item} type="body">{item}</ThemedText>)}
        </View>}
      </ScrollView>
    </DriverCard>
  </View>;
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: spacing.sm, left: spacing.md, right: spacing.md, maxHeight: '44%' },
  card: { padding: spacing.sm, flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  details: { gap: spacing.sm, paddingTop: spacing.sm },
});
