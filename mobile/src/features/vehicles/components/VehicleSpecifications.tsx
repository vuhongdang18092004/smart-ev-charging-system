import { StyleSheet, useWindowDimensions, View } from 'react-native';
import { MetricTile } from '@/src/components/base/MetricTile';
import { SectionHeader } from '@/src/components/base/SectionHeader';
import { StatusBadge } from '@/src/components/base/StatusBadge';
import { spacing } from '@/src/constants/theme';
import { VEHICLE_COPY as copy } from '../constants';
import type { VehicleOption } from '../types/vehicles';
import { vehicleNumber } from '../utils/vehicleDisplay';

export function VehicleMetrics({ model, summary = false }: { model?: VehicleOption; summary?: boolean }) {
  const { width, fontScale } = useWindowDimensions();
  const single = width < 350 * Math.max(1, fontScale);
  return <View style={styles.grid}>
    {[
      <MetricTile key="battery" density="compact" icon="battery-charging-outline" tone="energy"
        label="Dung lượng pin" value={vehicleNumber(model?.battery_kwh)} unit="kWh" />,
      <MetricTile key="usage" density="compact" icon="speedometer-outline" tone="info"
        label="Tiêu thụ điện" value={vehicleNumber(model?.consumption_kwh_per_km)} unit="kWh/km" />,
      !summary && <MetricTile key="ac" density="compact" icon="flash-outline" tone="chargingAC"
        label="AC tối đa" value={vehicleNumber(model?.ac_max_power_kw)} unit="kW" />,
      !summary && <MetricTile key="dc" density="compact" icon="flash" tone="chargingDC"
        label="DC tối đa" value={vehicleNumber(model?.dc_max_power_kw)} unit="kW" />,
    ].map(tile => tile && <View key={tile.key} style={[styles.cell, single && styles.single]}>{tile}</View>)}
  </View>;
}

export function VehicleSpecifications({ model }: { model: VehicleOption }) {
  return <>
    <VehicleMetrics model={model} />
    {model.range_nedc_km != null && <MetricTile density="compact" icon="map-outline" tone="info"
      label="Phạm vi NEDC" value={vehicleNumber(model.range_nedc_km)} unit="km" />}
    <SectionHeader title={copy.connectors} icon="hardware-chip-outline" />
    <View style={styles.grid}>
      {model.connector_types?.length ? model.connector_types.map(connector =>
        <StatusBadge key={connector.id} tone={connector.is_active !== true ? 'neutral'
          : connector.current_type === 'AC' ? 'chargingAC' : 'chargingDC'}
          label={[connector.name, connector.current_type, connector.is_active === true ? '' : copy.inactive].filter(Boolean).join(' · ')} />
      ) : <StatusBadge label={copy.unknown} />}
    </View>
  </>;
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  cell: { flexBasis: '46%', flexGrow: 1, minWidth: 0, flexDirection: 'row' },
  single: { flexBasis: '100%' },
});
