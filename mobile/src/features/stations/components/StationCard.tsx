import Ionicons from '@expo/vector-icons/Ionicons';
import { useRouter } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { radius, sizing, spacing } from '@/src/constants/theme';
import type { Station } from '../types/stations';
import { hasStationCoordinates, openStationDirections } from '../utils/stationLocation';

const priceFormat = new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 2 });

export function stationPrice(station: Station) {
  return station.price_per_kwh == null ? DRIVER_COPY.unknownPrice : `${priceFormat.format(station.price_per_kwh)}/kWh`;
}

export function StationCard({ station, onRemove }: { station: Station; onRemove?: () => void }) {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const open = station.status === 'open';
  const status = Object.entries(DRIVER_COPY.stationStatuses).find(([key]) => key === station.status)?.[1];
  return (
    <DriverCard>
      <View style={styles.heading}>
        <View style={[styles.icon, { backgroundColor: colors.subtle }]}>
          <Ionicons name="flash-outline" color={colors.tint} size={sizing.icon} />
        </View>
        <View style={styles.grow}>
          <ThemedText type="subtitle">{station.name}</ThemedText>
          <ThemedText style={{ color: colors.icon }}>{station.address}</ThemedText>
        </View>
      </View>
      <View style={[styles.metrics, { backgroundColor: open ? colors.success : colors.subtle }]}>
        <ThemedText type="defaultSemiBold" style={{ color: open ? colors.tint : colors.text }}>
          {status ?? DRIVER_COPY.unknownStatus}
        </ThemedText>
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
  icon: { width: 40, height: 40, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  grow: { flex: 1 },
  metrics: { padding: spacing.sm, borderRadius: radius.control, flexDirection: 'row', flexWrap: 'wrap',
    justifyContent: 'space-between', gap: spacing.sm },
  actions: { flexDirection: 'row', gap: spacing.sm },
});
