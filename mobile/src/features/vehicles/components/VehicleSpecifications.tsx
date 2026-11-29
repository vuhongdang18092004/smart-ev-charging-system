import { ThemedText } from '@/components/themed-text';
import { VEHICLE_COPY as copy } from '../constants';
import type { VehicleOption } from '../types/vehicles';

const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 });
const display = (value?: number | null) => value == null ? copy.unknown : number.format(value);

export function VehicleSpecifications({ model }: { model: VehicleOption }) {
  return <>
    <ThemedText>{copy.battery} · {display(model.battery_kwh)}</ThemedText>
    <ThemedText>{copy.consumption} · {display(model.consumption_kwh_per_km)}</ThemedText>
    <ThemedText>{copy.acPower} · {display(model.ac_max_power_kw)}</ThemedText>
    <ThemedText>{copy.dcPower} · {display(model.dc_max_power_kw)}</ThemedText>
    <ThemedText type="defaultSemiBold">{copy.connectors}</ThemedText>
    {model.connector_types?.length ? model.connector_types.map((connector) => (
      <ThemedText key={connector.id}>
        {connector.name} · {connector.current_type}{connector.is_active === true ? '' : ` · ${copy.inactive}`}
      </ThemedText>
    )) : <ThemedText>{copy.unknown}</ThemedText>}
  </>;
}
