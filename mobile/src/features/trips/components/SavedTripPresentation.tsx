import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors, Tones } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { radius, spacing } from '@/src/constants/theme';
import type { SavedTripDetail } from '../schemas/savedTripDetail';
import { savedTripStationId } from '../utils/savedTripDirections';

type Icon = keyof typeof Ionicons.glyphMap;
type Stop = NonNullable<SavedTripDetail['plan']>['stops'][number];
const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const metric = (value: number | null | undefined, unit: string) =>
  value == null ? '—' : format.format(value) + ' ' + unit;

export function SavedTripOverview({ trip }: { trip: SavedTripDetail }) {
  const scheme = useColorScheme();
  const colors = Colors[scheme];
  const brand = Tones[scheme].brand;
  const plan = trip.plan;
  return <View style={[styles.hero, { backgroundColor: brand.background, borderColor: brand.border }]}>
    <View style={styles.heroHeading}>
      <View style={[styles.heroIcon, { backgroundColor: colors.primary }]}>
        <Ionicons name="navigate" size={24} color={colors.onPrimary} />
      </View>
      <View style={styles.grow}>
        <ThemedText type="label" style={{ color: brand.foreground }}>HÀNH TRÌNH ĐÃ LƯU</ThemedText>
        <ThemedText type="sectionTitle">Tổng quan hành trình</ThemedText>
      </View>
    </View>
    <View style={styles.date}>
      <Ionicons name="calendar-outline" size={16} color={colors.textSecondary} />
      <ThemedText type="caption" style={{ color: colors.textSecondary }}>
        {new Date(trip.created_at).toLocaleString('vi-VN')}
      </ThemedText>
    </View>
    <View style={styles.metrics}>
      <Metric icon="map-outline" label="Quãng đường" value={metric(plan?.distance_km, 'km')} />
      <Metric icon="time-outline" label="Tổng thời gian" value={metric(plan?.total_minutes, 'phút')} />
      <Metric icon="flash-outline" label="Trạm sạc" value={plan?.stopsComplete ? String(plan.stops.length) : '—'} />
    </View>
    {plan?.cost_vnd != null && <View style={styles.date}>
      <Ionicons name="wallet-outline" size={17} color={colors.textSecondary} />
      <ThemedText type="label">Chi phí sạc · {metric(plan.cost_vnd, 'VND')}</ThemedText>
    </View>}
    {(plan?.driving_minutes != null || plan?.charging_minutes != null || plan?.energy_kwh != null) &&
      <View style={[styles.breakdown, { borderColor: colors.divider }]}>
        {plan.driving_minutes != null && <ThemedText type="caption">Di chuyển · {metric(plan.driving_minutes, 'phút')}</ThemedText>}
        {plan.charging_minutes != null && <ThemedText type="caption">Sạc · {metric(plan.charging_minutes, 'phút')}</ThemedText>}
        {plan.energy_kwh != null && <ThemedText type="caption">Năng lượng · {metric(plan.energy_kwh, 'kWh')}</ThemedText>}
      </View>}
  </View>;
}

