import { StationCard } from '@/src/features/stations/components/StationCard';
import { BaseInput } from '@/src/components/base/BaseInput';
import { IconButton } from '@/src/components/base/IconButton';
import { SectionHeader } from '@/src/components/base/SectionHeader';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, Keyboard, Platform, Pressable, StyleSheet, View } from 'react-native';
import { countDiscovery } from '../utils/discoveryDiagnostics';
import type { MapRegion } from '../utils/mapRegion';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemedText } from '@/components/themed-text';
import { radius, shadow, sizing, spacing } from '@/src/constants/theme';
import { resolveTripPoint } from '@/src/features/trips/services/tripGeocoding';
import { DiscoveryChip, DiscoverySheet } from '../components/DiscoverySheet';
import StationMapCanvas from '../components/StationMapCanvas';
import { useCurrentPosition } from '../hooks/useCurrentPosition';
import { bufferedCoverage, chooseCoverage, covers, defaultFilters, freshCoverage, needsRefresh, initialRegion, isTooWide, powerLabels, useViewportStations,
  vehicleLabels } from '../hooks/useViewportStations';

const CAMERA_SETTLE_MS = 350;
const initialCoverage = bufferedCoverage(initialRegion);

function toggle<T>(values: T[], value: T) {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

function entries<T extends Record<string, string>>(labels: T) {
  return Object.entries(labels) as [keyof T, string][];
}

export function StationDiscoveryScreen() {
  const colors = Colors[useColorScheme()];
  const router = useRouter();
  const cache = useQueryClient();
  const gps = useCurrentPosition();
  // The camera's requested square is not the actual viewport on a portrait display.
  const [viewport, setRegion] = useState<MapRegion | undefined>(Platform.OS === 'web' ? initialRegion : undefined);
  const region = viewport ?? initialRegion;
  const [requested, setCoverage] = useState<MapRegion>();
  const coverage = requested ?? initialCoverage;
  const moving = useRef(false);
  const onRegionStart = useCallback(() => { moving.current = true; }, []);
  const onRegionComplete = useCallback((bounds: MapRegion) => {
    moving.current = false;
    setRegion(bounds);
  }, []);
  const [camera, setCamera] = useState<MapRegion>();
  const [filters, setFilters] = useState(defaultFilters);
  const [draft, setDraft] = useState(defaultFilters);
  const [sheet, setSheet] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [place, setPlace] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const query = useViewportStations({ region, coverage, filters }, !!requested);
  const stations = query.stations;
  const measured = !!viewport;
  const loading = measured && !query.tooWide && !query.ready && !query.isError;
  const empty = query.ready && query.isSuccess && query.visible.length === 0;
  const station = stations.find(({ id }) => id === selected);
  const focusRequest = useRef(0);
  const filterCount = Number(filters.open) + Number(filters.maintenance) + Number(filters.always)
    + filters.vehicles.length + filters.powers.length;

  useEffect(() => { countDiscovery('screen'); });
  const visibleCount = query.visible.length;
  useEffect(() => {
    if (typeof __DEV__ !== 'undefined' && __DEV__ && measured) {
      console.info('[Discovery] viewport', {
        confirmed: query.ready, pending: loading, failed: query.isError, tooWide: query.tooWide,
        retained: !query.ready && query.hasLoaded, stations: stations.length, visibleCount, filterCount,
      });
    }
  }, [measured, query.ready, query.isError, query.tooWide, query.hasLoaded, loading, stations.length, visibleCount, filterCount]);

  const refetch = query.refetch;
  useEffect(() => {
    if (!viewport || isTooWide(viewport)) return;
    const contained = requested && covers(requested, viewport);
    if (contained && !needsRefresh(cache, requested, filters)) return;
    const timer = setTimeout(() => {
      // A new pan may have started before its next idle bounds are available.
      if (moving.current) return;
      const next = chooseCoverage(cache, viewport, filters);
      const hit = freshCoverage(cache, next, filters);
      if (contained && !hit) {
        if (needsRefresh(cache, requested, filters)) void refetch({ cancelRefetch: false });
        return;
      }
      if (typeof __DEV__ !== 'undefined' && __DEV__) console.info('[Discovery] settled', {
        reason: requested ? 'outside' : 'initial', cacheHit: hit,
      });
      setCoverage(next);
    }, CAMERA_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [cache, requested, filters, viewport, refetch]);

  function currentCoverage(applied = filters) {
    return query.tooWide || (requested && applied === filters && covers(requested, region) && !needsRefresh(cache, requested, filters))
      ? coverage : chooseCoverage(cache, region, applied);
  }

  function focus(latitude: number, longitude: number) {
    setSelected(undefined);
    setCamera({ latitude, longitude, latitudeDelta: 0.08, longitudeDelta: 0.08 });
  }

  async function search() {
    if (searching || !place.trim()) return;
    const request = ++focusRequest.current;
    Keyboard.dismiss();
    setSearching(true);
    setSearchError('');
    try {
      const { coordinates } = await resolveTripPoint(place);
      if (!coordinates) throw new Error();
      if (request === focusRequest.current) focus(coordinates.latitude, coordinates.longitude);
    } catch {
      if (request === focusRequest.current) setSearchError('Không tìm thấy địa điểm. Hãy kiểm tra tên hoặc quyền vị trí.');
    } finally {
      setSearching(false);
    }
  }

  return <View style={[styles.root, { backgroundColor: colors.background }]}>
    <StationMapCanvas stations={stations} selectedId={selected} location={gps.location}
      initialRegion={initialRegion} cameraTarget={camera} onRegionStart={onRegionStart} onRegionComplete={onRegionComplete} onSelect={setSelected} />
    <SafeAreaView edges={['top']} style={styles.top} pointerEvents="box-none">
      <View style={styles.row}>
        <View style={styles.search}>
          <BaseInput label="Tìm kiếm địa điểm" hideLabel icon="search-outline" density="compact"
            placeholder="Tìm địa điểm" value={place} maxLength={200}
            editable={!searching} onChangeText={setPlace} returnKeyType="search" onSubmitEditing={() => void search()}
            trailingAction={searching ? <ActivityIndicator color={colors.tint} /> : place ?
              <IconButton icon="close-outline" accessibilityLabel="Xóa địa điểm"
                onPress={() => { setPlace(''); setSearchError(''); }} /> : null} />
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={filterCount ? `Bộ lọc, ${filterCount} đang áp dụng` : 'Bộ lọc'}
          style={[styles.floating, { backgroundColor: colors.tint }]} onPress={() => { setDraft(filters); setSheet(true); }}>
          <Ionicons name="options-outline" color={colors.onTint} size={24} />
          {filterCount > 0 && <ThemedText type="caption" style={[styles.badge, { backgroundColor: colors.surface, color: colors.tint }]}>{filterCount}</ThemedText>}
        </Pressable>
      </View>
      {(loading || query.tooWide || query.isError || searchError || gps.locationError || empty) &&
        <View style={[styles.notice, { backgroundColor: colors.surface }]}>
          {loading && <ActivityIndicator color={colors.tint} />}
          <ThemedText style={styles.noticeText} accessibilityLiveRegion="polite">
            {searchError || gps.locationError || (query.tooWide ? 'Phóng to bản đồ để tải đầy đủ trạm trong vùng.'
              : loading ? (query.hasLoaded ? 'Đang cập nhật vùng bản đồ…' : filterCount ? 'Đang tải kết quả theo bộ lọc…' : 'Đang tải trạm…')
                : query.isError ? (stations.length ? 'Chưa tải được vùng mới. Đang giữ các trạm đã tải.' : 'Không tải được trạm. Hãy thử lại.')
                : filterCount ? 'Không có trạm phù hợp bộ lọc.' : 'Không có trạm trong vùng bản đồ.')}
          </ThemedText>
          {query.isError && <Pressable style={styles.icon} accessibilityLabel="Thử lại" accessibilityRole="button" onPress={() => void query.refetch()}>
            <Ionicons name="refresh-outline" size={20} color={colors.tint} />
          </Pressable>}
        </View>}
    </SafeAreaView>
    <SafeAreaView edges={['left', 'right']} style={styles.bottom} pointerEvents="box-none">
      <View style={styles.mapControls} pointerEvents="box-none">
        <Pressable style={[styles.floating, { backgroundColor: colors.surface }]}
          accessibilityRole="button" accessibilityLabel="Vị trí của tôi" disabled={gps.locating} onPress={() => {
            const request = ++focusRequest.current;
            setSearchError('');
            void gps.locate().then((point) => {
              if (point && request === focusRequest.current) focus(point[1], point[0]);
            });
          }}>
          {gps.locating ? <ActivityIndicator color={colors.tint} /> : <Ionicons name="locate-outline" color={colors.tint} size={24} />}
        </Pressable>
        <Pressable style={[styles.floating, { backgroundColor: colors.surface }]}
          accessibilityRole="button" accessibilityLabel="Danh sách trạm sạc" onPress={() => {
            const requested = currentCoverage();
            setCoverage(requested);
            router.push({ pathname: '/station-list',
              params: { scope: JSON.stringify({ region, coverage: requested, filters }), location: gps.location?.join(',') } });
          }}>
          <Ionicons name="list-outline" color={colors.tint} size={24} />
        </Pressable>
      </View>
      {station && <StationCard variant="preview" station={station}
        onDetail={() => router.push({ pathname: '/stations/[id]', params: { id: station.id } })} />}
    </SafeAreaView>
    <DiscoverySheet title="Bộ lọc" tall visible={sheet} close={() => setSheet(false)}
      reset={() => setDraft(defaultFilters)} apply={() => { setCoverage(currentCoverage(draft)); setFilters(draft); setSheet(false); }}>
      <View style={styles.group}><SectionHeader title="Loại phương tiện" />
        <View style={styles.chips}>{entries(vehicleLabels).map(([id, label]) => <DiscoveryChip key={id} label={label}
          selected={draft.vehicles.includes(id)} onPress={() => setDraft({ ...draft, vehicles: toggle(draft.vehicles, id) })} />)}</View>
      </View>
      <View style={styles.group}><SectionHeader title="Trạng thái trạm" />
        <View style={styles.chips}>
          <DiscoveryChip label="Đang hoạt động" selected={draft.open} onPress={() => setDraft({ ...draft, open: !draft.open })} />
          <DiscoveryChip label="Đang bảo trì" selected={draft.maintenance} onPress={() => setDraft({ ...draft, maintenance: !draft.maintenance })} />
        </View><SectionHeader title="Giờ hoạt động" />
        <View style={styles.chips}><DiscoveryChip label="24/7" selected={draft.always} onPress={() => setDraft({ ...draft, always: !draft.always })} /></View>
      </View>
      <View style={styles.group}><SectionHeader title="Cổng sạc và công suất" />
        <View style={styles.chips}>{entries(powerLabels).map(([id, label]) => <DiscoveryChip key={id} label={label}
          tone={id === 'AC' ? 'chargingAC' : 'chargingDC'}
          selected={draft.powers.includes(id)} onPress={() => setDraft({ ...draft, powers: toggle(draft.powers, id) })} />)}</View>
      </View>
    </DiscoverySheet>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: { position: 'absolute', left: spacing.lg, right: spacing.lg, top: 0, paddingTop: spacing.sm, gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  search: { flex: 1, ...shadow },
  icon: { width: sizing.touch, height: sizing.touch, alignItems: 'center', justifyContent: 'center' },
  floating: { ...shadow, width: sizing.touch, height: sizing.touch, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: -spacing.xs, top: -spacing.xs, borderRadius: radius.pill, paddingHorizontal: spacing.xs },
  notice: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.sm, borderRadius: radius.control },
  noticeText: { flex: 1 },
  // Tabs handle the system inset. Leave the map's logo and attribution row clear.
  bottom: { position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: sizing.touch, gap: spacing.sm },
  mapControls: { alignSelf: 'flex-end', gap: spacing.sm },
  group: { gap: spacing.sm }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
