import { useCallback, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Platform, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverEmpty, DriverPagination, DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { radius, spacing } from '@/src/constants/theme';
import { useApiResource } from '@/src/hooks/useApiResource';
import { StationResult } from '@/src/features/stations/components/StationResult';
import { stationService } from '@/src/features/stations/services/stationService';
import { hasStationCoordinates } from '@/src/features/stations/utils/stationLocation';
import { useStationFilterStore } from '@/src/store/stationFilterStore';
import { useCurrentPosition } from '../hooks/useCurrentPosition';
import { useSearchPreset } from '@/src/features/stations/hooks/useSearchPreset';
import type { SearchPreset } from '@/src/store/stationFilterStore';
import StationMapCanvas from '../components/StationMapCanvas';

export function StationMapScreen() {
  const { q, manual } = useLocalSearchParams<{ q?: string; manual?: string }>();
  const preset = useSearchPreset();
  const keyword = typeof q === 'string' ? q.slice(0, 200) : preset?.criteria.keyword ?? '';
  return <StationMap key={preset?.id ?? keyword} preset={preset} keyword={keyword} manual={!preset || manual === '1'} />;
}

function StationMap({ preset, keyword, manual }: { preset?: SearchPreset; keyword: string; manual: boolean }) {
  const router = useRouter();
  const filters = useStationFilterStore((state) => state.filters);
  const [selectedId, setSelectedId] = useState<string>();
  const [page, setPage] = useState(0);
  const { location, locationError, locating, locate } = useCurrentPosition();
  const load = useCallback((signal: AbortSignal) => stationService.list(signal, {
    page, size: 40, keyword, status: manual && filters.openOnly ? 'open' : undefined,
    locationType: manual && filters.publicOnly ? 'public' : undefined,
    parkingFeeType: manual && filters.freeParking ? 'free' : undefined,
  }, preset?.criteria), [filters, keyword, manual, page, preset]);
  const { resource, retry } = useApiResource(['stations-map', filters, keyword, page, manual, preset?.criteria], load);
  const stations = resource.status === 'ready' ? resource.data.content : [];
  const selected = stations.find((station) => station.id === selectedId) ?? stations.find(hasStationCoordinates);

  return (
    <DriverScreen insetTop={false}>
      <BaseButton label="Dạng danh sách" icon="list-outline" variant="soft" size="sm" onPress={() => router.dismissTo({ pathname: '/stations', params: { q: keyword, preset: preset?.id } })} />
      {resource.status !== 'ready' ? <DriverResults status={resource.status} retry={retry} /> : <>
        <ThemedText type="label">
          {stations.filter(hasStationCoordinates).length} trạm có tọa độ trong {stations.length} kết quả đã tải
        </ThemedText>
        {Platform.OS !== 'web' ? <>
          <View style={styles.canvas}>
            <StationMapCanvas stations={stations} selectedId={selected?.id}
              location={location ?? (preset?.criteria.longitude != null && preset.criteria.latitude != null
                ? [preset.criteria.longitude, preset.criteria.latitude] : undefined)} onSelect={setSelectedId} />
          </View>
          <BaseButton label={locating ? 'Đang lấy vị trí…' : 'Vị trí của tôi'} icon="locate-outline"
            loading={locating} disabled={locating} variant="outline" onPress={() => void locate()} />
          {locationError && <ThemedText accessibilityRole="alert">{locationError}</ThemedText>}
          {selected && <StationResult station={selected} />}
        </> : <>
          <DriverCard tone="subtle">
            <ThemedText>Bản đồ tương tác có trên Android và iOS. Bạn vẫn có thể mở chỉ đường tới trạm.</ThemedText>
          </DriverCard>
          {stations.map((station) => <StationResult key={station.id} station={station} />)}
        </>}
        {!stations.length && <DriverEmpty icon="map-outline" message="Chưa có trạm sạc phù hợp." />}
        <DriverPagination page={page} totalPages={resource.data.total_pages} onChange={setPage} />
      </>}
    </DriverScreen>
  );
}

const styles = StyleSheet.create({ canvas: { borderRadius: radius.card, overflow: 'hidden', marginBottom: spacing.xs } });
