import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'expo-router';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, TextInput, View } from 'react-native';
import type { Region } from 'react-native-maps';
import Ionicons from '@expo/vector-icons/Ionicons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemedText } from '@/components/themed-text';
import { BaseButton } from '@/src/components/base/BaseButton';
import { radius, shadow, sizing, spacing } from '@/src/constants/theme';
import { resolveTripPoint } from '@/src/features/trips/services/tripGeocoding';
import { DiscoveryChip, DiscoverySheet } from '../components/DiscoverySheet';
import StationMapCanvas from '../components/StationMapCanvas';
import { useCurrentPosition } from '../hooks/useCurrentPosition';
import { defaultFilters, initialRegion, useViewportStations } from '../hooks/useViewportStations';

export function StationDiscoveryScreen() {
  const colors = Colors[useColorScheme()];
  const router = useRouter();
  const gps = useCurrentPosition();
  const [region, setRegion] = useState(initialRegion);
  const [viewport, setViewport] = useState(initialRegion);
  const [camera, setCamera] = useState<Region>();
  const [filters, setFilters] = useState(defaultFilters);
  const [draft, setDraft] = useState(defaultFilters);
  const [sheet, setSheet] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [place, setPlace] = useState('');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');
  const query = useViewportStations({ region: viewport, filters });
  const updating = viewport !== region || (!query.tooWide && query.isFetching);
  const ready = !query.tooWide && viewport === region;
  const stations = ready ? query.data?.stations ?? [] : [];
  const station = stations.find(({ id }) => id === selected);
  const focusRequest = useRef(0);
  const filterCount = Object.values(filters).filter(Boolean).length;

  useEffect(() => {
    const timer = setTimeout(() => setViewport(region), 350);
    return () => clearTimeout(timer);
  }, [region]);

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
      {(updating || query.tooWide || query.isError || searchError || gps.locationError || (ready && query.isSuccess && !stations.length)) &&
        <View style={[styles.notice, { backgroundColor: colors.surface }]}>
          {updating && <ActivityIndicator color={colors.tint} />}
          <ThemedText style={styles.noticeText} accessibilityLiveRegion="polite">
            {searchError || gps.locationError || (query.tooWide ? 'Phóng to bản đồ để tải đầy đủ trạm trong vùng.'
              : updating ? 'Đang cập nhật trạm…' : query.isError ? 'Không tải được trạm. Hãy thử lại.'
                : query.data?.totalInViewport ? 'Không có trạm phù hợp bộ lọc.' : 'Không có trạm trong vùng bản đồ.')}
          </ThemedText>
          {query.isError && <Pressable style={styles.icon} accessibilityLabel="Thử lại" accessibilityRole="button" onPress={() => void query.refetch()}>
            <Ionicons name="refresh-outline" size={20} color={colors.tint} />
          </Pressable>}
        </View>}
    </SafeAreaView>
    <SafeAreaView edges={['bottom']} style={styles.bottom} pointerEvents="box-none">
      <Pressable style={[styles.floating, styles.locate, { backgroundColor: colors.surface }]}
        accessibilityRole="button" accessibilityLabel="Vị trí của tôi" disabled={gps.locating} onPress={() => {
          const request = ++focusRequest.current;
          setSearchError('');
          void gps.locate().then((point) => {
            if (point && request === focusRequest.current) focus(point[1], point[0]);
          });
        }}>
        {gps.locating ? <ActivityIndicator color={colors.tint} /> : <Ionicons name="locate-outline" color={colors.tint} size={24} />}
      </Pressable>
      {station && <Pressable style={[styles.preview, { backgroundColor: colors.surface }]} accessibilityRole="button"
        onPress={() => router.push({ pathname: '/stations/[id]', params: { id: station.id } })}>
        <View style={styles.noticeText}><ThemedText type="defaultSemiBold">{station.name}</ThemedText>
          <ThemedText numberOfLines={1}>{station.address}</ThemedText></View>
        <Ionicons name="chevron-forward" color={colors.icon} size={20} />
      </Pressable>}
      <BaseButton label="Danh sách" icon="list-outline" style={styles.listButton} onPress={() => router.push({
        pathname: '/station-list', params: { scope: JSON.stringify({ region, filters }), location: gps.location?.join(',') },
      })} />
    </SafeAreaView>
    <DiscoverySheet title="Bộ lọc" tall visible={sheet} close={() => setSheet(false)}
      reset={() => setDraft(defaultFilters)} apply={() => { setViewport(region); setFilters(draft); setSheet(false); }}>
      <View style={styles.group}><ThemedText type="defaultSemiBold">Loại phương tiện</ThemedText>
        <View style={styles.chips}><DiscoveryChip label="VinFast" /><DiscoveryChip label="Ô tô điện khác" /></View>
        <ThemedText>Chưa hỗ trợ bộ lọc tương thích phương tiện trong vùng bản đồ.</ThemedText>
      </View>
      <View style={styles.group}><ThemedText type="defaultSemiBold">Trạng thái trạm</ThemedText>
        <View style={styles.chips}>
          <DiscoveryChip label="Đang hoạt động" selected={draft.open} onPress={() => setDraft({ ...draft, open: !draft.open })} />
          <DiscoveryChip label="Đang bảo trì" selected={draft.maintenance} onPress={() => setDraft({ ...draft, maintenance: !draft.maintenance })} />
        </View><ThemedText type="defaultSemiBold">Giờ hoạt động</ThemedText>
        <View style={styles.chips}><DiscoveryChip label="24/7" selected={draft.always} onPress={() => setDraft({ ...draft, always: !draft.always })} /></View>
      </View>
      <View style={styles.group}><ThemedText type="defaultSemiBold">Cổng sạc và công suất</ThemedText>
        <View style={styles.chips}>{['AC', 'DC 20–60 kW', 'DC 60–120 kW', 'DC 120–180 kW', 'DC > 180 kW'].map((label) => <DiscoveryChip key={label} label={label} />)}</View>
        <ThemedText>Chưa hỗ trợ kết hợp nhiều dải công suất trong vùng bản đồ.</ThemedText>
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
  bottom: { position: 'absolute', left: spacing.lg, right: spacing.lg, bottom: spacing.md, gap: spacing.sm },
  locate: { alignSelf: 'flex-end' },
  listButton: { alignSelf: 'center', borderRadius: radius.pill },
  preview: { ...shadow, flexDirection: 'row', alignItems: 'center', borderRadius: radius.card, padding: spacing.md },
  group: { gap: spacing.sm }, chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
