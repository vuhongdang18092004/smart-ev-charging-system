import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { useQueryClient } from '@tanstack/react-query';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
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
import { bufferedCoverage, chooseCoverage, covers, defaultFilters, initialRegion, isTooWide, powerLabels, useViewportStations,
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
  const [region, setRegion] = useState(initialRegion);
  const [coverage, setCoverage] = useState(initialCoverage);
  const [camera, setCamera] = useState<MapRegion>();
  const [filters, setFilters] = useState(defaultFilters);
  const [draft, setDraft] = useState(defaultFilters);
  const [sheet, setSheet] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [place, setPlace] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const query = useViewportStations({ region, coverage, filters });
  const stations = query.stations;
  const loading = !query.tooWide && query.isPending && !query.hasLoaded;
  const empty = query.ready && query.isSuccess && query.visible.length === 0;
  const station = stations.find(({ id }) => id === selected);
  const focusRequest = useRef(0);
  const filterCount = Number(filters.open) + Number(filters.maintenance) + Number(filters.always)
    + filters.vehicles.length + filters.powers.length;

  useEffect(() => {
    if (isTooWide(region) || covers(coverage, region)) return;
    const timer = setTimeout(() => setCoverage(chooseCoverage(cache, region, filters)), CAMERA_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [cache, coverage, filters, region]);

  function currentCoverage(applied = filters) {
    return query.tooWide || covers(coverage, region) ? coverage : chooseCoverage(cache, region, applied);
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
      initialRegion={initialRegion} cameraTarget={camera} onRegionComplete={setRegion} onSelect={setSelected} />
    <SafeAreaView edges={['top']} style={styles.top} pointerEvents="box-none">
      <View style={styles.row}>
        <View style={[styles.search, { backgroundColor: colors.surface }]}>
          <Ionicons name="search-outline" color={colors.icon} size={20} />
          <TextInput accessibilityLabel="Tìm kiếm địa điểm" placeholder="Tìm kiếm địa điểm..." value={place}
            placeholderTextColor={colors.icon} style={[styles.input, { color: colors.text }]} maxLength={200}
            editable={!searching} onChangeText={setPlace} returnKeyType="search" onSubmitEditing={() => void search()} />
          {searching ? <ActivityIndicator color={colors.tint} /> : !!place && <Pressable style={styles.icon}
            accessibilityRole="button" accessibilityLabel="Xóa địa điểm" onPress={() => { setPlace(''); setSearchError(''); }}>
            <Ionicons name="close-outline" color={colors.icon} size={20} />
          </Pressable>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={filterCount ? `Bộ lọc, ${filterCount} đang áp dụng` : 'Bộ lọc'}
          style={[styles.floating, { backgroundColor: colors.tint }]} onPress={() => { setDraft(filters); setSheet(true); }}>
          <Ionicons name="options-outline" color={colors.onTint} size={24} />
          {filterCount > 0 && <ThemedText style={[styles.badge, { backgroundColor: colors.surface, color: colors.tint }]}>{filterCount}</ThemedText>}
        </Pressable>
      </View>
      {(loading || query.tooWide || query.isError || searchError || gps.locationError || empty) &&
        <View style={[styles.notice, { backgroundColor: colors.surface }]}>
          {loading && <ActivityIndicator color={colors.tint} />}
          <ThemedText style={styles.noticeText} accessibilityLiveRegion="polite">
            {searchError || gps.locationError || (query.tooWide ? 'Phóng to bản đồ để tải đầy đủ trạm trong vùng.'
              : loading ? (filterCount ? 'Đang tải kết quả theo bộ lọc…' : 'Đang tải trạm…')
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
      {station && <Pressable style={[styles.preview, { backgroundColor: colors.surface }]} accessibilityRole="button"
        onPress={() => router.push({ pathname: '/stations/[id]', params: { id: station.id } })}>
        <View style={styles.noticeText}><ThemedText type="defaultSemiBold">{station.name}</ThemedText>
          <ThemedText numberOfLines={1}>{station.address}</ThemedText></View>
        <Ionicons name="chevron-forward" color={colors.icon} size={20} />
      </Pressable>}
    </SafeAreaView>
    <DiscoverySheet title="Bộ lọc" tall visible={sheet} close={() => setSheet(false)}
      reset={() => setDraft(defaultFilters)} apply={() => { setCoverage(currentCoverage(draft)); setFilters(draft); setSheet(false); }}>
      <View style={styles.group}><ThemedText type="defaultSemiBold">Loại phương tiện</ThemedText>
        <View style={styles.chips}>{entries(vehicleLabels).map(([id, label]) => <DiscoveryChip key={id} label={label}
          selected={draft.vehicles.includes(id)} onPress={() => setDraft({ ...draft, vehicles: toggle(draft.vehicles, id) })} />)}</View>
      </View>
      <View style={styles.group}><ThemedText type="defaultSemiBold">Trạng thái trạm</ThemedText>
        <View style={styles.chips}>
          <DiscoveryChip label="Đang hoạt động" selected={draft.open} onPress={() => setDraft({ ...draft, open: !draft.open })} />
          <DiscoveryChip label="Đang bảo trì" selected={draft.maintenance} onPress={() => setDraft({ ...draft, maintenance: !draft.maintenance })} />
        </View><ThemedText type="defaultSemiBold">Giờ hoạt động</ThemedText>
        <View style={styles.chips}><DiscoveryChip label="24/7" selected={draft.always} onPress={() => setDraft({ ...draft, always: !draft.always })} /></View>
      </View>
      <View style={styles.group}><ThemedText type="defaultSemiBold">Cổng sạc và công suất</ThemedText>
        <View style={styles.chips}>{entries(powerLabels).map(([id, label]) => <DiscoveryChip key={id} label={label}
          selected={draft.powers.includes(id)} onPress={() => setDraft({ ...draft, powers: toggle(draft.powers, id) })} />)}</View>
      </View>
    </DiscoverySheet>
  </View>;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: { position: 'absolute', left: spacing.lg, right: spacing.lg, top: 0, paddingTop: spacing.sm, gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center' },
  search: { ...shadow, flex: 1, borderRadius: radius.card, paddingLeft: spacing.md, paddingRight: spacing.xs, alignItems: 'center', flexDirection: 'row', minHeight: sizing.touch },
  input: { flex: 1, marginLeft: spacing.sm, minHeight: sizing.touch, fontFamily: 'Inter_400Regular', padding: 0 },
  icon: { width: sizing.touch, height: sizing.touch, alignItems: 'center', justifyContent: 'center' },
  floating: { ...shadow, width: sizing.touch, height: sizing.touch, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', right: -spacing.xs, top: -spacing.xs, borderRadius: radius.pill, paddingHorizontal: spacing.xs },
  notice: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.md, paddingVertical: spacing.sm, gap: spacing.sm, borderRadius: radius.control },
  noticeText: { flex: 1 },
  // Tabs handle the system inset. Leave the map's logo and attribution row clear.
  bottom: { position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: sizing.touch, gap: spacing.sm },
  mapControls: { alignSelf: 'flex-end', gap: spacing.sm },
  preview: { ...shadow, flexDirection: 'row', alignItems: 'center', borderRadius: radius.card, padding: spacing.md },
  group: { gap: spacing.sm }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
