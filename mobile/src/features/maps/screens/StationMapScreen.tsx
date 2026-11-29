import { useCallback, useState, lazy, Suspense } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ActivityIndicator, Platform, StyleSheet, TurboModuleRegistry, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { DriverResults } from '@/src/components/base/DriverResults';
import { DriverCard, DriverScreen } from '@/src/components/layout/DriverScreen';
import { radius, spacing } from '@/src/constants/theme';
import { useApiResource } from '@/src/hooks/useApiResource';
import { StationCard } from '@/src/features/stations/components/StationCard';
import { stationService } from '@/src/features/stations/services/stationService';
import { hasStationCoordinates } from '@/src/features/stations/utils/stationLocation';
import { useStationFilterStore } from '@/src/store/stationFilterStore';
import { useCurrentPosition } from '../hooks/useCurrentPosition';

const StationMapCanvas = lazy(() => import('../components/StationMapCanvas'));
const configuredStyle = process.env.EXPO_PUBLIC_MAP_STYLE_URL?.trim();
const styleUrl = configuredStyle?.startsWith('https://') ? configuredStyle : undefined;

export function StationMapScreen() {
  const router = useRouter();
  const { q } = useLocalSearchParams<{ q?: string }>();
  const keyword = typeof q === 'string' ? q.slice(0, 200) : '';
  const filters = useStationFilterStore((state) => state.filters);
  const [selectedId, setSelectedId] = useState<string>();
  const [mapFailed, setMapFailed] = useState(false);
  const { location, locationError, locating, locate } = useCurrentPosition();
  const load = useCallback((signal: AbortSignal) => stationService.list(signal, {
    size: 40, keyword, status: filters.openOnly ? 'open' : undefined,
    locationType: filters.publicOnly ? 'public' : undefined,
    parkingFeeType: filters.freeParking ? 'free' : undefined,
  }), [filters, keyword]);
  const { resource, retry } = useApiResource(['stations-map', filters, keyword], load);
  const nativeMap = Platform.OS !== 'web' && Boolean(TurboModuleRegistry.get('MLRNMapViewModule'));
  const stations = resource.status === 'ready' ? resource.data.content : [];
  const selected = stations.find((station) => station.id === selectedId) ?? stations.find(hasStationCoordinates);

  return (
    <DriverScreen title="Bản đồ trạm sạc" insetTop={false}>
      <BaseButton label="Dạng danh sách" icon="list-outline" secondary onPress={() => router.dismissTo({ pathname: '/stations', params: { q: keyword } })} />
      {resource.status !== 'ready' ? <DriverResults status={resource.status} retry={retry} /> : <>
        <ThemedText type="defaultSemiBold">
          {stations.filter(hasStationCoordinates).length} trạm có tọa độ trong {stations.length} kết quả đã tải
        </ThemedText>
        {styleUrl && nativeMap && !mapFailed ? <>
          <View style={styles.canvas}>
            <Suspense fallback={<ActivityIndicator accessibilityLabel="Đang tải bản đồ" />}>
              <StationMapCanvas stations={stations} selectedId={selected?.id} styleUrl={styleUrl}
                location={location} onSelect={setSelectedId} onFail={() => setMapFailed(true)} />
            </Suspense>
          </View>
          <BaseButton label={locating ? 'Đang lấy vị trí…' : 'Vị trí của tôi'} icon="locate-outline"
            disabled={locating} secondary onPress={() => void locate()} />
          {locationError && <ThemedText accessibilityRole="alert">{locationError}</ThemedText>}
          {selected && <StationCard station={selected} />}
        </> : <>
          <DriverCard tone="subtle">
            <ThemedText>{mapFailed ? 'Không tải được bản đồ.' : 'Bản đồ chưa khả dụng trong bản cài đặt này.'} Bạn vẫn có thể mở chỉ đường tới trạm.</ThemedText>
            {mapFailed && <BaseButton label="Thử tải bản đồ lại" secondary onPress={() => setMapFailed(false)} />}
          </DriverCard>
          {stations.map((station) => <StationCard key={station.id} station={station} />)}
        </>}
        {!stations.length && <ThemedText>Chưa có trạm sạc phù hợp.</ThemedText>}
      </>}
    </DriverScreen>
  );
}

const styles = StyleSheet.create({ canvas: { borderRadius: radius.card, overflow: 'hidden', marginBottom: spacing.xs } });
