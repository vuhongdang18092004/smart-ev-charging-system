import { useCallback, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Platform, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverPagination, DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { radius, spacing } from '@/src/constants/theme';
import { useApiResource } from '@/src/hooks/useApiResource';
import { StationCard } from '@/src/features/stations/components/StationCard';
import { stationService } from '@/src/features/stations/services/stationService';
import { hasStationCoordinates } from '@/src/features/stations/utils/stationLocation';
import { useStationFilterStore } from '@/src/store/stationFilterStore';
import { useCurrentPosition } from '../hooks/useCurrentPosition';
import StationMapCanvas from '../components/StationMapCanvas';

export function StationMapScreen() {
  const router = useRouter();
  const { q } = useLocalSearchParams<{ q?: string }>();
  const keyword = typeof q === 'string' ? q.slice(0, 200) : '';
  const filters = useStationFilterStore((state) => state.filters);
  const [selectedId, setSelectedId] = useState<string>();
  const [page, setPage] = useState(0);
  const { location, locationError, locating, locate } = useCurrentPosition();
  const load = useCallback((signal: AbortSignal) => stationService.list(signal, {
    page, size: 40, keyword, status: filters.openOnly ? 'open' : undefined,
    locationType: filters.publicOnly ? 'public' : undefined,
    parkingFeeType: filters.freeParking ? 'free' : undefined,
  }), [filters, keyword, page]);
  const { resource, retry } = useApiResource(['stations-map', filters, keyword, page], load);
  const stations = resource.status === 'ready' ? resource.data.content : [];
  const selected = stations.find((station) => station.id === selectedId) ?? stations.find(hasStationCoordinates);

  return (
    <DriverScreen title="Bản đồ trạm sạc" insetTop={false}>
      <BaseButton label="Dạng danh sách" icon="list-outline" secondary onPress={() => router.dismissTo({ pathname: '/stations', params: { q: keyword } })} />
      {resource.status !== 'ready' ? <DriverResults status={resource.status} retry={retry} /> : <>
        <ThemedText type="defaultSemiBold">
          {stations.filter(hasStationCoordinates).length} trạm có tọa độ trong {stations.length} kết quả đã tải
        </ThemedText>
        {Platform.OS !== 'web' ? <>
          <View style={styles.canvas}>
            <StationMapCanvas key={page} stations={stations} selectedId={selected?.id}
              location={location} onSelect={setSelectedId} />
          </View>
          <BaseButton label={locating ? 'Đang lấy vị trí…' : 'Vị trí của tôi'} icon="locate-outline"
            disabled={locating} secondary onPress={() => void locate()} />
          {locationError && <ThemedText accessibilityRole="alert">{locationError}</ThemedText>}
          {selected && <StationCard station={selected} />}
        </> : <>
          <DriverCard tone="subtle">
            <ThemedText>Bản đồ tương tác có trên Android và iOS. Bạn vẫn có thể mở chỉ đường tới trạm.</ThemedText>
          </DriverCard>
          {stations.map((station) => <StationCard key={station.id} station={station} />)}
        </>}
        {!stations.length && <ThemedText>Chưa có trạm sạc phù hợp.</ThemedText>}
        <DriverPagination page={page} totalPages={resource.data.total_pages} onChange={setPage} />
      </>}
    </DriverScreen>
  );
}

const styles = StyleSheet.create({ canvas: { borderRadius: radius.card, overflow: 'hidden', marginBottom: spacing.xs } });