function Metric({ icon, label, value }: { icon: Icon; label: string; value: string }) {
  const colors = Colors[useColorScheme()];
  return <View style={[styles.metric, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
    <Ionicons name={icon} size={18} color={colors.tint} />
    <ThemedText type="defaultSemiBold">{value}</ThemedText>
    <ThemedText type="caption" style={{ color: colors.textSecondary }}>{label}</ThemedText>
  </View>;
}

export function SavedTripTimeline({ trip, onStation }: { trip: SavedTripDetail; onStation: (id: string) => void }) {
  const colors = Colors[useColorScheme()];
  const plan = trip.plan;
  return <View style={styles.section}>
    <View style={styles.sectionHeading}>
      <Ionicons name="git-branch-outline" size={22} color={colors.tint} />
      <ThemedText type="sectionTitle">Lộ trình</ThemedText>
    </View>
    <View style={styles.timeline}>
      <TimelineItem marker="A" label="Điểm xuất phát" address={trip.origin.address} />
      {plan?.stops.map(stop => <TimelineItem key={stop.sequence} marker={String(stop.sequence)}
        label="Trạm sạc" address={stop.address} stop={stop} onStation={onStation} />)}
      <TimelineItem marker="B" label="Điểm đến" address={trip.destination.address} last />
    </View>
    {!plan && <ThemedText type="caption" style={{ color: colors.textSecondary }}>Chưa có phương án đã lưu.</ThemedText>}
    {plan && !plan.stopsComplete && <ThemedText type="caption" style={{ color: colors.warning }}>
      Danh sách điểm dừng chưa đầy đủ.
    </ThemedText>}
  </View>;
}

function TimelineItem({ marker, label, address, stop, onStation, last }: {
  marker: string; label: string; address?: string | null; stop?: Stop; onStation?: (id: string) => void; last?: boolean;
}) {
  const scheme = useColorScheme();
  const colors = Colors[scheme];
  const tone = stop ? Tones[scheme].energy : Tones[scheme].brand;
  const stationId = savedTripStationId(stop?.station_id);
  return <View style={styles.timelineRow}>
    {!last && <View style={[styles.line, { backgroundColor: colors.borderStrong }]} />}
    <View style={[styles.marker, { backgroundColor: tone.background, borderColor: tone.border }]}>
      <ThemedText type="label" style={{ color: tone.foreground }}>{marker}</ThemedText>
    </View>
    <View style={[styles.stopCard, { backgroundColor: colors.surface, borderColor: colors.divider }]}>
      <ThemedText type="caption" style={{ color: colors.textSecondary }}>{label}</ThemedText>
      {stop ? <>
        {stationId ? <Pressable accessibilityRole="link" onPress={() => onStation?.(stationId)} style={styles.link}>
          <ThemedText type="cardTitle" style={{ color: colors.tint, textDecorationLine: 'underline', flexShrink: 1 }}>
            {stop.station_name || 'Trạm sạc'}
          </ThemedText>
          <Ionicons name="chevron-forward" size={16} color={colors.tint} />
        </Pressable> : <>
          <ThemedText type="cardTitle">{stop.station_name || 'Trạm sạc'}</ThemedText>
          <ThemedText type="caption" style={{ color: colors.textSecondary }}>Chi tiết trạm không khả dụng</ThemedText>
        </>}
        <ThemedText type="caption" style={{ color: colors.textSecondary }}>{address || 'Chưa có địa chỉ'}</ThemedText>
        <View style={[styles.divider, { backgroundColor: colors.divider }]} />
        <View style={styles.stopMetrics}>
          <StopMetric icon="flash-outline" label="Công suất" value={metric(stop.power_kw, 'kW')} />
          <StopMetric icon="time-outline" label="Thời gian sạc" value={metric(stop.charging_minutes, 'phút')} />
          <StopMetric icon="cash-outline" label="Giá điện" value={metric(stop.price_per_kwh, 'VND/kWh')} />
          <StopMetric icon="hardware-chip-outline" label="Cổng sạc"
            value={[stop.connector_code || stop.connector_name, stop.current_type].filter(Boolean).join(' · ') || '—'} />
        </View>
        {stop.arrival_soc != null && stop.departure_soc != null && <ThemedText type="caption">
          Pin · {metric(stop.arrival_soc * 100, '%')} → {metric(stop.departure_soc * 100, '%')}
        </ThemedText>}
        {stop.energy_kwh != null && <ThemedText type="caption">Năng lượng · {metric(stop.energy_kwh, 'kWh')}</ThemedText>}
        {stop.cost_vnd != null && <ThemedText type="caption">Chi phí · {metric(stop.cost_vnd, 'VND')}</ThemedText>}
      </> : <ThemedText type="cardTitle">{address || 'Chưa có địa chỉ'}</ThemedText>}
    </View>
  </View>;
}

function StopMetric({ icon, label, value }: { icon: Icon; label: string; value: string }) {
  const colors = Colors[useColorScheme()];
  return <View style={styles.stopMetric}>
    <Ionicons name={icon} size={16} color={colors.textSecondary} />
    <View style={styles.grow}>
      <ThemedText type="caption" style={{ color: colors.textSecondary }}>{label}</ThemedText>
      <ThemedText type="label">{value}</ThemedText>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  hero: { borderWidth: 1, borderRadius: radius.hero, padding: spacing.lg, gap: spacing.md },
  heroHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heroIcon: { width: 48, height: 48, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, minWidth: 0 },
  date: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  metrics: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  breakdown: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: spacing.sm },
  metric: { flexGrow: 1, flexBasis: 90, borderWidth: 1, borderRadius: radius.control, padding: spacing.sm, gap: spacing.xs },
  section: { gap: spacing.md },
  sectionHeading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  timeline: { position: 'relative', gap: spacing.md },
  line: { position: 'absolute', left: 15, top: 32, bottom: -spacing.md, width: 2 },
  timelineRow: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  marker: { width: 32, height: 32, borderRadius: radius.pill, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  stopCard: { flex: 1, minWidth: 0, borderWidth: 1, borderRadius: radius.card, padding: spacing.md, gap: spacing.xs },
  link: { flexDirection: 'row', alignItems: 'center', alignSelf: 'flex-start', gap: spacing.xs, minHeight: 36 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: spacing.xs },
  stopMetrics: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  stopMetric: { flexGrow: 1, flexBasis: 125, flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
});
