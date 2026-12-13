import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { spacing } from '@/src/constants/theme';
import { TRIP_COPY as copy } from '../constants/tripCopy';
import type { TripSuggestion } from '../types/tripWorkflow';

const titles = {
  NEARBY: 'Trạm sạc gần bạn',
  NO_CHARGE_REQUIRED: 'Đủ pin để đến đích',
  SINGLE_STOP_POSSIBLE: 'Hành trình cần một lần sạc',
  MULTI_STOP_REQUIRED: 'Hành trình cần nhiều điểm sạc',
  NO_FEASIBLE_SINGLE_STOP: copy.noSingleStop,
  INSUFFICIENT_INITIAL_RANGE: copy.insufficient,
};
const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const metric = (label: string, value: number | null | undefined, unit: string) =>
  value == null ? undefined : label + ' ' + format.format(value) + unit;

export function TripSummaryCard({ result, radius, count, feasible, expanded, toggle, notice, onHeight }: {
  result: TripSuggestion['result']; radius: number; count: number; feasible: boolean;
  expanded: boolean; toggle: () => void; notice?: string; onHeight: (height: number) => void;
}) {
  const colors = Colors[useColorScheme()];
  const { mode, trip_summary: summary, stations } = result;
  const range = metric('Tầm chạy', summary.initial_range_km, ' km');
  const battery = metric('Pin', summary.initial_soc == null ? null : summary.initial_soc * 100, '%');
  const distance = metric('Tuyến gốc', summary.direct_distance_km, ' km');
  const warning = mode === 'INSUFFICIENT_INITIAL_RANGE' || mode === 'NO_FEASIBLE_SINGLE_STOP';
  const items = {
    NEARBY: [stations.length + ' trạm phù hợp', metric('Bán kính', radius, ' km'), battery, range],
    NO_CHARGE_REQUIRED: [distance, metric('Lái xe', summary.direct_drive_time_min, ' phút'),
      metric('Pin đến đích', summary.soc_at_destination == null ? null : summary.soc_at_destination * 100, '%'),
      stations.length + ' trạm quanh đích'],
    SINGLE_STOP_POSSIBLE: [distance, stations.length + ' phương án', range, battery,
      metric('Dự phòng', summary.reserve_soc == null ? null : summary.reserve_soc * 100, '%')],
    MULTI_STOP_REQUIRED: [count + ' trạm đã thêm', feasible ? 'Có thể đến đích' : 'Chưa đủ pin tới đích',
      distance, range, metric('Tối thiểu', summary.minimum_charging_stops, ' lần sạc'), copy.rangeLegend],
    NO_FEASIBLE_SINGLE_STOP: [distance, range],
    INSUFFICIENT_INITIAL_RANGE: [battery, range],
  }[mode].filter(Boolean);

  return <View style={styles.overlay} onLayout={e => onHeight(e.nativeEvent.layout.height + spacing.sm)}>
    <DriverCard style={styles.card}>
      <ScrollView>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={toggle}>
          <View style={styles.row}>
            <ThemedText type="defaultSemiBold" style={{ flex: 1, color: warning ? colors.warning : colors.text }}>
              {titles[mode]}
            </ThemedText>
            <ThemedText style={{ color: colors.tint }}>{expanded ? 'Thu gọn' : 'Xem thêm'}</ThemedText>
          </View>
          <ThemedText style={styles.metrics}>{(expanded ? items : items.slice(0, 2)).join(' · ')}</ThemedText>
        </Pressable>
        {!!notice && <ThemedText accessibilityLiveRegion="polite" style={[styles.metrics, { color: colors.warning }]}>{notice}</ThemedText>}
      </ScrollView>
    </DriverCard>
  </View>;
}

const styles = StyleSheet.create({
  overlay: { position: 'absolute', top: spacing.sm, left: spacing.md, right: spacing.md, maxHeight: '44%' },
  card: { padding: spacing.md, flexShrink: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  metrics: { fontSize: 13, lineHeight: 18, marginTop: 3 },
});
