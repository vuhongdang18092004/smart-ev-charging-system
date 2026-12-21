import Ionicons from '@expo/vector-icons/Ionicons';
import { Pressable, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors, Tones } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { IconButton } from '@/src/components/base/IconButton';
import { StatusBadge } from '@/src/components/base/StatusBadge';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { DRIVER_COPY as copy } from '@/src/constants/driverCopy';
import { radius, sizing, spacing } from '@/src/constants/theme';
import type { Station } from '../types/stations';
import { formatStationPrice } from '../utils/stationPrice';

const km = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });

export function stationPrice(station: Station) {
  return station.price_per_kwh != null && Number.isFinite(station.price_per_kwh)
    ? formatStationPrice(station.price_per_kwh) : copy.unknownPrice;
}

function statusLabel(status: string) {
  return Object.hasOwn(copy.stationStatuses, status)
    ? copy.stationStatuses[status as keyof typeof copy.stationStatuses] : copy.unknownStatus;
}

export function StationSummary({ station, hero, preview, distance }: {
  station: Station; hero?: boolean; preview?: boolean; distance?: number;
}) {
  const mode = useColorScheme();
  const tones = Tones[mode];
  const secondary = Colors[mode].textSecondary;
  const status = station.status;
  const label = statusLabel(status);
  return <View style={styles.summary}>
    <View style={styles.line}>
      <Ionicons name="flash" size={hero ? 26 : 18} color={tones.energy.foreground} />
      <ThemedText type={hero ? 'sectionTitle' : 'cardTitle'} accessibilityRole={hero ? 'header' : undefined}
        numberOfLines={preview ? 2 : undefined} style={styles.grow}>{station.name}</ThemedText>
    </View>
    <View style={styles.line}>
      <Ionicons name="location-outline" color={secondary} size={16} />
      <ThemedText type="caption" numberOfLines={preview ? 1 : undefined}
        style={[styles.grow, { color: secondary }]}>{station.address}</ThemedText>
    </View>
    <View style={styles.wrap}>
      <StatusBadge compact label={label} tone={status === 'open' ? 'success' : status === 'maintenance'
        ? 'warning' : status === 'closed' || status === 'temporarily_closed' ? 'danger' : 'neutral'} />
      <ThemedText type={hero ? 'metric' : 'bodyStrong'} style={{ color: tones.energy.foreground, maxWidth: '100%' }}>
        {stationPrice(station)}
      </ThemedText>
      {!hero && !preview && Number.isFinite(station.max_power_kw) &&
        <ThemedText type="label">Tối đa {station.max_power_kw} kW</ThemedText>}
      {!hero && !preview && station.is_24_7 && <StatusBadge compact label="24/7" icon="time-outline" tone="info" />}
      {distance != null && Number.isFinite(distance) && <ThemedText type="caption" style={{ color: tones.info.foreground }}>
        {km.format(distance)} km · Đường chim bay từ vị trí của bạn
      </ThemedText>}
    </View>
  </View>;
}

export function FavoriteButton({ saved, name, busy, loading, onPress }: {
  saved: boolean; name: string; busy?: boolean; loading?: boolean; onPress: () => void;
}) {
  return <IconButton icon={saved ? 'heart' : 'heart-outline'} tone={saved ? 'danger' : 'neutral'}
    accessibilityLabel={(saved ? 'Bỏ yêu thích ' : 'Thêm vào yêu thích ') + name}
    selected={saved} showCheck={false} disabled={busy} loading={loading} onPress={onPress} />;
}

type CardProps = { station: Station; onDetail: () => void } & (
  | { variant: 'compact'; distance?: number }
  | { variant: 'preview'; distance?: never }
  | { variant?: 'default'; onDirections?: () => void }
  | { variant: 'favorite'; onDirections?: () => void; onRemove: () => void; busy?: boolean; loading?: boolean }
);

export function StationCard(props: CardProps) {
  const colors = Colors[useColorScheme()];
  const { station, onDetail } = props;
  const detail = 'Xem chi tiết ' + station.name;
  if (props.variant === 'compact' || props.variant === 'preview') {
    return <Pressable accessibilityRole="button" accessibilityLabel={[detail, station.address, statusLabel(station.status), stationPrice(station),
      props.distance != null && Number.isFinite(props.distance) && km.format(props.distance) + ' km đường chim bay từ vị trí của bạn',
      props.variant === 'compact' && Number.isFinite(station.max_power_kw) && 'Tối đa ' + station.max_power_kw + ' kW',
      props.variant === 'compact' && station.is_24_7 && '24/7'].filter(Boolean).join(', ')}
      onPress={onDetail} style={({ pressed }) => [styles.link, { backgroundColor: pressed ? colors.pressedSurface : colors.surface }]}>
      <View style={styles.grow}>
        <StationSummary station={station} preview={props.variant === 'preview'} distance={props.distance} />
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
    </Pressable>;
  }
  return <DriverCard density="compact" variant="flat">
    <StationSummary station={station} />
    <View style={styles.wrap}>
      {props.onDirections && <BaseButton label="Chỉ đường" variant="primary" size="sm" icon="navigate-outline"
        style={styles.action} onPress={props.onDirections} />}
      <IconButton icon="information-circle-outline" variant="soft" tone="info" accessibilityLabel={detail} onPress={onDetail} />
      {props.variant === 'favorite' && <FavoriteButton saved name={station.name} busy={props.busy} loading={props.loading} onPress={props.onRemove} />}
    </View>
  </DriverCard>;
}

const styles = StyleSheet.create({
  summary: { gap: spacing.sm },
  line: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  grow: { flex: 1, minWidth: 0 },
  action: { flexGrow: 1, flexBasis: 124 },
  wrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  link: { minHeight: sizing.touch, padding: spacing.md, flexDirection: 'row', alignItems: 'center',
    gap: spacing.xs, borderRadius: radius.card },
});
