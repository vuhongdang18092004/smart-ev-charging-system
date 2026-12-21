import { VehicleSpecifications } from '../components/VehicleSpecifications';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { VehicleCard } from '../components/VehicleCard';
import { vehicleDisplay } from '../utils/vehicleDisplay';
import type { UserVehicle } from '../types/vehicles';
import { SectionHeader } from '@/src/components/base/SectionHeader';
import { DriverEmpty, DriverResults } from '@/src/components/base/DriverResults';
import { ChoiceChip } from '@/src/components/base/ChoiceChip';
import { BaseInput } from '@/src/components/base/BaseInput';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { KeyboardAwareScreen } from '@/src/components/layout/KeyboardAwareScreen';
import { spacing } from '@/src/constants/theme';
import { VEHICLE_COPY as copy, VEHICLE_NAME_MAX_LENGTH } from '../constants';
import { useAuth } from '@/src/providers/AuthProvider';
import { useVehicleStore } from '@/src/store/vehicleStore';
import { useVehicles } from '../hooks/useVehicles';

export function VehiclesScreen() {
  const { state } = useAuth();
  const driverId = state.status === 'authenticated' ? state.user.id : undefined;
  const selection = useVehicleStore((value) => value.selection);
  const select = useVehicleStore((value) => value.select);
  const [detailId, setDetailId] = useState<string>();
  const { data, loading, failed, detail, reload, busy, error, submit, save, remove: deleteVehicle } =
    useVehicles(detailId);
  const [form, setForm] = useState<{ id?: string; brand: string; option: string; name: string }>();
  const [message, setMessage] = useState('');
  const options = data?.options ?? [];
  const selectedModel = options.find((option) => option.id === form?.option);
  const brands = new Map(options.map((option) => [option.brand_id, option.brand_name]));

  function remove(id: string) {
    Alert.alert(copy.remove, copy.confirm, [
      { text: copy.cancel, style: 'cancel' },
      { text: copy.remove, style: 'destructive', onPress: () => void submit(async () => {
        setMessage('');
        await deleteVehicle(id);
        setDetailId(undefined);
        setMessage(copy.removed);
      }) },
    ]);
  }

  function renderVehicle(vehicle: UserVehicle, mode: 'detail' | 'list') {
    const catalog = options.find(item => item.id === vehicle.vehicle_info_id);
    const option = mode === 'detail' ? vehicle.vehicle_option ?? catalog : catalog ?? vehicle.vehicle_option;
    return <VehicleCard key={vehicle.id} mode={mode} vehicle={vehicle} option={option} busy={busy}
      active={Boolean(driverId && selection?.driverId === driverId && selection.vehicleId === vehicle.id)}
      onSelect={driverId ? () => select(driverId, vehicle.id) : undefined}
      onDetail={mode === 'list' ? () => setDetailId(vehicle.id) : undefined}
      onEdit={() => {
        setDetailId(undefined);
        setForm({ id: vehicle.id, brand: option?.brand_id ?? '', option: option?.id ?? '', name: vehicle.name });
      }}
      onRemove={() => remove(vehicle.id)} />;
  }

  const models = options.filter(option => option.brand_id === form?.brand);
  return (
    <KeyboardAwareScreen insetTop={false}>
      {loading && !data && <DriverResults status="loading" message={copy.loading} />}
      {failed && <DriverResults status="error" message={copy.error} retry={reload} />}
      {!!message && <ThemedText accessibilityLiveRegion="polite">{message}</ThemedText>}
      {!!error && <DriverResults status="error" message={error} />}
      {busy && !form && <DriverResults status="loading" message="Đang cập nhật danh sách xe…" />}
      {detailId && <>
        {!detail && <DriverResults status="loading" message={copy.loading} />}
        {detail?.failed && <DriverResults status="error" message={copy.error} />}
        {detail?.vehicle && renderVehicle(detail.vehicle, 'detail')}
        <BaseButton label="Về danh sách xe" icon="arrow-back" variant="ghost" onPress={() => setDetailId(undefined)} />
      </>}
      {data && !form && !detailId && <>
        <SectionHeader title="Phương tiện của bạn" icon="car-sport-outline" />
        <BaseButton label="Thêm phương tiện mới" icon="add-circle-outline" variant="primary" disabled={busy || !options.length}
          onPress={() => setForm({ brand: '', option: '', name: '' })} />
        {!options.length && <DriverEmpty icon="albums-outline" message={copy.noOptions} />}
        {!data.vehicles.length && !!options.length && <DriverEmpty icon="car-outline" message={copy.empty} />}
        {data.vehicles.map(vehicle => renderVehicle(vehicle, 'list'))}
      </>}
      {data && form && <>
        <SectionHeader title={form.id ? 'Sửa thông tin xe' : 'Thêm phương tiện mới'} icon="car-outline"
          description="Thông số sạc lấy từ mẫu xe trong danh mục." />
        <DriverCard>
          <ThemedText type="label">{copy.brand}</ThemedText>
          {!brands.size && <DriverEmpty icon="albums-outline" message={copy.noOptions} />}
          <View style={styles.choices}>
            {[...brands].map(([id, name]) => <ChoiceChip key={id} label={name} disabled={busy}
              selected={form.brand === id} onPress={() => setForm({ ...form, brand: id, option: '' })} />)}
          </View>
          {!!form.brand && <>
            <ThemedText type="label">{copy.model}</ThemedText>
            {!models.length && <DriverEmpty icon="car-outline" message={copy.noOptions} />}
            <View style={styles.choices}>
              {models.map(option =>
                <ChoiceChip key={option.id} label={vehicleDisplay(option).title} disabled={busy}
                  selected={form.option === option.id} onPress={() => setForm({ ...form, option: option.id })} />)}
            </View>
          </>}
          <BaseInput label="Biệt danh xe (tùy chọn)" icon="pencil-outline" value={form.name} editable={!busy}
            maxLength={VEHICLE_NAME_MAX_LENGTH} placeholder={selectedModel?.model ?? copy.namePlaceholder}
            onChangeText={(name) => setForm({ ...form, name })} />
        </DriverCard>
        {selectedModel && <DriverCard>
          <SectionHeader title="Thông số sạc và pin" icon="battery-charging-outline" />
          <VehicleSpecifications model={selectedModel} />
        </DriverCard>}
        <BaseButton variant="primary" loading={busy} icon="checkmark" label={form.id ? 'Lưu thay đổi' : 'Lưu phương tiện'} disabled={busy || !selectedModel} onPress={() => void submit(async () => {
          setMessage('');
          await save(form.option, form.name, form.id);
          setForm(undefined);
          setMessage(copy.saved);
        })} />
        <BaseButton label={copy.cancel} disabled={busy} variant="ghost" onPress={() => setForm(undefined)} />
      </>}
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
