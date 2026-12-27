import { useQuery } from '@tanstack/react-query';
import { ActivityIndicator, Alert, Linking, StyleSheet, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useEffect, useRef, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { axiosClient } from '@/src/lib/api/axiosClient';
import type { ApiSuccess } from '@/src/types/api';
import { savedTripDetailSchema } from '../schemas/savedTripDetail';
import { SavedTripOverview, SavedTripTimeline } from '../components/SavedTripPresentation';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { spacing } from '@/src/constants/theme';
import { SavedTripMap } from '../components/SavedTripMap';
import { ApiError } from '@/src/lib/api/apiError';
import { createDevLogger } from '@/src/lib/logging/devLogger';
import { SavedTripDataError, savedTripDetailErrorKind, savedTripDetailErrorMessages } from '../utils/savedTripDetailError';
import { openSavedTripDirections, savedTripDirections } from '../utils/savedTripDirections';

const log = createDevLogger('SavedTripDetail');

export function SavedTripDetailScreen() {
  const colors = Colors[useColorScheme()];
  const { id } = useLocalSearchParams<{ id: string }>();
  const [showSegments, setShowSegments] = useState(false);
  const [opening, setOpening] = useState(false);
  const openingRef = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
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
  const directions = trip && plan
    ? savedTripDirections(trip.origin, plan.stops, trip.destination, plan.stopsComplete) : undefined;

  async function openDirections(url: string) {
    if (openingRef.current) return;
    openingRef.current = true;
    setOpening(true);
    try {
      // HTTPS opens the Maps app when available, with browser fallback.
      if (!await openSavedTripDirections(url, target => Linking.openURL(target))) {
        Alert.alert('Không mở được Google Maps', 'Vui lòng kiểm tra ứng dụng bản đồ hoặc trình duyệt và thử lại.');
      }
    } finally {
      timer.current = setTimeout(() => { openingRef.current = false; setOpening(false); }, 1500);
    }
  }

  function startTrip() {
    if (!directions?.length) {
      Alert.alert('Thiếu dữ liệu hành trình', 'Không thể mở Maps vì thiếu điểm đi, điểm đến hoặc thông tin điểm dừng hợp lệ.');
    } else if (directions.length === 1) {
      void openDirections(directions[0].url);
    } else {
      setShowSegments(true);
    }
  }

  function pointName(index: number) {
    if (index === 0) return 'Xuất phát';
    if (index === (plan?.stops.length ?? 0) + 1) return 'Điểm đến';
    return plan?.stops[index - 1]?.station_name || 'Trạm ' + index;
  }
  return <DriverScreen insetTop={false}>
    {query.isPending && !!id && <ActivityIndicator accessibilityLabel="Đang tải hành trình" />}
    {(query.isError || !id) && <DriverCard>
      <ThemedText accessibilityRole="alert">{query.isError
        ? savedTripDetailErrorMessages[savedTripDetailErrorKind(query.error)]
        : savedTripDetailErrorMessages['not-found']}</ThemedText>
      {!!id && <BaseButton label="Thử lại" onPress={() => void query.refetch()} />}
    </DriverCard>}
    {trip && <>
      <SavedTripOverview trip={trip} />
      <BaseButton variant="primary" icon="navigate-outline" label="Bắt đầu chuyến đi" disabled={opening}
        onPress={startTrip} />
      {showSegments && !!directions && directions.length > 1 && <DriverCard variant="outlined">
        <ThemedText>Hành trình cần mở theo từng chặng để giữ đủ điểm dừng trong giới hạn Google Maps.</ThemedText>
        {directions.map((segment, index) => <BaseButton key={segment.from} variant="outline" disabled={opening}
          label={`Chặng ${index + 1} · ${pointName(segment.from)} → ${pointName(segment.to)}`}
          onPress={() => void openDirections(segment.url)} />)}
      </DriverCard>}
      <View style={styles.mapSection}>
        <View style={styles.heading}>
          <Ionicons name="map-outline" size={22} color={colors.tint} />
          <ThemedText type="sectionTitle">Bản đồ hành trình</ThemedText>
        </View>
        <SavedTripMap origin={trip.origin} destination={trip.destination} geometry={plan?.geometry ?? []} stops={plan?.stops ?? []} />
      </View>
      <SavedTripTimeline trip={trip} onStation={stationId =>
        router.push({ pathname: '/stations/[id]', params: { id: stationId } })} />
    </>}
  </DriverScreen>;
}

const styles = StyleSheet.create({
  mapSection: { gap: spacing.md },
  heading: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
});
