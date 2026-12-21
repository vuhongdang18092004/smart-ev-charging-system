import { StyleSheet, View } from 'react-native';
import { MetricTile } from '@/src/components/base/MetricTile';
import { spacing } from '@/src/constants/theme';
import { formatVnd } from '@/src/lib/formatVnd';
import type { Coordinates, TripPlanPreview } from '../types/tripWorkflow';

export const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

export function pointLabel(point?: Coordinates & { address?: string }) {
  return point?.address?.trim() || (point && [point.latitude.toFixed(5), point.longitude.toFixed(5)].join(', '));
}

type Totals = Pick<TripPlanPreview, 'distance_km' | 'driving_minutes' | 'charging_minutes' |
  'estimated_minutes' | 'cost_vnd' | 'destination_soc'> & { stops: unknown[] };

export function JourneyMetrics({ plan }: { plan: Totals }) {
  return <View style={styles.grid}>
    <MetricTile density="compact" icon="map-outline" tone="info" label="Tổng đường đi" value={number.format(plan.distance_km)} unit="km" />
    <MetricTile density="compact" icon="time-outline" label="Tổng thời gian" value={number.format(plan.estimated_minutes)} unit="phút" />
    {plan.driving_minutes != null && <MetricTile density="compact" label="Lái xe" value={number.format(plan.driving_minutes)} unit="phút" />}
    {plan.charging_minutes != null && <MetricTile density="compact" tone="warning" label="Thời gian sạc" value={number.format(plan.charging_minutes)} unit="phút" />}
    <MetricTile density="compact" tone="ai" label="Điểm dừng" value={plan.stops.length} />
    <MetricTile density="compact" tone="energy" label="Pin tại đích" value={number.format(plan.destination_soc * 100)} unit="%" />
    <MetricTile density="compact" icon="wallet-outline" tone="brand" label="Tổng chi phí sạc" value={formatVnd(plan.cost_vnd)} />
  </View>;
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
