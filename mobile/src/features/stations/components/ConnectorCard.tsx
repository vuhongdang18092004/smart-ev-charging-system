import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { MetricTile } from '@/src/components/base/MetricTile';
import { StatusBadge } from '@/src/components/base/StatusBadge';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { DRIVER_COPY as copy } from '@/src/constants/driverCopy';
import { spacing } from '@/src/constants/theme';
import type { StationDetail } from '../types/stations';

export function StationMetrics({ station, connectors }: StationDetail) {
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < 350 * Math.max(1, fontScale);
  return <View style={styles.grid}>
    <View style={narrow ? styles.grid : styles.columns}>
      <View style={styles.cell}>
        <MetricTile density="compact" tone="info" icon="grid-outline" label="Tổng số cổng" value={connectors.length} />
      </View>
      <View style={styles.cell}>
        <MetricTile density="compact" tone="success" icon="checkmark-circle-outline" label="Sẵn sàng"
          value={connectors.filter(c => c.status === 'available').length} />
      </View>
    </View>
    <View style={styles.cell}>
      <MetricTile density="compact" tone="energy" icon="flash-outline" label="Công suất tối đa"
        value={station.max_power_kw} unit="kW" />
    </View>
  </View>;
}

export function ConnectorCard({ connector, index }: { connector: StationDetail['connectors'][number]; index: number }) {
  const { status, code, power_kw: power } = connector;
  const label = Object.hasOwn(copy.connectorStatuses, status)
    ? copy.connectorStatuses[status as keyof typeof copy.connectorStatuses] : copy.unknownStatus;
  return <DriverCard density="compact" variant="flat">
    <View style={styles.row}>
      <ThemedText type="cardTitle" style={styles.name}>{code || copy.unnamedConnector(index + 1)}</ThemedText>
      <StatusBadge compact label={label} icon={status === 'available' ? 'checkmark-circle-outline'
        : status === 'occupied' ? 'time-outline' : 'alert-circle-outline'}
        tone={status === 'available' ? 'success' : status === 'occupied' ? 'warning'
          : status === 'maintenance' || status === 'out_of_service' ? 'danger' : 'neutral'} />
    </View>
    <ThemedText type="label">{power != null && Number.isFinite(power)
      ? 'Công suất định mức · ' + copy.power(power) : copy.unknownPower}</ThemedText>
  </DriverCard>;
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, alignItems: 'stretch' },
  columns: { flexDirection: 'row', gap: spacing.sm },
  grid: { gap: spacing.sm },
  cell: { flexDirection: 'row', flexGrow: 1, flexShrink: 1, minWidth: 0 },
  name: { flexBasis: 112, flexGrow: 1, flexShrink: 1 },
});
