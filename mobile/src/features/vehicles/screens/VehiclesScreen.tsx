import { VehicleSpecifications } from '../components/VehicleSpecifications';
import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { BaseInput } from '@/src/components/base/BaseInput';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard } from '@/src/components/layout/DriverScreen';
import { KeyboardAwareScreen } from '@/src/components/layout/KeyboardAwareScreen';
import { radius, spacing, typography } from '@/src/constants/theme';
import { VEHICLE_COPY as copy, VEHICLE_NAME_MAX_LENGTH } from '../constants';
import { useAuth } from '@/src/providers/AuthProvider';
import { useVehicleStore } from '@/src/store/vehicleStore';
import { useVehicles } from '../hooks/useVehicles';

export function VehiclesScreen() {
  const colors = Colors[useColorScheme()];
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
        setMessage(copy.removed);
      }) },
    ]);
  }

  return (
    <KeyboardAwareScreen insetTop={false}>
      {!form && !detailId && <DriverCard tone="subtle">
        <ThemedText type="subtitle">Phương tiện của bạn</ThemedText>
        <ThemedText>Quản lý xe, xem thông số pin và chuẩn cổng sạc.</ThemedText>
      </DriverCard>}
      {loading && <ThemedText>{copy.loading}</ThemedText>}
      {failed && <>
        <ThemedText accessibilityRole="alert">{copy.error}</ThemedText>
        <BaseButton label={copy.retry} onPress={reload} />
      </>}
      {!!message && <ThemedText accessibilityLiveRegion="polite">{message}</ThemedText>}
      {!!error && <ThemedText accessibilityRole="alert">{error}</ThemedText>}
      {detailId && <>
        <ThemedText type="subtitle">{copy.detail}</ThemedText>
        {!detail && <ThemedText>{copy.loading}</ThemedText>}
        {detail?.failed && <ThemedText accessibilityRole="alert">{copy.error}</ThemedText>}
        {detail?.vehicle && <>
          <ThemedText type="subtitle">{detail.vehicle.name}</ThemedText>
          <ThemedText>
            {detail.vehicle.vehicle_option
              ? `${detail.vehicle.vehicle_option.brand_name} ${detail.vehicle.vehicle_option.model}`
              : copy.unavailable}
          </ThemedText>
          {detail.vehicle.vehicle_option && <VehicleSpecifications model={detail.vehicle.vehicle_option} />}
        </>}
        <BaseButton label={copy.cancel} secondary onPress={() => setDetailId(undefined)} />
      </>}
      {data && !form && !detailId && <>
        <BaseButton label="Thêm phương tiện mới" icon="add-circle-outline" disabled={busy || !options.length}
          onPress={() => setForm({ brand: '', option: '', name: '' })} />
        {!options.length && <ThemedText>{copy.noOptions}</ThemedText>}
        {!data.vehicles.length && <ThemedText>{copy.empty}</ThemedText>}
        {data.vehicles.map((vehicle) => {
          const option = options.find((item) => item.id === vehicle.vehicle_info_id) ?? vehicle.vehicle_option;
          const active = Boolean(driverId && selection?.driverId === driverId && selection.vehicleId === vehicle.id);
          return <DriverCard key={vehicle.id} tone={active ? 'success' : 'surface'}>
            <View style={styles.vehicleTop}>
              <View style={styles.grow}>
                <ThemedText type="subtitle">{vehicle.name}</ThemedText>
                <ThemedText style={{ color: colors.icon }}>
                  {option ? `${option.brand_name} ${option.model}` : copy.unavailable}
                </ThemedText>
              </View>
              {active && (
                <View style={[styles.activeBadge, { backgroundColor: colors.tint }]}>
                  <ThemedText style={[styles.activeText, { color: colors.onTint }]}>Đang sử dụng</ThemedText>
                </View>
              )}
            </View>
            {driverId && !active && (
              <BaseButton label="Chọn xe này" icon="swap-horizontal" disabled={busy} secondary
                onPress={() => select(driverId, vehicle.id)} />
            )}
            <View style={styles.actionRow}>
              <BaseButton label={copy.detail} style={styles.grow} disabled={busy} secondary onPress={() => setDetailId(vehicle.id)} />
              <BaseButton label={copy.edit} style={styles.grow} disabled={busy} secondary
                onPress={() => setForm({ id: vehicle.id, brand: option?.brand_id ?? '', option: option?.id ?? '', name: vehicle.name })} />
            </View>
            <BaseButton label={copy.remove} icon="trash-outline" disabled={busy} destructive onPress={() => remove(vehicle.id)} />
          </DriverCard>;
        })}
      </>}
      {data && form && <>
        <DriverCard tone="success">
          <ThemedText type="subtitle">{form.id ? 'Sửa thông tin xe' : 'Thêm phương tiện mới'}</ThemedText>
          <ThemedText>Thông số sạc lấy từ mẫu xe trong danh mục.</ThemedText>
        </DriverCard>
        <DriverCard>
          <ThemedText type="subtitle">Thông tin nhận diện xe</ThemedText>
          <ThemedText>{copy.brand}</ThemedText>
          {[...brands].map(([id, name]) => <BaseButton key={id} label={name} disabled={busy}
            secondary={form.brand !== id} onPress={() => setForm({ ...form, brand: id, option: '' })} />)}
          {!!form.brand && <>
            <ThemedText>{copy.model}</ThemedText>
            {options.filter((option) => option.brand_id === form.brand).map((option) =>
              <BaseButton key={option.id} label={option.model} disabled={busy}
                secondary={form.option !== option.id} onPress={() => setForm({ ...form, option: option.id })} />)}
          </>}

          <BaseInput label="Biệt danh xe (tùy chọn)" icon="pencil-outline" value={form.name} editable={!busy}
            maxLength={VEHICLE_NAME_MAX_LENGTH} placeholder={selectedModel?.model ?? copy.namePlaceholder}
            onChangeText={(name) => setForm({ ...form, name })} />
        </DriverCard>
        {selectedModel && <DriverCard>
          <ThemedText type="subtitle">Thông số sạc và pin</ThemedText>
          <VehicleSpecifications model={selectedModel} />
        </DriverCard>}
        <BaseButton icon="checkmark" label={form.id ? 'Lưu thay đổi' : 'Lưu phương tiện'} disabled={busy || !selectedModel} onPress={() => void submit(async () => {
          setMessage('');
          await save(form.option, form.name, form.id);
          setForm(undefined);
          setMessage(copy.saved);
        })} />
        <BaseButton label={copy.cancel} disabled={busy} secondary onPress={() => setForm(undefined)} />
      </>}
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  vehicleTop: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: spacing.sm },
  grow: { flex: 1 },
  activeBadge: { borderRadius: radius.pill, paddingHorizontal: spacing.md, paddingVertical: spacing.xs },
  activeText: { fontSize: typography.caption, fontFamily: 'Inter_700Bold' },
  actionRow: { flexDirection: 'row', gap: spacing.sm },
});
