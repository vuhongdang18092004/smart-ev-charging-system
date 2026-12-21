import { useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemedText } from '@/components/themed-text';
import { DriverEmpty, DriverResults } from '@/src/components/base/DriverResults';
import { radius, sizing, spacing } from '@/src/constants/theme';
import { StationCard } from '@/src/features/stations/components/StationCard';
import { DiscoverySheet } from '../components/DiscoverySheet';
import { scopeSchema, useViewportStations, type DiscoveryScope } from '../hooks/useViewportStations';
import { sortStations, type StationSort } from '../utils/discoveryList';
const options = [
  { id: 'distance', label: 'Khoảng cách gần nhất' },
  { id: 'price', label: 'Giá sạc rẻ nhất' },
  { id: 'power', label: 'Công suất sạc cao nhất' },
] as const;
const sortKey = ['station-discovery-sort'] as const;

export function StationDiscoveryListScreen() {
  const { scope, location } = useLocalSearchParams<{ scope?: string; location?: string | string[] }>();
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  let value: unknown;
  try { value = scope ? JSON.parse(scope) : null; } catch { value = null; }
  const parsed = scopeSchema.safeParse(value);
  const parts = typeof location === 'string' ? location.split(',') : [];
  const point = parts.length === 2 && parts.every(part => part.trim()) ? parts.map(Number) : undefined;
  return <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
    {!parsed.success ? <View style={styles.panel}>
      <Pressable accessibilityRole="button" style={styles.option} onPress={() => router.replace('/stations')}>
        <ThemedText>Quay về bản đồ trạm sạc</ThemedText>
      </Pressable>
    </View> : <StationList scope={parsed.data}
      position={point?.length === 2 && Math.abs(point[0]) <= 180 && Math.abs(point[1]) <= 90 ? [point[0], point[1]] : undefined} />}
  </SafeAreaView>;
}

function StationList({ scope, position }: { scope: DiscoveryScope; position?: [number, number] }) {
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  const query = useViewportStations(scope);
  const cache = useQueryClient();
  const [sort, setSort] = useState<StationSort>(() => cache.getQueryData<StationSort>(sortKey) ?? 'distance');
  const [draft, setDraft] = useState<StationSort>(sort);
  const [show, setShow] = useState(false);
  const rows = useMemo(() => sortStations(query.visible, sort, position), [query.visible, position, sort]);

  return <>
    <View style={[styles.header, { borderBottomColor: colors.outline }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Quay lại bản đồ" style={styles.icon}
        onPress={() => router.back()}><Ionicons name="arrow-back-outline" size={24} color={colors.text} /></Pressable>
      <ThemedText type="sectionTitle" style={{ flexShrink: 1 }}>Danh sách trạm</ThemedText>
      <Pressable accessibilityRole="button" accessibilityLabel="Sắp xếp" style={styles.icon}
        onPress={() => { setDraft(sort); setShow(true); }}><Ionicons name="swap-vertical-outline" size={24} color={colors.text} /></Pressable>
    </View>
    <View style={styles.panel}>
      <ThemedText type="caption" style={{ color: colors.textSecondary }}>Trong vùng bản đồ đang xem</ThemedText>
      {query.ready && query.isSuccess && <ThemedText type="cardTitle">Tổng cộng {rows.length} trạm</ThemedText>}
      {query.isError && query.hasLoaded && <Pressable accessibilityRole="button" style={styles.option} onPress={() => void query.refetch()}>
        <ThemedText>Chưa tải được vùng mới. Thử lại</ThemedText>
      </Pressable>}
      {sort === 'distance' && !position && <ThemedText>Chưa có vị trí hiện tại. Danh sách đang xếp theo tên.</ThemedText>}
    </View>
    {query.tooWide ? <View style={styles.panel}><ThemedText>Quay lại và phóng to bản đồ để tải đầy đủ trạm trong vùng.</ThemedText></View>
      : query.isError && !query.hasLoaded ? <View style={styles.panel}><DriverResults status="error" retry={() => void query.refetch()} /></View>
      : (!query.ready || !query.isSuccess) && !rows.length && !query.isError ? <View style={styles.panel} accessibilityLabel="Đang tải trạm">
        {[0, 1, 2].map((key) => <View key={key} style={[styles.skeleton, { backgroundColor: colors.subtle }]} />)}
      </View> : <FlatList contentContainerStyle={styles.list} data={rows} keyExtractor={({ station }) => station.id}
        ItemSeparatorComponent={() => <View style={styles.divider} />}
        ListEmptyComponent={query.ready && query.isSuccess ? <View style={styles.panel}>
          <DriverEmpty icon="map-outline" message="Không có trạm phù hợp trong vùng bản đồ." /></View> : undefined}
        renderItem={({ item: { station, distance } }) => <StationCard station={station} variant="compact"
          distance={distance} onDetail={() => router.push({ pathname: '/stations/[id]', params: { id: station.id } })} />} />}
    <DiscoverySheet title="Sắp xếp" visible={show} close={() => setShow(false)}
      reset={() => setDraft('distance')} apply={() => {
        cache.setQueryDefaults(sortKey, { gcTime: Infinity });
        cache.setQueryData(sortKey, draft);
        setSort(draft);
        setShow(false);
      }}>
      {options.map(({ id, label }) => <Pressable key={id} accessibilityRole="radio" accessibilityState={{ checked: draft === id }}
        onPress={() => setDraft(id)} style={styles.option}>
        <Ionicons name={draft === id ? 'radio-button-on' : 'radio-button-off'} color={colors.tint} size={22} />
        <View style={styles.grow}><ThemedText>{label}</ThemedText></View>
      </Pressable>)}
    </DiscoverySheet>
  </>;
}

const styles = StyleSheet.create({
  root: { flex: 1 }, grow: { flex: 1 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth },
  icon: { height: sizing.touch, width: sizing.touch, alignItems: 'center', justifyContent: 'center' },
  panel: { padding: spacing.lg, gap: spacing.sm },
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxl },
  divider: { height: spacing.sm },
  skeleton: { height: 80, borderRadius: radius.card },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: sizing.touch },
});
