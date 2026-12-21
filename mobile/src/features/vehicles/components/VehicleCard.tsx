import Ionicons from '@expo/vector-icons/Ionicons';
import { StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors, Tones } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseButton } from '@/src/components/base/BaseButton';
import { IconButton } from '@/src/components/base/IconButton';
import { StatusBadge } from '@/src/components/base/StatusBadge';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { spacing } from '@/src/constants/theme';
import { VEHICLE_COPY as copy } from '../constants';
import type { UserVehicle, VehicleOption } from '../types/vehicles';
import { vehicleDisplay, vehicleNumber } from '../utils/vehicleDisplay';
import { VehicleMetrics, VehicleSpecifications } from './VehicleSpecifications';

type Props = { vehicle: UserVehicle } & (
  | { mode: 'hero'; onSwitch: () => void }
  | { mode: 'list' | 'detail'; option?: VehicleOption; active: boolean; busy: boolean;
      onSelect?: () => void; onDetail?: () => void; onEdit: () => void; onRemove: () => void }
);

export function VehicleCard(props: Props) {
  const mode = useColorScheme();
  const hero = props.mode === 'hero';
  const compact = props.mode === 'list';
  const active = hero || props.active;
  const option = hero ? props.vehicle.vehicle_option : props.option;
  const { title, subtitle } = vehicleDisplay(option, props.vehicle.name);
  const battery = vehicleNumber(option?.battery_kwh);
  const usage = vehicleNumber(option?.consumption_kwh_per_km);
  const summary = [battery && battery + ' kWh', usage && usage + ' kWh/km'].filter(Boolean).join('   ·   ');
  return <DriverCard variant={hero ? 'hero' : active ? 'selected' : 'default'}
    tone={hero || active ? 'vehicle' : 'surface'} density={compact ? 'compact' : 'regular'}>
    <View style={styles.row}>
      <Ionicons name="car-sport-outline" size={compact ? 28 : 36} color={Tones[mode].vehicle.foreground} />
      <View style={styles.identity}>
        {active && <StatusBadge compact tone="success" icon="checkmark-circle" label="Đang sử dụng" />}
        <ThemedText type={compact ? 'cardTitle' : 'sectionTitle'}>{title}</ThemedText>
        {!!subtitle && <ThemedText type="body" style={{ color: Colors[mode].textSecondary }}>{subtitle}</ThemedText>}
      </View>
      {hero && <IconButton icon="swap-horizontal" variant="outline" accessibilityLabel="Đổi xe" onPress={props.onSwitch} />}
    </View>
    {!option ? <ThemedText type="caption">{copy.unavailable}</ThemedText>
      : hero ? <VehicleMetrics model={option} summary />
      : compact ? <ThemedText type="label">{summary || copy.unknown}</ThemedText>
      : <VehicleSpecifications model={option} />}
    {!hero && <View style={[styles.row, styles.actions]}>
      {!active && props.onSelect && <BaseButton size="sm" label="Chọn xe" variant={compact ? 'soft' : 'primary'}
        disabled={props.busy} onPress={props.onSelect} style={styles.select} />}
      <View style={styles.row}>
        {props.onDetail && <IconButton icon="information-circle-outline" accessibilityLabel={copy.detail + ' ' + title}
          tone="info" disabled={props.busy} onPress={props.onDetail} />}
        <IconButton icon="create-outline" accessibilityLabel={copy.edit + ' ' + title}
          disabled={props.busy} onPress={props.onEdit} />
        <IconButton icon="trash-outline" accessibilityLabel={copy.remove + ' ' + title}
          tone="danger" disabled={props.busy} onPress={props.onRemove} />
      </View>
    </View>}
  </DriverCard>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  identity: { flex: 1, minWidth: 0, gap: spacing.xs },
  actions: { flexWrap: 'wrap', justifyContent: 'flex-end' },
  select: { flexGrow: 1 },
});
