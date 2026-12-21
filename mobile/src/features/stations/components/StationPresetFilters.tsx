import { SectionHeader } from '@/src/components/base/SectionHeader';
import { spacing } from '@/src/constants/theme';
import { Alert, View } from 'react-native';
import { BaseButton } from '@/src/components/base/BaseButton';
import { BaseInput } from '@/src/components/base/BaseInput';
import { ThemedText } from '@/components/themed-text';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { useState } from 'react';
import { stationCriteria, type StationCriteria } from '../schemas/stationSearch';

const numeric = [
  ['radius_km', 'Bán kính (km)'],
  ['min_power_kw', 'Công suất tối thiểu (kW)'],
  ['max_power_kw', 'Công suất tối đa (kW)'],
  ['min_price_per_kwh', 'Giá tối thiểu (VNĐ/kWh)'],
  ['max_price_per_kwh', 'Giá tối đa (VNĐ/kWh)'],
] as const;

export function StationPresetFilters({ criteria, onApply }: {
  criteria: StationCriteria;
  onApply: (criteria: StationCriteria) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [fields, setFields] = useState<Record<string, string>>({});
  function open() {
    setFields(Object.fromEntries([...numeric.map(([key]) => [key, criteria[key]?.toString() ?? '']),
      ['area', criteria.area ?? '']]));
    setEditing(true);
  }
  function apply() {
    const values = Object.fromEntries(numeric.map(([key]) => [key, fields[key]?.trim()
      ? Number(fields[key].replace(',', '.')) : undefined]));
    const next = stationCriteria.safeParse({ ...criteria, ...values, area: fields.area?.trim() || undefined });
    if (!next.success || (next.data.latitude == null) !== (next.data.radius_km == null)
        || (next.data.min_power_kw ?? 0) > (next.data.max_power_kw ?? Infinity)
        || (next.data.min_price_per_kwh ?? 0) > (next.data.max_price_per_kwh ?? Infinity)) {
      Alert.alert('Kiểm tra bộ lọc', 'Bán kính cần một vị trí. Giá và công suất phải có giới hạn hợp lệ.');
      return;
    }
    onApply(next.data);
    setEditing(false);
  }
  return <DriverCard tone="ai" variant="soft">
    <SectionHeader title="Bộ lọc từ AI" icon="sparkles-outline" />
    {criteria.area && <ThemedText>Khu vực: {criteria.area}</ThemedText>}
    {criteria.radius_km != null && <ThemedText>Bán kính: {criteria.radius_km} km</ThemedText>}
    {!editing ? <BaseButton label="Chỉnh điều kiện tìm kiếm" variant="outline" size="sm" onPress={open} /> : <View style={{ gap: spacing.sm }}>
      <BaseInput density="compact" label="Khu vực trong địa chỉ" value={fields.area} onChangeText={(area) => setFields({ ...fields, area })} maxLength={200} />
      {numeric.filter(([key]) => key !== 'radius_km' || criteria.latitude != null).map(([key, label]) =>
        <BaseInput density="compact" key={key} label={label} keyboardType="decimal-pad" value={fields[key]}
          onChangeText={(value) => setFields({ ...fields, [key]: value })} />)}
      <BaseButton variant="primary" label="Áp dụng" onPress={apply} />
      <BaseButton label="Hủy" variant="outline" size="sm" onPress={() => setEditing(false)} />
    </View>}
    {criteria.operator_ids?.length ? <BaseButton variant="outline" size="sm" label="Bỏ điều kiện đơn vị vận hành"
      onPress={() => onApply({ ...criteria, operator_ids: undefined })} /> : null}
    {criteria.brand_ids?.length ? <BaseButton variant="outline" size="sm" label="Bỏ điều kiện hãng xe"
      onPress={() => onApply({ ...criteria, brand_ids: undefined })} /> : null}
    {criteria.connector_type_ids?.length ? <BaseButton variant="outline" size="sm" label="Bỏ điều kiện chuẩn cổng"
      onPress={() => onApply({ ...criteria, connector_type_ids: undefined })} /> : null}
    {criteria.statuses?.length ? <BaseButton variant="outline" size="sm" label="Bỏ điều kiện trạng thái trạm"
      onPress={() => onApply({ ...criteria, statuses: undefined })} /> : null}
    {criteria.available_connector_only && <BaseButton variant="outline" size="sm" label="Hiện cả trạm có cổng đang bận"
      onPress={() => onApply({ ...criteria, available_connector_only: false })} />}
  </DriverCard>;
}
