import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ActivityIndicator } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { axiosClient } from '@/src/lib/api/axiosClient';
import type { ApiSuccess } from '@/src/types/api';
import { savedTripDetailSchema } from '../schemas/savedTripDetail';
import { SavedTripMap } from '../components/SavedTripMap';
import { ApiError } from '@/src/lib/api/apiError';
import { createDevLogger } from '@/src/lib/logging/devLogger';
import { SavedTripDataError, savedTripDetailErrorKind, savedTripDetailErrorMessages } from '../utils/savedTripDetailError';

const log = createDevLogger('SavedTripDetail');
const format = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const metric = (value: number | null | undefined, unit: string) =>
  value == null ? 'Chưa có dữ liệu' : format.format(value) + ' ' + unit;

export function SavedTripDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const query = useQuery({
    queryKey: ['saved-trip-detail', id], enabled: !!id && typeof id === 'string', retry: false,
    queryFn: async ({ signal }) => {
      try {
        const { data } = await axiosClient.get<ApiSuccess<unknown>>('/v1/saved-trips/' + encodeURIComponent(id), { signal });
        if (!data?.success) throw new SavedTripDataError();
        const detail = savedTripDetailSchema.parse(data.data);
        if (detail.id !== id) throw new SavedTripDataError();
        return detail;
      } catch (error) {
        log.warn('detail load failed', { kind: savedTripDetailErrorKind(error),
          status: error instanceof ApiError ? error.status : undefined });
        throw error;
      }
    },
  });
  const trip = query.data;
  const plan = trip?.plan;
  return <DriverScreen insetTop={false}>
    <BaseButton variant="outline" label="Về danh sách" onPress={() => router.back()} />
    {query.isPending && !!id && <ActivityIndicator accessibilityLabel="Đang tải hành trình" />}
    {(query.isError || !id) && <DriverCard>
      <ThemedText accessibilityRole="alert">{query.isError
        ? savedTripDetailErrorMessages[savedTripDetailErrorKind(query.error)]
        : savedTripDetailErrorMessages['not-found']}</ThemedText>
      {!!id && <BaseButton label="Thử lại" onPress={() => void query.refetch()} />}
    </DriverCard>}
    {trip && <>
      <DriverCard variant="outlined">
        <ThemedText type="cardTitle">Tổng quan</ThemedText>
        <ThemedText>Xuất phát · {trip.origin.address || 'Chưa có địa chỉ'}</ThemedText>
        <ThemedText>Điểm đến · {trip.destination.address || 'Chưa có địa chỉ'}</ThemedText>
        <ThemedText>Ngày lưu · {new Date(trip.created_at).toLocaleString('vi-VN')}</ThemedText>
        <ThemedText>Quãng đường · {metric(plan?.distance_km, 'km')}</ThemedText>
        <ThemedText>Thời gian · {metric(plan?.total_minutes, 'phút')}</ThemedText>
        {plan?.driving_minutes != null && <ThemedText>Di chuyển · {metric(plan.driving_minutes, 'phút')}</ThemedText>}
        {plan?.charging_minutes != null && <ThemedText>Sạc · {metric(plan.charging_minutes, 'phút')}</ThemedText>}
        {plan?.energy_kwh != null && <ThemedText>Năng lượng sạc · {metric(plan.energy_kwh, 'kWh')}</ThemedText>}
        {plan?.cost_vnd != null && <ThemedText>Chi phí · {metric(plan.cost_vnd, 'VND')}</ThemedText>}
      </DriverCard>
      <SavedTripMap origin={trip.origin} destination={trip.destination} geometry={plan?.geometry ?? []} stops={plan?.stops ?? []} />
      <DriverCard variant="outlined">
        <ThemedText type="cardTitle">Các trạm sạc</ThemedText>
        {!plan && <ThemedText>Chưa có phương án đã lưu.</ThemedText>}
        {plan && !plan.stops.length && <ThemedText>Không có trạm sạc trong phương án đã lưu.</ThemedText>}
        {plan?.stops.map(stop => <DriverCard key={stop.sequence} variant="outlined" density="compact">
          <ThemedText type="cardTitle">{stop.sequence}. {stop.station_name || 'Trạm sạc'}</ThemedText>
          <ThemedText>{stop.address || 'Chưa có địa chỉ'}</ThemedText>
          <ThemedText>Cổng · {[stop.connector_code || stop.connector_name, stop.current_type].filter(Boolean).join(' · ') || 'Chưa có dữ liệu'}</ThemedText>
          <ThemedText>Công suất · {metric(stop.power_kw, 'kW')}</ThemedText>
          <ThemedText>Giá đã lưu · {metric(stop.price_per_kwh, 'VND/kWh')}</ThemedText>
          <ThemedText>Thời gian sạc · {metric(stop.charging_minutes, 'phút')}</ThemedText>
          {stop.arrival_soc != null && stop.departure_soc != null && <ThemedText>
            Pin · {metric(stop.arrival_soc * 100, '%')} → {metric(stop.departure_soc * 100, '%')}
          </ThemedText>}
          {stop.energy_kwh != null && <ThemedText>Năng lượng · {metric(stop.energy_kwh, 'kWh')}</ThemedText>}
          {stop.cost_vnd != null && <ThemedText>Chi phí · {metric(stop.cost_vnd, 'VND')}</ThemedText>}
        </DriverCard>)}
      </DriverCard>
    </>}
  </DriverScreen>;
}
