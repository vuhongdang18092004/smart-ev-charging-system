import { useCallback, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { RefreshControl, StyleSheet, View } from 'react-native';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { BaseInput } from '@/src/components/base/BaseInput';
import { DriverPagination, DriverResults } from '@/src/components/base/DriverResults';
import { DriverScreen } from '@/src/components/layout/DriverScreen';
import { DRIVER_COPY } from '@/src/constants/driverCopy';
import { spacing } from '@/src/constants/theme';
import { useApiResource } from '@/src/hooks/useApiResource';
import { StationCard } from '../components/StationCard';
import { useStationFilterStore } from '@/src/store/stationFilterStore';
import { StationFilterSheet } from '../components/StationFilterSheet';
import { stationService } from '../services/stationService';

export function StationSearchScreen() {
  const { q } = useLocalSearchParams<{ q?: string }>();
  const initialKeyword = typeof q === 'string' ? q.trim().slice(0, 200) : '';
  return <StationSearch key={initialKeyword} initialKeyword={initialKeyword} />;
}

function StationSearch({ initialKeyword }: { initialKeyword: string }) {
  const router = useRouter();
  const [draft, setDraft] = useState(initialKeyword);
  const [keyword, setKeyword] = useState(initialKeyword);
  const filters = useStationFilterStore((state) => state.filters);
  const setFilters = useStationFilterStore((state) => state.setFilters);
  const [draftFilters, setDraftFilters] = useState(filters);
  const [showFilters, setShowFilters] = useState(false);
  const [page, setPage] = useState(0);
  const load = useCallback((signal: AbortSignal) => stationService.list(signal, {
    page, keyword, status: filters.openOnly ? 'open' : undefined,
    locationType: filters.publicOnly ? 'public' : undefined,
    parkingFeeType: filters.freeParking ? 'free' : undefined,
  }), [filters, keyword, page]);
  const { resource, retry, refreshing } = useApiResource(['stations', keyword, filters, page], load);

  function search() {
    setPage(0);
    setKeyword(draft.trim());
  }

  return (
    <DriverScreen title={DRIVER_COPY.stations} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={retry} />}>
      <BaseInput label={DRIVER_COPY.stationSearch} placeholder={DRIVER_COPY.stationSearch} hideLabel
        icon="search-outline" value={draft} onChangeText={setDraft} maxLength={200}
        returnKeyType="search" onSubmitEditing={search} />
      <View style={styles.actions}>
        <BaseButton label={DRIVER_COPY.findStation} style={styles.grow} onPress={search} />
        <BaseButton label="Bộ lọc" icon="options-outline" secondary onPress={() => {
          setDraftFilters(filters);
          setShowFilters(true);
        }} />
      </View>
      <BaseButton label="Xem dạng bản đồ" icon="map-outline" secondary
        onPress={() => router.push({ pathname: '/station-map', params: { q: keyword } })} />
      {resource.status === 'ready' ? <>
        <ThemedText type="subtitle">{resource.data.total_elements} trạm phù hợp</ThemedText>
        {resource.data.content.length === 0 && <ThemedText>{DRIVER_COPY.emptyStations}</ThemedText>}
        {resource.data.content.map((station) => <StationCard key={station.id} station={station} />)}
        <DriverPagination page={page} totalPages={resource.data.total_pages} onChange={setPage} />
      </> : <DriverResults status={resource.status} retry={retry} />}
      <StationFilterSheet visible={showFilters} filters={draftFilters} onChange={setDraftFilters}
        onClose={() => setShowFilters(false)} onApply={() => {
          setPage(0);
          setFilters(draftFilters);
          setShowFilters(false);
        }} />
    </DriverScreen>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: spacing.sm },
  grow: { flex: 1 },
});
