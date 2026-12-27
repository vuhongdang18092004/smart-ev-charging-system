import { VehicleSpecifications } from '../components/VehicleSpecifications';
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { vehicleService } from '../services/vehicleService';
import type { VehicleOption } from '../types/vehicles';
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
  const [tab, setTab] = useState<'catalog' | 'mine'>('catalog');
  const [keyword, setKeyword] = useState('');
  const [search, setSearch] = useState('');
  const [brand, setBrand] = useState('');
  const [catalogDetail, setCatalogDetail] = useState<VehicleOption>();
  useEffect(() => {
    const timer = setTimeout(() => setSearch(keyword.trim()), 300);
    return () => clearTimeout(timer);
  }, [keyword]);
  const catalog = useQuery({
    queryKey: ['vehicle-catalog', search, brand],
    queryFn: ({ signal }) => vehicleService.options(signal, { keyword: search || undefined, brandId: brand || undefined }),
    enabled: tab === 'catalog',
  });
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
      <View style={styles.choices}>
        <ChoiceChip label="Danh mục xe" selected={tab === 'catalog'} onPress={() => { setTab('catalog'); setDetailId(undefined); setForm(undefined); }} />
        <ChoiceChip label="Xe của tôi" selected={tab === 'mine'} onPress={() => { setTab('mine'); setCatalogDetail(undefined); }} />
      </View>
      {tab === 'catalog' && <>
        <SectionHeader title="Danh mục xe" icon="albums-outline" />
        <BaseInput label="Tìm theo tên xe" icon="search-outline" value={keyword} onChangeText={setKeyword} />
        <View style={styles.choices}>
          <ChoiceChip label="Tất cả hãng" selected={!brand} onPress={() => setBrand('')} />
          {[...brands].map(([id, name]) => <ChoiceChip key={id} label={name} selected={brand === id} onPress={() => setBrand(id)} />)}
        </View>
        {catalog.isPending && <DriverResults status="loading" message={copy.loading} />}
        {catalog.isError && <DriverResults status="error" message={copy.error} retry={() => void catalog.refetch()} />}
        {catalogDetail && <DriverCard>
          <SectionHeader title={vehicleDisplay(catalogDetail).title} icon="car-outline" />
          <VehicleSpecifications model={catalogDetail} />
          <BaseButton label="Đóng chi tiết" variant="ghost" onPress={() => setCatalogDetail(undefined)} />
        </DriverCard>}
        {catalog.data?.length === 0 && <DriverEmpty icon="car-outline" message="Không tìm thấy mẫu xe phù hợp." />}
        {catalog.data?.map(model => {
          const added = data?.vehicles.some(v => v.vehicle_info_id === model.id);
          return <DriverCard key={model.id} density="compact">
            <ThemedText type="cardTitle">{vehicleDisplay(model).title}</ThemedText>
            <View style={styles.choices}>
              <BaseButton label="Xem chi tiết" variant="outline" onPress={() => setCatalogDetail(model)} />
              <BaseButton label={added ? 'Đã thêm vào xe của tôi' : 'Thêm vào xe của tôi'} variant="primary"
                disabled={busy || !data || added} onPress={() => void submit(async () => {
                  setMessage('');
                  await save(model.id, '');
                  setMessage(copy.saved);
                })} />
            </View>
          </DriverCard>;
        })}
      </>}
      {tab === 'mine' && <>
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
      </>}
    </KeyboardAwareScreen>
  );
}

const styles = StyleSheet.create({
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
