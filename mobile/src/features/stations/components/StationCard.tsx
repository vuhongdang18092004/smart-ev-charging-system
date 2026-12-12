import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { radius, sizing, spacing, typography } from '@/src/constants/theme';
import type { Station } from '../types/stations';
import { hasStationCoordinates, openStationDirections } from '../utils/stationLocation';
import { formatStationPrice } from '../utils/stationPrice';

export function stationPrice(station: Station) {
  return station.price_per_kwh == null ? DRIVER_COPY.unknownPrice : formatStationPrice(station.price_per_kwh);
}

export function StationCard({ station, onRemove }: { station: Station; onRemove?: () => void }) {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const open = station.status === 'open';
  const maintenance = station.status === 'maintenance';
  const status = Object.entries(DRIVER_COPY.stationStatuses).find(([key]) => key === station.status)?.[1];
  const badgeBg = open ? colors.success : colors.subtle;
  const badgeFg = open ? colors.tint : maintenance ? colors.warning : colors.icon;

  return (
    <DriverCard>
      <View style={styles.heading}>
        <View style={[styles.icon, { backgroundColor: colors.subtle }]}>
          <Ionicons name="flash" color={colors.tint} size={sizing.icon} />
        </View>
        <View style={styles.grow}>
          <ThemedText type="subtitle">{station.name}</ThemedText>
          <ThemedText style={{ color: colors.icon }} numberOfLines={2}>{station.address}</ThemedText>
        </View>
      </View>

      <View style={[styles.metrics, { backgroundColor: colors.subtle }]}>
        <View style={[styles.statusBadge, { backgroundColor: badgeBg }]}>
          <View style={[styles.dot, { backgroundColor: badgeFg }]} />
          <ThemedText style={[styles.badgeText, { color: badgeFg }]}>
            {status ?? DRIVER_COPY.unknownStatus}
          </ThemedText>
        </View>
        <ThemedText type="defaultSemiBold">{stationPrice(station)}</ThemedText>
      </View>

      <View style={styles.actions}>
        <BaseButton label="Chi tiết" icon="information-circle-outline" secondary style={styles.grow}
          onPress={() => router.push({ pathname: '/stations/[id]', params: { id: station.id } })} />
        {hasStationCoordinates(station) && <BaseButton label="Chỉ đường" icon="navigate-outline" style={styles.grow}
          onPress={() => openStationDirections(station)} />}
      </View>
      {onRemove && <BaseButton label="Bỏ yêu thích" icon="heart-dislike-outline" destructive onPress={onRemove} />}
    </DriverCard>
  );
}

const styles = StyleSheet.create({
  heading: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  icon: { width: 42, height: 42, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1, gap: 2 },
  metrics: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.control,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.sm + 2,
    paddingVertical: 4,
  },
  dot: { width: 7, height: 7, borderRadius: radius.pill },
  badgeText: { fontSize: typography.caption, fontFamily: 'Inter_600SemiBold' },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
