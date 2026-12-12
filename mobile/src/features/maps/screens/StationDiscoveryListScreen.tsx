import { useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { FlatList, Pressable, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Ionicons from '@expo/vector-icons/Ionicons';
import { useQueryClient } from '@tanstack/react-query';
import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { ThemedText } from '@/components/themed-text';
import { DriverResults } from '@/src/components/base/DriverResults';
import { radius, sizing, spacing } from '@/src/constants/theme';
import { formatStationPrice } from '@/src/features/stations/utils/stationPrice';
import { DiscoverySheet } from '../components/DiscoverySheet';
import { scopeSchema, useViewportStations, type DiscoveryScope } from '../hooks/useViewportStations';
import { sortStations, type StationSort } from '../utils/discoveryList';
const options = [
  { id: 'distance', label: 'Khoảng cách gần nhất' },
  { id: 'price', label: 'Giá sạc rẻ nhất' },
  { id: 'power', label: 'Công suất sạc cao nhất' },
] as const;
const number = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 });
const sortKey = ['station-discovery-sort'] as const;

export function StationDiscoveryListScreen() {
  const { scope, location } = useLocalSearchParams<{ scope?: string; location?: string }>();
  const router = useRouter();
  const colors = Colors[useColorScheme()];
  let value: unknown;
  try { value = scope ? JSON.parse(scope) : null; } catch { value = null; }
  const parsed = scopeSchema.safeParse(value);
  const point = location?.split(',').map(Number);
  return <SafeAreaView style={[styles.root, { backgroundColor: colors.background }]} edges={['top', 'bottom']}>
    {!parsed.success ? <View style={styles.panel}>
      <Pressable accessibilityRole="button" onPress={() => router.replace('/stations')}>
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
      <ThemedText type="subtitle">Danh sách trạm</ThemedText>
      <Pressable accessibilityRole="button" accessibilityLabel="Sắp xếp" style={styles.icon}
        onPress={() => { setDraft(sort); setShow(true); }}><Ionicons name="swap-vertical-outline" size={24} color={colors.text} /></Pressable>
    </View>
    <View style={styles.panel}>
      <ThemedText>Hiển thị các trạm sạc trong vùng bản đồ bạn đang xem.</ThemedText>
      {query.ready && query.isSuccess && <ThemedText type="defaultSemiBold">Tổng cộng {rows.length} trạm</ThemedText>}
      {query.isError && query.hasLoaded && <Pressable accessibilityRole="button" onPress={() => void query.refetch()}>
        <ThemedText>Chưa tải được vùng mới. Thử lại</ThemedText>
      </Pressable>}
      {sort === 'distance' && !position && <ThemedText>Chưa có vị trí hiện tại. Danh sách đang xếp theo tên.</ThemedText>}
    </View>
    {query.tooWide ? <View style={styles.panel}><ThemedText>Quay lại và phóng to bản đồ để tải đầy đủ trạm trong vùng.</ThemedText></View>
      : query.isError && !query.hasLoaded ? <View style={styles.panel}><DriverResults status="error" retry={() => void query.refetch()} /></View>
      : (!query.ready || !query.isSuccess) && !rows.length && !query.isError ? <View style={styles.panel} accessibilityLabel="Đang tải trạm">
        {[0, 1, 2].map((key) => <View key={key} style={[styles.skeleton, { backgroundColor: colors.subtle }]} />)}
      </View> : <FlatList data={rows} keyExtractor={({ station }) => station.id}
        ItemSeparatorComponent={() => <View style={[styles.divider, { backgroundColor: colors.outline }]} />}
        ListEmptyComponent={query.ready && query.isSuccess ? <View style={styles.panel}>
          <ThemedText>Không có trạm phù hợp trong vùng bản đồ.</ThemedText></View> : undefined}
        renderItem={({ item: { station, distance } }) => <Pressable accessibilityRole="button"
          style={[styles.item, { backgroundColor: colors.surface }]}
          onPress={() => router.push({ pathname: '/stations/[id]', params: { id: station.id } })}>
          <View style={[styles.bolt, { backgroundColor: colors.success }]}><Ionicons name="flash-outline" size={22} color={colors.tint} /></View>
          <View style={styles.grow}>
            <ThemedText type="defaultSemiBold">{station.name}</ThemedText>
            <ThemedText numberOfLines={2} style={{ color: colors.icon }}>{station.address}</ThemedText>
            <View style={styles.meta}>
              {distance != null && <ThemedText>{number.format(distance)} km · Đường chim bay</ThemedText>}
              {station.price_per_kwh != null && <ThemedText>{formatStationPrice(station.price_per_kwh)}</ThemedText>}
              {station.max_power_kw != null && <ThemedText>{number.format(station.max_power_kw)} kW</ThemedText>}
              {station.is_24_7 && <ThemedText style={{ color: colors.tint }}>24/7</ThemedText>}
              {station.status === 'maintenance' && <ThemedText style={{ color: colors.warning }}>Đang bảo trì</ThemedText>}
            </View>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.icon} />
        </Pressable>} />}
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
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg },
  divider: { height: StyleSheet.hairlineWidth },
  bolt: { height: 40, width: 40, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  meta: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.sm, marginTop: spacing.xs },
  skeleton: { height: 80, borderRadius: radius.card },
  option: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: sizing.touch },
});
